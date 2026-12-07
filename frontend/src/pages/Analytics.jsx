import { useEffect, useState } from "react";

import api from "../services/api";
import StatCard from "../components/StatCard";


function Analytics() {

    const [analytics, setAnalytics] =
        useState(null);

    const [loading, setLoading] =
        useState(true);

    const [error, setError] =
        useState("");

    const [modelStatus, setModelStatus] =
        useState(null);


    // ==================================================
    // LOAD ANALYTICS
    // ==================================================

    const loadAnalytics = async () => {

        try {

            setLoading(true);
            setError("");


            const response = await api.get("/analytics");


            setAnalytics(
                response.data
            );

            try {
                const modelResponse = await api.get(
                    "/ml-predictions/models/status"
                );
                setModelStatus(modelResponse.data);
            } catch (modelError) {
                console.error("Model metrics load error:", modelError);
                setModelStatus(null);
            }


        } catch (err) {

            console.error(
                "Analytics load error:",
                err
            );


            setError(
                err.response?.data?.message ||
                "Unable to load analytics."
            );


        } finally {

            setLoading(false);
        }
    };


    // ==================================================
    // INITIAL LOAD
    // ==================================================

    useEffect(() => {

        loadAnalytics();

    }, []);


    // ==================================================
    // HELPERS
    // ==================================================

    const formatMoney = value => {

        return Number(
            value || 0
        ).toLocaleString(
            "en-IN",
            {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            }
        );
    };


    const calculatePercentage = (
        value,
        total
    ) => {

        const current =
            Number(value || 0);

        const maximum =
            Number(total || 0);


        if (maximum === 0) {
            return 0;
        }


        return Math.min(
            100,
            Math.max(
                0,
                (
                    current /
                    maximum
                ) * 100
            )
        );
    };


    // ==================================================
    // LOADING
    // ==================================================

    if (loading) {

        return (

            <div className="message">

                Loading analytics...

            </div>
        );
    }


    // ==================================================
    // ERROR
    // ==================================================

    if (error) {

        return (

            <div>

                <div className="error-message">

                    {error}

                </div>


                <button
                    type="button"
                    className="primary-button"
                    onClick={loadAnalytics}
                >
                    Retry
                </button>

            </div>
        );
    }


    if (!analytics) {

        return (

            <div className="message">

                No analytics data available.

            </div>
        );
    }


    // ==================================================
    // VALUES
    // ==================================================

    const summary =
        analytics.summary || {};


    const admissions =
        analytics.admissionsByDepartment ||
        [];


    const bedOccupancy =
        analytics.bedOccupancy ||
        [];


    const doctorStatus =
        analytics.doctorStatus ||
        [];


    const emergencyStatus =
        analytics.emergencyStatus ||
        [];


    const labStatus =
        analytics.labStatus ||
        [];


    const billingStatus =
        analytics.billingStatus ||
        [];


    const medicineStatus =
        analytics.medicineStatus ||
        {};


    // ==================================================
    // TOTALS FOR DISTRIBUTIONS
    // ==================================================

    const totalDoctorStatus =
        doctorStatus.reduce(
            (sum, row) =>
                sum +
                Number(
                    row.DoctorCount || 0
                ),
            0
        );


    const totalEmergencyStatus =
        emergencyStatus.reduce(
            (sum, row) =>
                sum +
                Number(
                    row.EmergencyCount || 0
                ),
            0
        );


    const totalLabStatus =
        labStatus.reduce(
            (sum, row) =>
                sum +
                Number(
                    row.LabTestCount || 0
                ),
            0
        );

        const modelRows = Object.entries(modelStatus?.models || {});
        const metricRows = modelRows
            .map(([key, model]) => {
                const metadata = model.metadata || {};
                return [key, {
                    ...model,
                    modelName: model.modelName || metadata.modelName,
                    mae: model.mae ?? metadata.mae,
                    rmse: model.rmse ?? metadata.rmse,
                    r2: model.r2 ?? metadata.r2
                }];
            })
            .filter(([, model]) => Number.isFinite(Number(model.mae)));
        const metricMaximum = Math.max(...metricRows.map(([, model]) => Number(model.rmse || 0)), 1);
        const formatMetric = (value) => Number.isFinite(Number(value)) ? Number(value).toFixed(2) : "--";


    // ==================================================
    // JSX
    // ==================================================

    return (

        <div>


            {/* =========================================
                HEADER
            ========================================== */}

            <div className="page-header">


                <div>

                    <h1>
                        Analytics
                    </h1>


                    <p>
                        Hospital performance and
                        operational analytics
                    </p>

                </div>


                <button
                    type="button"
                    className="secondary-button"
                    onClick={loadAnalytics}
                >
                    Refresh
                </button>


            </div>


            {/* =========================================
                SUMMARY
            ========================================== */}

            <div className="dashboard-section">


                <div className="section-heading">

                    <h2>
                        Analytics Overview
                    </h2>

                </div>


                <div className="stats-grid">


                    <StatCard
                        title="Patients"
                        value={
                            summary.totalPatients ??
                            0
                        }
                        subtitle=
                            "Registered patients"
                    />


                    <StatCard
                        title="Admissions"
                        value={
                            summary.totalAdmissions ??
                            0
                        }
                        subtitle=
                            "Total admissions"
                    />


                    <StatCard
                        title="Beds"
                        value={
                            summary.totalBeds ??
                            0
                        }
                        subtitle=
                            "Hospital bed capacity"
                    />


                    <StatCard
                        title="Doctors"
                        value={
                            summary.totalDoctors ??
                            0
                        }
                        subtitle=
                            "Registered doctors"
                    />


                    <StatCard
                        title="Lab Tests"
                        value={
                            summary.totalLabTests ??
                            0
                        }
                        subtitle=
                            "Laboratory records"
                    />


                    <StatCard
                        title="Bills"
                        value={
                            summary.totalBills ??
                            0
                        }
                        subtitle=
                            "Billing records"
                    />


                    <StatCard
                        title="Revenue"
                        value={
                            `₹${formatMoney(
                                summary.revenueCollected
                            )}`
                        }
                        subtitle=
                            "Collected payments"
                    />


                </div>

            </div>

            <div className="analytics-visuals">
                <section className="visual-card">
                    <div className="visual-card-heading"><div><p className="eyebrow">CAPACITY SIGNAL</p><h2>Admissions mix</h2></div><span className="visual-value">{admissions.reduce((sum, row) => sum + Number(row.AdmissionCount || 0), 0)} total</span></div>
                    <div className="bar-chart">{admissions.slice(0, 7).map((row) => { const maximum = Math.max(...admissions.map((item) => Number(item.AdmissionCount || 0)), 1); return <div className="bar-column" key={row.DepartmentID}><div className="bar-value">{row.AdmissionCount}</div><div className="bar" style={{ height: `${Math.max(10, Number(row.AdmissionCount || 0) / maximum * 100)}%` }} /><span>{String(row.DepartmentName || "Dept").slice(0, 9)}</span></div>; })}</div>
                </section>
                <section className="visual-card">
                    <div className="visual-card-heading"><div><p className="eyebrow">WORKFORCE PULSE</p><h2>Doctor status</h2></div><span className="visual-value">{totalDoctorStatus} doctors</span></div>
                    <div className="donut-wrap"><div className="donut-chart" style={{ "--active": `${totalDoctorStatus ? Number(doctorStatus[0]?.DoctorCount || 0) / totalDoctorStatus * 360 : 0}deg` }}><strong>{totalDoctorStatus}</strong><span>registered</span></div><div className="legend-list">{doctorStatus.map((row, index) => <div key={row.Status}><i className={`legend-dot dot-${index % 3}`} /><span>{row.Status || "Unknown"}</span><strong>{row.DoctorCount}</strong></div>)}</div></div>
                </section>
            </div>

            <section className="model-metrics-panel">
                <div className="visual-card-heading"><div><p className="eyebrow">MODEL QUALITY</p><h2>Prediction accuracy</h2></div><span className="visual-value">Chronological test results</span></div>
                <div className="metric-grid">{metricRows.length === 0 ? <div className="metric-empty"><strong>Metrics need a service refresh</strong><span>Restart the ML API, then refresh this page to load saved MAE, RMSE and R² values.</span></div> : metricRows.map(([key, model], index) => <article className="metric-card" key={key}><div className="metric-card-top"><span className={`metric-swatch swatch-${index % 5}`} /><h3>{model.modelName || model.name || key}</h3></div><div className="metric-values"><div><strong>{formatMetric(model.mae)}</strong><span>MAE</span></div><div><strong>{formatMetric(model.rmse)}</strong><span>RMSE</span></div><div><strong>{formatMetric(model.r2)}</strong><span>R²</span></div></div><div className="metric-track"><i className={`metric-fill fill-${index % 5}`} style={{ width: `${Math.min(100, Number(model.rmse || 0) / metricMaximum * 100)}%` }} /></div></article>)}</div>
            </section>


            {/* =========================================
                ADMISSIONS BY DEPARTMENT
            ========================================== */}

            <div className="dashboard-section">


                <div className="section-heading">

                    <h2>
                        Admissions by Department
                    </h2>

                </div>


                <div className="table-container">

                    <table className="data-table">

                        <thead>

                            <tr>

                                <th>
                                    Department
                                </th>

                                <th>
                                    Admissions
                                </th>

                            </tr>

                        </thead>


                        <tbody>


                            {admissions.map(
                                row => (

                                    <tr
                                        key={
                                            row.DepartmentID
                                        }
                                    >

                                        <td>

                                            <strong>
                                                {
                                                    row.DepartmentName
                                                }
                                            </strong>

                                        </td>


                                        <td>
                                            {
                                                row.AdmissionCount
                                            }
                                        </td>


                                    </tr>

                                )
                            )}


                            {
                                admissions.length ===
                                    0 && (

                                    <tr>

                                        <td
                                            colSpan="2"
                                            className="empty-table"
                                        >
                                            No admission analytics.
                                        </td>

                                    </tr>
                                )
                            }


                        </tbody>

                    </table>

                </div>

            </div>


            {/* =========================================
                BED OCCUPANCY
            ========================================== */}

            <div className="dashboard-section">


                <div className="section-heading">

                    <h2>
                        Bed Occupancy by Department
                    </h2>

                </div>


                <div className="table-container">

                    <table className="data-table">

                        <thead>

                            <tr>

                                <th>
                                    Department
                                </th>

                                <th>
                                    Total
                                </th>

                                <th>
                                    Occupied
                                </th>

                                <th>
                                    Available
                                </th>

                                <th>
                                    ICU
                                </th>

                                <th>
                                    Occupancy
                                </th>

                            </tr>

                        </thead>


                        <tbody>


                            {bedOccupancy.map(
                                row => (

                                    <tr
                                        key={
                                            row.DepartmentID
                                        }
                                    >

                                        <td>

                                            <strong>
                                                {
                                                    row.DepartmentName
                                                }
                                            </strong>

                                        </td>


                                        <td>
                                            {
                                                row.TotalBeds
                                            }
                                        </td>


                                        <td>
                                            {
                                                row.OccupiedBeds
                                            }
                                        </td>


                                        <td>
                                            {
                                                row.AvailableBeds
                                            }
                                        </td>


                                        <td>
                                            {
                                                row.ICUBeds
                                            }
                                        </td>


                                        <td>

                                            <div
                                                style={{
                                                    minWidth:
                                                        "160px"
                                                }}
                                            >

                                                <div
                                                    style={{
                                                        display:
                                                            "flex",

                                                        justifyContent:
                                                            "space-between",

                                                        marginBottom:
                                                            "5px"
                                                    }}
                                                >

                                                    <span>
                                                        {
                                                            row.OccupancyRate
                                                        }%
                                                    </span>

                                                </div>


                                                <div
                                                    className=
                                                        "analytics-progress"
                                                >

                                                    <div
                                                        className=
                                                            "analytics-progress-fill"

                                                        style={{
                                                            width:
                                                                `${row.OccupancyRate}%`
                                                        }}
                                                    />

                                                </div>

                                            </div>

                                        </td>


                                    </tr>

                                )
                            )}


                        </tbody>

                    </table>

                </div>

            </div>


            {/* =========================================
                DISTRIBUTION GRIDS
            ========================================== */}

            <div className="dashboard-section">


                <div className="section-heading">

                    <h2>
                        Operational Distribution
                    </h2>

                </div>


                <div className="analytics-grid">


                    {/* DOCTORS */}

                    <div className="analytics-card">


                        <h3>
                            Doctor Status
                        </h3>


                        {doctorStatus.map(
                            row => (

                                <div
                                    className=
                                        "analytics-distribution-row"

                                    key={
                                        row.Status
                                    }
                                >

                                    <div className=
                                        "analytics-distribution-header"
                                    >

                                        <span>
                                            {
                                                row.Status
                                            }
                                        </span>


                                        <strong>
                                            {
                                                row.DoctorCount
                                            }
                                        </strong>

                                    </div>


                                    <div
                                        className=
                                            "analytics-progress"
                                    >

                                        <div
                                            className=
                                                "analytics-progress-fill"

                                            style={{

                                                width:
                                                    `${calculatePercentage(
                                                        row.DoctorCount,
                                                        totalDoctorStatus
                                                    )}%`

                                            }}
                                        />

                                    </div>

                                </div>

                            )
                        )}


                    </div>


                    {/* EMERGENCY */}

                    <div className="analytics-card">


                        <h3>
                            Emergency Status
                        </h3>


                        {emergencyStatus.map(
                            row => (

                                <div
                                    className=
                                        "analytics-distribution-row"

                                    key={
                                        row.Status
                                    }
                                >

                                    <div className=
                                        "analytics-distribution-header"
                                    >

                                        <span>
                                            {
                                                row.Status
                                            }
                                        </span>


                                        <strong>
                                            {
                                                row.EmergencyCount
                                            }
                                        </strong>

                                    </div>


                                    <div
                                        className=
                                            "analytics-progress"
                                    >

                                        <div
                                            className=
                                                "analytics-progress-fill"

                                            style={{

                                                width:
                                                    `${calculatePercentage(
                                                        row.EmergencyCount,
                                                        totalEmergencyStatus
                                                    )}%`

                                            }}
                                        />

                                    </div>

                                </div>

                            )
                        )}


                    </div>


                    {/* LAB TESTS */}

                    <div className="analytics-card">


                        <h3>
                            Lab Test Status
                        </h3>


                        {labStatus.map(
                            row => (

                                <div
                                    className=
                                        "analytics-distribution-row"

                                    key={
                                        row.Status
                                    }
                                >

                                    <div className=
                                        "analytics-distribution-header"
                                    >

                                        <span>
                                            {
                                                row.Status
                                            }
                                        </span>


                                        <strong>
                                            {
                                                row.LabTestCount
                                            }
                                        </strong>

                                    </div>


                                    <div
                                        className=
                                            "analytics-progress"
                                    >

                                        <div
                                            className=
                                                "analytics-progress-fill"

                                            style={{

                                                width:
                                                    `${calculatePercentage(
                                                        row.LabTestCount,
                                                        totalLabStatus
                                                    )}%`

                                            }}
                                        />

                                    </div>

                                </div>

                            )
                        )}


                    </div>


                </div>

            </div>


            {/* =========================================
                MEDICINES
            ========================================== */}

            <div className="dashboard-section">


                <div className="section-heading">

                    <h2>
                        Medicine Inventory
                    </h2>

                </div>


                <div className="stats-grid">


                    <StatCard
                        title="Normal Stock"
                        value={
                            medicineStatus.NormalStock ??
                            0
                        }
                        subtitle=
                            "Above reorder level"
                    />


                    <StatCard
                        title="Low Stock"
                        value={
                            medicineStatus.LowStock ??
                            0
                        }
                        subtitle=
                            "Needs replenishment"
                    />


                    <StatCard
                        title="Out of Stock"
                        value={
                            medicineStatus.OutOfStock ??
                            0
                        }
                        subtitle=
                            "Zero inventory"
                    />


                    <StatCard
                        title="Expired"
                        value={
                            medicineStatus.Expired ??
                            0
                        }
                        subtitle=
                            "Past expiry date"
                    />


                </div>

            </div>


            {/* =========================================
                BILLING
            ========================================== */}

            <div className="dashboard-section">


                <div className="section-heading">

                    <h2>
                        Billing Analytics
                    </h2>

                </div>


                <div className="table-container">

                    <table className="data-table">

                        <thead>

                            <tr>

                                <th>
                                    Status
                                </th>

                                <th>
                                    Bills
                                </th>

                                <th>
                                    Total Amount
                                </th>

                                <th>
                                    Paid Amount
                                </th>

                                <th>
                                    Outstanding
                                </th>

                            </tr>

                        </thead>


                        <tbody>


                            {billingStatus.map(
                                row => {

                                    const total =
                                        Number(
                                            row.TotalAmount ||
                                            0
                                        );

                                    const paid =
                                        Number(
                                            row.PaidAmount ||
                                            0
                                        );


                                    return (

                                        <tr
                                            key={
                                                row.Status
                                            }
                                        >

                                            <td>

                                                <strong>
                                                    {
                                                        row.Status
                                                    }
                                                </strong>

                                            </td>


                                            <td>
                                                {
                                                    row.BillCount
                                                }
                                            </td>


                                            <td>
                                                ₹
                                                {
                                                    formatMoney(
                                                        total
                                                    )
                                                }
                                            </td>


                                            <td>
                                                ₹
                                                {
                                                    formatMoney(
                                                        paid
                                                    )
                                                }
                                            </td>


                                            <td>
                                                ₹
                                                {
                                                    formatMoney(
                                                        total -
                                                        paid
                                                    )
                                                }
                                            </td>


                                        </tr>

                                    );
                                }
                            )}


                            {
                                billingStatus.length ===
                                    0 && (

                                    <tr>

                                        <td
                                            colSpan="5"
                                            className="empty-table"
                                        >
                                            No billing analytics.
                                        </td>

                                    </tr>
                                )
                            }


                        </tbody>

                    </table>

                </div>

            </div>


        </div>
    );
}


export default Analytics;