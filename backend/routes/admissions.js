const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// =====================================================
// COMMON SELECT
// =====================================================

const admissionSelect = `
    SELECT
        a.AdmissionID,

        a.PatientID,
        CONCAT(
            p.FirstName,
            ' ',
            p.LastName
        ) AS PatientName,

        a.DepartmentID,
        dept.DepartmentName,

        a.DoctorID,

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

        a.AdmissionTime,
        a.DischargeTime,
        a.AdmissionType,
        a.Severity,
        a.Diagnosis,
        a.Status,
        a.CreatedAt

    FROM dbo.Admissions a

    INNER JOIN dbo.Patients p
        ON a.PatientID = p.PatientID
       AND p.HospitalID = @HospitalID

    LEFT JOIN dbo.Departments dept
        ON a.DepartmentID = dept.DepartmentID
       AND dept.HospitalID = @HospitalID

    LEFT JOIN dbo.Doctors d
        ON a.DoctorID = d.DoctorID
       AND d.HospitalID = @HospitalID
`;


// =====================================================
// VALIDATE DOCTOR
//
// Active    -> allowed
// Available -> allowed
// Inactive  -> blocked
//
// Doctor must belong to authenticated hospital.
// =====================================================

async function validateDoctor(
    pool,
    doctorID,
    departmentID,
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
                Status,
                DepartmentID

            FROM dbo.Doctors

            WHERE DoctorID = @DoctorID
              AND HospitalID = @HospitalID
        `);


    if (result.recordset.length === 0) {

        return {
            valid: false,
            status: 404,
            message:
                "Doctor not found for this hospital"
        };
    }


    const doctor =
        result.recordset[0];


    const doctorStatus =
        String(doctor.Status || "")
            .trim()
            .toLowerCase();


    // Only Inactive is blocked.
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


    // If both department IDs exist,
    // they must match.
    if (
        departmentID !== null &&
        doctor.DepartmentID !== null &&
        Number(doctor.DepartmentID) !==
            Number(departmentID)
    ) {

        return {
            valid: false,
            status: 409,
            message:
                "Selected doctor does not belong to the selected department"
        };
    }


    return {
        valid: true,
        doctor
    };
}


// =====================================================
// GET ALL ADMISSIONS
// GET /api/admissions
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
                    ${admissionSelect}

                    WHERE
                        a.HospitalID =
                        @HospitalID

                    ORDER BY
                        a.AdmissionTime DESC
                `);


        res.json({
            success: true,
            count:
                result.recordset.length,
            admissions:
                result.recordset
        });


    } catch (error) {

        console.error(
            "Error fetching admissions:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch admissions",
            error:
                error.message
        });
    }
});


// =====================================================
// GET ADMISSION BY ID
// GET /api/admissions/:id
// =====================================================

router.get("/:id", async (req, res) => {

    try {

        const admissionID =
            parseInt(req.params.id);

        const hospitalId =
            req.user.hospitalId;


        if (isNaN(admissionID)) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "Invalid admission ID"
                });
        }


        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "AdmissionID",
                    sql.Int,
                    admissionID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    ${admissionSelect}

                    WHERE
                        a.AdmissionID =
                            @AdmissionID

                    AND a.HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res
                .status(404)
                .json({
                    success: false,
                    message:
                        "Admission not found"
                });
        }


        res.json({
            success: true,
            admission:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Error fetching admission:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch admission",
            error:
                error.message
        });
    }
});


// =====================================================
// CREATE ADMISSION
// POST /api/admissions
// =====================================================

