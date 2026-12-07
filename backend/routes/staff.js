const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// =====================================================
// COMMON SELECT
// =====================================================

const staffSelect = `
    SELECT
        s.StaffID,
        s.FirstName,
        s.LastName,
        s.Role,

        s.DepartmentID,
        d.DepartmentName,

        s.Shift,
        s.Status,
        s.CreatedAt

    FROM dbo.Staff s

    LEFT JOIN dbo.Departments d
        ON d.DepartmentID = s.DepartmentID
       AND d.HospitalID = @HospitalID
`;


// =====================================================
// HELPERS
// =====================================================

async function validateDepartment(
    pool,
    departmentID,
    hospitalId
) {

    if (departmentID === null) {
        return true;
    }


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
            SELECT DepartmentID

            FROM dbo.Departments

            WHERE
                DepartmentID = @DepartmentID
            AND HospitalID = @HospitalID
        `);


    return result.recordset.length > 0;
}


function parseDepartmentID(value) {

    if (
        value === undefined ||
        value === null ||
        value === ""
    ) {
        return {
            valid: true,
            value: null
        };
    }


    const id = Number(value);


    if (
        !Number.isInteger(id) ||
        id <= 0
    ) {
        return {
            valid: false,
            value: null
        };
    }


    return {
        valid: true,
        value: id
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


        const result = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                ${staffSelect}

                WHERE
                    s.HospitalID =
                        @HospitalID

                ORDER BY
                    s.StaffID DESC
            `);


        res.json({
            success: true,
            count:
                result.recordset.length,
            staff:
                result.recordset
        });


    } catch (error) {

        console.error(
            "Staff fetch error:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch staff",
            error:
                error.message
        });
    }
});


// =====================================================
// GET ONE
// =====================================================

