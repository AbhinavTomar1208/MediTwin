const express = require("express");
const router = express.Router();

const { sql, poolPromise } = require("../config/db");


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
// DASHBOARD SUMMARY
// GET /api/dashboard/summary
// =====================================================

router.get("/summary", async (req, res) => {

    try {

        const hospitalId =
            req.user.hospitalId;

        const pool =
            await poolPromise;


        const result =
            await hospitalRequest(
                pool,
                hospitalId
            ).query(`
                SELECT

                (
                    SELECT COUNT(*)
                    FROM dbo.Patients
                    WHERE HospitalID = @HospitalID
                ) AS TotalPatients,

                (
                    SELECT COUNT(*)
                    FROM dbo.Admissions
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) NOT IN (
                        'discharged',
                        'cancelled'
                    )
                ) AS ActiveAdmissions,

                (
                    SELECT COUNT(*)
                    FROM dbo.Doctors
                    WHERE HospitalID = @HospitalID
                ) AS TotalDoctors,

                (
                    SELECT COUNT(*)
                    FROM dbo.Doctors
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'active'
                ) AS ActiveDoctors,

                (
                    SELECT COUNT(*)
                    FROM dbo.Doctors
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'available'
                ) AS AvailableDoctors,

                (
                    SELECT COUNT(*)
                    FROM dbo.Doctors
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'inactive'
                ) AS InactiveDoctors,

                (
                    SELECT COUNT(*)
                    FROM dbo.Beds
                    WHERE HospitalID = @HospitalID
                ) AS TotalBeds,

                (
                    SELECT COUNT(*)
                    FROM dbo.Beds
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'occupied'
                ) AS OccupiedBeds,

                (
                    SELECT COUNT(*)
                    FROM dbo.Beds
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'available'
                ) AS AvailableBeds,

                (
                    SELECT COUNT(*)
                    FROM dbo.Beds
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) IN (
                        'available',
                        'occupied'
                    )
                ) AS ActiveBeds,

                (
                    SELECT COUNT(*)
                    FROM dbo.ICURecords
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) NOT IN (
                        'discharged',
                        'cancelled'
                    )
                ) AS ICUPatients,

                (
                    SELECT COUNT(*)
                    FROM dbo.EmergencyVisits
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) NOT IN (
                        'discharged',
                        'cancelled'
                    )
                ) AS EmergencyPatients,

                (
                    SELECT COUNT(*)
                    FROM dbo.EmergencyVisits
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'waiting'
                ) AS WaitingEmergencyPatients,

                (
                    SELECT COUNT(*)
                    FROM dbo.EmergencyVisits
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'in treatment'
                ) AS EmergencyInTreatment,

                (
                    SELECT COUNT(*)
                    FROM dbo.Medicines
                    WHERE HospitalID = @HospitalID
                    AND CurrentStock <= ReorderLevel
                ) AS LowStockMedicines,

                (
                    SELECT COUNT(*)
                    FROM dbo.Medicines
                    WHERE HospitalID = @HospitalID
                    AND CurrentStock = 0
                ) AS OutOfStockMedicines,

                (
                    SELECT COUNT(*)
                    FROM dbo.Medicines
                    WHERE HospitalID = @HospitalID
                    AND ExpiryDate IS NOT NULL
                    AND ExpiryDate <
                        CAST(GETDATE() AS DATE)
                ) AS ExpiredMedicines,

                (
                    SELECT COUNT(*)
                    FROM dbo.Staff
                    WHERE HospitalID = @HospitalID
                ) AS TotalStaff,

                (
                    SELECT COUNT(*)
                    FROM dbo.Staff
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'active'
                ) AS ActiveStaff,

                (
                    SELECT COUNT(*)
                    FROM dbo.Staff
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'inactive'
                ) AS InactiveStaff,

                (
                    SELECT COUNT(*)
                    FROM dbo.LabTests
                    WHERE HospitalID = @HospitalID
                ) AS TotalLabTests,

                (
                    SELECT COUNT(*)
                    FROM dbo.LabTests
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'pending'
                ) AS PendingLabTests,

                (
                    SELECT COUNT(*)
                    FROM dbo.LabTests
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'in progress'
                ) AS LabTestsInProgress,

                (
                    SELECT COUNT(*)
                    FROM dbo.LabTests
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'completed'
                ) AS CompletedLabTests,

                (
                    SELECT COUNT(*)
                    FROM dbo.Bills
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) <> 'cancelled'
                ) AS TotalBills,

                (
                    SELECT COUNT(*)
                    FROM dbo.Bills
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) IN (
                        'pending',
                        'partially paid'
                    )
                ) AS PendingBills,

                (
                    SELECT COUNT(*)
                    FROM dbo.Bills
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) = 'paid'
                ) AS PaidBills,

                (
                    SELECT ISNULL(
                        SUM(TotalAmount),
                        0
                    )
                    FROM dbo.Bills
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) <> 'cancelled'
                ) AS TotalBilledAmount,

                (
                    SELECT ISNULL(
                        SUM(PaidAmount),
                        0
                    )
                    FROM dbo.Bills
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) <> 'cancelled'
                ) AS RevenueCollected,

                (
                    SELECT ISNULL(
                        SUM(
                            TotalAmount -
                            PaidAmount
                        ),
                        0
                    )
                    FROM dbo.Bills
                    WHERE HospitalID = @HospitalID
                    AND LOWER(
                        LTRIM(RTRIM(Status))
                    ) <> 'cancelled'
                ) AS OutstandingAmount
            `);


        const data =
            result.recordset[0];


        const totalBeds =
            Number(
                data.TotalBeds
            ) || 0;

        const occupiedBeds =
            Number(
                data.OccupiedBeds
            ) || 0;


        const bedOccupancyRate =
            totalBeds === 0
                ? 0
                : Number(
                    (
                        occupiedBeds /
                        totalBeds *
                        100
                    ).toFixed(2)
                );


        res.json({
            success: true,

            summary: {

                totalPatients:
                    Number(data.TotalPatients) || 0,

                activeAdmissions:
                    Number(data.ActiveAdmissions) || 0,

                totalDoctors:
                    Number(data.TotalDoctors) || 0,

                activeDoctors:
                    Number(data.ActiveDoctors) || 0,

                availableDoctors:
                    Number(data.AvailableDoctors) || 0,

                inactiveDoctors:
                    Number(data.InactiveDoctors) || 0,

                totalBeds,

                occupiedBeds,

                availableBeds:
                    Number(data.AvailableBeds) || 0,

                activeBeds:
                    Number(data.ActiveBeds) || 0,

                bedOccupancyRate,

                icuPatients:
                    Number(data.ICUPatients) || 0,

                emergencyPatients:
                    Number(data.EmergencyPatients) || 0,

                waitingEmergencyPatients:
                    Number(
                        data.WaitingEmergencyPatients
                    ) || 0,

                emergencyInTreatment:
                    Number(
                        data.EmergencyInTreatment
                    ) || 0,

                lowStockMedicines:
                    Number(
                        data.LowStockMedicines
                    ) || 0,

                outOfStockMedicines:
                    Number(
                        data.OutOfStockMedicines
                    ) || 0,

                expiredMedicines:
                    Number(
                        data.ExpiredMedicines
                    ) || 0,

                totalStaff:
                    Number(data.TotalStaff) || 0,

                activeStaff:
                    Number(data.ActiveStaff) || 0,

                inactiveStaff:
                    Number(data.InactiveStaff) || 0,

                totalLabTests:
                    Number(data.TotalLabTests) || 0,

                pendingLabTests:
                    Number(data.PendingLabTests) || 0,

                labTestsInProgress:
                    Number(
                        data.LabTestsInProgress
                    ) || 0,

                completedLabTests:
                    Number(
                        data.CompletedLabTests
                    ) || 0,

                totalBills:
                    Number(data.TotalBills) || 0,

                pendingBills:
                    Number(data.PendingBills) || 0,

                paidBills:
                    Number(data.PaidBills) || 0,

                totalBilledAmount:
                    Number(
                        data.TotalBilledAmount
                    ) || 0,

                revenueCollected:
                    Number(
                        data.RevenueCollected
                    ) || 0,

                outstandingAmount:
                    Number(
                        data.OutstandingAmount
                    ) || 0
            }
        });


    } catch (error) {

        console.error(
            "Dashboard summary error:",
            error
        );

        res.status(500).json({
            success: false,
            message:
                "Unable to retrieve dashboard summary",
            error:
                error.message
        });
    }
});


