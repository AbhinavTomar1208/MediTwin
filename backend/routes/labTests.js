const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// =====================================================
// COMMON SELECT
// =====================================================

const labSelect = `
    SELECT
        l.LabTestID,

        l.PatientID,
        CONCAT(
            p.FirstName,
            ' ',
            p.LastName
        ) AS PatientName,

        l.DoctorID,

        CASE
            WHEN d.DoctorID IS NULL
            THEN NULL
            ELSE CONCAT(
                d.FirstName,
                ' ',
                d.LastName
            )
        END AS DoctorName,

        l.TestName,
        l.TestDate,
        l.Result,
        l.Status,
        l.Notes,
        l.CreatedAt,
        l.UpdatedAt

    FROM dbo.LabTests l

    INNER JOIN dbo.Patients p
        ON p.PatientID = l.PatientID
       AND p.HospitalID = @HospitalID

    LEFT JOIN dbo.Doctors d
        ON d.DoctorID = l.DoctorID
       AND d.HospitalID = @HospitalID
`;


// =====================================================
// HELPERS
// =====================================================

const validStatuses = [
    "pending",
    "in progress",
    "completed",
    "cancelled"
];


function normalizeStatus(status) {
    return String(status || "")
        .trim()
        .toLowerCase();
}


async function validatePatient(
    pool,
    patientID,
    hospitalId
) {

    const result = await pool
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
                PatientID = @PatientID

            AND HospitalID = @HospitalID
        `);


    return result.recordset.length > 0;
}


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
                Status

            FROM dbo.Doctors

            WHERE
                DoctorID = @DoctorID

            AND HospitalID = @HospitalID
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
                "Inactive doctor cannot be assigned"
        };
    }


    /*
     * Keep the same doctor semantics used by the
     * rest of MediTwin.
     */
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
// GET ALL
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
                    ${labSelect}

                    WHERE
                        l.HospitalID =
                            @HospitalID

                    ORDER BY
                        l.TestDate DESC
                `);


        res.json({
            success: true,
            count:
                result.recordset.length,
            labTests:
                result.recordset
        });


    } catch (error) {

        console.error(
            "Error fetching lab tests:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch lab tests",
            error:
                error.message
        });
    }
});


// =====================================================
// GET BY ID
// Added because individual tenant-safe lookup is useful.
// =====================================================

router.get("/:id", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const labTestID =
            Number(req.params.id);


        if (
            !Number.isInteger(labTestID) ||
            labTestID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid LabTestID"
            });
        }


        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "LabTestID",
                    sql.Int,
                    labTestID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    ${labSelect}

                    WHERE
                        l.LabTestID =
                            @LabTestID

                    AND l.HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Lab test not found"
            });
        }


        res.json({
            success: true,
            labTest:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Error fetching lab test:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch lab test",
            error:
                error.message
        });
    }
});


// =====================================================
// CREATE
// =====================================================

router.post("/", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;


        const {
            PatientID,
            DoctorID,
            TestName,
            TestDate,
            Result,
            Status,
            Notes
        } = req.body;


        // =============================================
        // PATIENT
        // =============================================

        if (
            PatientID === undefined ||
            PatientID === null ||
            PatientID === ""
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Patient is required"
            });
        }


        const patientID =
            Number(PatientID);


        if (
            !Number.isInteger(patientID) ||
            patientID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "PatientID must be a valid integer"
            });
        }


        // =============================================
        // DOCTOR
        // =============================================

        let doctorID = null;


        if (
            DoctorID !== undefined &&
            DoctorID !== null &&
            DoctorID !== ""
        ) {

            doctorID =
                Number(DoctorID);


            if (
                !Number.isInteger(doctorID) ||
                doctorID <= 0
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "DoctorID must be a valid integer"
                });
            }
        }


        // =============================================
        // TEST NAME
        // =============================================

        if (!TestName?.trim()) {

            return res.status(400).json({
                success: false,
                message:
                    "Test name is required"
            });
        }


        // =============================================
        // TEST DATE
        // =============================================

        if (!TestDate) {

            return res.status(400).json({
                success: false,
                message:
                    "Test date is required"
            });
        }


        const testDate =
            new Date(TestDate);


        if (
            isNaN(
                testDate.getTime()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid test date"
            });
        }


        // =============================================
        // STATUS
        // =============================================

        const normalizedStatus =
            normalizeStatus(Status);


        if (
            !validStatuses.includes(
                normalizedStatus
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid lab-test status"
            });
        }


        const pool =
            await poolPromise;


        // =============================================
        // PATIENT MUST BELONG TO SAME HOSPITAL
        // =============================================

        const patientExists =
            await validatePatient(
                pool,
                patientID,
                hospitalId
            );


        if (!patientExists) {

            return res.status(404).json({
                success: false,
                message:
                    "Patient not found"
            });
        }


        // =============================================
        // DOCTOR MUST BELONG TO SAME HOSPITAL
        // =============================================

        const doctorValidation =
            await validateDoctor(
                pool,
                doctorID,
                hospitalId
            );


        if (!doctorValidation.valid) {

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


        // =============================================
        // INSERT
        // HospitalID only comes from JWT.
        // =============================================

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
                    "DoctorID",
                    sql.Int,
                    doctorID
                )

                .input(
                    "TestName",
                    sql.VarChar(150),
                    TestName.trim()
                )

                .input(
                    "TestDate",
                    sql.DateTime2,
                    testDate
                )

                .input(
                    "Result",
                    sql.VarChar(1000),
                    Result?.trim() ||
                        null
                )

                .input(
                    "Status",
                    sql.VarChar(30),
                    Status.trim()
                )

                .input(
                    "Notes",
                    sql.VarChar(500),
                    Notes?.trim() ||
                        null
                )

                .query(`
                    INSERT INTO dbo.LabTests
                    (
                        HospitalID,
                        PatientID,
                        DoctorID,
                        TestName,
                        TestDate,
                        Result,
                        Status,
                        Notes
                    )

                    OUTPUT INSERTED.*

                    VALUES
                    (
                        @HospitalID,
                        @PatientID,
                        @DoctorID,
                        @TestName,
                        @TestDate,
                        @Result,
                        @Status,
                        @Notes
                    )
                `);


        res.status(201).json({
            success: true,
            message:
                "Lab test created successfully",
            labTest:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Error creating lab test:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to create lab test",
            error:
                error.message
        });
    }
});


