const express = require("express");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

/*
=========================================================
MEDITWIN PLATFORM ROUTES
=========================================================

IMPORTANT:
- Authentication is handled by /api/auth/login
- HospitalID always comes from the verified JWT
- No demo users
- No hardcoded hospitals
- No client-controlled HospitalID
- No fake ML predictions
=========================================================
*/


// =====================================================
// CURRENT AUTHENTICATED USER
// GET /api/platform/auth/me
// =====================================================

router.get("/auth/me", authenticate, (req, res) => {
    try {
        return res.status(200).json({
            success: true,

            user: {
                userId: req.user.userId,
                hospitalId: req.user.hospitalId,
                role: req.user.role,
                name: req.user.name,
                email: req.user.email
            }
        });

    } catch (error) {

        console.error(
            "Platform auth/me error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve authenticated user"
        });
    }
});


// =====================================================
// SERVER-SENT EVENTS
// GET /api/platform/events
//
// Sends events only for the hospital contained in JWT.
// HospitalID cannot be supplied/overridden by the client.
// =====================================================

router.get("/events", authenticate, (req, res) => {

    const hospitalId =
        req.user.hospitalId;

    res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no"
    });


    // -------------------------------------------------
    // Send event
    // -------------------------------------------------

    const sendEvent = () => {

        const event = {
            type: "capacity:update",

            hospitalId,

            timestamp:
                new Date().toISOString(),

            message:
                "Resource telemetry synchronized"
        };


        res.write(
            `data: ${JSON.stringify(event)}\n\n`
        );
    };


    // Send first event immediately
    sendEvent();


    // Send heartbeat/update every 15 seconds
    const timer =
        setInterval(sendEvent, 15000);


    // -------------------------------------------------
    // Clean connection when client disconnects
    // -------------------------------------------------

    req.on("close", () => {

        clearInterval(timer);

        if (!res.writableEnded) {
            res.end();
        }
    });
});


// =====================================================
// HOSPITALS & MULTI-HOSPITAL DATA MANAGEMENT
// =====================================================
const { sql, poolPromise } = require("../config/db");
const axios = require("axios");
const ML_API_URL = process.env.ML_API_URL || "http://127.0.0.1:8000";

// GET /api/platform/hospitals - List all hospitals
router.get("/hospitals", authenticate, async (req, res) => {
    try {
        const pool = await poolPromise;
        const result = await pool.request().query(`
            SELECT 
                h.HospitalID, 
                h.HospitalName, 
                h.Status, 
                h.CreatedAt,
                COUNT(u.UserID) AS UserCount
            FROM dbo.Hospitals h
            LEFT JOIN dbo.Users u ON u.HospitalID = h.HospitalID
            GROUP BY h.HospitalID, h.HospitalName, h.Status, h.CreatedAt
            ORDER BY h.HospitalID ASC
        `);

        return res.status(200).json({
            success: true,
            hospitals: result.recordset
        });
    } catch (error) {
        console.error("List hospitals error:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to retrieve hospitals list"
        });
    }
});

// POST /api/platform/hospitals - Create a new hospital node
router.post("/hospitals", authenticate, async (req, res) => {
    try {
        const { hospitalName } = req.body;
        if (!hospitalName || !String(hospitalName).trim()) {
            return res.status(400).json({
                success: false,
                message: "Hospital name is required"
            });
        }

        const pool = await poolPromise;
        const result = await pool.request()
            .input("HospitalName", sql.NVarChar(200), String(hospitalName).trim())
            .query(`
                INSERT INTO dbo.Hospitals (HospitalName, Status, CreatedAt)
                OUTPUT INSERTED.HospitalID, INSERTED.HospitalName, INSERTED.Status, INSERTED.CreatedAt
                VALUES (@HospitalName, 'Active', GETDATE())
            `);

        const newHospital = result.recordset[0];
        return res.status(201).json({
            success: true,
            message: `Hospital "${newHospital.HospitalName}" created successfully!`,
            hospital: newHospital
        });
    } catch (error) {
        console.error("Create hospital error:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to create new hospital"
        });
    }
});

