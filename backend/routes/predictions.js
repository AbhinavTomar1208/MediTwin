const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


// =====================================================
// GET ALL PREDICTIONS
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
                SELECT
                    PredictionID,
                    PredictionType,
                    TargetName,
                    PredictedValue,
                    RiskLevel,
                    Message,
                    PredictionDate,
                    CreatedAt

                FROM dbo.Predictions

                WHERE
                    HospitalID = @HospitalID

                ORDER BY
                    PredictionDate DESC,
                    PredictionID DESC
            `);


        res.json({
            success: true,
            count:
                result.recordset.length,
            predictions:
                result.recordset
        });


    } catch (error) {

        console.error(
            "Prediction fetch error:",
            error
        );


        res.status(500).json({
            success: false,
            message:
                "Unable to fetch predictions",
            error:
                error.message
        });
    }
});


// =====================================================
// GENERATE BED DEMAND PREDICTION
// =====================================================

router.post("/bed-demand", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const pool =
            await poolPromise;


        const data = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                SELECT

                    (
                        SELECT COUNT(*)

                        FROM dbo.Beds

                        WHERE
                            HospitalID =
                                @HospitalID
                    ) AS TotalBeds,

                    (
                        SELECT COUNT(*)

                        FROM dbo.Beds

                        WHERE
                            HospitalID =
                                @HospitalID

                        AND LOWER(
                            LTRIM(RTRIM(Status))
                        ) = 'occupied'
                    ) AS OccupiedBeds,

                    (
                        SELECT COUNT(*)

                        FROM dbo.Admissions

                        WHERE
                            HospitalID =
                                @HospitalID

                        AND LOWER(
                            LTRIM(RTRIM(Status))
                        )
                        NOT IN (
                            'discharged',
                            'cancelled'
                        )
                    ) AS ActiveAdmissions
            `);


        const row =
            data.recordset[0];


        const totalBeds =
            Number(
                row.TotalBeds || 0
            );

        const occupiedBeds =
            Number(
                row.OccupiedBeds || 0
            );

        const activeAdmissions =
            Number(
                row.ActiveAdmissions || 0
            );


        const occupancyRate =
            totalBeds === 0
                ? 0
                : (
                    occupiedBeds /
                    totalBeds
                ) * 100;


        let riskLevel = "Low";

        let predictedValue =
            activeAdmissions;


        if (occupancyRate >= 85) {

            riskLevel = "High";

            predictedValue =
                activeAdmissions + 5;

        } else if (
            occupancyRate >= 70
        ) {

            riskLevel = "Medium";

            predictedValue =
                activeAdmissions + 3;

        } else {

            predictedValue =
                activeAdmissions + 1;
        }


        const message =
            `Current bed occupancy is ${occupancyRate.toFixed(1)}%. ` +
            `Estimated near-term bed demand is ${predictedValue}.`;


        const result = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "PredictionType",
                sql.VarChar(50),
                "Bed Demand"
            )

            .input(
                "TargetName",
                sql.VarChar(150),
                "Hospital Beds"
            )

            .input(
                "PredictedValue",
                sql.Decimal(12, 2),
                predictedValue
            )

            .input(
                "RiskLevel",
                sql.VarChar(30),
                riskLevel
            )

            .input(
                "Message",
                sql.VarChar(500),
                message
            )

            .query(`
                INSERT INTO dbo.Predictions
                (
                    HospitalID,
                    PredictionType,
                    TargetName,
                    PredictedValue,
                    RiskLevel,
                    Message
                )

                OUTPUT INSERTED.*

                VALUES
                (
                    @HospitalID,
                    @PredictionType,
                    @TargetName,
                    @PredictedValue,
                    @RiskLevel,
                    @Message
                )
            `);


        res.status(201).json({
            success: true,
            prediction:
                result.recordset[0]
        });


    } catch (error) {

        console.error(error);


        res.status(500).json({
            success: false,
            message:
                "Unable to generate bed demand prediction",
            error:
                error.message
        });
    }
});


