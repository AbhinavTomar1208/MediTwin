const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// =====================================================
// COMMON SELECT
// =====================================================

const transactionSelect = `
    SELECT
        mt.TransactionID,
        mt.MedicineID,
        m.MedicineName,
        mt.Quantity,
        mt.TransactionType,
        mt.TransactionTime,
        mt.PatientID,
        p.FirstName AS PatientFirstName,
        p.LastName AS PatientLastName,
        mt.PerformedBy,
        s.FirstName AS StaffFirstName,
        s.LastName AS StaffLastName

    FROM dbo.MedicineTransactions mt

    INNER JOIN dbo.Medicines m
        ON mt.MedicineID = m.MedicineID
       AND m.HospitalID = @HospitalID

    LEFT JOIN dbo.Patients p
        ON mt.PatientID = p.PatientID
       AND p.HospitalID = @HospitalID

    LEFT JOIN dbo.Staff s
        ON mt.PerformedBy = s.StaffID
       AND s.HospitalID = @HospitalID
`;


// =====================================================
// GET ALL MEDICINE TRANSACTIONS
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
                ${transactionSelect}

                WHERE mt.HospitalID =
                    @HospitalID

                ORDER BY
                    mt.TransactionTime DESC
            `);


        res.json({
            success: true,
            count:
                result.recordset.length,
            transactions:
                result.recordset
        });

    } catch (error) {

        console.error(
            "Error fetching medicine transactions:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to fetch medicine transactions",
            error: error.message
        });
    }
});


// =====================================================
// GET TRANSACTION BY ID
// =====================================================

router.get("/:id", async (req, res) => {

    try {

        const transactionID =
            parseInt(req.params.id);

        const hospitalId =
            req.user.hospitalId;


        if (isNaN(transactionID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid transaction ID"
            });
        }


        const pool =
            await poolPromise;


        const result = await pool
            .request()

            .input(
                "TransactionID",
                sql.Int,
                transactionID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                ${transactionSelect}

                WHERE
                    mt.TransactionID =
                        @TransactionID

                AND mt.HospitalID =
                        @HospitalID
            `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Transaction not found"
            });
        }


        res.json({
            success: true,
            transaction:
                result.recordset[0]
        });

    } catch (error) {

        console.error(
            "Error fetching transaction:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to fetch transaction",
            error: error.message
        });
    }
});


// =====================================================
// GET TRANSACTIONS FOR A MEDICINE
// =====================================================

router.get(
    "/medicine/:medicineId",
    async (req, res) => {

        try {

            const medicineID =
                parseInt(
                    req.params.medicineId
                );

            const hospitalId =
                req.user.hospitalId;


            if (isNaN(medicineID)) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid medicine ID"
                });
            }


            const pool =
                await poolPromise;


            // Verify medicine ownership.
            const medicine =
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

                        WHERE
                            MedicineID =
                                @MedicineID

                        AND HospitalID =
                                @HospitalID
                    `);


            if (
                medicine.recordset.length === 0
            ) {

                return res.status(404).json({
                    success: false,
                    message:
                        "Medicine not found"
                });
            }


            const result =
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
                            mt.TransactionID,
                            mt.MedicineID,
                            m.MedicineName,
                            mt.Quantity,
                            mt.TransactionType,
                            mt.TransactionTime,
                            mt.PatientID,
                            mt.PerformedBy

                        FROM dbo.MedicineTransactions mt

                        INNER JOIN dbo.Medicines m
                            ON mt.MedicineID =
                                m.MedicineID

                           AND m.HospitalID =
                                @HospitalID

                        WHERE
                            mt.MedicineID =
                                @MedicineID

                        AND mt.HospitalID =
                                @HospitalID

                        ORDER BY
                            mt.TransactionTime DESC
                    `);


            res.json({
                success: true,
                medicineID,
                count:
                    result.recordset.length,
                transactions:
                    result.recordset
            });

        } catch (error) {

            console.error(
                "Error fetching medicine transactions:",
                error
            );

            res.status(500).json({
                success: false,
                message:
                    "Unable to fetch medicine transactions",
                error: error.message
            });
        }
    }
);


