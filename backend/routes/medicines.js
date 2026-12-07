const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// =====================================================
// COMMON SELECT
// =====================================================

const medicineSelect = `
    SELECT
        MedicineID,
        MedicineName,
        Category,
        Unit,
        CurrentStock,
        ReorderLevel,
        ExpiryDate,
        CreatedAt,
        UpdatedAt,

        CASE
            WHEN ExpiryDate IS NOT NULL
                 AND ExpiryDate < CAST(GETDATE() AS DATE)
            THEN 'Expired'

            WHEN CurrentStock = 0
            THEN 'Out of Stock'

            WHEN CurrentStock <= ReorderLevel
            THEN 'Low Stock'

            WHEN ExpiryDate IS NOT NULL
                 AND ExpiryDate <= DATEADD(
                    DAY,
                    30,
                    CAST(GETDATE() AS DATE)
                 )
            THEN 'Expiring Soon'

            ELSE 'Normal'
        END AS StockStatus

    FROM dbo.Medicines
`;


// =====================================================
// GET ALL MEDICINES
// GET /api/medicines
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
                ${medicineSelect}

                WHERE HospitalID =
                    @HospitalID

                ORDER BY MedicineName
            `);


        res.json({
            success: true,
            count: result.recordset.length,
            medicines: result.recordset
        });

    } catch (error) {

        console.error(
            "Error fetching medicines:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to fetch medicines",
            error: error.message
        });
    }
});


// =====================================================
// SEARCH
// GET /api/medicines/search/paracetamol
// =====================================================

router.get("/search/:query", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const searchQuery =
            req.params.query?.trim();


        if (!searchQuery) {

            return res.status(400).json({
                success: false,
                message:
                    "Search query is required"
            });
        }


        const pool =
            await poolPromise;


        const result = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "SearchQuery",
                sql.VarChar(150),
                `%${searchQuery}%`
            )

            .query(`
                ${medicineSelect}

                WHERE HospitalID =
                    @HospitalID

                AND (
                    MedicineName LIKE
                        @SearchQuery

                    OR Category LIKE
                        @SearchQuery

                    OR Unit LIKE
                        @SearchQuery
                )

                ORDER BY MedicineName
            `);


        res.json({
            success: true,
            count: result.recordset.length,
            medicines: result.recordset
        });

    } catch (error) {

        console.error(
            "Error searching medicines:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to search medicines",
            error: error.message
        });
    }
});


// =====================================================
// LOW STOCK
// GET /api/medicines/low-stock
// =====================================================

router.get("/low-stock", async (req, res) => {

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
                ${medicineSelect}

                WHERE HospitalID =
                    @HospitalID

                AND CurrentStock <=
                    ReorderLevel

                ORDER BY CurrentStock ASC
            `);


        res.json({
            success: true,
            count: result.recordset.length,
            medicines: result.recordset
        });

    } catch (error) {

        console.error(
            "Low stock error:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to fetch low-stock medicines",
            error: error.message
        });
    }
});


// =====================================================
// EXPIRED
// GET /api/medicines/expired
// =====================================================

router.get("/expired", async (req, res) => {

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
                ${medicineSelect}

                WHERE HospitalID =
                    @HospitalID

                AND ExpiryDate IS NOT NULL

                AND ExpiryDate <
                    CAST(GETDATE() AS DATE)

                ORDER BY ExpiryDate
            `);


        res.json({
            success: true,
            count: result.recordset.length,
            medicines: result.recordset
        });

    } catch (error) {

        console.error(
            "Expired medicines error:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to fetch expired medicines",
            error: error.message
        });
    }
});


// =====================================================
// EXPIRING SOON
// GET /api/medicines/expiring-soon
// =====================================================

router.get("/expiring-soon", async (req, res) => {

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
                ${medicineSelect}

                WHERE HospitalID =
                    @HospitalID

                AND ExpiryDate IS NOT NULL

                AND ExpiryDate >=
                    CAST(GETDATE() AS DATE)

                AND ExpiryDate <=
                    DATEADD(
                        DAY,
                        30,
                        CAST(GETDATE() AS DATE)
                    )

                ORDER BY ExpiryDate
            `);


        res.json({
            success: true,
            count: result.recordset.length,
            medicines: result.recordset
        });

    } catch (error) {

        console.error(
            "Expiring medicines error:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to fetch expiring medicines",
            error: error.message
        });
    }
});


// =====================================================
// GET MEDICINE BY ID
// IMPORTANT: AFTER STATIC ROUTES
// =====================================================