// =====================================================
// BED OCCUPANCY
// GET /api/dashboard/bed-occupancy
// =====================================================

router.get(
    "/bed-occupancy",
    async (req, res) => {

        try {

            const hospitalId =
                req.user.hospitalId;

            const pool =
                await poolPromise;


            const result =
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
                                            b.Status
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
                                            b.Status
                                        )
                                    )
                                ) = 'available'
                                THEN 1
                                ELSE 0
                            END
                        ) AS AvailableBeds

                    FROM dbo.Departments d

                    LEFT JOIN dbo.Beds b
                        ON d.DepartmentID =
                            b.DepartmentID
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


            const departments =
                result.recordset.map(
                    row => {

                        const total =
                            Number(
                                row.TotalBeds
                            ) || 0;

                        const occupied =
                            Number(
                                row.OccupiedBeds
                            ) || 0;


                        return {
                            departmentID:
                                row.DepartmentID,

                            departmentName:
                                row.DepartmentName,

                            totalBeds:
                                total,

                            occupiedBeds:
                                occupied,

                            availableBeds:
                                Number(
                                    row.AvailableBeds
                                ) || 0,

                            occupancyRate:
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


            res.json({
                success: true,
                departments
            });


        } catch (error) {

            console.error(
                "Bed occupancy error:",
                error
            );

            res.status(500).json({
                success: false,
                message:
                    "Unable to retrieve bed occupancy",
                error:
                    error.message
            });
        }
    }
);


