const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// ======================================================
// COMMON SELECT
// ======================================================

const appointmentSelect = `
    SELECT
        a.AppointmentID,
        a.PatientID,

        CONCAT(
            p.FirstName,
            ' ',
            p.LastName
        ) AS PatientName,

        a.DoctorID,

        CONCAT(
            d.FirstName,
            ' ',
            d.LastName
        ) AS DoctorName,

        a.DepartmentID,
        dep.DepartmentName,

        a.AppointmentTime,

        ISNULL(
            a.DurationMinutes,
            30
        ) AS DurationMinutes,

        DATEADD(
            MINUTE,
            ISNULL(a.DurationMinutes, 30),
            a.AppointmentTime
        ) AS AppointmentEndTime,

        a.Status,
        a.Reason,
        a.CreatedAt

    FROM dbo.Appointments a

    INNER JOIN dbo.Patients p
        ON p.PatientID = a.PatientID
       AND p.HospitalID = @HospitalID

    INNER JOIN dbo.Doctors d
        ON d.DoctorID = a.DoctorID
       AND d.HospitalID = @HospitalID

    LEFT JOIN dbo.Departments dep
        ON dep.DepartmentID = a.DepartmentID
       AND dep.HospitalID = @HospitalID
`;


// ======================================================
// GET ALL
// GET /api/appointments
// ======================================================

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
                    ${appointmentSelect}

                    WHERE
                        a.HospitalID =
                            @HospitalID

                    ORDER BY
                        a.AppointmentTime DESC
                `);


        res.json({
            success: true,
            count:
                result.recordset.length,
            appointments:
                result.recordset
        });

    } catch (error) {

        console.error(
            "Error fetching appointments:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to fetch appointments",
            error:
                error.message
        });
    }
});


// ======================================================
// GET ONE
// GET /api/appointments/:id
// ======================================================

router.get("/:id", async (req, res) => {

    try {

        const appointmentID =
            parseInt(req.params.id);

        const hospitalId =
            req.user.hospitalId;


        if (isNaN(appointmentID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid appointment ID"
            });
        }


        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "AppointmentID",
                    sql.Int,
                    appointmentID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    ${appointmentSelect}

                    WHERE
                        a.AppointmentID =
                            @AppointmentID

                    AND a.HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Appointment not found"
            });
        }


        res.json({
            success: true,
            appointment:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error fetching appointment:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to fetch appointment",
            error:
                error.message
        });
    }
});


// ======================================================
// CREATE
// POST /api/appointments
// ======================================================

router.post("/", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;


        const {
            PatientID,
            DoctorID,
            DepartmentID,
            AppointmentTime,
            DurationMinutes,
            Status,
            Reason
        } = req.body;


        // =================================================
        // REQUIRED FIELDS
        // =================================================

        if (
            PatientID === undefined ||
            PatientID === null ||
            PatientID === "" ||
            DoctorID === undefined ||
            DoctorID === null ||
            DoctorID === "" ||
            !AppointmentTime
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Patient, doctor and appointment time are required"
            });
        }


        // =================================================
        // IDS
        // =================================================

        const patientID =
            parseInt(PatientID);

        const doctorID =
            parseInt(DoctorID);


        if (isNaN(patientID)) {

            return res.status(400).json({
                success: false,
                message:
                    "PatientID must be a valid integer"
            });
        }


        if (isNaN(doctorID)) {

            return res.status(400).json({
                success: false,
                message:
                    "DoctorID must be a valid integer"
            });
        }


        let departmentID = null;


        if (
            DepartmentID !== undefined &&
            DepartmentID !== null &&
            DepartmentID !== ""
        ) {

            departmentID =
                parseInt(DepartmentID);


            if (isNaN(departmentID)) {

                return res.status(400).json({
                    success: false,
                    message:
                        "DepartmentID must be a valid integer"
                });
            }
        }


        // =================================================
        // DURATION
        // =================================================

        const duration =
            Number(DurationMinutes) || 30;


        if (
            !Number.isInteger(duration) ||
            duration < 5 ||
            duration > 480
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Duration must be between 5 and 480 minutes"
            });
        }


        // =================================================
        // APPOINTMENT DATE
        // =================================================

        const appointmentDate =
            new Date(AppointmentTime);


        if (
            isNaN(
                appointmentDate.getTime()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid appointment time"
            });
        }


        const pool =
            await poolPromise;


        // =================================================
        // PATIENT CHECK
        // Must belong to same hospital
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

            return res.status(404).json({
                success: false,
                message:
                    "Patient not found for this hospital"
            });
        }


        // =================================================
        // DEPARTMENT CHECK
        // =================================================

        if (departmentID !== null) {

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
                department.recordset.length === 0
            ) {

                return res.status(404).json({
                    success: false,
                    message:
                        "Department not found for this hospital"
                });
            }
        }


        // =================================================
        // DOCTOR CHECK
        // =================================================

        const doctor =
            await pool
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

                    WHERE
                        DoctorID =
                            @DoctorID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            doctor.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Doctor not found for this hospital"
            });
        }


        const doctorRow =
            doctor.recordset[0];


        // Only Inactive is blocked.
        if (
            doctorRow.Status
                ?.trim()
                .toLowerCase() ===
            "inactive"
        ) {

            return res.status(409).json({
                success: false,
                message:
                    "Doctor is currently on leave or break"
            });
        }


        // If a department was selected and the
        // doctor has a department, they must match.
        if (
            departmentID !== null &&
            doctorRow.DepartmentID !== null &&
            Number(doctorRow.DepartmentID) !==
                Number(departmentID)
        ) {

            return res.status(409).json({
                success: false,
                message:
                    "Selected doctor does not belong to the selected department"
            });
        }


        // =================================================
        // OVERLAP CHECK
        // Hospital scoped
        // =================================================

        const conflict =
            await pool
                .request()

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .input(
                    "DoctorID",
                    sql.Int,
                    doctorID
                )

                .input(
                    "AppointmentTime",
                    sql.DateTime2,
                    appointmentDate
                )

                .input(
                    "DurationMinutes",
                    sql.Int,
                    duration
                )

                .query(`
                    SELECT TOP 1
                        AppointmentID,
                        AppointmentTime,
                        DurationMinutes,
                        Status

                    FROM dbo.Appointments

                    WHERE
                        HospitalID =
                            @HospitalID

                    AND DoctorID =
                            @DoctorID

                    AND LOWER(
                        LTRIM(
                            RTRIM(Status)
                        )
                    )
                    NOT IN (
                        'cancelled',
                        'completed',
                        'no show'
                    )

                    AND AppointmentTime <
                        DATEADD(
                            MINUTE,
                            @DurationMinutes,
                            @AppointmentTime
                        )

                    AND DATEADD(
                        MINUTE,
                        ISNULL(
                            DurationMinutes,
                            30
                        ),
                        AppointmentTime
                    ) > @AppointmentTime
                `);


        if (
            conflict.recordset.length > 0
        ) {

            return res.status(409).json({
                success: false,
                message:
                    "Doctor already has an appointment during this time",
                conflict:
                    conflict.recordset[0]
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
                    "DoctorID",
                    sql.Int,
                    doctorID
                )

                .input(
                    "DepartmentID",
                    sql.Int,
                    departmentID
                )

                .input(
                    "AppointmentTime",
                    sql.DateTime2,
                    appointmentDate
                )

                .input(
                    "DurationMinutes",
                    sql.Int,
                    duration
                )

                .input(
                    "Status",
                    sql.VarChar(30),
                    Status
                        ? String(Status).trim()
                        : "Scheduled"
                )

                .input(
                    "Reason",
                    sql.VarChar(500),
                    Reason?.trim() || null
                )

                .query(`
                    INSERT INTO dbo.Appointments
                    (
                        HospitalID,
                        PatientID,
                        DoctorID,
                        DepartmentID,
                        AppointmentTime,
                        DurationMinutes,
                        Status,
                        Reason
                    )

                    OUTPUT INSERTED.*

                    VALUES
                    (
                        @HospitalID,
                        @PatientID,
                        @DoctorID,
                        @DepartmentID,
                        @AppointmentTime,
                        @DurationMinutes,
                        @Status,
                        @Reason
                    )
                `);


        res.status(201).json({
            success: true,
            message:
                "Appointment created successfully",
            appointment:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error creating appointment:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to create appointment",
            error:
                error.message
        });
    }
});


// ======================================================
// UPDATE
// PUT /api/appointments/:id
// ======================================================

router.put("/:id", async (req, res) => {

    try {

        const appointmentID =
            parseInt(req.params.id);

        const hospitalId =
            req.user.hospitalId;


        if (isNaN(appointmentID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid appointment ID"
            });
        }


        const {
            PatientID,
            DoctorID,
            DepartmentID,
            AppointmentTime,
            DurationMinutes,
            Status,
            Reason
        } = req.body;


        if (
            PatientID === undefined ||
            PatientID === null ||
            PatientID === "" ||
            DoctorID === undefined ||
            DoctorID === null ||
            DoctorID === "" ||
            !AppointmentTime
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Patient, doctor and appointment time are required"
            });
        }


        const patientID =
            parseInt(PatientID);

        const doctorID =
            parseInt(DoctorID);


        if (isNaN(patientID)) {

            return res.status(400).json({
                success: false,
                message:
                    "PatientID must be a valid integer"
            });
        }


        if (isNaN(doctorID)) {

            return res.status(400).json({
                success: false,
                message:
                    "DoctorID must be a valid integer"
            });
        }


        let departmentID = null;


        if (
            DepartmentID !== undefined &&
            DepartmentID !== null &&
            DepartmentID !== ""
        ) {

            departmentID =
                parseInt(DepartmentID);


            if (isNaN(departmentID)) {

                return res.status(400).json({
                    success: false,
                    message:
                        "DepartmentID must be a valid integer"
                });
            }
        }


        const duration =
            Number(DurationMinutes) || 30;


        if (
            !Number.isInteger(duration) ||
            duration < 5 ||
            duration > 480
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Duration must be between 5 and 480 minutes"
            });
        }


        const appointmentDate =
            new Date(AppointmentTime);


        if (
            isNaN(
                appointmentDate.getTime()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid appointment time"
            });
        }


        const pool =
            await poolPromise;


        // =================================================
        // APPOINTMENT OWNERSHIP
        // =================================================

        const existingAppointment =
            await pool
                .request()

                .input(
                    "AppointmentID",
                    sql.Int,
                    appointmentID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT
                        AppointmentID

                    FROM dbo.Appointments

                    WHERE
                        AppointmentID =
                            @AppointmentID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            existingAppointment
                .recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Appointment not found"
            });
        }


        // =================================================
        // PATIENT OWNERSHIP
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
                    "Patient not found for this hospital"
            });
        }


        // =================================================
        // DEPARTMENT OWNERSHIP
        // =================================================

        if (departmentID !== null) {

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
                        SELECT DepartmentID

                        FROM dbo.Departments

                        WHERE
                            DepartmentID =
                                @DepartmentID

                        AND HospitalID =
                                @HospitalID
                    `);


            if (
                department.recordset.length === 0
            ) {

                return res.status(404).json({
                    success: false,
                    message:
                        "Department not found for this hospital"
                });
            }
        }


        // =================================================
        // DOCTOR OWNERSHIP
        // =================================================

        const doctor =
            await pool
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
                        Status,
                        DepartmentID

                    FROM dbo.Doctors

                    WHERE
                        DoctorID =
                            @DoctorID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            doctor.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Doctor not found for this hospital"
            });
        }


        const doctorRow =
            doctor.recordset[0];


        if (
            doctorRow.Status
                ?.trim()
                .toLowerCase() ===
            "inactive"
        ) {

            return res.status(409).json({
                success: false,
                message:
                    "Doctor is currently on leave or break"
            });
        }


        if (
            departmentID !== null &&
            doctorRow.DepartmentID !== null &&
            Number(doctorRow.DepartmentID) !==
                Number(departmentID)
        ) {

            return res.status(409).json({
                success: false,
                message:
                    "Selected doctor does not belong to the selected department"
            });
        }


        // =================================================
        // OVERLAP CHECK
        // =================================================

        const conflict =
            await pool
                .request()

                .input(
                    "AppointmentID",
                    sql.Int,
                    appointmentID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .input(
                    "DoctorID",
                    sql.Int,
                    doctorID
                )

                .input(
                    "AppointmentTime",
                    sql.DateTime2,
                    appointmentDate
                )

                .input(
                    "DurationMinutes",
                    sql.Int,
                    duration
                )

                .query(`
                    SELECT TOP 1
                        AppointmentID,
                        AppointmentTime,
                        DurationMinutes

                    FROM dbo.Appointments

                    WHERE
                        HospitalID =
                            @HospitalID

                    AND DoctorID =
                            @DoctorID

                    AND AppointmentID <>
                            @AppointmentID

                    AND LOWER(
                        LTRIM(
                            RTRIM(Status)
                        )
                    )
                    NOT IN (
                        'cancelled',
                        'completed',
                        'no show'
                    )

                    AND AppointmentTime <
                        DATEADD(
                            MINUTE,
                            @DurationMinutes,
                            @AppointmentTime
                        )

                    AND DATEADD(
                        MINUTE,
                        ISNULL(
                            DurationMinutes,
                            30
                        ),
                        AppointmentTime
                    ) > @AppointmentTime
                `);


        if (
            conflict.recordset.length > 0
        ) {

            return res.status(409).json({
                success: false,
                message:
                    "Doctor already has an appointment during this time",
                conflict:
                    conflict.recordset[0]
            });
        }


        // =================================================
        // UPDATE
        // =================================================

        const result =
            await pool
                .request()

                .input(
                    "AppointmentID",
                    sql.Int,
                    appointmentID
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
                    "DepartmentID",
                    sql.Int,
                    departmentID
                )

                .input(
                    "AppointmentTime",
                    sql.DateTime2,
                    appointmentDate
                )

                .input(
                    "DurationMinutes",
                    sql.Int,
                    duration
                )

                .input(
                    "Status",
                    sql.VarChar(30),
                    Status
                        ? String(Status).trim()
                        : "Scheduled"
                )

                .input(
                    "Reason",
                    sql.VarChar(500),
                    Reason?.trim() || null
                )

                .query(`
                    UPDATE dbo.Appointments

                    SET
                        PatientID =
                            @PatientID,

                        DoctorID =
                            @DoctorID,

                        DepartmentID =
                            @DepartmentID,

                        AppointmentTime =
                            @AppointmentTime,

                        DurationMinutes =
                            @DurationMinutes,

                        Status =
                            @Status,

                        Reason =
                            @Reason

                    OUTPUT INSERTED.*

                    WHERE
                        AppointmentID =
                            @AppointmentID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Appointment not found"
            });
        }


        res.json({
            success: true,
            message:
                "Appointment updated successfully",
            appointment:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error updating appointment:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to update appointment",
            error:
                error.message
        });
    }
});


// ======================================================
// DELETE
// DELETE /api/appointments/:id
// ======================================================

router.delete("/:id", async (req, res) => {

    try {

        const appointmentID =
            parseInt(req.params.id);

        const hospitalId =
            req.user.hospitalId;


        if (isNaN(appointmentID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid appointment ID"
            });
        }


        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "AppointmentID",
                    sql.Int,
                    appointmentID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    DELETE FROM
                        dbo.Appointments

                    OUTPUT DELETED.*

                    WHERE
                        AppointmentID =
                            @AppointmentID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Appointment not found"
            });
        }


        res.json({
            success: true,
            message:
                "Appointment deleted successfully",
            appointment:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error deleting appointment:",
            error
        );


        if (error.number === 547) {

            return res.status(409).json({
                success: false,
                message:
                    "Appointment cannot be deleted because related records exist"
            });
        }


        res.status(500).json({
            success: false,
            message:
                "Unable to delete appointment",
            error:
                error.message
        });
    }
});


module.exports = router;