// =====================================================
// GET TRANSACTIONS FOR A PATIENT
// =====================================================

router.get(
    "/patient/:patientId",
    async (req, res) => {

        try {

            const patientID =
                parseInt(
                    req.params.patientId
                );

            const hospitalId =
                req.user.hospitalId;


            if (isNaN(patientID)) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid patient ID"
                });
            }


            const pool =
                await poolPromise;


            // Verify patient ownership.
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


            const result =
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
                            mt.TransactionID,
                            mt.MedicineID,
                            m.MedicineName,
                            mt.Quantity,
                            mt.TransactionType,
                            mt.TransactionTime,
                            mt.PerformedBy

                        FROM dbo.MedicineTransactions mt

                        INNER JOIN dbo.Medicines m
                            ON mt.MedicineID =
                                m.MedicineID

                           AND m.HospitalID =
                                @HospitalID

                        WHERE
                            mt.PatientID =
                                @PatientID

                        AND mt.HospitalID =
                                @HospitalID

                        ORDER BY
                            mt.TransactionTime DESC
                    `);


            res.json({
                success: true,
                patientID,
                count:
                    result.recordset.length,
                transactions:
                    result.recordset
            });

        } catch (error) {

            console.error(
                "Error fetching patient medicine transactions:",
                error
            );

            res.status(500).json({
                success: false,
                message:
                    "Unable to fetch patient medicine transactions",
                error: error.message
            });
        }
    }
);


// =====================================================
// CREATE MEDICINE TRANSACTION
//
// IN  -> stock increases
// OUT -> stock decreases
// =====================================================

router.post("/", async (req, res) => {

    const hospitalId =
        req.user.hospitalId;


    const {
        MedicineID,
        Quantity,
        TransactionType,
        PatientID,
        PerformedBy
    } = req.body;


    let transaction;


    try {

        const medicineID =
            parseInt(MedicineID);

        const quantity =
            parseInt(Quantity);


        if (isNaN(medicineID)) {

            return res.status(400).json({
                success: false,
                message:
                    "MedicineID is required and must be an integer"
            });
        }


        if (
            isNaN(quantity) ||
            quantity <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Quantity must be greater than 0"
            });
        }


        if (!TransactionType) {

            return res.status(400).json({
                success: false,
                message:
                    "TransactionType is required"
            });
        }


        const type =
            TransactionType
                .trim()
                .toUpperCase();


        if (
            type !== "IN" &&
            type !== "OUT"
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "TransactionType must be either IN or OUT"
            });
        }


        let patientID = null;
        let performedBy = null;


        if (
            PatientID !== undefined &&
            PatientID !== null &&
            PatientID !== ""
        ) {

            patientID =
                parseInt(PatientID);


            if (isNaN(patientID)) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid PatientID"
                });
            }
        }


        if (
            PerformedBy !== undefined &&
            PerformedBy !== null &&
            PerformedBy !== ""
        ) {

            performedBy =
                parseInt(PerformedBy);


            if (isNaN(performedBy)) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid PerformedBy"
                });
            }
        }


        const pool =
            await poolPromise;


        transaction =
            new sql.Transaction(pool);


        await transaction.begin();


        // =================================================
        // MEDICINE CHECK
        // Lock the medicine row while stock is modified.
        // =================================================

        const medicineResult =
            await transaction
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
                        MedicineID,
                        MedicineName,
                        CurrentStock

                    FROM dbo.Medicines
                    WITH (
                        UPDLOCK,
                        ROWLOCK
                    )

                    WHERE
                        MedicineID =
                            @MedicineID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            medicineResult
                .recordset.length === 0
        ) {

            await transaction.rollback();
            transaction = null;

            return res.status(404).json({
                success: false,
                message:
                    "Medicine not found for this hospital"
            });
        }


        const medicine =
            medicineResult.recordset[0];

        const currentStock =
            medicine.CurrentStock;


        // =================================================
        // CALCULATE NEW STOCK
        // =================================================

        let newStock;


        if (type === "IN") {

            newStock =
                currentStock + quantity;

        } else {

            newStock =
                currentStock - quantity;


            if (newStock < 0) {

                await transaction.rollback();
                transaction = null;

                return res.status(400).json({
                    success: false,
                    message:
                        "Insufficient medicine stock",
                    medicine:
                        medicine.MedicineName,
                    currentStock,
                    requestedQuantity:
                        quantity
                });
            }
        }


        // =================================================
        // PATIENT VALIDATION
        // =================================================

        if (patientID !== null) {

            const patientResult =
                await transaction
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
                patientResult
                    .recordset.length === 0
            ) {

                await transaction.rollback();
                transaction = null;

                return res.status(404).json({
                    success: false,
                    message:
                        "Patient not found for this hospital"
                });
            }
        }


        // =================================================
        // STAFF VALIDATION
        // =================================================

        if (performedBy !== null) {

            const staffResult =
                await transaction
                    .request()

                    .input(
                        "StaffID",
                        sql.Int,
                        performedBy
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
                staffResult
                    .recordset.length === 0
            ) {

                await transaction.rollback();
                transaction = null;

                return res.status(404).json({
                    success: false,
                    message:
                        "Staff member not found for this hospital"
                });
            }
        }


        // =================================================
        // INSERT TRANSACTION
        // HospitalID comes only from JWT.
        // =================================================

        const insertResult =
            await transaction
                .request()

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .input(
                    "MedicineID",
                    sql.Int,
                    medicineID
                )

                .input(
                    "Quantity",
                    sql.Int,
                    quantity
                )

                .input(
                    "TransactionType",
                    sql.VarChar(30),
                    type
                )

                .input(
                    "PatientID",
                    sql.Int,
                    patientID
                )

                .input(
                    "PerformedBy",
                    sql.Int,
                    performedBy
                )

                .query(`
                    INSERT INTO
                        dbo.MedicineTransactions
                    (
                        HospitalID,
                        MedicineID,
                        Quantity,
                        TransactionType,
                        TransactionTime,
                        PatientID,
                        PerformedBy
                    )

                    OUTPUT INSERTED.*

                    VALUES
                    (
                        @HospitalID,
                        @MedicineID,
                        @Quantity,
                        @TransactionType,
                        GETDATE(),
                        @PatientID,
                        @PerformedBy
                    )
                `);


        // =================================================
        // UPDATE MEDICINE STOCK
        // =================================================

        const stockResult =
            await transaction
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
                    newStock
                )

                .query(`
                    UPDATE dbo.Medicines

                    SET
                        CurrentStock =
                            @CurrentStock,

                        UpdatedAt =
                            GETDATE()

                    WHERE
                        MedicineID =
                            @MedicineID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            stockResult.rowsAffected[0] !== 1
        ) {

            throw new Error(
                "Medicine stock update failed"
            );
        }


        await transaction.commit();
        transaction = null;


        res.status(201).json({
            success: true,
            message:
                "Medicine transaction created successfully",
            transaction:
                insertResult.recordset[0],
            previousStock:
                currentStock,
            newStock
        });


    } catch (error) {

        if (transaction) {

            try {

                await transaction.rollback();

            } catch (rollbackError) {

                console.error(
                    "Rollback error:",
                    rollbackError
                );
            }
        }


        console.error(
            "Error creating medicine transaction:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to create medicine transaction",
            error:
                error.message
        });
    }
});