router.get("/:id", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const medicineID =
            parseInt(req.params.id);


        if (isNaN(medicineID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid medicine ID"
            });
        }


        const pool =
            await poolPromise;


        const result = await pool
            .request()

            .input(
                "MedicineID",
                sql.Int,
                medicineID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                ${medicineSelect}

                WHERE MedicineID =
                    @MedicineID

                AND HospitalID =
                    @HospitalID
            `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Medicine not found"
            });
        }


        res.json({
            success: true,
            medicine:
                result.recordset[0]
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            success: false,
            message:
                "Unable to fetch medicine",
            error: error.message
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
            MedicineName,
            Category,
            Unit,
            CurrentStock,
            ReorderLevel,
            ExpiryDate
        } = req.body;


        if (!MedicineName?.trim()) {

            return res.status(400).json({
                success: false,
                message:
                    "Medicine name is required"
            });
        }


        const stock =
            Number(CurrentStock);

        const reorderLevel =
            Number(ReorderLevel);


        if (
            !Number.isInteger(stock) ||
            stock < 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Current stock must be a non-negative integer"
            });
        }


        if (
            !Number.isInteger(
                reorderLevel
            ) ||
            reorderLevel < 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Reorder level must be a non-negative integer"
            });
        }


        let expiryDate = null;


        if (ExpiryDate) {

            expiryDate =
                new Date(ExpiryDate);


            if (
                isNaN(
                    expiryDate.getTime()
                )
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid expiry date"
                });
            }
        }


        const pool =
            await poolPromise;


        // Duplicate is checked only
        // inside the current hospital.
        const duplicate = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "MedicineName",
                sql.VarChar(150),
                MedicineName.trim()
            )

            .query(`
                SELECT
                    MedicineID,
                    MedicineName

                FROM dbo.Medicines

                WHERE HospitalID =
                    @HospitalID

                AND LOWER(
                    LTRIM(
                        RTRIM(MedicineName)
                    )
                )
                =
                LOWER(
                    LTRIM(
                        RTRIM(@MedicineName)
                    )
                )
            `);


        if (
            duplicate.recordset.length > 0
        ) {

            return res.status(409).json({
                success: false,
                message:
                    "Medicine with this name already exists",
                existingMedicine:
                    duplicate.recordset[0]
            });
        }


        const result = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "MedicineName",
                sql.VarChar(150),
                MedicineName.trim()
            )

            .input(
                "Category",
                sql.VarChar(100),
                Category?.trim() || null
            )

            .input(
                "Unit",
                sql.VarChar(30),
                Unit?.trim() || null
            )

            .input(
                "CurrentStock",
                sql.Int,
                stock
            )

            .input(
                "ReorderLevel",
                sql.Int,
                reorderLevel
            )

            .input(
                "ExpiryDate",
                sql.Date,
                expiryDate
            )

            .query(`
                INSERT INTO dbo.Medicines
                (
                    HospitalID,
                    MedicineName,
                    Category,
                    Unit,
                    CurrentStock,
                    ReorderLevel,
                    ExpiryDate
                )

                OUTPUT INSERTED.*

                VALUES
                (
                    @HospitalID,
                    @MedicineName,
                    @Category,
                    @Unit,
                    @CurrentStock,
                    @ReorderLevel,
                    @ExpiryDate
                )
            `);


        res.status(201).json({
            success: true,
            message:
                "Medicine created successfully",
            medicine:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Create medicine error:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to create medicine",
            error: error.message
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

        const medicineID =
            parseInt(req.params.id);


        if (isNaN(medicineID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid medicine ID"
            });
        }


        const {
            MedicineName,
            Category,
            Unit,
            CurrentStock,
            ReorderLevel,
            ExpiryDate
        } = req.body;


        if (!MedicineName?.trim()) {

            return res.status(400).json({
                success: false,
                message:
                    "Medicine name is required"
            });
        }


        const stock =
            Number(CurrentStock);

        const reorderLevel =
            Number(ReorderLevel);


        if (
            !Number.isInteger(stock) ||
            stock < 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Current stock must be a non-negative integer"
            });
        }


        if (
            !Number.isInteger(
                reorderLevel
            ) ||
            reorderLevel < 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Reorder level must be a non-negative integer"
            });
        }


        let expiryDate = null;


        if (ExpiryDate) {

            expiryDate =
                new Date(ExpiryDate);


            if (
                isNaN(
                    expiryDate.getTime()
                )
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid expiry date"
                });
            }
        }


        const pool =
            await poolPromise;


        // Verify medicine belongs
        // to authenticated hospital.
        const existing = await pool
            .request()

            .input(
                "MedicineID",
                sql.Int,
                medicineID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                SELECT MedicineID

                FROM dbo.Medicines

                WHERE MedicineID =
                    @MedicineID

                AND HospitalID =
                    @HospitalID
            `);


        if (
            existing.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Medicine not found"
            });
        }


        // Duplicate medicine name
        // inside same hospital only.
        const duplicate = await pool
            .request()

            .input(
                "MedicineID",
                sql.Int,
                medicineID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "MedicineName",
                sql.VarChar(150),
                MedicineName.trim()
            )

            .query(`
                SELECT MedicineID

                FROM dbo.Medicines

                WHERE HospitalID =
                    @HospitalID

                AND LOWER(
                    LTRIM(
                        RTRIM(MedicineName)
                    )
                )
                =
                LOWER(
                    LTRIM(
                        RTRIM(@MedicineName)
                    )
                )

                AND MedicineID <>
                    @MedicineID
            `);


        if (
            duplicate.recordset.length > 0
        ) {

            return res.status(409).json({
                success: false,
                message:
                    "Another medicine already uses this name"
            });
        }


        const result = await pool
            .request()

            .input(
                "MedicineID",
                sql.Int,
                medicineID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "MedicineName",
                sql.VarChar(150),
                MedicineName.trim()
            )

            .input(
                "Category",
                sql.VarChar(100),
                Category?.trim() || null
            )

            .input(
                "Unit",
                sql.VarChar(30),
                Unit?.trim() || null
            )

            .input(
                "CurrentStock",
                sql.Int,
                stock
            )

            .input(
                "ReorderLevel",
                sql.Int,
                reorderLevel
            )

            .input(
                "ExpiryDate",
                sql.Date,
                expiryDate
            )

            .query(`
                UPDATE dbo.Medicines

                SET
                    MedicineName =
                        @MedicineName,

                    Category =
                        @Category,

                    Unit =
                        @Unit,

                    CurrentStock =
                        @CurrentStock,

                    ReorderLevel =
                        @ReorderLevel,

                    ExpiryDate =
                        @ExpiryDate,

                    UpdatedAt =
                        GETDATE()

                OUTPUT INSERTED.*

                WHERE MedicineID =
                    @MedicineID

                AND HospitalID =
                    @HospitalID
            `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Medicine not found"
            });
        }


        res.json({
            success: true,
            message:
                "Medicine updated successfully",
            medicine:
                result.recordset[0]
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            success: false,
            message:
                "Unable to update medicine",
            error: error.message
        });
    }
});