// =====================================================
// ICU OCCUPANCY
// GET /api/dashboard/icu-occupancy
// =====================================================

router.get(
    "/icu-occupancy",
    async (req, res) => {

        try {

            const hospitalId =
                req.user.hospitalId;

            const pool =
                await poolPromise;


            const result =
                await hospitalRequest(
                    pool,
                    hospitalId
                ).query(`
                    SELECT

                        COUNT(*) AS TotalICUBeds,

                        SUM(
                            CASE
                                WHEN LOWER(
                                    LTRIM(RTRIM(Status))
                                ) = 'occupied'
                                THEN 1
                                ELSE 0
                            END
                        ) AS OccupiedICUBeds,

                        SUM(
                            CASE
                                WHEN LOWER(
                                    LTRIM(RTRIM(Status))
                                ) = 'available'
                                THEN 1
                                ELSE 0
                            END
                        ) AS AvailableICUBeds

                    FROM dbo.Beds

                    WHERE
                        HospitalID =
                            @HospitalID

                    AND LOWER(
                        LTRIM(RTRIM(BedType))
                    ) = 'icu'
                `);


            const data =
                result.recordset[0];


            const total =
                Number(
                    data.TotalICUBeds
                ) || 0;

            const occupied =
                Number(
                    data.OccupiedICUBeds
                ) || 0;


            res.json({
                success: true,

                icu: {
                    totalBeds:
                        total,

                    occupiedBeds:
                        occupied,

                    availableBeds:
                        Number(
                            data.AvailableICUBeds
                        ) || 0,

                    occupancyRate:
                        total === 0
                            ? 0
                            : Number(
                                (
                                    occupied /
                                    total *
                                    100
                                ).toFixed(2)
                            )
                }
            });


        } catch (error) {

            console.error(
                "ICU occupancy error:",
                error
            );

            res.status(500).json({
                success: false,
                message:
                    "Unable to retrieve ICU occupancy",
                error:
                    error.message
            });
        }
    }
);