// =====================================================
// DELETE TRANSACTION
//
// Reverses stock change before deleting transaction.
// =====================================================

router.delete("/:id", async (req, res) => {

    const hospitalId =
        req.user.hospitalId;

    let transaction;


    try {

        const transactionID =
            parseInt(req.params.id);


        if (isNaN(transactionID)) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid transaction ID"
            });
        }


        const pool =
            await poolPromise;


        transaction =
            new sql.Transaction(pool);


        await transaction.begin();


        // =================================================
        // FIND TRANSACTION
        // =================================================

        const transactionResult =
            await transaction
                .request()

                .input(
                    "TransactionID",
                    sql.Int,
                    transactionID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT
                        TransactionID,
                        MedicineID,
                        Quantity,
                        TransactionType

                    FROM dbo.MedicineTransactions
                    WITH (
                        UPDLOCK,
                        ROWLOCK
                    )

                    WHERE
                        TransactionID =
                            @TransactionID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            transactionResult
                .recordset.length === 0
        ) {

            await transaction.rollback();
            transaction = null;

            return res.status(404).json({
                success: false,
                message:
                    "Transaction not found"
            });
        }


        const transactionData =
            transactionResult.recordset[0];


        // =================================================
        // GET CURRENT MEDICINE STOCK
        // =================================================

        const medicineResult =
            await transaction
                .request()

                .input(
                    "MedicineID",
                    sql.Int,
                    transactionData.MedicineID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT
                        MedicineID,
                        MedicineName,
                        CurrentStock

                    FROM dbo.Medicines
                    WITH (
                        UPDLOCK,
                        ROWLOCK
                    )

                    WHERE
                        MedicineID =
                            @MedicineID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            medicineResult
                .recordset.length === 0
        ) {

            await transaction.rollback();
            transaction = null;

            return res.status(404).json({
                success: false,
                message:
                    "Associated medicine not found"
            });
        }


        const medicine =
            medicineResult.recordset[0];


        // =================================================
        // REVERSE ORIGINAL STOCK CHANGE
        // =================================================

        let restoredStock;


        if (
            String(
                transactionData.TransactionType
            )
                .trim()
                .toUpperCase() === "IN"
        ) {

            restoredStock =
                medicine.CurrentStock -
                transactionData.Quantity;

        } else {

            restoredStock =
                medicine.CurrentStock +
                transactionData.Quantity;
        }


        if (restoredStock < 0) {

            await transaction.rollback();
            transaction = null;

            return res.status(400).json({
                success: false,
                message:
                    "Transaction cannot be deleted because stock would become negative"
            });
        }


        // =================================================
        // UPDATE STOCK
        // =================================================

        const stockResult =
            await transaction
                .request()

                .input(
                    "MedicineID",
                    sql.Int,
                    transactionData.MedicineID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .input(
                    "CurrentStock",
                    sql.Int,
                    restoredStock
                )

                .query(`
                    UPDATE dbo.Medicines

                    SET
                        CurrentStock =
                            @CurrentStock,

                        UpdatedAt =
                            GETDATE()

                    WHERE
                        MedicineID =
                            @MedicineID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            stockResult.rowsAffected[0] !== 1
        ) {

            throw new Error(
                "Medicine stock restoration failed"
            );
        }


        // =================================================
        // DELETE TRANSACTION
        // =================================================

        const deleteResult =
            await transaction
                .request()

                .input(
                    "TransactionID",
                    sql.Int,
                    transactionID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    DELETE FROM
                        dbo.MedicineTransactions

                    OUTPUT DELETED.*

                    WHERE
                        TransactionID =
                            @TransactionID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            deleteResult.recordset.length === 0
        ) {

            throw new Error(
                "Medicine transaction deletion failed"
            );
        }


        await transaction.commit();
        transaction = null;


        res.json({
            success: true,
            message:
                "Medicine transaction deleted and stock restored",
            transaction:
                deleteResult.recordset[0],
            restoredStock
        });


    } catch (error) {

        if (transaction) {

            try {

                await transaction.rollback();

            } catch (rollbackError) {

                console.error(
                    "Rollback error:",
                    rollbackError
                );
            }
        }


        console.error(
            "Error deleting medicine transaction:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to delete medicine transaction",
            error:
                error.message
        });
    }
});


module.exports = router;