// =====================================================
// UPDATE
// =====================================================

router.put("/:id", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const labTestID =
            Number(req.params.id);


        if (
            !Number.isInteger(labTestID) ||
            labTestID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid LabTestID"
            });
        }


        const {
            PatientID,
            DoctorID,
            TestName,
            TestDate,
            Result,
            Status,
            Notes
        } = req.body;


        // =============================================
        // PATIENT
        // =============================================

        if (
            PatientID === undefined ||
            PatientID === null ||
            PatientID === ""
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Patient is required"
            });
        }


        const patientID =
            Number(PatientID);


        if (
            !Number.isInteger(patientID) ||
            patientID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "PatientID must be a valid integer"
            });
        }


        // =============================================
        // DOCTOR
        // =============================================

        let doctorID = null;


        if (
            DoctorID !== undefined &&
            DoctorID !== null &&
            DoctorID !== ""
        ) {

            doctorID =
                Number(DoctorID);


            if (
                !Number.isInteger(doctorID) ||
                doctorID <= 0
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "DoctorID must be a valid integer"
                });
            }
        }


        // =============================================
        // TEST NAME
        // =============================================

        if (!TestName?.trim()) {

            return res.status(400).json({
                success: false,
                message:
                    "Test name is required"
            });
        }


        // =============================================
        // TEST DATE
        // =============================================

        if (!TestDate) {

            return res.status(400).json({
                success: false,
                message:
                    "Test date is required"
            });
        }


        const testDate =
            new Date(TestDate);


        if (
            isNaN(
                testDate.getTime()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid test date"
            });
        }


        // =============================================
        // STATUS
        // =============================================

        const normalizedStatus =
            normalizeStatus(Status);


        if (
            !validStatuses.includes(
                normalizedStatus
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid lab-test status"
            });
        }


        const pool =
            await poolPromise;


        // =============================================
        // LAB TEST MUST BELONG TO CURRENT HOSPITAL
        // =============================================

        const existing =
            await pool
                .request()

                .input(
                    "LabTestID",
                    sql.Int,
                    labTestID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT LabTestID

                    FROM dbo.LabTests

                    WHERE
                        LabTestID =
                            @LabTestID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            existing.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Lab test not found"
            });
        }


        // =============================================
        // PATIENT OWNERSHIP
        // =============================================

        const patientExists =
            await validatePatient(
                pool,
                patientID,
                hospitalId
            );


        if (!patientExists) {

            return res.status(404).json({
                success: false,
                message:
                    "Patient not found"
            });
        }


        // =============================================
        // DOCTOR OWNERSHIP
        // =============================================

        const doctorValidation =
            await validateDoctor(
                pool,
                doctorID,
                hospitalId
            );


        if (!doctorValidation.valid) {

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


        // =============================================
        // UPDATE
        // =============================================

        const update =
            await pool
                .request()

                .input(
                    "LabTestID",
                    sql.Int,
                    labTestID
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
                    "DoctorID",
                    sql.Int,
                    doctorID
                )

                .input(
                    "TestName",
                    sql.VarChar(150),
                    TestName.trim()
                )

                .input(
                    "TestDate",
                    sql.DateTime2,
                    testDate
                )

                .input(
                    "Result",
                    sql.VarChar(1000),
                    Result?.trim() ||
                        null
                )

                .input(
                    "Status",
                    sql.VarChar(30),
                    Status.trim()
                )

                .input(
                    "Notes",
                    sql.VarChar(500),
                    Notes?.trim() ||
                        null
                )

                .query(`
                    UPDATE dbo.LabTests

                    SET
                        PatientID =
                            @PatientID,

                        DoctorID =
                            @DoctorID,

                        TestName =
                            @TestName,

                        TestDate =
                            @TestDate,

                        Result =
                            @Result,

                        Status =
                            @Status,

                        Notes =
                            @Notes,

                        UpdatedAt =
                            GETDATE()

                    OUTPUT INSERTED.*

                    WHERE
                        LabTestID =
                            @LabTestID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            update.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Lab test not found"
            });
        }


        res.json({
            success: true,
            message:
                "Lab test updated successfully",
            labTest:
                update.recordset[0]
        });


    } catch (error) {

        console.error(
            "Error updating lab test:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to update lab test",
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

        const labTestID =
            Number(req.params.id);


        if (
            !Number.isInteger(labTestID) ||
            labTestID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid LabTestID"
            });
        }


        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "LabTestID",
                    sql.Int,
                    labTestID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    DELETE FROM dbo.LabTests

                    OUTPUT DELETED.*

                    WHERE
                        LabTestID =
                            @LabTestID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Lab test not found"
            });
        }


        res.json({
            success: true,
            message:
                "Lab test deleted successfully",
            labTest:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Error deleting lab test:",
            error
        );


        if (error.number === 547) {

            return res.status(409).json({
                success: false,
                message:
                    "Lab test cannot be deleted because related records reference it."
            });
        }


        res.status(500).json({
            success: false,
            message:
                "Unable to delete lab test",
            error:
                error.message
        });
    }
});


module.exports = router;