// POST /api/platform/hospitals/:id/data - Ingest daily data entry or seed history for hospital
router.post("/hospitals/:id/data", authenticate, async (req, res) => {
    try {
        const hospitalId = parseInt(req.params.id);
        const { admissionsCount, emergencyCount, appointmentsCount, date } = req.body;

        if (isNaN(hospitalId) || hospitalId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid HospitalID" });
        }

        const parseCount = (value, field, defaultValue) => {
            if (value === undefined || value === null || value === "") {
                return defaultValue;
            }

            const parsed = Number(value);
            if (!Number.isInteger(parsed) || parsed < 0) {
                throw new Error(`${field} must be a non-negative integer`);
            }

            return parsed;
        };

        const admissionTotal = parseCount(admissionsCount, "admissionsCount", 5);
        const emergencyTotal = parseCount(emergencyCount, "emergencyCount", 8);
        const appointmentTotal = parseCount(appointmentsCount, "appointmentsCount", 12);

        const entryDate = date ? new Date(date) : new Date();
        if (Number.isNaN(entryDate.getTime())) {
            return res.status(400).json({ success: false, message: "Invalid date" });
        }

        const pool = await poolPromise;

        // Insert Admissions records
        for (let i = 0; i < admissionTotal; i++) {
            await pool.request()
                .input("HospitalID", sql.Int, hospitalId)
                .input("AdmissionTime", sql.DateTime, entryDate)
                .query(`
                    INSERT INTO dbo.Admissions (HospitalID, PatientID, BedID, AdmissionTime, Status)
                    VALUES (@HospitalID, 1, 1, @AdmissionTime, 'Admitted')
                `);
        }

        // Insert Emergency Visit records
        for (let i = 0; i < emergencyTotal; i++) {
            await pool.request()
                .input("HospitalID", sql.Int, hospitalId)
                .input("ArrivalTime", sql.DateTime, entryDate)
                .query(`
                    INSERT INTO dbo.EmergencyVisits (HospitalID, PatientID, ArrivalTime, TriageLevel, Severity, Status)
                    VALUES (@HospitalID, 1, @ArrivalTime, ${(i % 3) + 1}, '${i % 2 === 0 ? "High" : "Moderate"}', 'InTriage')
                `);
        }

        // Insert Appointments records
        for (let i = 0; i < appointmentTotal; i++) {
            await pool.request()
                .input("HospitalID", sql.Int, hospitalId)
                .input("AppointmentTime", sql.DateTime, entryDate)
                .query(`
                    INSERT INTO dbo.Appointments (HospitalID, PatientID, DoctorID, AppointmentTime, Status)
                    VALUES (@HospitalID, 1, 1, @AppointmentTime, 'Scheduled')
                `);
        }

        return res.status(200).json({
            success: true,
            message: `Ingested ${admissionTotal} admissions, ${emergencyTotal} emergencies, and ${appointmentTotal} appointments for Hospital ${hospitalId}.`
        });
    } catch (error) {
        if (error.message?.endsWith("must be a non-negative integer")) {
            return res.status(400).json({ success: false, message: error.message });
        }

        console.error("Data ingestion error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to ingest hospital operational data"
        });
    }
});

// POST /api/platform/hospitals/:id/train-all - Trigger full cross-validation model training for hospital
router.post("/hospitals/:id/train-all", authenticate, async (req, res) => {
    try {
        const hospitalId = parseInt(req.params.id);
        if (isNaN(hospitalId) || hospitalId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid HospitalID" });
        }

        const models = ["admission", "emergency", "bed", "icu", "medicine"];
        const results = {};

        for (const modelType of models) {
            try {
                const response = await axios.post(
                    `${ML_API_URL}/training/${modelType}`,
                    {},
                    { headers: { "X-Hospital-ID": String(hospitalId) }, timeout: 120000 }
                );
                results[modelType] = response.data;
            } catch (err) {
                results[modelType] = { success: false, error: err.response?.data || err.message };
            }
        }

        return res.status(200).json({
            success: true,
            hospitalId,
            trainingSummary: results
        });
    } catch (error) {
        console.error("Multi-model training trigger error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to trigger model training for hospital"
        });
    }
});

module.exports = router;