router.get("/:id", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const staffID =
            Number(req.params.id);


        if (
            !Number.isInteger(staffID) ||
            staffID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid staff ID"
            });
        }


        const pool =
            await poolPromise;


        const result = await pool
            .request()

            .input(
                "StaffID",
                sql.Int,
                staffID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                ${staffSelect}

                WHERE
                    s.StaffID =
                        @StaffID

                AND s.HospitalID =
                        @HospitalID
            `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Staff member not found"
            });
        }


        res.json({
            success: true,
            staff:
                result.recordset[0]
        });


    } catch (error) {

        console.error(error);


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch staff member",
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
            FirstName,
            LastName,
            Role,
            DepartmentID,
            Shift,
            Status
        } = req.body;


        // =============================================
        // REQUIRED FIELDS
        // =============================================

        if (!FirstName?.trim()) {

            return res.status(400).json({
                success: false,
                message:
                    "First name is required"
            });
        }


        if (!LastName?.trim()) {

            return res.status(400).json({
                success: false,
                message:
                    "Last name is required"
            });
        }


        if (!Role?.trim()) {

            return res.status(400).json({
                success: false,
                message:
                    "Role is required"
            });
        }


        // =============================================
        // STATUS
        // =============================================

        const staffStatus =
            String(
                Status || "Active"
            ).trim();


        if (
            ![
                "active",
                "inactive"
            ].includes(
                staffStatus.toLowerCase()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Status must be Active or Inactive"
            });
        }


        // =============================================
        // DEPARTMENT
        // =============================================

        const department =
            parseDepartmentID(
                DepartmentID
            );


        if (!department.valid) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid department ID"
            });
        }


        const departmentID =
            department.value;


        const pool =
            await poolPromise;


        // Department must belong to same hospital.

        const departmentExists =
            await validateDepartment(
                pool,
                departmentID,
                hospitalId
            );


        if (!departmentExists) {

            return res.status(404).json({
                success: false,
                message:
                    "Department not found"
            });
        }


        // =============================================
        // INSERT
        // HospitalID ONLY comes from JWT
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
                    "Role",
                    sql.VarChar(50),
                    Role.trim()
                )

                .input(
                    "DepartmentID",
                    sql.Int,
                    departmentID
                )

                .input(
                    "Shift",
                    sql.VarChar(30),
                    Shift?.trim() || null
                )

                .input(
                    "Status",
                    sql.VarChar(20),
                    staffStatus
                )

                .query(`
                    INSERT INTO dbo.Staff
                    (
                        HospitalID,
                        FirstName,
                        LastName,
                        Role,
                        DepartmentID,
                        Shift,
                        Status
                    )

                    OUTPUT INSERTED.*

                    VALUES
                    (
                        @HospitalID,
                        @FirstName,
                        @LastName,
                        @Role,
                        @DepartmentID,
                        @Shift,
                        @Status
                    )
                `);


        res.status(201).json({
            success: true,
            message:
                "Staff member created successfully",
            staff:
                result.recordset[0]
        });


    } catch (error) {

        console.error(error);


        res.status(500).json({
            success: false,
            message:
                "Unable to create staff member",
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

        const staffID =
            Number(req.params.id);


        if (
            !Number.isInteger(staffID) ||
            staffID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid staff ID"
            });
        }


        const {
            FirstName,
            LastName,
            Role,
            DepartmentID,
            Shift,
            Status
        } = req.body;


        // =============================================
        // REQUIRED FIELDS
        // =============================================

        if (
            !FirstName?.trim() ||
            !LastName?.trim() ||
            !Role?.trim()
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "First name, last name and role are required"
            });
        }


        // =============================================
        // STATUS
        // =============================================

        const staffStatus =
            String(Status || "")
                .trim();


        if (
            ![
                "active",
                "inactive"
            ].includes(
                staffStatus.toLowerCase()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Status must be Active or Inactive"
            });
        }


        // =============================================
        // DEPARTMENT
        // =============================================

        const department =
            parseDepartmentID(
                DepartmentID
            );


        if (!department.valid) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid department ID"
            });
        }


        const departmentID =
            department.value;


        const pool =
            await poolPromise;


        // =============================================
        // STAFF MUST BELONG TO CURRENT HOSPITAL
        // =============================================

        const existing =
            await pool
                .request()

                .input(
                    "StaffID",
                    sql.Int,
                    staffID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT StaffID

                    FROM dbo.Staff

                    WHERE
                        StaffID =
                            @StaffID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            existing.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Staff member not found"
            });
        }


        // =============================================
        // DEPARTMENT MUST BELONG TO SAME HOSPITAL
        // =============================================

        const departmentExists =
            await validateDepartment(
                pool,
                departmentID,
                hospitalId
            );


        if (!departmentExists) {

            return res.status(404).json({
                success: false,
                message:
                    "Department not found"
            });
        }


        // =============================================
        // UPDATE
        // =============================================

        const result =
            await pool
                .request()

                .input(
                    "StaffID",
                    sql.Int,
                    staffID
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
                    "Role",
                    sql.VarChar(50),
                    Role.trim()
                )

                .input(
                    "DepartmentID",
                    sql.Int,
                    departmentID
                )

                .input(
                    "Shift",
                    sql.VarChar(30),
                    Shift?.trim() || null
                )

                .input(
                    "Status",
                    sql.VarChar(20),
                    staffStatus
                )

                .query(`
                    UPDATE dbo.Staff

                    SET
                        FirstName =
                            @FirstName,

                        LastName =
                            @LastName,

                        Role =
                            @Role,

                        DepartmentID =
                            @DepartmentID,

                        Shift =
                            @Shift,

                        Status =
                            @Status

                    OUTPUT INSERTED.*

                    WHERE
                        StaffID =
                            @StaffID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Staff member not found"
            });
        }


        res.json({
            success: true,
            message:
                "Staff member updated successfully",
            staff:
                result.recordset[0]
        });


    } catch (error) {

        console.error(error);


        res.status(500).json({
            success: false,
            message:
                "Unable to update staff member",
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

        const staffID =
            Number(req.params.id);


        if (
            !Number.isInteger(staffID) ||
            staffID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid staff ID"
            });
        }


        const pool =
            await poolPromise;


        // =============================================
        // VERIFY STAFF OWNERSHIP FIRST
        // =============================================

        const existing =
            await pool
                .request()

                .input(
                    "StaffID",
                    sql.Int,
                    staffID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT StaffID

                    FROM dbo.Staff

                    WHERE
                        StaffID =
                            @StaffID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            existing.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Staff member not found"
            });
        }


        // =============================================
        // MEDICINE TRANSACTION REFERENCES
        // =============================================

        const transactions =
            await pool
                .request()

                .input(
                    "StaffID",
                    sql.Int,
                    staffID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT
                        COUNT(*) AS TransactionCount

                    FROM dbo.MedicineTransactions

                    WHERE
                        PerformedBy =
                            @StaffID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            Number(
                transactions
                    .recordset[0]
                    .TransactionCount
            ) > 0
        ) {

            return res.status(409).json({
                success: false,
                message:
                    "Staff member cannot be deleted because medicine transactions reference this staff member. Set Status to Inactive instead."
            });
        }


        // =============================================
        // DELETE
        // =============================================

        const result =
            await pool
                .request()

                .input(
                    "StaffID",
                    sql.Int,
                    staffID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    DELETE FROM dbo.Staff

                    OUTPUT DELETED.*

                    WHERE
                        StaffID =
                            @StaffID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Staff member not found"
            });
        }


        res.json({
            success: true,
            message:
                "Staff member deleted successfully",
            staff:
                result.recordset[0]
        });


    } catch (error) {

        console.error(error);


        if (error.number === 547) {

            return res.status(409).json({
                success: false,
                message:
                    "Staff member cannot be deleted because related records reference this staff member. Set Status to Inactive instead."
            });
        }


        res.status(500).json({
            success: false,
            message:
                "Unable to delete staff member",
            error:
                error.message
        });
    }
});


module.exports = router;