// =====================================================
// EMERGENCY LOAD
// GET /api/dashboard/emergency-load
// =====================================================

router.get(
    "/emergency-load",
    async (req, res) => {

        try {

            const hospitalId =
                req.user.hospitalId;

            const pool =
                await poolPromise;


            const result =
                await hospitalRequest(
                    pool,
                    hospitalId
                ).query(`
                    SELECT

                        COUNT(*) AS TotalToday,

                        SUM(
                            CASE
                                WHEN LOWER(
                                    LTRIM(RTRIM(Status))
                                ) NOT IN (
                                    'discharged',
                                    'cancelled'
                                )
                                THEN 1
                                ELSE 0
                            END
                        ) AS ActiveCases,

                        SUM(
                            CASE
                                WHEN TriageLevel = 1
                                THEN 1
                                ELSE 0
                            END
                        ) AS CriticalCases,

                        AVG(
                            CASE
                                WHEN TreatmentStart
                                    IS NOT NULL
                                THEN CAST(
                                    DATEDIFF(
                                        MINUTE,
                                        ArrivalTime,
                                        TreatmentStart
                                    ) AS FLOAT
                                )
                                ELSE NULL
                            END
                        ) AS AverageWaitMinutes

                    FROM dbo.EmergencyVisits

                    WHERE
                        HospitalID =
                            @HospitalID

                    AND CAST(
                        ArrivalTime AS DATE
                    ) =
                        CAST(
                            GETDATE() AS DATE
                        )
                `);


            const data =
                result.recordset[0];


            res.json({
                success: true,

                emergency: {

                    totalToday:
                        Number(
                            data.TotalToday
                        ) || 0,

                    activeCases:
                        Number(
                            data.ActiveCases
                        ) || 0,

                    criticalCases:
                        Number(
                            data.CriticalCases
                        ) || 0,

                    averageWaitMinutes:
                        data.AverageWaitMinutes
                            ? Number(
                                Number(
                                    data.AverageWaitMinutes
                                ).toFixed(2)
                            )
                            : 0
                }
            });


        } catch (error) {

            console.error(
                "Emergency load error:",
                error
            );

            res.status(500).json({
                success: false,
                message:
                    "Unable to retrieve emergency load",
                error:
                    error.message
            });
        }
    }
);


// =====================================================
// MEDICINE ALERTS
// GET /api/dashboard/medicine-alerts
// =====================================================

router.get(
    "/medicine-alerts",
    async (req, res) => {

        try {

            const hospitalId =
                req.user.hospitalId;

            const pool =
                await poolPromise;


            const result =
                await hospitalRequest(
                    pool,
                    hospitalId
                ).query(`
                    SELECT
                        MedicineID,
                        MedicineName,
                        Category,
                        Unit,
                        CurrentStock,
                        ReorderLevel,
                        ExpiryDate,

                        CASE

                            WHEN
                                ExpiryDate IS NOT NULL
                                AND ExpiryDate <
                                    CAST(
                                        GETDATE()
                                        AS DATE
                                    )
                            THEN 'Expired'

                            WHEN
                                CurrentStock = 0
                            THEN 'Out of Stock'

                            WHEN
                                CurrentStock <=
                                    ReorderLevel
                            THEN 'Low Stock'

                            WHEN
                                ExpiryDate IS NOT NULL
                                AND ExpiryDate <=
                                    DATEADD(
                                        DAY,
                                        30,
                                        CAST(
                                            GETDATE()
                                            AS DATE
                                        )
                                    )
                            THEN 'Expiring Soon'

                            ELSE 'Normal'

                        END AS AlertType

                    FROM dbo.Medicines

                    WHERE
                        HospitalID =
                            @HospitalID

                    AND
                    (
                        CurrentStock <=
                            ReorderLevel

                        OR

                        (
                            ExpiryDate IS NOT NULL
                            AND ExpiryDate <=
                                DATEADD(
                                    DAY,
                                    30,
                                    CAST(
                                        GETDATE()
                                        AS DATE
                                    )
                                )
                        )
                    )

                    ORDER BY
                        ExpiryDate ASC,
                        CurrentStock ASC
                `);


            res.json({
                success: true,
                count:
                    result.recordset.length,
                alerts:
                    result.recordset
            });


        } catch (error) {

            console.error(
                "Medicine alerts error:",
                error
            );

            res.status(500).json({
                success: false,
                message:
                    "Unable to retrieve medicine alerts",
                error:
                    error.message
            });
        }
    }
);


