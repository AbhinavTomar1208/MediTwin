const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// =====================================================
// GET ALL PATIENTS
// GET /api/patients
// =====================================================

router.get("/", async (req, res) => {
    try {
        // HospitalID comes ONLY from verified JWT
        const hospitalId = req.user.hospitalId;

        const pool = await poolPromise;

        const result = await pool
            .request()
            .input("HospitalID", sql.Int, hospitalId)
            .query(`
                SELECT
                    PatientID,
                    FirstName,
                    LastName,
                    DateOfBirth,
                    Gender,
                    BloodGroup,
                    Phone,
                    Email,
                    Address,
                    CreatedAt
                FROM dbo.Patients
                WHERE HospitalID = @HospitalID
                ORDER BY PatientID DESC
            `);

        res.json({
            success: true,
            count: result.recordset.length,
            patients: result.recordset
        });

    } catch (error) {
        console.error("Error fetching patients:", error);

        res.status(500).json({
            success: false,
            message: "Unable to fetch patients",
            error: error.message
        });
    }
});


// =====================================================
// GET PATIENT BY ID
// GET /api/patients/:id
// =====================================================

router.get("/:id", async (req, res) => {
    try {
        const patientID = parseInt(req.params.id);
        const hospitalId = req.user.hospitalId;

        if (isNaN(patientID)) {
            return res.status(400).json({
                success: false,
                message: "Invalid patient ID"
            });
        }

        const pool = await poolPromise;

        const result = await pool
            .request()
            .input("PatientID", sql.Int, patientID)
            .input("HospitalID", sql.Int, hospitalId)
            .query(`
                SELECT
                    PatientID,
                    FirstName,
                    LastName,
                    DateOfBirth,
                    Gender,
                    BloodGroup,
                    Phone,
                    Email,
                    Address,
                    CreatedAt
                FROM dbo.Patients
                WHERE PatientID = @PatientID
                  AND HospitalID = @HospitalID
            `);

        if (result.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Patient not found"
            });
        }

        res.json({
            success: true,
            patient: result.recordset[0]
        });

    } catch (error) {
        console.error("Error fetching patient:", error);

        res.status(500).json({
            success: false,
            message: "Unable to fetch patient",
            error: error.message
        });
    }
});


// =====================================================
// ADD NEW PATIENT
// POST /api/patients
// =====================================================

router.post("/", async (req, res) => {
    try {
        const hospitalId = req.user.hospitalId;

        const {
            FirstName,
            LastName,
            DateOfBirth,
            Gender,
            BloodGroup,
            Phone,
            Email,
            Address
        } = req.body;

        if (!FirstName || !LastName) {
            return res.status(400).json({
                success: false,
                message: "FirstName and LastName are required"
            });
        }

        const pool = await poolPromise;

        // Duplicate checking is restricted to this hospital.
        if (Phone || Email) {
            const duplicate = await pool
                .request()
                .input("HospitalID", sql.Int, hospitalId)
                .input("Phone", sql.VarChar(20), Phone || null)
                .input("Email", sql.VarChar(150), Email || null)
                .query(`
                    SELECT TOP 1
                        PatientID,
                        FirstName,
                        LastName,
                        Phone,
                        Email
                    FROM dbo.Patients
                    WHERE HospitalID = @HospitalID
                      AND (
                          (@Phone IS NOT NULL AND Phone = @Phone)
                          OR
                          (@Email IS NOT NULL AND Email = @Email)
                      )
                `);

            if (duplicate.recordset.length > 0) {
                return res.status(409).json({
                    success: false,
                    message:
                        "A patient with this phone number or email already exists",
                    existingPatient: duplicate.recordset[0]
                });
            }
        }

        const result = await pool
            .request()
            .input("HospitalID", sql.Int, hospitalId)
            .input("FirstName", sql.VarChar(100), FirstName)
            .input("LastName", sql.VarChar(100), LastName)
            .input("DateOfBirth", sql.Date, DateOfBirth || null)
            .input("Gender", sql.VarChar(20), Gender || null)
            .input("BloodGroup", sql.VarChar(5), BloodGroup || null)
            .input("Phone", sql.VarChar(20), Phone || null)
            .input("Email", sql.VarChar(150), Email || null)
            .input("Address", sql.VarChar(500), Address || null)
            .query(`
                INSERT INTO dbo.Patients
                (
                    HospitalID,
                    FirstName,
                    LastName,
                    DateOfBirth,
                    Gender,
                    BloodGroup,
                    Phone,
                    Email,
                    Address
                )
                OUTPUT INSERTED.*
                VALUES
                (
                    @HospitalID,
                    @FirstName,
                    @LastName,
                    @DateOfBirth,
                    @Gender,
                    @BloodGroup,
                    @Phone,
                    @Email,
                    @Address
                )
            `);

        res.status(201).json({
            success: true,
            message: "Patient added successfully",
            patient: result.recordset[0]
        });

    } catch (error) {
        console.error("Error adding patient:", error);

        res.status(500).json({
            success: false,
            message: "Unable to add patient",
            error: error.message
        });
    }
});