router.post("/", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;


        const {
            PatientID,
            DepartmentID,
            DoctorID,
            AdmissionTime,
            DischargeTime,
            AdmissionType,
            Severity,
            Diagnosis,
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

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "PatientID is required"
                });
        }


        if (!AdmissionTime) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "AdmissionTime is required"
                });
        }


        if (!Status) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "Status is required"
                });
        }


        // =================================================
        // IDS
        // =================================================

        const patientID =
            parseInt(PatientID);


        if (isNaN(patientID)) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "PatientID must be a valid integer"
                });
        }


        let departmentID = null;
        let doctorID = null;


        if (
            DepartmentID !== undefined &&
            DepartmentID !== null &&
            DepartmentID !== ""
        ) {

            departmentID =
                parseInt(DepartmentID);


            if (isNaN(departmentID)) {

                return res
                    .status(400)
                    .json({
                        success: false,
                        message:
                            "DepartmentID must be a valid integer"
                    });
            }
        }


        if (
            DoctorID !== undefined &&
            DoctorID !== null &&
            DoctorID !== ""
        ) {

            doctorID =
                parseInt(DoctorID);


            if (isNaN(doctorID)) {

                return res
                    .status(400)
                    .json({
                        success: false,
                        message:
                            "DoctorID must be a valid integer"
                    });
            }
        }


        // =================================================
        // DATE VALIDATION
        // =================================================

        const admissionDate =
            new Date(AdmissionTime);


        if (
            isNaN(
                admissionDate.getTime()
            )
        ) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "Invalid AdmissionTime"
                });
        }


        let dischargeDate = null;


        if (
            DischargeTime !== undefined &&
            DischargeTime !== null &&
            DischargeTime !== ""
        ) {

            dischargeDate =
                new Date(DischargeTime);


            if (
                isNaN(
                    dischargeDate.getTime()
                )
            ) {

                return res
                    .status(400)
                    .json({
                        success: false,
                        message:
                            "Invalid DischargeTime"
                    });
            }


            if (
                dischargeDate <
                admissionDate
            ) {

                return res
                    .status(400)
                    .json({
                        success: false,
                        message:
                            "DischargeTime cannot be before AdmissionTime"
                    });
            }
        }


        // =================================================
        // STATUS VALIDATION
        // =================================================

        const admissionStatus =
            String(Status)
                .trim()
                .toLowerCase();


        const validStatuses = [
            "admitted",
            "discharged",
            "cancelled"
        ];


        if (
            !validStatuses.includes(
                admissionStatus
            )
        ) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "Status must be Admitted, Discharged or Cancelled"
                });
        }


        const pool =
            await poolPromise;


        // =================================================
        // CHECK PATIENT BELONGS TO HOSPITAL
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
                    SELECT
                        PatientID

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

            return res
                .status(404)
                .json({
                    success: false,
                    message:
                        "Patient not found for this hospital"
                });
        }


        // =================================================
        // CHECK DEPARTMENT BELONGS TO HOSPITAL
        // =================================================

        if (
            departmentID !== null
        ) {

            const department =
                await pool
                    .request()

                    .input(
                        "DepartmentID",
                        sql.Int,
                        departmentID
                    )

                    .input(
                        "HospitalID",
                        sql.Int,
                        hospitalId
                    )

                    .query(`
                        SELECT
                            DepartmentID

                        FROM dbo.Departments

                        WHERE
                            DepartmentID =
                                @DepartmentID

                        AND HospitalID =
                                @HospitalID
                    `);


            if (
                department
                    .recordset
                    .length === 0
            ) {

                return res
                    .status(404)
                    .json({
                        success: false,
                        message:
                            "Department not found for this hospital"
                    });
            }
        }


        // =================================================
        // CHECK DOCTOR BELONGS TO HOSPITAL
        // =================================================

        const doctorValidation =
            await validateDoctor(
                pool,
                doctorID,
                departmentID,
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
        // CHECK ACTIVE ADMISSION
        // =================================================

        if (
            admissionStatus !==
                "discharged" &&
            admissionStatus !==
                "cancelled"
        ) {

            const activeAdmission =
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
                        SELECT TOP 1
                            AdmissionID,
                            AdmissionTime,
                            Status

                        FROM dbo.Admissions

                        WHERE
                            PatientID =
                                @PatientID

                        AND HospitalID =
                                @HospitalID

                        AND LOWER(
                            LTRIM(
                                RTRIM(Status)
                            )
                        )
                        NOT IN (
                            'discharged',
                            'cancelled'
                        )
                    `);


            if (
                activeAdmission
                    .recordset
                    .length > 0
            ) {

                return res
                    .status(409)
                    .json({

                        success: false,

                        message:
                            "Patient already has an active admission",

                        existingAdmission:
                            activeAdmission
                                .recordset[0]
                    });
            }
        }


        // =================================================
        // INSERT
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
                    "DepartmentID",
                    sql.Int,
                    departmentID
                )

                .input(
                    "DoctorID",
                    sql.Int,
                    doctorID
                )

                .input(
                    "AdmissionTime",
                    sql.DateTime2,
                    admissionDate
                )

                .input(
                    "DischargeTime",
                    sql.DateTime2,
                    dischargeDate
                )

                .input(
                    "AdmissionType",
                    sql.VarChar(30),
                    AdmissionType?.trim() ||
                        null
                )

                .input(
                    "Severity",
                    sql.VarChar(30),
                    Severity?.trim() ||
                        null
                )

                .input(
                    "Diagnosis",
                    sql.VarChar(500),
                    Diagnosis?.trim() ||
                        null
                )

                .input(
                    "Status",
                    sql.VarChar(30),
                    String(Status).trim()
                )

                .query(`
                    INSERT INTO
                        dbo.Admissions
                    (
                        HospitalID,
                        PatientID,
                        DepartmentID,
                        DoctorID,
                        AdmissionTime,
                        DischargeTime,
                        AdmissionType,
                        Severity,
                        Diagnosis,
                        Status
                    )

                    OUTPUT
                        INSERTED.*

                    VALUES
                    (
                        @HospitalID,
                        @PatientID,
                        @DepartmentID,
                        @DoctorID,
                        @AdmissionTime,
                        @DischargeTime,
                        @AdmissionType,
                        @Severity,
                        @Diagnosis,
                        @Status
                    )
                `);


        res
            .status(201)
            .json({

                success: true,

                message:
                    "Admission created successfully",

                admission:
                    result.recordset[0]
            });


    } catch (error) {

        console.error(
            "Error creating admission:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to create admission",
            error:
                error.message
        });
    }
});


// =====================================================
// UPDATE ADMISSION
// PUT /api/admissions/:id
// =====================================================

router.put("/:id", async (req, res) => {

    try {

        const admissionID =
            parseInt(req.params.id);

        const hospitalId =
            req.user.hospitalId;


        if (
            isNaN(admissionID)
        ) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "Invalid admission ID"
                });
        }


        const {
            PatientID,
            DepartmentID,
            DoctorID,
            AdmissionTime,
            DischargeTime,
            AdmissionType,
            Severity,
            Diagnosis,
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

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "PatientID is required"
                });
        }


        if (!AdmissionTime) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "AdmissionTime is required"
                });
        }


        if (!Status) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "Status is required"
                });
        }


        // =================================================
        // IDS
        // =================================================

        const patientID =
            parseInt(PatientID);


        if (
            isNaN(patientID)
        ) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "PatientID must be a valid integer"
                });
        }


        let departmentID = null;
        let doctorID = null;


        if (
            DepartmentID !== undefined &&
            DepartmentID !== null &&
            DepartmentID !== ""
        ) {

            departmentID =
                parseInt(DepartmentID);


            if (
                isNaN(
                    departmentID
                )
            ) {

                return res
                    .status(400)
                    .json({
                        success: false,
                        message:
                            "DepartmentID must be a valid integer"
                    });
            }
        }


        if (
            DoctorID !== undefined &&
            DoctorID !== null &&
            DoctorID !== ""
        ) {

            doctorID =
                parseInt(DoctorID);


            if (
                isNaN(
                    doctorID
                )
            ) {

                return res
                    .status(400)
                    .json({
                        success: false,
                        message:
                            "DoctorID must be a valid integer"
                    });
            }
        }


        // =================================================
        // DATES
        // =================================================

        const admissionDate =
            new Date(
                AdmissionTime
            );


        if (
            isNaN(
                admissionDate.getTime()
            )
        ) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "Invalid AdmissionTime"
                });
        }


        let dischargeDate = null;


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

                return res
                    .status(400)
                    .json({
                        success: false,
                        message:
                            "Invalid DischargeTime"
                    });
            }


            if (
                dischargeDate <
                admissionDate
            ) {

                return res
                    .status(400)
                    .json({
                        success: false,
                        message:
                            "DischargeTime cannot be before AdmissionTime"
                    });
            }
        }


        // =================================================
        // STATUS
        // =================================================

        const admissionStatus =
            String(Status)
                .trim()
                .toLowerCase();


        const validStatuses = [
            "admitted",
            "discharged",
            "cancelled"
        ];


        if (
            !validStatuses.includes(
                admissionStatus
            )
        ) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "Status must be Admitted, Discharged or Cancelled"
                });
        }


        const pool =
            await poolPromise;


        // =================================================
        // CHECK ADMISSION BELONGS TO HOSPITAL
        // =================================================

        const existingAdmission =
            await pool
                .request()

                .input(
                    "AdmissionID",
                    sql.Int,
                    admissionID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT
                        AdmissionID

                    FROM dbo.Admissions

                    WHERE
                        AdmissionID =
                            @AdmissionID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            existingAdmission
                .recordset
                .length === 0
        ) {

            return res
                .status(404)
                .json({
                    success: false,
                    message:
                        "Admission not found"
                });
        }


        // =================================================
        // CHECK PATIENT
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
                    SELECT
                        PatientID

                    FROM dbo.Patients

                    WHERE
                        PatientID =
                            @PatientID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            patient.recordset.length ===
            0
        ) {

            return res
                .status(404)
                .json({
                    success: false,
                    message:
                        "Patient not found for this hospital"
                });
        }


        // =================================================
        // CHECK DEPARTMENT
        // =================================================

        if (
            departmentID !== null
        ) {

            const department =
                await pool
                    .request()

                    .input(
                        "DepartmentID",
                        sql.Int,
                        departmentID
                    )

                    .input(
                        "HospitalID",
                        sql.Int,
                        hospitalId
                    )

                    .query(`
                        SELECT
                            DepartmentID

                        FROM dbo.Departments

                        WHERE
                            DepartmentID =
                                @DepartmentID

                        AND HospitalID =
                                @HospitalID
                    `);


            if (
                department
                    .recordset
                    .length === 0
            ) {

                return res
                    .status(404)
                    .json({
                        success: false,
                        message:
                            "Department not found for this hospital"
                    });
            }
        }


        // =================================================
        // CHECK DOCTOR
        // =================================================

        const doctorValidation =
            await validateDoctor(
                pool,
                doctorID,
                departmentID,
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
        // CHECK OTHER ACTIVE ADMISSION
        // =================================================

        if (
            admissionStatus !==
                "discharged" &&
            admissionStatus !==
                "cancelled"
        ) {

            const activeAdmission =
                await pool
                    .request()

                    .input(
                        "AdmissionID",
                        sql.Int,
                        admissionID
                    )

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
                        SELECT TOP 1
                            AdmissionID,
                            AdmissionTime,
                            Status

                        FROM dbo.Admissions

                        WHERE
                            AdmissionID <>
                                @AdmissionID

                        AND PatientID =
                                @PatientID

                        AND HospitalID =
                                @HospitalID

                        AND LOWER(
                            LTRIM(
                                RTRIM(Status)
                            )
                        )
                        NOT IN (
                            'discharged',
                            'cancelled'
                        )
                    `);


            if (
                activeAdmission
                    .recordset
                    .length > 0
            ) {

                return res
                    .status(409)
                    .json({

                        success: false,

                        message:
                            "Patient already has another active admission",

                        existingAdmission:
                            activeAdmission
                                .recordset[0]
                    });
            }
        }


        // =================================================
        // UPDATE
        // =================================================

        const result =
            await pool
                .request()

                .input(
                    "AdmissionID",
                    sql.Int,
                    admissionID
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
                    "DepartmentID",
                    sql.Int,
                    departmentID
                )

                .input(
                    "DoctorID",
                    sql.Int,
                    doctorID
                )

                .input(
                    "AdmissionTime",
                    sql.DateTime2,
                    admissionDate
                )

                .input(
                    "DischargeTime",
                    sql.DateTime2,
                    dischargeDate
                )

                .input(
                    "AdmissionType",
                    sql.VarChar(30),
                    AdmissionType?.trim() ||
                        null
                )

                .input(
                    "Severity",
                    sql.VarChar(30),
                    Severity?.trim() ||
                        null
                )

                .input(
                    "Diagnosis",
                    sql.VarChar(500),
                    Diagnosis?.trim() ||
                        null
                )

                .input(
                    "Status",
                    sql.VarChar(30),
                    String(Status).trim()
                )

                .query(`
                    UPDATE
                        dbo.Admissions

                    SET
                        PatientID =
                            @PatientID,

                        DepartmentID =
                            @DepartmentID,

                        DoctorID =
                            @DoctorID,

                        AdmissionTime =
                            @AdmissionTime,

                        DischargeTime =
                            @DischargeTime,

                        AdmissionType =
                            @AdmissionType,

                        Severity =
                            @Severity,

                        Diagnosis =
                            @Diagnosis,

                        Status =
                            @Status

                    OUTPUT
                        INSERTED.*

                    WHERE
                        AdmissionID =
                            @AdmissionID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res
                .status(404)
                .json({
                    success: false,
                    message:
                        "Admission not found"
                });
        }


        res.json({

            success: true,

            message:
                "Admission updated successfully",

            admission:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Error updating admission:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to update admission",
            error:
                error.message
        });
    }
});


// =====================================================
// DELETE ADMISSION
// DELETE /api/admissions/:id
// =====================================================

router.delete("/:id", async (req, res) => {

    try {

        const admissionID =
            parseInt(
                req.params.id
            );

        const hospitalId =
            req.user.hospitalId;


        if (
            isNaN(
                admissionID
            )
        ) {

            return res
                .status(400)
                .json({
                    success: false,
                    message:
                        "Invalid admission ID"
                });
        }


        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "AdmissionID",
                    sql.Int,
                    admissionID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    DELETE FROM
                        dbo.Admissions

                    OUTPUT
                        DELETED.*

                    WHERE
                        AdmissionID =
                            @AdmissionID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length ===
            0
        ) {

            return res
                .status(404)
                .json({
                    success: false,
                    message:
                        "Admission not found"
                });
        }


        res.json({

            success: true,

            message:
                "Admission deleted successfully",

            admission:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Error deleting admission:",
            error
        );


        // Bills can reference AdmissionID.
        if (error.number === 547) {

            return res
                .status(409)
                .json({
                    success: false,
                    message:
                        "Admission cannot be deleted because related records exist"
                });
        }


        res.status(500).json({
            success: false,
            message:
                "Unable to delete admission",
            error:
                error.message
        });
    }
});


module.exports = router;