// =====================================================
// STAFF STATUS
// GET /api/dashboard/staff-status
// =====================================================

router.get(
    "/staff-status",
    async (req, res) => {

        try {

            const hospitalId =
                req.user.hospitalId;

            const pool =
                await poolPromise;


            const result =
                await hospitalRequest(
                    pool,
                    hospitalId
                ).query(`
                    SELECT
                        Role,
                        Shift,
                        Status,

                        COUNT(*) AS StaffCount

                    FROM dbo.Staff

                    WHERE
                        HospitalID =
                            @HospitalID

                    GROUP BY
                        Role,
                        Shift,
                        Status

                    ORDER BY
                        Role,
                        Shift
                `);


            res.json({
                success: true,
                staff:
                    result.recordset
            });


        } catch (error) {

            console.error(
                "Staff status error:",
                error
            );

            res.status(500).json({
                success: false,
                message:
                    "Unable to retrieve staff status",
                error:
                    error.message
            });
        }
    }
);


// =====================================================
// BILLING SUMMARY
// GET /api/dashboard/billing-summary
// =====================================================

router.get(
    "/billing-summary",
    async (req, res) => {

        try {

            const hospitalId =
                req.user.hospitalId;

            const pool =
                await poolPromise;


            const result =
                await hospitalRequest(
                    pool,
                    hospitalId
                ).query(`
                    SELECT

                        COUNT(*) AS TotalBills,

                        SUM(
                            CASE
                                WHEN LOWER(
                                    LTRIM(RTRIM(Status))
                                ) IN (
                                    'pending',
                                    'partially paid'
                                )
                                THEN 1
                                ELSE 0
                            END
                        ) AS PendingBills,

                        ISNULL(
                            SUM(
                                CASE
                                    WHEN LOWER(
                                        LTRIM(RTRIM(Status))
                                    ) <> 'cancelled'
                                    THEN TotalAmount
                                    ELSE 0
                                END
                            ),
                            0
                        ) AS TotalBilledAmount,

                        ISNULL(
                            SUM(
                                CASE
                                    WHEN LOWER(
                                        LTRIM(RTRIM(Status))
                                    ) <> 'cancelled'
                                    THEN PaidAmount
                                    ELSE 0
                                END
                            ),
                            0
                        ) AS RevenueCollected

                    FROM dbo.Bills

                    WHERE
                        HospitalID =
                            @HospitalID
                `);


            const data =
                result.recordset[0];


            res.json({
                success: true,

                billing: {

                    totalBills:
                        Number(
                            data.TotalBills
                        ) || 0,

                    pendingBills:
                        Number(
                            data.PendingBills
                        ) || 0,

                    totalBilledAmount:
                        Number(
                            data.TotalBilledAmount
                        ) || 0,

                    revenueCollected:
                        Number(
                            data.RevenueCollected
                        ) || 0
                }
            });


        } catch (error) {

            console.error(
                "Billing summary error:",
                error
            );

            res.status(500).json({
                success: false,
                message:
                    "Unable to retrieve billing summary",
                error:
                    error.message
            });
        }
    }
);