// =====================================================
// UPDATE PATIENT
// PUT /api/patients/:id
// =====================================================

router.put("/:id", async (req, res) => {
    try {
        const patientID = parseInt(req.params.id);
        const hospitalId = req.user.hospitalId;

        if (isNaN(patientID)) {
            return res.status(400).json({
                success: false,
                message: "Invalid patient ID"
            });
        }

        const {
            FirstName,
            LastName,
            DateOfBirth,
            Gender,
            BloodGroup,
            Phone,
            Email,
            Address
        } = req.body;

        if (!FirstName || !LastName) {
            return res.status(400).json({
                success: false,
                message: "FirstName and LastName are required"
            });
        }

        const pool = await poolPromise;

        // Patient must belong to authenticated hospital
        const existing = await pool
            .request()
            .input("PatientID", sql.Int, patientID)
            .input("HospitalID", sql.Int, hospitalId)
            .query(`
                SELECT PatientID
                FROM dbo.Patients
                WHERE PatientID = @PatientID
                  AND HospitalID = @HospitalID
            `);

        if (existing.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Patient not found"
            });
        }

        // Duplicate checking is also hospital-scoped
        if (Phone || Email) {
            const duplicate = await pool
                .request()
                .input("PatientID", sql.Int, patientID)
                .input("HospitalID", sql.Int, hospitalId)
                .input("Phone", sql.VarChar(20), Phone || null)
                .input("Email", sql.VarChar(150), Email || null)
                .query(`
                    SELECT TOP 1
                        PatientID,
                        FirstName,
                        LastName,
                        Phone,
                        Email
                    FROM dbo.Patients
                    WHERE HospitalID = @HospitalID
                      AND PatientID <> @PatientID
                      AND (
                          (@Phone IS NOT NULL AND Phone = @Phone)
                          OR
                          (@Email IS NOT NULL AND Email = @Email)
                      )
                `);

            if (duplicate.recordset.length > 0) {
                return res.status(409).json({
                    success: false,
                    message:
                        "Another patient already uses this phone number or email",
                    existingPatient: duplicate.recordset[0]
                });
            }
        }

        const result = await pool
            .request()
            .input("PatientID", sql.Int, patientID)
            .input("HospitalID", sql.Int, hospitalId)
            .input("FirstName", sql.VarChar(100), FirstName)
            .input("LastName", sql.VarChar(100), LastName)
            .input("DateOfBirth", sql.Date, DateOfBirth || null)
            .input("Gender", sql.VarChar(20), Gender || null)
            .input("BloodGroup", sql.VarChar(5), BloodGroup || null)
            .input("Phone", sql.VarChar(20), Phone || null)
            .input("Email", sql.VarChar(150), Email || null)
            .input("Address", sql.VarChar(500), Address || null)
            .query(`
                UPDATE dbo.Patients
                SET
                    FirstName = @FirstName,
                    LastName = @LastName,
                    DateOfBirth = @DateOfBirth,
                    Gender = @Gender,
                    BloodGroup = @BloodGroup,
                    Phone = @Phone,
                    Email = @Email,
                    Address = @Address
                OUTPUT INSERTED.*
                WHERE PatientID = @PatientID
                  AND HospitalID = @HospitalID
            `);

        if (result.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Patient not found"
            });
        }

        res.json({
            success: true,
            message: "Patient updated successfully",
            patient: result.recordset[0]
        });

    } catch (error) {
        console.error("Error updating patient:", error);

        res.status(500).json({
            success: false,
            message: "Unable to update patient",
            error: error.message
        });
    }
});


// =====================================================
// DELETE PATIENT
// DELETE /api/patients/:id
// =====================================================

router.delete("/:id", async (req, res) => {
    try {
        const patientID = parseInt(req.params.id);
        const hospitalId = req.user.hospitalId;

        if (isNaN(patientID)) {
            return res.status(400).json({
                success: false,
                message: "Invalid patient ID"
            });
        }

        const pool = await poolPromise;

        const result = await pool
            .request()
            .input("PatientID", sql.Int, patientID)
            .input("HospitalID", sql.Int, hospitalId)
            .query(`
                DELETE FROM dbo.Patients
                OUTPUT DELETED.*
                WHERE PatientID = @PatientID
                  AND HospitalID = @HospitalID
            `);

        if (result.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Patient not found"
            });
        }

        res.json({
            success: true,
            message: "Patient deleted successfully",
            patient: result.recordset[0]
        });

    } catch (error) {
        console.error("Error deleting patient:", error);

        // Patient may still be referenced by admissions,
        // appointments, bills, lab tests, etc.
        if (
            error.number === 547 ||
            error.code === "EREQUEST"
        ) {
            return res.status(409).json({
                success: false,
                message:
                    "Patient cannot be deleted because related hospital records exist"
            });
        }

        res.status(500).json({
            success: false,
            message: "Unable to delete patient",
            error: error.message
        });
    }
});


module.exports = router;