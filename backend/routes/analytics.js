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
// GET ANALYTICS OVERVIEW
// GET /api/analytics
// =====================================================

router.get("/", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const pool =
            await poolPromise;


        // =================================================
        // ADMISSIONS BY DEPARTMENT
        // =================================================

        const admissionsByDepartment =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                    d.DepartmentID,
                    d.DepartmentName,

                    COUNT(
                        a.AdmissionID
                    ) AS AdmissionCount

                FROM dbo.Departments d

                LEFT JOIN dbo.Admissions a
                    ON a.DepartmentID =
                        d.DepartmentID
                   AND a.HospitalID =
                        @HospitalID

                WHERE
                    d.HospitalID =
                        @HospitalID

                GROUP BY
                    d.DepartmentID,
                    d.DepartmentName

                ORDER BY
                    AdmissionCount DESC,
                    d.DepartmentName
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
                    ) AS OccupiedBeds,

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
                            ) = 'available'
                            THEN 1
                            ELSE 0
                        END
                    ) AS AvailableBeds,

                    SUM(
                        CASE
                            WHEN LOWER(
                                LTRIM(
                                    RTRIM(
                                        ISNULL(
                                            b.BedType,
                                            ''
                                        )
                                    )
                                )
                            ) = 'icu'
                            THEN 1
                            ELSE 0
                        END
                    ) AS ICUBeds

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

                ORDER BY
                    d.DepartmentName
            `);


        // =================================================
        // DOCTOR STATUS DISTRIBUTION
        // =================================================

        const doctorStatus =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                    Status,

                    COUNT(*) AS DoctorCount

                FROM dbo.Doctors

                WHERE
                    HospitalID =
                        @HospitalID

                GROUP BY
                    Status

                ORDER BY
                    Status
            `);


        // =================================================
        // EMERGENCY STATUS DISTRIBUTION
        // =================================================

        const emergencyStatus =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                    Status,

                    COUNT(*) AS EmergencyCount

                FROM dbo.EmergencyVisits

                WHERE
                    HospitalID =
                        @HospitalID

                GROUP BY
                    Status

                ORDER BY
                    Status
            `);


        // =================================================
        // LAB STATUS DISTRIBUTION
        // =================================================

        const labStatus =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                    Status,

                    COUNT(*) AS LabTestCount

                FROM dbo.LabTests

                WHERE
                    HospitalID =
                        @HospitalID

                GROUP BY
                    Status

                ORDER BY
                    Status
            `);


        // =================================================
        // BILLING STATUS
        // =================================================

        const billingStatus =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                    Status,

                    COUNT(*) AS BillCount,

                    ISNULL(
                        SUM(TotalAmount),
                        0
                    ) AS TotalAmount,

                    ISNULL(
                        SUM(PaidAmount),
                        0
                    ) AS PaidAmount

                FROM dbo.Bills

                WHERE
                    HospitalID =
                        @HospitalID

                GROUP BY
                    Status

                ORDER BY
                    Status
            `);


        // =================================================
        // MEDICINE STATUS
        // =================================================

        const medicineStatus =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                    SUM(
                        CASE
                            WHEN
                                CurrentStock = 0
                            THEN 1
                            ELSE 0
                        END
                    ) AS OutOfStock,

                    SUM(
                        CASE
                            WHEN
                                CurrentStock > 0
                                AND
                                CurrentStock <=
                                    ReorderLevel
                            THEN 1
                            ELSE 0
                        END
                    ) AS LowStock,

                    SUM(
                        CASE
                            WHEN
                                CurrentStock >
                                    ReorderLevel
                            THEN 1
                            ELSE 0
                        END
                    ) AS NormalStock,

                    SUM(
                        CASE
                            WHEN
                                ExpiryDate IS NOT NULL
                                AND
                                ExpiryDate <
                                    CAST(
                                        GETDATE()
                                        AS DATE
                                    )
                            THEN 1
                            ELSE 0
                        END
                    ) AS Expired

                FROM dbo.Medicines

                WHERE
                    HospitalID =
                        @HospitalID
            `);


        // =================================================
        // SUMMARY
        // =================================================

        const summary =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                    (
                        SELECT COUNT(*)

                        FROM dbo.Patients

                        WHERE
                            HospitalID =
                                @HospitalID
                    ) AS TotalPatients,


                    (
                        SELECT COUNT(*)

                        FROM dbo.Admissions

                        WHERE
                            HospitalID =
                                @HospitalID
                    ) AS TotalAdmissions,


                    (
                        SELECT COUNT(*)

                        FROM dbo.Beds

                        WHERE
                            HospitalID =
                                @HospitalID
                    ) AS TotalBeds,


                    (
                        SELECT COUNT(*)

                        FROM dbo.Doctors

                        WHERE
                            HospitalID =
                                @HospitalID
                    ) AS TotalDoctors,


                    (
                        SELECT COUNT(*)

                        FROM dbo.LabTests

                        WHERE
                            HospitalID =
                                @HospitalID
                    ) AS TotalLabTests,


                    (
                        SELECT COUNT(*)

                        FROM dbo.Bills

                        WHERE
                            HospitalID =
                                @HospitalID
                    ) AS TotalBills,


                    (
                        SELECT
                            ISNULL(
                                SUM(PaidAmount),
                                0
                            )

                        FROM dbo.Bills

                        WHERE
                            HospitalID =
                                @HospitalID

                        AND LOWER(
                            LTRIM(
                                RTRIM(Status)
                            )
                        ) <> 'cancelled'
                    ) AS RevenueCollected
            `);


        const summaryRow =
            summary.recordset[0];


        // =================================================
        // FORMAT BED OCCUPANCY
        // =================================================

        const formattedBedOccupancy =
            bedOccupancy.recordset.map(
                row => {

                    const total =
                        Number(
                            row.TotalBeds || 0
                        );

                    const occupied =
                        Number(
                            row.OccupiedBeds || 0
                        );


                    return {

                        DepartmentID:
                            row.DepartmentID,

                        DepartmentName:
                            row.DepartmentName,

                        TotalBeds:
                            total,

                        OccupiedBeds:
                            occupied,

                        AvailableBeds:
                            Number(
                                row.AvailableBeds || 0
                            ),

                        ICUBeds:
                            Number(
                                row.ICUBeds || 0
                            ),

                        OccupancyRate:
                            total === 0
                                ? 0
                                : Number(
                                    (
                                        occupied /
                                        total *
                                        100
                                    ).toFixed(2)
                                )
                    };
                }
            );


        // =================================================
        // FORMAT MEDICINE STATUS
        // =================================================

        const rawMedicineStatus =
            medicineStatus.recordset[0] || {};


        const formattedMedicineStatus = {

            OutOfStock:
                Number(
                    rawMedicineStatus.OutOfStock
                ) || 0,

            LowStock:
                Number(
                    rawMedicineStatus.LowStock
                ) || 0,

            NormalStock:
                Number(
                    rawMedicineStatus.NormalStock
                ) || 0,

            Expired:
                Number(
                    rawMedicineStatus.Expired
                ) || 0
        };


        // =================================================
        // RESPONSE
        // =================================================

        res.json({

            success: true,

            summary: {

                totalPatients:
                    Number(
                        summaryRow.TotalPatients || 0
                    ),

                totalAdmissions:
                    Number(
                        summaryRow.TotalAdmissions || 0
                    ),

                totalBeds:
                    Number(
                        summaryRow.TotalBeds || 0
                    ),

                totalDoctors:
                    Number(
                        summaryRow.TotalDoctors || 0
                    ),

                totalLabTests:
                    Number(
                        summaryRow.TotalLabTests || 0
                    ),

                totalBills:
                    Number(
                        summaryRow.TotalBills || 0
                    ),

                revenueCollected:
                    Number(
                        summaryRow.RevenueCollected || 0
                    )
            },


            admissionsByDepartment:
                admissionsByDepartment.recordset,


            bedOccupancy:
                formattedBedOccupancy,


            doctorStatus:
                doctorStatus.recordset,


            emergencyStatus:
                emergencyStatus.recordset,


            labStatus:
                labStatus.recordset,


            billingStatus:
                billingStatus.recordset,


            medicineStatus:
                formattedMedicineStatus
        });


    } catch (error) {

        console.error(
            "Analytics error:",
            error
        );


        res.status(500).json({

            success: false,

            message:
                "Unable to retrieve analytics",

            error:
                error.message
        });
    }
});


module.exports = router;