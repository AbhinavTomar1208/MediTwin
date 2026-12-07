const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// =====================================================
// COMMON SELECT
// =====================================================

const emergencySelect = `
    SELECT
        e.EmergencyID,

        e.PatientID,
        CONCAT(
            p.FirstName,
            ' ',
            p.LastName
        ) AS PatientName,

        e.ArrivalTime,
        e.TriageLevel,
        e.Severity,

        e.DoctorID,

        CASE
            WHEN d.DoctorID IS NOT NULL
            THEN CONCAT(
                d.FirstName,
                ' ',
                d.LastName
            )
            ELSE NULL
        END AS DoctorName,

        d.Status AS DoctorStatus,

        e.TreatmentStart,
        e.DischargeTime,
        e.Status,
        e.CreatedAt

    FROM dbo.EmergencyVisits e

    INNER JOIN dbo.Patients p
        ON p.PatientID = e.PatientID
       AND p.HospitalID = @HospitalID

    LEFT JOIN dbo.Doctors d
        ON d.DoctorID = e.DoctorID
       AND d.HospitalID = @HospitalID
`;


// =====================================================
// VALIDATE DOCTOR
//
// Active     -> allowed
// Available  -> allowed
// Inactive   -> blocked
// =====================================================

async function validateDoctor(
    pool,
    doctorID,
    hospitalId
) {

    if (doctorID === null) {

        return {
            valid: true,
            doctor: null
        };
    }


    const result = await pool
        .request()

        .input(
            "DoctorID",
            sql.Int,
            doctorID
        )

        .input(
            "HospitalID",
            sql.Int,
            hospitalId
        )

        .query(`
            SELECT
                DoctorID,
                FirstName,
                LastName,
                Status

            FROM dbo.Doctors

            WHERE DoctorID =
                @DoctorID

            AND HospitalID =
                @HospitalID
        `);


    if (result.recordset.length === 0) {

        return {
            valid: false,
            status: 404,
            message:
                "Doctor not found"
        };
    }


    const doctor =
        result.recordset[0];


    const doctorStatus =
        String(
            doctor.Status || ""
        )
            .trim()
            .toLowerCase();


    if (doctorStatus === "inactive") {

        return {
            valid: false,
            status: 409,
            message:
                "Cannot assign this doctor because the doctor is currently on leave or break"
        };
    }


    if (
        doctorStatus !== "active" &&
        doctorStatus !== "available"
    ) {

        return {
            valid: false,
            status: 400,
            message:
                `Invalid doctor status: ${doctor.Status}`
        };
    }


    return {
        valid: true,
        doctor
    };
}


// =====================================================
// GET ALL EMERGENCY VISITS
// =====================================================