// =====================================================
// UPDATE STOCK
// PATCH /api/medicines/:id/stock
// =====================================================

router.patch("/:id/stock", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const medicineID =
            parseInt(req.params.id);

        const quantity =
            Number(req.body.quantity);


        if (isNaN(medicineID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid medicine ID"
            });
        }


        if (
            !Number.isInteger(quantity) ||
            quantity < 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Quantity must be a non-negative integer"
            });
        }


        const pool =
            await poolPromise;


        const result = await pool
            .request()

            .input(
                "MedicineID",
                sql.Int,
                medicineID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "CurrentStock",
                sql.Int,
                quantity
            )

            .query(`
                UPDATE dbo.Medicines

                SET
                    CurrentStock =
                        @CurrentStock,

                    UpdatedAt =
                        GETDATE()

                OUTPUT INSERTED.*

                WHERE MedicineID =
                    @MedicineID

                AND HospitalID =
                    @HospitalID
            `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Medicine not found"
            });
        }


        res.json({
            success: true,
            message:
                "Medicine stock updated successfully",
            medicine:
                result.recordset[0]
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            success: false,
            message:
                "Unable to update medicine stock",
            error: error.message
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

        const medicineID =
            parseInt(req.params.id);


        if (isNaN(medicineID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid medicine ID"
            });
        }


        const pool =
            await poolPromise;


        // First verify ownership.
        const existing =
            await pool
                .request()

                .input(
                    "MedicineID",
                    sql.Int,
                    medicineID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT MedicineID

                    FROM dbo.Medicines

                    WHERE MedicineID =
                        @MedicineID

                    AND HospitalID =
                        @HospitalID
                `);


        if (
            existing.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Medicine not found"
            });
        }


        // Check transactions belonging
        // to this hospital.
        const transactionCheck =
            await pool
                .request()

                .input(
                    "MedicineID",
                    sql.Int,
                    medicineID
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

                    WHERE MedicineID =
                        @MedicineID

                    AND HospitalID =
                        @HospitalID
                `);


        if (
            Number(
                transactionCheck
                    .recordset[0]
                    .TransactionCount
            ) > 0
        ) {

            return res.status(409).json({
                success: false,
                message:
                    "Medicine cannot be deleted because medicine transactions reference it."
            });
        }


        const result = await pool
            .request()

            .input(
                "MedicineID",
                sql.Int,
                medicineID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                DELETE FROM dbo.Medicines

                OUTPUT DELETED.*

                WHERE MedicineID =
                    @MedicineID

                AND HospitalID =
                    @HospitalID
            `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Medicine not found"
            });
        }


        res.json({
            success: true,
            message:
                "Medicine deleted successfully",
            medicine:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Delete medicine error:",
            error
        );


        if (error.number === 547) {

            return res.status(409).json({
                success: false,
                message:
                    "Medicine cannot be deleted because related records reference it."
            });
        }


        res.status(500).json({
            success: false,
            message:
                "Unable to delete medicine",
            error:
                error.message
        });
    }
});


module.exports = router;