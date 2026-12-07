const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// =====================================================
// GET ALL DEPARTMENTS
// GET /api/departments
// =====================================================

router.get("/", async (req, res) => {
    try {

        // HospitalID comes only from verified JWT
        const hospitalId = req.user.hospitalId;

        const pool = await poolPromise;

        const result = await pool
            .request()
            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )
            .query(`
                SELECT
                    DepartmentID,
                    DepartmentName,
                    TotalBeds,
                    ICUBeds,
                    CreatedAt

                FROM dbo.Departments

                WHERE HospitalID = @HospitalID

                ORDER BY DepartmentID DESC
            `);


        res.json({
            success: true,
            count: result.recordset.length,
            departments: result.recordset
        });

    } catch (error) {

        console.error(
            "Error fetching departments:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Unable to fetch departments",
            error: error.message
        });
    }
});


// =====================================================
// GET DEPARTMENT BY ID
// GET /api/departments/:id
// =====================================================

router.get("/:id", async (req, res) => {
    try {

        const departmentID = parseInt(req.params.id);

        const hospitalId = req.user.hospitalId;


        if (isNaN(departmentID)) {

            return res.status(400).json({
                success: false,
                message: "Invalid department ID"
            });
        }


        const pool = await poolPromise;


        const result = await pool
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
                    DepartmentID,
                    DepartmentName,
                    TotalBeds,
                    ICUBeds,
                    CreatedAt

                FROM dbo.Departments

                WHERE DepartmentID = @DepartmentID
                  AND HospitalID = @HospitalID
            `);


        if (result.recordset.length === 0) {

            return res.status(404).json({
                success: false,
                message: "Department not found"
            });
        }


        res.json({
            success: true,
            department: result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error fetching department:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Unable to fetch department",
            error: error.message
        });
    }
});


// =====================================================
// ADD NEW DEPARTMENT
// POST /api/departments
// =====================================================

router.post("/", async (req, res) => {
    try {

        const hospitalId = req.user.hospitalId;


        const {
            DepartmentName,
            TotalBeds,
            ICUBeds
        } = req.body;


        // =================================================
        // VALIDATE DEPARTMENT NAME
        // =================================================

        if (
            !DepartmentName ||
            !DepartmentName.trim()
        ) {

            return res.status(400).json({
                success: false,
                message: "DepartmentName is required"
            });
        }


        const cleanDepartmentName =
            DepartmentName.trim();


        // =================================================
        // VALIDATE BED VALUES
        // =================================================

        if (
            TotalBeds === undefined ||
            TotalBeds === null ||
            ICUBeds === undefined ||
            ICUBeds === null
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "TotalBeds and ICUBeds are required"
            });
        }


        if (
            !Number.isInteger(Number(TotalBeds)) ||
            !Number.isInteger(Number(ICUBeds))
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "TotalBeds and ICUBeds must be integers"
            });
        }


        if (
            Number(TotalBeds) < 0 ||
            Number(ICUBeds) < 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Bed counts cannot be negative"
            });
        }


        if (
            Number(ICUBeds) >
            Number(TotalBeds)
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "ICUBeds cannot be greater than TotalBeds"
            });
        }


        const pool = await poolPromise;


        // =================================================
        // CHECK DUPLICATE DEPARTMENT
        //
        // Duplicate names are checked only inside
        // the authenticated hospital.
        // =================================================

        const duplicate = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "DepartmentName",
                sql.VarChar(100),
                cleanDepartmentName
            )

            .query(`
                SELECT TOP 1
                    DepartmentID,
                    DepartmentName,
                    TotalBeds,
                    ICUBeds

                FROM dbo.Departments

                WHERE HospitalID = @HospitalID
                  AND LOWER(LTRIM(RTRIM(DepartmentName)))
                      =
                      LOWER(LTRIM(RTRIM(@DepartmentName)))
            `);


        if (duplicate.recordset.length > 0) {

            return res.status(409).json({
                success: false,
                message: "Department already exists",
                existingDepartment:
                    duplicate.recordset[0]
            });
        }


        // =================================================
        // INSERT DEPARTMENT
        //
        // HospitalID comes from JWT.
        // It is never accepted from req.body.
        // =================================================

        const result = await pool
    .request()
    .input("HospitalID", sql.Int, hospitalId)
    .input(
        "DepartmentName",
        sql.VarChar(150),
        cleanDepartmentName
    )
    .input(
        "TotalBeds",
        sql.Int,
        Number(TotalBeds)
    )
    .input(
        "ICUBeds",
        sql.Int,
        Number(ICUBeds)
    )
    .query(`
        INSERT INTO dbo.Departments
        (
            HospitalID,
            DepartmentName,
            TotalBeds,
            ICUBeds
        )
        VALUES
        (
            @HospitalID,
            @DepartmentName,
            @TotalBeds,
            @ICUBeds
        );

        DECLARE @NewDepartmentID INT = SCOPE_IDENTITY();

        SELECT
            DepartmentID,
            HospitalID,
            DepartmentName,
            TotalBeds,
            ICUBeds,
            CreatedAt
        FROM dbo.Departments
        WHERE DepartmentID = @NewDepartmentID
          AND HospitalID = @HospitalID;
    `);


        res.status(201).json({
            success: true,
            message:
                "Department added successfully",
            department:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error adding department:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Unable to add department",
            error: error.message
        });
    }
});


// =====================================================
// UPDATE DEPARTMENT
// PUT /api/departments/:id
// =====================================================

router.put("/:id", async (req, res) => {
    try {

        const departmentID =
            parseInt(req.params.id);

        const hospitalId =
            req.user.hospitalId;


        if (isNaN(departmentID)) {

            return res.status(400).json({
                success: false,
                message: "Invalid department ID"
            });
        }


        const {
            DepartmentName,
            TotalBeds,
            ICUBeds
        } = req.body;


        // =================================================
        // VALIDATE DEPARTMENT NAME
        // =================================================

        if (
            !DepartmentName ||
            !DepartmentName.trim()
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "DepartmentName is required"
            });
        }


        const cleanDepartmentName =
            DepartmentName.trim();


        // =================================================
        // VALIDATE BED VALUES
        // =================================================

        if (
            TotalBeds === undefined ||
            TotalBeds === null ||
            ICUBeds === undefined ||
            ICUBeds === null
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "TotalBeds and ICUBeds are required"
            });
        }


        if (
            !Number.isInteger(Number(TotalBeds)) ||
            !Number.isInteger(Number(ICUBeds))
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "TotalBeds and ICUBeds must be integers"
            });
        }


        if (
            Number(TotalBeds) < 0 ||
            Number(ICUBeds) < 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Bed counts cannot be negative"
            });
        }


        if (
            Number(ICUBeds) >
            Number(TotalBeds)
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "ICUBeds cannot be greater than TotalBeds"
            });
        }


        const pool = await poolPromise;


        // =================================================
        // CHECK DEPARTMENT EXISTS IN THIS HOSPITAL
        // =================================================

        const existing = await pool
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

                WHERE DepartmentID = @DepartmentID
                  AND HospitalID = @HospitalID
            `);


        if (existing.recordset.length === 0) {

            return res.status(404).json({
                success: false,
                message: "Department not found"
            });
        }


        // =================================================
        // CHECK DUPLICATE NAME
        // =================================================

        const duplicate = await pool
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

            .input(
                "DepartmentName",
                sql.VarChar(100),
                cleanDepartmentName
            )

            .query(`
                SELECT TOP 1
                    DepartmentID,
                    DepartmentName

                FROM dbo.Departments

                WHERE HospitalID = @HospitalID

                  AND DepartmentID <> @DepartmentID

                  AND LOWER(LTRIM(RTRIM(DepartmentName)))
                      =
                      LOWER(LTRIM(RTRIM(@DepartmentName)))
            `);


        if (duplicate.recordset.length > 0) {

            return res.status(409).json({
                success: false,
                message:
                    "Another department already uses this name",
                existingDepartment:
                    duplicate.recordset[0]
            });
        }


        // =================================================
        // UPDATE DEPARTMENT
        // =================================================

        const result = await pool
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

            .input(
                "DepartmentName",
                sql.VarChar(100),
                cleanDepartmentName
            )

            .input(
                "TotalBeds",
                sql.Int,
                Number(TotalBeds)
            )

            .input(
                "ICUBeds",
                sql.Int,
                Number(ICUBeds)
            )

            .query(`
    UPDATE dbo.Departments

    SET
        DepartmentName = @DepartmentName,
        TotalBeds = @TotalBeds,
        ICUBeds = @ICUBeds

    WHERE DepartmentID = @DepartmentID
      AND HospitalID = @HospitalID;

    SELECT
        DepartmentID,
        HospitalID,
        DepartmentName,
        TotalBeds,
        ICUBeds,
        CreatedAt

    FROM dbo.Departments

    WHERE DepartmentID = @DepartmentID
      AND HospitalID = @HospitalID;
`);


        if (result.recordset.length === 0) {

            return res.status(404).json({
                success: false,
                message: "Department not found"
            });
        }


        res.json({
            success: true,
            message:
                "Department updated successfully",
            department:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error updating department:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to update department",
            error:
                error.message
        });
    }
});