// =====================================================
// GENERATE ICU DEMAND PREDICTION
// =====================================================

router.post("/icu-demand", async (req, res) => {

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
                SELECT

                    (
                        SELECT COUNT(*)

                        FROM dbo.Beds

                        WHERE
                            HospitalID =
                                @HospitalID

                        AND LOWER(
                            LTRIM(RTRIM(BedType))
                        ) = 'icu'
                    ) AS TotalICUBeds,

                    (
                        SELECT COUNT(*)

                        FROM dbo.Beds

                        WHERE
                            HospitalID =
                                @HospitalID

                        AND LOWER(
                            LTRIM(RTRIM(BedType))
                        ) = 'icu'

                        AND LOWER(
                            LTRIM(RTRIM(Status))
                        ) = 'occupied'
                    ) AS OccupiedICUBeds,

                    (
                        SELECT COUNT(*)

                        FROM dbo.EmergencyVisits

                        WHERE
                            HospitalID =
                                @HospitalID

                        AND LOWER(
                            LTRIM(RTRIM(Severity))
                        ) = 'critical'

                        AND LOWER(
                            LTRIM(RTRIM(Status))
                        )
                        NOT IN (
                            'discharged',
                            'cancelled'
                        )
                    ) AS CriticalEmergency
            `);


        const row =
            result.recordset[0];


        const total =
            Number(
                row.TotalICUBeds || 0
            );

        const occupied =
            Number(
                row.OccupiedICUBeds || 0
            );

        const critical =
            Number(
                row.CriticalEmergency || 0
            );


        const rate =
            total === 0
                ? 0
                : (
                    occupied /
                    total
                ) * 100;


        let risk = "Low";

        let predicted =
            occupied + critical;


        if (
            rate >= 85 ||
            predicted >= total
        ) {

            risk = "High";

        } else if (
            rate >= 65 ||
            predicted >= total * 0.8
        ) {

            risk = "Medium";
        }


        const message =
            `ICU occupancy is ${rate.toFixed(1)}%. ` +
            `${critical} critical emergency patient(s) may increase ICU demand.`;


        const insert = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "PredictionType",
                sql.VarChar(50),
                "ICU Demand"
            )

            .input(
                "TargetName",
                sql.VarChar(150),
                "ICU Beds"
            )

            .input(
                "PredictedValue",
                sql.Decimal(12, 2),
                predicted
            )

            .input(
                "RiskLevel",
                sql.VarChar(30),
                risk
            )

            .input(
                "Message",
                sql.VarChar(500),
                message
            )

            .query(`
                INSERT INTO dbo.Predictions
                (
                    HospitalID,
                    PredictionType,
                    TargetName,
                    PredictedValue,
                    RiskLevel,
                    Message
                )

                OUTPUT INSERTED.*

                VALUES
                (
                    @HospitalID,
                    @PredictionType,
                    @TargetName,
                    @PredictedValue,
                    @RiskLevel,
                    @Message
                )
            `);


        res.status(201).json({
            success: true,
            prediction:
                insert.recordset[0]
        });


    } catch (error) {

        console.error(error);


        res.status(500).json({
            success: false,
            message:
                "Unable to generate ICU demand prediction",
            error:
                error.message
        });
    }
});


// =====================================================
// MEDICINE STOCK RISK
// =====================================================

router.post("/medicine-risk", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const pool =
            await poolPromise;


        const medicine = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                SELECT TOP 1
                    MedicineID,
                    MedicineName,
                    CurrentStock,
                    ReorderLevel

                FROM dbo.Medicines

                WHERE
                    HospitalID =
                        @HospitalID

                AND CurrentStock <=
                    ReorderLevel

                ORDER BY
                    CurrentStock ASC
            `);


        // =============================================
        // NO MEDICINE AT RISK
        // =============================================

        if (
            medicine.recordset.length === 0
        ) {

            const message =
                "No medicines are currently at or below reorder level.";


            const insert = await pool
                .request()

                .input(
                    "HospitalID",
                    sql.Int,
                    hospitalId
                )

                .input(
                    "PredictionType",
                    sql.VarChar(50),
                    "Medicine Stock Risk"
                )

                .input(
                    "TargetName",
                    sql.VarChar(150),
                    "Medicine Inventory"
                )

                .input(
                    "PredictedValue",
                    sql.Decimal(12, 2),
                    0
                )

                .input(
                    "RiskLevel",
                    sql.VarChar(30),
                    "Low"
                )

                .input(
                    "Message",
                    sql.VarChar(500),
                    message
                )

                .query(`
                    INSERT INTO dbo.Predictions
                    (
                        HospitalID,
                        PredictionType,
                        TargetName,
                        PredictedValue,
                        RiskLevel,
                        Message
                    )

                    OUTPUT INSERTED.*

                    VALUES
                    (
                        @HospitalID,
                        @PredictionType,
                        @TargetName,
                        @PredictedValue,
                        @RiskLevel,
                        @Message
                    )
                `);


            return res.status(201).json({
                success: true,
                prediction:
                    insert.recordset[0]
            });
        }


        // =============================================
        // MEDICINE AT RISK
        // =============================================

        const med =
            medicine.recordset[0];


        const risk =
            Number(
                med.CurrentStock
            ) === 0
                ? "High"
                : "Medium";


        const message =
            `${med.MedicineName} has stock ${med.CurrentStock}, ` +
            `with reorder level ${med.ReorderLevel}.`;


        const insert = await pool
            .request()

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .input(
                "PredictionType",
                sql.VarChar(50),
                "Medicine Stock Risk"
            )

            .input(
                "TargetName",
                sql.VarChar(150),
                med.MedicineName
            )

            .input(
                "PredictedValue",
                sql.Decimal(12, 2),
                Number(
                    med.CurrentStock
                )
            )

            .input(
                "RiskLevel",
                sql.VarChar(30),
                risk
            )

            .input(
                "Message",
                sql.VarChar(500),
                message
            )

            .query(`
                INSERT INTO dbo.Predictions
                (
                    HospitalID,
                    PredictionType,
                    TargetName,
                    PredictedValue,
                    RiskLevel,
                    Message
                )

                OUTPUT INSERTED.*

                VALUES
                (
                    @HospitalID,
                    @PredictionType,
                    @TargetName,
                    @PredictedValue,
                    @RiskLevel,
                    @Message
                )
            `);


        res.status(201).json({
            success: true,
            prediction:
                insert.recordset[0]
        });


    } catch (error) {

        console.error(error);


        res.status(500).json({
            success: false,
            message:
                "Unable to generate medicine risk prediction",
            error:
                error.message
        });
    }
});


// =====================================================
// DELETE PREDICTION
// =====================================================

router.delete("/:id", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const predictionID =
            Number(req.params.id);


        if (
            !Number.isInteger(
                predictionID
            ) ||
            predictionID <= 0
        ) {

            return res.status(400).json({
                success: false,
                message:
                    "Invalid prediction ID"
            });
        }


        const pool =
            await poolPromise;


        const result = await pool
            .request()

            .input(
                "PredictionID",
                sql.Int,
                predictionID
            )

            .input(
                "HospitalID",
                sql.Int,
                hospitalId
            )

            .query(`
                DELETE FROM dbo.Predictions

                OUTPUT DELETED.*

                WHERE
                    PredictionID =
                        @PredictionID

                AND HospitalID =
                        @HospitalID
            `);


        if (
            result.recordset.length === 0
        ) {

            return res.status(404).json({
                success: false,
                message:
                    "Prediction not found"
            });
        }


        res.json({
            success: true,
            message:
                "Prediction deleted successfully",
            prediction:
                result.recordset[0]
        });


    } catch (error) {

        console.error(error);


        res.status(500).json({
            success: false,
            message:
                "Unable to delete prediction",
            error:
                error.message
        });
    }
});


module.exports = router;