// =====================================================
// LAB TEST SUMMARY
// GET /api/dashboard/lab-summary
// =====================================================

router.get(
    "/lab-summary",
    async (req, res) => {

        try {

            const hospitalId =
                req.user.hospitalId;

            const pool =
                await poolPromise;


            const result =
                await hospitalRequest(
                    pool,
                    hospitalId
                ).query(`
                    SELECT

                        COUNT(*) AS TotalTests,

                        SUM(
                            CASE
                                WHEN LOWER(
                                    LTRIM(RTRIM(Status))
                                ) = 'pending'
                                THEN 1
                                ELSE 0
                            END
                        ) AS PendingTests,

                        SUM(
                            CASE
                                WHEN LOWER(
                                    LTRIM(RTRIM(Status))
                                ) = 'in progress'
                                THEN 1
                                ELSE 0
                            END
                        ) AS InProgressTests,

                        SUM(
                            CASE
                                WHEN LOWER(
                                    LTRIM(RTRIM(Status))
                                ) = 'completed'
                                THEN 1
                                ELSE 0
                            END
                        ) AS CompletedTests

                    FROM dbo.LabTests

                    WHERE
                        HospitalID =
                            @HospitalID
                `);


            const data =
                result.recordset[0];


            res.json({
                success: true,

                labTests: {

                    total:
                        Number(
                            data.TotalTests
                        ) || 0,

                    pending:
                        Number(
                            data.PendingTests
                        ) || 0,

                    inProgress:
                        Number(
                            data.InProgressTests
                        ) || 0,

                    completed:
                        Number(
                            data.CompletedTests
                        ) || 0
                }
            });


        } catch (error) {

            console.error(
                "Lab summary error:",
                error
            );

            res.status(500).json({
                success: false,
                message:
                    "Unable to retrieve lab-test summary",
                error:
                    error.message
            });
        }
    }
);


// =====================================================
// RECENT ADMISSIONS
// GET /api/dashboard/recent-admissions
// =====================================================

router.get(
    "/recent-admissions",
    async (req, res) => {

        try {

            const hospitalId =
                req.user.hospitalId;

            const pool =
                await poolPromise;


            const result =
                await hospitalRequest(
                    pool,
                    hospitalId
                ).query(`
                    SELECT TOP 10

                        a.AdmissionID,
                        a.PatientID,

                        CONCAT(
                            p.FirstName,
                            ' ',
                            p.LastName
                        ) AS PatientName,

                        a.DepartmentID,
                        d.DepartmentName,

                        a.DoctorID,

                        CASE
                            WHEN
                                doc.DoctorID
                                IS NOT NULL
                            THEN
                                CONCAT(
                                    doc.FirstName,
                                    ' ',
                                    doc.LastName
                                )
                            ELSE NULL
                        END AS DoctorName,

                        a.AdmissionTime,
                        a.DischargeTime,
                        a.AdmissionType,
                        a.Severity,
                        a.Diagnosis,
                        a.Status

                    FROM dbo.Admissions a

                    INNER JOIN dbo.Patients p
                        ON a.PatientID =
                            p.PatientID
                       AND p.HospitalID =
                            @HospitalID

                    LEFT JOIN dbo.Departments d
                        ON a.DepartmentID =
                            d.DepartmentID
                       AND d.HospitalID =
                            @HospitalID

                    LEFT JOIN dbo.Doctors doc
                        ON a.DoctorID =
                            doc.DoctorID
                       AND doc.HospitalID =
                            @HospitalID

                    WHERE
                        a.HospitalID =
                            @HospitalID

                    ORDER BY
                        a.AdmissionTime DESC
                `);


            res.json({
                success: true,
                admissions:
                    result.recordset
            });


        } catch (error) {

            console.error(
                "Recent admissions error:",
                error
            );

            res.status(500).json({
                success: false,
                message:
                    "Unable to retrieve recent admissions",
                error:
                    error.message
            });
        }
    }
);


module.exports = router;