// =====================================================
// DELETE DEPARTMENT
// DELETE /api/departments/:id
// =====================================================

router.delete("/:id", async (req, res) => {
    try {

        const departmentID =
            parseInt(req.params.id);

        const hospitalId =
            req.user.hospitalId;


        if (isNaN(departmentID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid department ID"
            });
        }


        const pool = await poolPromise;


        const existingDepartment = await pool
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
            DepartmentID,
            HospitalID,
            DepartmentName,
            TotalBeds,
            ICUBeds,
            CreatedAt

        FROM dbo.Departments

        WHERE DepartmentID = @DepartmentID
          AND HospitalID = @HospitalID
    `);

if (existingDepartment.recordset.length === 0) {

    return res.status(404).json({
        success: false,
        message: "Department not found"
    });
}

const departmentToDelete =
    existingDepartment.recordset[0];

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
        DELETE FROM dbo.Departments

        WHERE DepartmentID = @DepartmentID
          AND HospitalID = @HospitalID
    `);

        res.json({
            success: true,
            message:
                "Department deleted successfully",
            department:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error deleting department:",
            error
        );


        // Department may be referenced by Doctors,
        // Beds, Staff, Admissions, Appointments, etc.
        if (error.number === 547) {

            return res.status(409).json({
                success: false,
                message:
                    "Department cannot be deleted because related records exist"
            });
        }


        res.status(500).json({
            success: false,
            message:
                "Unable to delete department",
            error:
                error.message
        });
    }
});


module.exports = router;