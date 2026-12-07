const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// ======================================================
// SYNCHRONIZE DOCTOR STATUS
// ======================================================
//
// Inactive  = NEVER changed automatically.
// Active    = appointment is running right now.
// Available = no appointment currently running.
//
// IMPORTANT:
// Only doctors belonging to the authenticated hospital
// are synchronized.
// ======================================================

async function syncDoctorStatuses(pool, hospitalId) {

    // --------------------------------------------------
    // Active -> Available
    // when no appointment is currently running
    // --------------------------------------------------

    await pool
        .request()
        .input("HospitalID", sql.Int, hospitalId)
        .query(`
            UPDATE d

            SET d.Status = 'Available'

            FROM dbo.Doctors d

            WHERE d.HospitalID = @HospitalID

              AND LOWER(LTRIM(RTRIM(d.Status))) = 'active'

              AND NOT EXISTS
              (
                  SELECT 1

                  FROM dbo.Appointments a

                  WHERE a.DoctorID = d.DoctorID

                    AND a.HospitalID = @HospitalID

                    AND LOWER(LTRIM(RTRIM(a.Status)))
                        IN ('scheduled', 'in progress')

                    AND GETDATE() >= a.AppointmentTime

                    AND GETDATE() <
                        DATEADD(
                            MINUTE,
                            ISNULL(a.DurationMinutes, 30),
                            a.AppointmentTime
                        )
              )
        `);


    // --------------------------------------------------
    // Available -> Active
    // when appointment is currently running
    // --------------------------------------------------

    await pool
        .request()
        .input("HospitalID", sql.Int, hospitalId)
        .query(`
            UPDATE d

            SET d.Status = 'Active'

            FROM dbo.Doctors d

            WHERE d.HospitalID = @HospitalID

              AND LOWER(LTRIM(RTRIM(d.Status))) = 'available'

              AND EXISTS
              (
                  SELECT 1

                  FROM dbo.Appointments a

                  WHERE a.DoctorID = d.DoctorID

                    AND a.HospitalID = @HospitalID

                    AND LOWER(LTRIM(RTRIM(a.Status)))
                        IN ('scheduled', 'in progress')

                    AND GETDATE() >= a.AppointmentTime

                    AND GETDATE() <
                        DATEADD(
                            MINUTE,
                            ISNULL(a.DurationMinutes, 30),
                            a.AppointmentTime
                        )
              )
        `);
}


// ======================================================
// VALIDATE DEPARTMENT
// ======================================================
//
// Makes sure the DepartmentID belongs to the same
// hospital as the authenticated user.
//
// NULL DepartmentID is allowed.
// ======================================================

async function validateDepartment(pool, departmentID, hospitalId) {

    if (
        departmentID === null ||
        departmentID === undefined ||
        departmentID === ""
    ) {
        return true;
    }

    const parsedDepartmentID = parseInt(departmentID);

    if (isNaN(parsedDepartmentID)) {
        return false;
    }

    const result = await pool
        .request()
        .input(
            "DepartmentID",
            sql.Int,
            parsedDepartmentID
        )
        .input(
            "HospitalID",
            sql.Int,
            hospitalId
        )
        .query(`
            SELECT DepartmentID

            FROM dbo.Departments

            WHERE DepartmentID = @DepartmentID
              AND HospitalID = @HospitalID
        `);

    return result.recordset.length > 0;
}


// ======================================================
// GET ALL DOCTORS
// GET /api/doctors
// ======================================================

router.get("/", async (req, res) => {

    try {

        // HospitalID comes ONLY from verified JWT.
        const hospitalId = req.user.hospitalId;

        const pool = await poolPromise;


        // Update status only for this hospital.
        await syncDoctorStatuses(
            pool,
            hospitalId
        );


        const result = await pool
            .request()
            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )
            .query(`
                SELECT
                    d.DoctorID,
                    d.FirstName,
                    d.LastName,
                    d.Specialization,
                    d.DepartmentID,
                    dep.DepartmentName,
                    d.Phone,
                    d.Email,
                    d.Status,
                    d.CreatedAt

                FROM dbo.Doctors d

                LEFT JOIN dbo.Departments dep
                    ON dep.DepartmentID = d.DepartmentID
                   AND dep.HospitalID = @HospitalID

                WHERE d.HospitalID = @HospitalID

                ORDER BY d.DoctorID DESC
            `);


        res.json({
            success: true,
            count: result.recordset.length,
            doctors: result.recordset
        });

    } catch (error) {

        console.error(
            "Error fetching doctors:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Unable to fetch doctors",
            error: error.message
        });
    }
});


// ======================================================
// GET DOCTOR BY ID
// GET /api/doctors/:id
// ======================================================

