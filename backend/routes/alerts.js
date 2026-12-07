const express = require("express");
const router = express.Router();

const {
    sql,
    poolPromise
} = require("../config/db");


// =====================================================
// HELPER
// =====================================================

function hospitalRequest(pool, hospitalId) {

    return pool
        .request()
        .input(
            "HospitalID",
            sql.Int,
            hospitalId
        );
}


// =====================================================
// GET ALL GENERATED ALERTS
// GET /api/alerts
// =====================================================

router.get("/", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const pool =
            await poolPromise;


        // =================================================
        // MEDICINE ALERTS
        // =================================================

        const medicineAlerts =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT
                    MedicineID,
                    MedicineName,
                    CurrentStock,
                    ReorderLevel,
                    ExpiryDate

                FROM dbo.Medicines

                WHERE
                    HospitalID = @HospitalID

                AND
                (
                    CurrentStock <= ReorderLevel

                    OR

                    (
                        ExpiryDate IS NOT NULL
                        AND ExpiryDate <
                            CAST(
                                GETDATE()
                                AS DATE
                            )
                    )
                )

                ORDER BY
                    CurrentStock ASC,
                    ExpiryDate ASC
            `);


        // =================================================
        // BED OCCUPANCY BY DEPARTMENT
        // =================================================

        const bedOccupancy =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                    d.DepartmentID,
                    d.DepartmentName,

                    COUNT(
                        b.BedID
                    ) AS TotalBeds,

                    SUM(
                        CASE

                            WHEN LOWER(
                                LTRIM(
                                    RTRIM(
                                        ISNULL(
                                            b.Status,
                                            ''
                                        )
                                    )
                                )
                            ) = 'occupied'

                            THEN 1
                            ELSE 0

                        END
                    ) AS OccupiedBeds

                FROM dbo.Departments d

                LEFT JOIN dbo.Beds b
                    ON b.DepartmentID =
                        d.DepartmentID
                   AND b.HospitalID =
                        @HospitalID

                WHERE
                    d.HospitalID =
                        @HospitalID

                GROUP BY
                    d.DepartmentID,
                    d.DepartmentName
            `);


        // =================================================
        // ICU DATA
        // =================================================

        const icuData =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                    COUNT(*) AS TotalICUBeds,

                    SUM(
                        CASE

                            WHEN LOWER(
                                LTRIM(
                                    RTRIM(Status)
                                )
                            ) = 'occupied'

                            THEN 1
                            ELSE 0

                        END
                    ) AS OccupiedICUBeds

                FROM dbo.Beds

                WHERE
                    HospitalID =
                        @HospitalID

                AND LOWER(
                    LTRIM(
                        RTRIM(BedType)
                    )
                ) = 'icu'
            `);


        // =================================================
        // CRITICAL EMERGENCY
        // =================================================

        const emergency =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                    EmergencyID,
                    PatientID,
                    Severity,
                    TriageLevel,
                    Status

                FROM dbo.EmergencyVisits

                WHERE
                    HospitalID =
                        @HospitalID

                AND LOWER(
                    LTRIM(
                        RTRIM(
                            ISNULL(
                                Severity,
                                ''
                            )
                        )
                    )
                ) = 'critical'

                AND LOWER(
                    LTRIM(
                        RTRIM(Status)
                    )
                ) NOT IN (
                    'discharged',
                    'cancelled'
                )
            `);


        // =================================================
        // LAB TESTS
        // =================================================

        const labTests =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                    LabTestID,
                    PatientID,
                    TestName,
                    TestDate,
                    Status

                FROM dbo.LabTests

                WHERE
                    HospitalID =
                        @HospitalID

                AND LOWER(
                    LTRIM(
                        RTRIM(Status)
                    )
                ) IN (
                    'pending',
                    'in progress'
                )
            `);


        // =================================================
        // BILLING
        // =================================================

        const billing =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                    BillID,
                    PatientID,
                    TotalAmount,
                    PaidAmount,
                    Status

                FROM dbo.Bills

                WHERE
                    HospitalID =
                        @HospitalID

                AND LOWER(
                    LTRIM(
                        RTRIM(Status)
                    )
                ) IN (
                    'pending',
                    'partially paid'
                )
            `);


        // =================================================
        // STAFFING ALERTS (FROM PREDICTIONS / OPERATIONS)
        // =================================================

        const staffingAlertsRes =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT TOP 10
                    PredictionID,
                    TargetName,
                    RiskLevel,
                    Message
                FROM dbo.Predictions
                WHERE HospitalID = @HospitalID
                  AND PredictionType = 'Staffing Alert'
                  AND CreatedAt >= DATEADD(DAY, -1, GETDATE())
                ORDER BY PredictionID DESC
            `);


        // =================================================
        // BUILD ALERT ARRAY
        // =================================================

        const alerts = [];

        (staffingAlertsRes.recordset || []).forEach(sa => {
            alerts.push({
                id: `staffing-${sa.PredictionID}`,
                type: "Staffing",
                severity: String(sa.RiskLevel || "").toLowerCase() === "critical" ? "Critical" : "Warning",
                title: `Staffing Alert: ${sa.TargetName || "Clinical Operations"}`,
                message: sa.Message,
                target: sa.TargetName || "Doctors",
                sourceID: sa.PredictionID
            });
        });


        // =================================================
        // MEDICINE ALERT GENERATION
        // =================================================

        medicineAlerts.recordset.forEach(
            medicine => {

                const stock =
                    Number(
                        medicine.CurrentStock || 0
                    );

                const reorder =
                    Number(
                        medicine.ReorderLevel || 0
                    );


                if (stock === 0) {

                    alerts.push({

                        id:
                            `medicine-out-${medicine.MedicineID}`,

                        type:
                            "Medicine",

                        severity:
                            "Critical",

                        title:
                            "Medicine Out of Stock",

                        message:
                            `${medicine.MedicineName} is currently out of stock.`,

                        target:
                            medicine.MedicineName,

                        sourceID:
                            medicine.MedicineID
                    });

                } else if (
                    stock <= reorder
                ) {

                    alerts.push({

                        id:
                            `medicine-low-${medicine.MedicineID}`,

                        type:
                            "Medicine",

                        severity:
                            "Warning",

                        title:
                            "Low Medicine Stock",

                        message:
                            `${medicine.MedicineName} has ${stock} unit(s) remaining. Reorder level is ${reorder}.`,

                        target:
                            medicine.MedicineName,

                        sourceID:
                            medicine.MedicineID
                    });
                }


                if (
                    medicine.ExpiryDate
                ) {

                    const expiry =
                        new Date(
                            medicine.ExpiryDate
                        );

                    const now =
                        new Date();


                    if (
                        expiry <
                        new Date(
                            now.getFullYear(),
                            now.getMonth(),
                            now.getDate()
                        )
                    ) {

                        alerts.push({

                            id:
                                `medicine-expired-${medicine.MedicineID}`,

                            type:
                                "Medicine",

                            severity:
                                "Critical",

                            title:
                                "Expired Medicine",

                            message:
                                `${medicine.MedicineName} has expired.`,

                            target:
                                medicine.MedicineName,

                            sourceID:
                                medicine.MedicineID
                        });
                    }
                }
            }
        );


        // =================================================
        // BED OCCUPANCY ALERT GENERATION
        // =================================================

        bedOccupancy.recordset.forEach(
            department => {

                const total =
                    Number(
                        department.TotalBeds || 0
                    );

                const occupied =
                    Number(
                        department.OccupiedBeds || 0
                    );


                if (total === 0) {
                    return;
                }


                const rate =
                    (
                        occupied /
                        total
                    ) * 100;


                if (rate >= 90) {

                    alerts.push({

                        id:
                            `bed-critical-${department.DepartmentID}`,

                        type:
                            "Beds",

                        severity:
                            "Critical",

                        title:
                            "Critical Bed Occupancy",

                        message:
                            `${department.DepartmentName} is at ${rate.toFixed(1)}% bed occupancy.`,

                        target:
                            department.DepartmentName,

                        sourceID:
                            department.DepartmentID
                    });

                } else if (
                    rate >= 75
                ) {

                    alerts.push({

                        id:
                            `bed-warning-${department.DepartmentID}`,

                        type:
                            "Beds",

                        severity:
                            "Warning",

                        title:
                            "High Bed Occupancy",

                        message:
                            `${department.DepartmentName} is at ${rate.toFixed(1)}% bed occupancy.`,

                        target:
                            department.DepartmentName,

                        sourceID:
                            department.DepartmentID
                    });
                }
            }
        );


        // =================================================
        // ICU ALERT
        // =================================================

        const icu =
            icuData.recordset[0] || {};


        const totalICU =
            Number(
                icu.TotalICUBeds || 0
            );

        const occupiedICU =
            Number(
                icu.OccupiedICUBeds || 0
            );


        if (totalICU > 0) {

            const rate =
                (
                    occupiedICU /
                    totalICU
                ) * 100;


            if (rate >= 90) {

                alerts.push({

                    id:
                        "icu-critical",

                    type:
                        "ICU",

                    severity:
                        "Critical",

                    title:
                        "Critical ICU Occupancy",

                    message:
                        `ICU occupancy is ${rate.toFixed(1)}%.`,

                    target:
                        "ICU",

                    sourceID:
                        null
                });

            } else if (
                rate >= 75
            ) {

                alerts.push({

                    id:
                        "icu-warning",

                    type:
                        "ICU",

                    severity:
                        "Warning",

                    title:
                        "High ICU Occupancy",

                    message:
                        `ICU occupancy is ${rate.toFixed(1)}%.`,

                    target:
                        "ICU",

                    sourceID:
                        null
                });
            }
        }


        // =================================================
        // EMERGENCY ALERTS
        // =================================================

        emergency.recordset.forEach(
            visit => {

                alerts.push({

                    id:
                        `emergency-${visit.EmergencyID}`,

                    type:
                        "Emergency",

                    severity:
                        "Critical",

                    title:
                        "Critical Emergency Patient",

                    message:
                        `Emergency case #${visit.EmergencyID} requires immediate attention.`,

                    target:
                        `Emergency #${visit.EmergencyID}`,

                    sourceID:
                        visit.EmergencyID
                });
            }
        );


        // =================================================
        // LAB ALERTS
        // =================================================

        labTests.recordset.forEach(
            test => {

                const status =
                    String(
                        test.Status || ""
                    )
                        .trim()
                        .toLowerCase();


                alerts.push({

                    id:
                        `lab-${test.LabTestID}`,

                    type:
                        "Lab",

                    severity:
                        status ===
                        "pending"
                            ? "Warning"
                            : "Info",

                    title:
                        status ===
                        "pending"
                            ? "Pending Lab Test"
                            : "Lab Test In Progress",

                    message:
                        `${test.TestName} is currently ${test.Status}.`,

                    target:
                        test.TestName,

                    sourceID:
                        test.LabTestID
                });
            }
        );


        // =================================================
        // BILLING ALERTS
        // =================================================

        billing.recordset.forEach(
            bill => {

                const total =
                    Number(
                        bill.TotalAmount || 0
                    );

                const paid =
                    Number(
                        bill.PaidAmount || 0
                    );

                const balance =
                    Math.max(
                        0,
                        total - paid
                    );


                alerts.push({

                    id:
                        `billing-${bill.BillID}`,

                    type:
                        "Billing",

                    severity:
                        balance >= 50000
                            ? "Warning"
                            : "Info",

                    title:
                        "Outstanding Bill",

                    message:
                        `Bill #${bill.BillID} has an outstanding balance of ₹${balance.toFixed(2)}.`,

                    target:
                        `Bill #${bill.BillID}`,

                    sourceID:
                        bill.BillID
                });
            }
        );


        // =================================================
        // SORT BY SEVERITY
        // =================================================

        const severityPriority = {
            Critical: 1,
            Warning: 2,
            Info: 3
        };


        alerts.sort(
            (a, b) =>
                (
                    severityPriority[
                        a.severity
                    ] || 99
                )
                -
                (
                    severityPriority[
                        b.severity
                    ] || 99
                )
        );


        // =================================================
        // SUMMARY
        // =================================================

        const critical =
            alerts.filter(
                alert =>
                    alert.severity ===
                    "Critical"
            ).length;


        const warning =
            alerts.filter(
                alert =>
                    alert.severity ===
                    "Warning"
            ).length;


        const info =
            alerts.filter(
                alert =>
                    alert.severity ===
                    "Info"
            ).length;


        res.json({

            success: true,

            summary: {

                total:
                    alerts.length,

                critical,

                warning,

                info
            },

            alerts
        });


    } catch (error) {

        console.error(
            "Alerts error:",
            error
        );


        res.status(500).json({

            success: false,

            message:
                "Unable to generate hospital alerts",

            error:
                error.message
        });
    }
});


module.exports = router;