router.get("/", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    ${emergencySelect}

                    WHERE e.HospitalID =
                        @HospitalID

                    ORDER BY
                        e.ArrivalTime DESC
                `);


        res.json({
            success: true,
            count:
                result.recordset.length,
            emergencyVisits:
                result.recordset
        });

    } catch (error) {

        console.error(
            "Error fetching emergency visits:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch emergency visits",
            error:
                error.message
        });
    }
});


// =====================================================
// GET EMERGENCY VISIT BY ID
// =====================================================

router.get("/:id", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const emergencyID =
            parseInt(req.params.id);


        if (isNaN(emergencyID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid emergency visit ID"
            });
        }


        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "EmergencyID",
                    sql.Int,
                    emergencyID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    ${emergencySelect}

                    WHERE
                        e.EmergencyID =
                            @EmergencyID

                    AND e.HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Emergency visit not found"
            });
        }


        res.json({
            success: true,
            emergencyVisit:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error fetching emergency visit:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch emergency visit",
            error:
                error.message
        });
    }
});


// =====================================================
// CREATE EMERGENCY VISIT
// =====================================================

router.post("/", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;


        const {
            PatientID,
            ArrivalTime,
            TriageLevel,
            Severity,
            DoctorID,
            TreatmentStart,
            DischargeTime,
            Status
        } = req.body;


        // =================================================
        // REQUIRED FIELDS
        // =================================================

        if (
            PatientID === undefined ||
            PatientID === null ||
            PatientID === ""
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "PatientID is required"
            });
        }


        if (!ArrivalTime) {

            return res.status(400).json({
                success: false,
                message:
                    "ArrivalTime is required"
            });
        }


        if (!Status) {

            return res.status(400).json({
                success: false,
                message:
                    "Status is required"
            });
        }


        // =================================================
        // PATIENT ID
        // =================================================

        const patientID =
            parseInt(PatientID);


        if (isNaN(patientID)) {

            return res.status(400).json({
                success: false,
                message:
                    "PatientID must be a valid integer"
            });
        }


        // =================================================
        // TRIAGE LEVEL
        // =================================================

        let triageLevel = null;


        if (
            TriageLevel !== undefined &&
            TriageLevel !== null &&
            TriageLevel !== ""
        ) {

            triageLevel =
                parseInt(TriageLevel);


            if (
                isNaN(triageLevel) ||
                triageLevel < 1 ||
                triageLevel > 5
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "TriageLevel must be between 1 and 5"
                });
            }
        }


        // =================================================
        // DOCTOR ID
        // =================================================

        let doctorID = null;


        if (
            DoctorID !== undefined &&
            DoctorID !== null &&
            DoctorID !== ""
        ) {

            doctorID =
                parseInt(DoctorID);


            if (isNaN(doctorID)) {

                return res.status(400).json({
                    success: false,
                    message:
                        "DoctorID must be a valid integer"
                });
            }
        }


        // =================================================
        // DATES
        // =================================================

        const arrivalDate =
            new Date(ArrivalTime);


        if (
            isNaN(
                arrivalDate.getTime()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid ArrivalTime"
            });
        }


        let treatmentDate = null;
        let dischargeDate = null;


        if (
            TreatmentStart !== undefined &&
            TreatmentStart !== null &&
            TreatmentStart !== ""
        ) {

            treatmentDate =
                new Date(
                    TreatmentStart
                );


            if (
                isNaN(
                    treatmentDate.getTime()
                )
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid TreatmentStart"
                });
            }


            if (
                treatmentDate <
                arrivalDate
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "TreatmentStart cannot be before ArrivalTime"
                });
            }
        }


        if (
            DischargeTime !== undefined &&
            DischargeTime !== null &&
            DischargeTime !== ""
        ) {

            dischargeDate =
                new Date(
                    DischargeTime
                );


            if (
                isNaN(
                    dischargeDate.getTime()
                )
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid DischargeTime"
                });
            }


            if (
                dischargeDate <
                arrivalDate
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "DischargeTime cannot be before ArrivalTime"
                });
            }


            if (
                treatmentDate !== null &&
                dischargeDate <
                    treatmentDate
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "DischargeTime cannot be before TreatmentStart"
                });
            }
        }


        const pool =
            await poolPromise;


        // =================================================
        // CHECK PATIENT IN SAME HOSPITAL
        // =================================================

        const patient =
            await pool
                .request()

                .input(
                    "PatientID",
                    sql.Int,
                    patientID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT PatientID

                    FROM dbo.Patients

                    WHERE
                        PatientID =
                            @PatientID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            patient.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Patient not found"
            });
        }


        // =================================================
        // CHECK DOCTOR IN SAME HOSPITAL
        // =================================================

        const doctorValidation =
            await validateDoctor(
                pool,
                doctorID,
                hospitalId
            );


        if (
            !doctorValidation.valid
        ) {

            return res
                .status(
                    doctorValidation.status
                )
                .json({
                    success: false,
                    message:
                        doctorValidation.message
                });
        }


        // =================================================
        // INSERT
        // HospitalID comes only from JWT
        // =================================================

        const result =
            await pool
                .request()

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .input(
                    "PatientID",
                    sql.Int,
                    patientID
                )

                .input(
                    "ArrivalTime",
                    sql.DateTime2,
                    arrivalDate
                )

                .input(
                    "TriageLevel",
                    sql.Int,
                    triageLevel
                )

                .input(
                    "Severity",
                    sql.VarChar(30),
                    Severity?.trim() ||
                        null
                )

                .input(
                    "DoctorID",
                    sql.Int,
                    doctorID
                )

                .input(
                    "TreatmentStart",
                    sql.DateTime2,
                    treatmentDate
                )

                .input(
                    "DischargeTime",
                    sql.DateTime2,
                    dischargeDate
                )

                .input(
                    "Status",
                    sql.VarChar(30),
                    Status.trim()
                )

                .query(`
                    INSERT INTO
                        dbo.EmergencyVisits
                    (
                        HospitalID,
                        PatientID,
                        ArrivalTime,
                        TriageLevel,
                        Severity,
                        DoctorID,
                        TreatmentStart,
                        DischargeTime,
                        Status
                    )

                    OUTPUT INSERTED.*

                    VALUES
                    (
                        @HospitalID,
                        @PatientID,
                        @ArrivalTime,
                        @TriageLevel,
                        @Severity,
                        @DoctorID,
                        @TreatmentStart,
                        @DischargeTime,
                        @Status
                    )
                `);


        res.status(201).json({
            success: true,
            message:
                "Emergency visit created successfully",
            emergencyVisit:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Error creating emergency visit:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to create emergency visit",
            error:
                error.message
        });
    }
});


// =====================================================
// UPDATE EMERGENCY VISIT
// =====================================================

router.put("/:id", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const emergencyID =
            parseInt(req.params.id);


        if (isNaN(emergencyID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid emergency visit ID"
            });
        }


        const {
            PatientID,
            ArrivalTime,
            TriageLevel,
            Severity,
            DoctorID,
            TreatmentStart,
            DischargeTime,
            Status
        } = req.body;


        if (
            PatientID === undefined ||
            PatientID === null ||
            PatientID === ""
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "PatientID is required"
            });
        }


        if (!ArrivalTime) {

            return res.status(400).json({
                success: false,
                message:
                    "ArrivalTime is required"
            });
        }


        if (!Status) {

            return res.status(400).json({
                success: false,
                message:
                    "Status is required"
            });
        }


        const patientID =
            parseInt(PatientID);


        if (isNaN(patientID)) {

            return res.status(400).json({
                success: false,
                message:
                    "PatientID must be a valid integer"
            });
        }


        // =================================================
        // TRIAGE
        // =================================================

        let triageLevel = null;


        if (
            TriageLevel !== undefined &&
            TriageLevel !== null &&
            TriageLevel !== ""
        ) {

            triageLevel =
                parseInt(TriageLevel);


            if (
                isNaN(triageLevel) ||
                triageLevel < 1 ||
                triageLevel > 5
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "TriageLevel must be between 1 and 5"
                });
            }
        }


        // =================================================
        // DOCTOR
        // =================================================

        let doctorID = null;


        if (
            DoctorID !== undefined &&
            DoctorID !== null &&
            DoctorID !== ""
        ) {

            doctorID =
                parseInt(DoctorID);


            if (isNaN(doctorID)) {

                return res.status(400).json({
                    success: false,
                    message:
                        "DoctorID must be a valid integer"
                });
            }
        }


        // =================================================
        // DATES
        // =================================================

        const arrivalDate =
            new Date(
                ArrivalTime
            );


        if (
            isNaN(
                arrivalDate.getTime()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid ArrivalTime"
            });
        }


        let treatmentDate = null;
        let dischargeDate = null;


        if (
            TreatmentStart !== undefined &&
            TreatmentStart !== null &&
            TreatmentStart !== ""
        ) {

            treatmentDate =
                new Date(
                    TreatmentStart
                );


            if (
                isNaN(
                    treatmentDate.getTime()
                )
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid TreatmentStart"
                });
            }


            if (
                treatmentDate <
                arrivalDate
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "TreatmentStart cannot be before ArrivalTime"
                });
            }
        }


        if (
            DischargeTime !== undefined &&
            DischargeTime !== null &&
            DischargeTime !== ""
        ) {

            dischargeDate =
                new Date(
                    DischargeTime
                );


            if (
                isNaN(
                    dischargeDate.getTime()
                )
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid DischargeTime"
                });
            }


            if (
                dischargeDate <
                arrivalDate
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "DischargeTime cannot be before ArrivalTime"
                });
            }


            if (
                treatmentDate !== null &&
                dischargeDate <
                    treatmentDate
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "DischargeTime cannot be before TreatmentStart"
                });
            }
        }


        const pool =
            await poolPromise;


        // =================================================
        // CHECK EMERGENCY RECORD OWNERSHIP
        // =================================================

        const existing =
            await pool
                .request()

                .input(
                    "EmergencyID",
                    sql.Int,
                    emergencyID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT EmergencyID

                    FROM dbo.EmergencyVisits

                    WHERE
                        EmergencyID =
                            @EmergencyID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            existing.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Emergency visit not found"
            });
        }


        // =================================================
        // CHECK PATIENT OWNERSHIP
        // =================================================

        const patient =
            await pool
                .request()

                .input(
                    "PatientID",
                    sql.Int,
                    patientID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT PatientID

                    FROM dbo.Patients

                    WHERE
                        PatientID =
                            @PatientID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            patient.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Patient not found"
            });
        }


        // =================================================
        // CHECK DOCTOR OWNERSHIP
        // =================================================

        const doctorValidation =
            await validateDoctor(
                pool,
                doctorID,
                hospitalId
            );


        if (
            !doctorValidation.valid
        ) {

            return res
                .status(
                    doctorValidation.status
                )
                .json({
                    success: false,
                    message:
                        doctorValidation.message
                });
        }


        // =================================================
        // UPDATE
        // =================================================

        const result =
            await pool
                .request()

                .input(
                    "EmergencyID",
                    sql.Int,
                    emergencyID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .input(
                    "PatientID",
                    sql.Int,
                    patientID
                )

                .input(
                    "ArrivalTime",
                    sql.DateTime2,
                    arrivalDate
                )

                .input(
                    "TriageLevel",
                    sql.Int,
                    triageLevel
                )

                .input(
                    "Severity",
                    sql.VarChar(30),
                    Severity?.trim() ||
                        null
                )

                .input(
                    "DoctorID",
                    sql.Int,
                    doctorID
                )

                .input(
                    "TreatmentStart",
                    sql.DateTime2,
                    treatmentDate
                )

                .input(
                    "DischargeTime",
                    sql.DateTime2,
                    dischargeDate
                )

                .input(
                    "Status",
                    sql.VarChar(30),
                    Status.trim()
                )

                .query(`
                    UPDATE dbo.EmergencyVisits

                    SET
                        PatientID =
                            @PatientID,

                        ArrivalTime =
                            @ArrivalTime,

                        TriageLevel =
                            @TriageLevel,

                        Severity =
                            @Severity,

                        DoctorID =
                            @DoctorID,

                        TreatmentStart =
                            @TreatmentStart,

                        DischargeTime =
                            @DischargeTime,

                        Status =
                            @Status

                    OUTPUT INSERTED.*

                    WHERE
                        EmergencyID =
                            @EmergencyID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Emergency visit not found"
            });
        }


        res.json({
            success: true,
            message:
                "Emergency visit updated successfully",
            emergencyVisit:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Error updating emergency visit:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to update emergency visit",
            error:
                error.message
        });
    }
});


// =====================================================
// DELETE
// =====================================================

router.delete("/:id", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const emergencyID =
            parseInt(req.params.id);


        if (isNaN(emergencyID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid emergency visit ID"
            });
        }


        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "EmergencyID",
                    sql.Int,
                    emergencyID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    DELETE FROM
                        dbo.EmergencyVisits

                    OUTPUT DELETED.*

                    WHERE
                        EmergencyID =
                            @EmergencyID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Emergency visit not found"
            });
        }


        res.json({
            success: true,
            message:
                "Emergency visit deleted successfully",
            emergencyVisit:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Error deleting emergency visit:",
            error
        );


        if (error.number === 547) {

            return res.status(409).json({
                success: false,
                message:
                    "Emergency visit cannot be deleted because related records reference it."
            });
        }


        res.status(500).json({
            success: false,
            message:
                "Unable to delete emergency visit",
            error:
                error.message
        });
    }
});


module.exports = router;