const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// =====================================================
// COMMON SELECT
// =====================================================

const billSelect = `
    SELECT
        b.BillID,

        b.PatientID,
        CONCAT(
            p.FirstName,
            ' ',
            p.LastName
        ) AS PatientName,

        b.AdmissionID,
        b.BillDate,
        b.Description,
        b.TotalAmount,
        b.PaidAmount,

        (
            b.TotalAmount -
            b.PaidAmount
        ) AS BalanceAmount,

        b.PaymentMethod,
        b.Status,
        b.CreatedAt,
        b.UpdatedAt

    FROM dbo.Bills b

    INNER JOIN dbo.Patients p
        ON p.PatientID = b.PatientID
       AND p.HospitalID = @HospitalID
`;


// =====================================================
// HELPERS
// =====================================================

async function validatePatient(
    pool,
    patientID,
    hospitalId
) {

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
                SELECT PatientID

                FROM dbo.Patients

                WHERE
                    PatientID = @PatientID

                AND HospitalID = @HospitalID
            `);


    return result.recordset.length > 0;
}


async function validateAdmission(
    pool,
    admissionID,
    patientID,
    hospitalId
) {

    if (admissionID === null) {

        return {
            valid: true
        };
    }


    const result =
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
                SELECT
                    AdmissionID,
                    PatientID

                FROM dbo.Admissions

                WHERE
                    AdmissionID =
                        @AdmissionID

                AND HospitalID =
                        @HospitalID
            `);


    if (
        result.recordset.length === 0
    ) {

        return {
            valid: false,
            status: 404,
            message:
                "Admission not found"
        };
    }


    if (
        Number(
            result.recordset[0].PatientID
        ) !== Number(patientID)
    ) {

        return {
            valid: false,
            status: 400,
            message:
                "Admission does not belong to the selected patient"
        };
    }


    return {
        valid: true
    };
}