router.get("/:id", async (req, res) => {

    try {

        const doctorID = parseInt(
            req.params.id
        );

        const hospitalId =
            req.user.hospitalId;


        if (isNaN(doctorID)) {

            return res.status(400).json({
                success: false,
                message: "Invalid doctor ID"
            });
        }


        const pool = await poolPromise;


        await syncDoctorStatuses(
            pool,
            hospitalId
        );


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
                    d.DoctorID,
                    d.FirstName,
                    d.LastName,
                    d.Specialization,
                    d.DepartmentID,
                    dep.DepartmentName,
                    d.Phone,
                    d.Email,
                    d.Status,
                    d.CreatedAt

                FROM dbo.Doctors d

                LEFT JOIN dbo.Departments dep
                    ON dep.DepartmentID = d.DepartmentID
                   AND dep.HospitalID = @HospitalID

                WHERE d.DoctorID = @DoctorID
                  AND d.HospitalID = @HospitalID
            `);


        if (result.recordset.length === 0) {

            return res.status(404).json({
                success: false,
                message: "Doctor not found"
            });
        }


        res.json({
            success: true,
            doctor: result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error fetching doctor:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Unable to fetch doctor",
            error: error.message
        });
    }
});


// ======================================================
// CREATE DOCTOR
// POST /api/doctors
// ======================================================

router.post("/", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;


        const {
            FirstName,
            LastName,
            Specialization,
            DepartmentID,
            Phone,
            Email,
            Status
        } = req.body;


        // --------------------------------------------------
        // Validate required fields
        // --------------------------------------------------

        if (
            !FirstName?.trim() ||
            !LastName?.trim()
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "First name and last name are required"
            });
        }


        // --------------------------------------------------
        // Validate status
        // --------------------------------------------------

        const doctorStatus =
            Status || "Available";


        const validStatuses = [
            "active",
            "available",
            "inactive"
        ];


        if (
            !validStatuses.includes(
                doctorStatus
                    .trim()
                    .toLowerCase()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Status must be Active, Available or Inactive"
            });
        }


        const pool = await poolPromise;


        // --------------------------------------------------
        // Validate DepartmentID
        // --------------------------------------------------

        const departmentValid =
            await validateDepartment(
                pool,
                DepartmentID,
                hospitalId
            );


        if (!departmentValid) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid department for this hospital"
            });
        }


        // --------------------------------------------------
        // Duplicate phone/email
        //
        // Duplicate checking is restricted to this hospital.
        // --------------------------------------------------

        if (
            Phone?.trim() ||
            Email?.trim()
        ) {

            const duplicate = await pool
                .request()

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .input(
                    "Phone",
                    sql.VarChar(20),
                    Phone?.trim() || null
                )

                .input(
                    "Email",
                    sql.VarChar(150),
                    Email?.trim() || null
                )

                .query(`
                    SELECT TOP 1
                        DoctorID,
                        FirstName,
                        LastName,
                        Phone,
                        Email

                    FROM dbo.Doctors

                    WHERE HospitalID = @HospitalID

                      AND
                      (
                          (
                              @Phone IS NOT NULL
                              AND Phone = @Phone
                          )

                          OR

                          (
                              @Email IS NOT NULL
                              AND Email = @Email
                          )
                      )
                `);


            if (
                duplicate.recordset.length > 0
            ) {

                return res.status(409).json({
                    success: false,
                    message:
                        "Another doctor already uses this phone number or email",
                    existingDoctor:
                        duplicate.recordset[0]
                });
            }
        }


        // --------------------------------------------------
        // Insert doctor
        // HospitalID comes ONLY from JWT.
        // --------------------------------------------------

        const result = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "FirstName",
                sql.VarChar(100),
                FirstName.trim()
            )

            .input(
                "LastName",
                sql.VarChar(100),
                LastName.trim()
            )

            .input(
                "Specialization",
                sql.VarChar(100),
                Specialization?.trim() || null
            )

            .input(
                "DepartmentID",
                sql.Int,
                DepartmentID
                    ? parseInt(DepartmentID)
                    : null
            )

            .input(
                "Phone",
                sql.VarChar(20),
                Phone?.trim() || null
            )

            .input(
                "Email",
                sql.VarChar(150),
                Email?.trim() || null
            )

            .input(
                "Status",
                sql.VarChar(20),
                doctorStatus
            )

            .query(`
                INSERT INTO dbo.Doctors
                (
                    HospitalID,
                    FirstName,
                    LastName,
                    Specialization,
                    DepartmentID,
                    Phone,
                    Email,
                    Status
                )

                OUTPUT INSERTED.*

                VALUES
                (
                    @HospitalID,
                    @FirstName,
                    @LastName,
                    @Specialization,
                    @DepartmentID,
                    @Phone,
                    @Email,
                    @Status
                )
            `);


        res.status(201).json({
            success: true,
            message:
                "Doctor created successfully",
            doctor:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error creating doctor:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to create doctor",
            error:
                error.message
        });
    }
});


// ======================================================
// UPDATE DOCTOR
// PUT /api/doctors/:id
// ======================================================

router.put("/:id", async (req, res) => {

    try {

        const doctorID =
            parseInt(req.params.id);

        const hospitalId =
            req.user.hospitalId;


        if (isNaN(doctorID)) {

            return res.status(400).json({
                success: false,
                message: "Invalid doctor ID"
            });
        }


        const {
            FirstName,
            LastName,
            Specialization,
            DepartmentID,
            Phone,
            Email,
            Status
        } = req.body;


        // --------------------------------------------------
        // Validate required fields
        // --------------------------------------------------

        if (
            !FirstName?.trim() ||
            !LastName?.trim()
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "First name and last name are required"
            });
        }


        // --------------------------------------------------
        // Validate status
        // --------------------------------------------------

        const validStatuses = [
            "active",
            "available",
            "inactive"
        ];


        if (
            !Status ||
            !validStatuses.includes(
                Status
                    .trim()
                    .toLowerCase()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Status must be Active, Available or Inactive"
            });
        }


        const pool = await poolPromise;


        // --------------------------------------------------
        // Verify doctor belongs to authenticated hospital
        // --------------------------------------------------

        const existing = await pool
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
                SELECT DoctorID

                FROM dbo.Doctors

                WHERE DoctorID = @DoctorID
                  AND HospitalID = @HospitalID
            `);


        if (
            existing.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message: "Doctor not found"
            });
        }


        // --------------------------------------------------
        // Validate DepartmentID belongs to same hospital
        // --------------------------------------------------

        const departmentValid =
            await validateDepartment(
                pool,
                DepartmentID,
                hospitalId
            );


        if (!departmentValid) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid department for this hospital"
            });
        }


        // --------------------------------------------------
        // Duplicate phone/email
        // --------------------------------------------------

        if (
            Phone?.trim() ||
            Email?.trim()
        ) {

            const duplicate = await pool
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

                .input(
                    "Phone",
                    sql.VarChar(20),
                    Phone?.trim() || null
                )

                .input(
                    "Email",
                    sql.VarChar(150),
                    Email?.trim() || null
                )

                .query(`
                    SELECT TOP 1
                        DoctorID,
                        FirstName,
                        LastName,
                        Phone,
                        Email

                    FROM dbo.Doctors

                    WHERE HospitalID = @HospitalID

                      AND DoctorID <> @DoctorID

                      AND
                      (
                          (
                              @Phone IS NOT NULL
                              AND Phone = @Phone
                          )

                          OR

                          (
                              @Email IS NOT NULL
                              AND Email = @Email
                          )
                      )
                `);


            if (
                duplicate.recordset.length > 0
            ) {

                return res.status(409).json({
                    success: false,
                    message:
                        "Another doctor already uses this phone number or email",
                    existingDoctor:
                        duplicate.recordset[0]
                });
            }
        }


        // --------------------------------------------------
        // Update doctor
        // --------------------------------------------------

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

            .input(
                "FirstName",
                sql.VarChar(100),
                FirstName.trim()
            )

            .input(
                "LastName",
                sql.VarChar(100),
                LastName.trim()
            )

            .input(
                "Specialization",
                sql.VarChar(100),
                Specialization?.trim() || null
            )

            .input(
                "DepartmentID",
                sql.Int,
                DepartmentID
                    ? parseInt(DepartmentID)
                    : null
            )

            .input(
                "Phone",
                sql.VarChar(20),
                Phone?.trim() || null
            )

            .input(
                "Email",
                sql.VarChar(150),
                Email?.trim() || null
            )

            .input(
                "Status",
                sql.VarChar(20),
                Status
            )

            .query(`
                UPDATE dbo.Doctors

                SET
                    FirstName = @FirstName,
                    LastName = @LastName,
                    Specialization = @Specialization,
                    DepartmentID = @DepartmentID,
                    Phone = @Phone,
                    Email = @Email,
                    Status = @Status

                OUTPUT INSERTED.*

                WHERE DoctorID = @DoctorID
                  AND HospitalID = @HospitalID
            `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message: "Doctor not found"
            });
        }


        res.json({
            success: true,
            message:
                "Doctor updated successfully",
            doctor:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error updating doctor:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to update doctor",
            error:
                error.message
        });
    }
});


// ======================================================
// DELETE DOCTOR
// DELETE /api/doctors/:id
// ======================================================

router.delete("/:id", async (req, res) => {

    try {

        const doctorID =
            parseInt(req.params.id);

        const hospitalId =
            req.user.hospitalId;


        if (isNaN(doctorID)) {

            return res.status(400).json({
                success: false,
                message: "Invalid doctor ID"
            });
        }


        const pool = await poolPromise;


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
                DELETE FROM dbo.Doctors

                OUTPUT DELETED.*

                WHERE DoctorID = @DoctorID
                  AND HospitalID = @HospitalID
            `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message: "Doctor not found"
            });
        }


        res.json({
            success: true,
            message:
                "Doctor deleted successfully",
            doctor:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error deleting doctor:",
            error
        );


        // Foreign-key protection
        if (error.number === 547) {

            return res.status(409).json({
                success: false,
                message:
                    "Doctor cannot be deleted because related records exist"
            });
        }


        res.status(500).json({
            success: false,
            message:
                "Unable to delete doctor",
            error:
                error.message
        });
    }
});


module.exports = router;