function calculateStatus(
    total,
    paid,
    requestedStatus = null
) {

    if (
        String(requestedStatus || "")
            .trim()
            .toLowerCase() ===
        "cancelled"
    ) {

        return "Cancelled";
    }


    if (paid === 0) {
        return "Pending";
    }


    if (paid >= total) {
        return "Paid";
    }


    return "Partially Paid";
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
                    ${billSelect}

                    WHERE
                        b.HospitalID =
                            @HospitalID

                    ORDER BY
                        b.BillDate DESC
                `);


        res.json({
            success: true,
            count:
                result.recordset.length,
            bills:
                result.recordset
        });


    } catch (error) {

        console.error(
            "Bills fetch error:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch bills",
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

        const billID =
            Number(req.params.id);


        if (
            !Number.isInteger(billID) ||
            billID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid BillID"
            });
        }


        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "BillID",
                    sql.Int,
                    billID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    ${billSelect}

                    WHERE
                        b.BillID =
                            @BillID

                    AND b.HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Bill not found"
            });
        }


        res.json({
            success: true,
            bill:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Bill fetch error:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch bill",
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
            AdmissionID,
            BillDate,
            Description,
            TotalAmount,
            PaidAmount,
            PaymentMethod
        } = req.body;


        // =============================================
        // PATIENT
        // =============================================

        const patientID =
            Number(PatientID);


        if (
            !Number.isInteger(patientID) ||
            patientID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Patient is required"
            });
        }


        // =============================================
        // AMOUNTS
        // =============================================

        const total =
            Number(TotalAmount);

        const paid =
            Number(PaidAmount || 0);


        if (
            !Number.isFinite(total) ||
            total < 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid total amount"
            });
        }


        if (
            !Number.isFinite(paid) ||
            paid < 0 ||
            paid > total
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Paid amount must be between 0 and total amount"
            });
        }


        // =============================================
        // ADMISSION
        // =============================================

        let admissionID = null;


        if (
            AdmissionID !== null &&
            AdmissionID !== undefined &&
            AdmissionID !== ""
        ) {

            admissionID =
                Number(AdmissionID);


            if (
                !Number.isInteger(
                    admissionID
                ) ||
                admissionID <= 0
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid AdmissionID"
                });
            }
        }


        // =============================================
        // BILL DATE
        // =============================================

        let billDate =
            new Date();


        if (
            BillDate !== undefined &&
            BillDate !== null &&
            BillDate !== ""
        ) {

            billDate =
                new Date(BillDate);


            if (
                isNaN(
                    billDate.getTime()
                )
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid BillDate"
                });
            }
        }


        const status =
            calculateStatus(
                total,
                paid
            );


        const pool =
            await poolPromise;


        // =============================================
        // PATIENT MUST BELONG TO CURRENT HOSPITAL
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
        // ADMISSION MUST BELONG TO CURRENT HOSPITAL
        // AND SAME PATIENT
        // =============================================

        const admissionValidation =
            await validateAdmission(
                pool,
                admissionID,
                patientID,
                hospitalId
            );


        if (!admissionValidation.valid) {

            return res
                .status(
                    admissionValidation.status
                )
                .json({
                    success: false,
                    message:
                        admissionValidation.message
                });
        }


        // =============================================
        // INSERT
        // HospitalID only comes from JWT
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
                    "AdmissionID",
                    sql.Int,
                    admissionID
                )

                .input(
                    "BillDate",
                    sql.DateTime2,
                    billDate
                )

                .input(
                    "Description",
                    sql.VarChar(500),
                    Description?.trim() ||
                        null
                )

                .input(
                    "TotalAmount",
                    sql.Decimal(12, 2),
                    total
                )

                .input(
                    "PaidAmount",
                    sql.Decimal(12, 2),
                    paid
                )

                .input(
                    "PaymentMethod",
                    sql.VarChar(30),
                    PaymentMethod?.trim() ||
                        null
                )

                .input(
                    "Status",
                    sql.VarChar(30),
                    status
                )

                .query(`
                    INSERT INTO dbo.Bills
                    (
                        HospitalID,
                        PatientID,
                        AdmissionID,
                        BillDate,
                        Description,
                        TotalAmount,
                        PaidAmount,
                        PaymentMethod,
                        Status
                    )

                    OUTPUT INSERTED.*

                    VALUES
                    (
                        @HospitalID,
                        @PatientID,
                        @AdmissionID,
                        @BillDate,
                        @Description,
                        @TotalAmount,
                        @PaidAmount,
                        @PaymentMethod,
                        @Status
                    )
                `);


        res.status(201).json({
            success: true,
            message:
                "Bill created successfully",
            bill:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Bill create error:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to create bill",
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

        const billID =
            Number(req.params.id);


        const {
            PatientID,
            AdmissionID,
            BillDate,
            Description,
            TotalAmount,
            PaidAmount,
            PaymentMethod,
            Status
        } = req.body;


        if (
            !Number.isInteger(billID) ||
            billID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid BillID"
            });
        }


        // =============================================
        // PATIENT
        // =============================================

        const patientID =
            Number(PatientID);


        if (
            !Number.isInteger(patientID) ||
            patientID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Patient is required"
            });
        }


        // =============================================
        // AMOUNTS
        // =============================================

        const total =
            Number(TotalAmount);

        const paid =
            Number(PaidAmount || 0);


        if (
            !Number.isFinite(total) ||
            !Number.isFinite(paid) ||
            total < 0 ||
            paid < 0 ||
            paid > total
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid billing amounts"
            });
        }


        // =============================================
        // ADMISSION
        // =============================================

        let admissionID = null;


        if (
            AdmissionID !== null &&
            AdmissionID !== undefined &&
            AdmissionID !== ""
        ) {

            admissionID =
                Number(AdmissionID);


            if (
                !Number.isInteger(
                    admissionID
                ) ||
                admissionID <= 0
            ) {

                return res.status(400).json({
                    success: false,
                    message:
                        "Invalid AdmissionID"
                });
            }
        }


        // =============================================
        // BILL DATE
        // =============================================

        if (!BillDate) {

            return res.status(400).json({
                success: false,
                message:
                    "BillDate is required"
            });
        }


        const billDate =
            new Date(BillDate);


        if (
            isNaN(
                billDate.getTime()
            )
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid BillDate"
            });
        }


        const calculatedStatus =
            calculateStatus(
                total,
                paid,
                Status
            );


        const pool =
            await poolPromise;


        // =============================================
        // BILL OWNERSHIP
        // =============================================

        const existingBill =
            await pool
                .request()

                .input(
                    "BillID",
                    sql.Int,
                    billID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    SELECT BillID

                    FROM dbo.Bills

                    WHERE
                        BillID =
                            @BillID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            existingBill.recordset.length ===
            0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Bill not found"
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
        // ADMISSION OWNERSHIP + PATIENT MATCH
        // =============================================

        const admissionValidation =
            await validateAdmission(
                pool,
                admissionID,
                patientID,
                hospitalId
            );


        if (!admissionValidation.valid) {

            return res
                .status(
                    admissionValidation.status
                )
                .json({
                    success: false,
                    message:
                        admissionValidation.message
                });
        }


        // =============================================
        // UPDATE
        // =============================================

        const result =
            await pool
                .request()

                .input(
                    "BillID",
                    sql.Int,
                    billID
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
                    "AdmissionID",
                    sql.Int,
                    admissionID
                )

                .input(
                    "BillDate",
                    sql.DateTime2,
                    billDate
                )

                .input(
                    "Description",
                    sql.VarChar(500),
                    Description?.trim() ||
                        null
                )

                .input(
                    "TotalAmount",
                    sql.Decimal(12, 2),
                    total
                )

                .input(
                    "PaidAmount",
                    sql.Decimal(12, 2),
                    paid
                )

                .input(
                    "PaymentMethod",
                    sql.VarChar(30),
                    PaymentMethod?.trim() ||
                        null
                )

                .input(
                    "Status",
                    sql.VarChar(30),
                    calculatedStatus
                )

                .query(`
                    UPDATE dbo.Bills

                    SET
                        PatientID =
                            @PatientID,

                        AdmissionID =
                            @AdmissionID,

                        BillDate =
                            @BillDate,

                        Description =
                            @Description,

                        TotalAmount =
                            @TotalAmount,

                        PaidAmount =
                            @PaidAmount,

                        PaymentMethod =
                            @PaymentMethod,

                        Status =
                            @Status,

                        UpdatedAt =
                            GETDATE()

                    OUTPUT INSERTED.*

                    WHERE
                        BillID =
                            @BillID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Bill not found"
            });
        }


        res.json({
            success: true,
            message:
                "Bill updated successfully",
            bill:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Bill update error:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to update bill",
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

        const billID =
            Number(req.params.id);


        if (
            !Number.isInteger(billID) ||
            billID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid BillID"
            });
        }


        const pool =
            await poolPromise;


        const result =
            await pool
                .request()

                .input(
                    "BillID",
                    sql.Int,
                    billID
                )

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .query(`
                    DELETE FROM dbo.Bills

                    OUTPUT DELETED.*

                    WHERE
                        BillID =
                            @BillID

                    AND HospitalID =
                            @HospitalID
                `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Bill not found"
            });
        }


        res.json({
            success: true,
            message:
                "Bill deleted successfully",
            bill:
                result.recordset[0]
        });


    } catch (error) {

        console.error(
            "Bill delete error:",
            error
        );


        if (error.number === 547) {

            return res.status(409).json({
                success: false,
                message:
                    "Bill cannot be deleted because related records reference it."
            });
        }


        res.status(500).json({
            success: false,
            message:
                "Unable to delete bill",
            error:
                error.message
        });
    }
});


module.exports = router;