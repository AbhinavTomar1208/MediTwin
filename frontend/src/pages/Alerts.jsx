import { useEffect, useMemo, useState } from "react";

import api from "../services/api";

function buildForecastAlerts(predictions = {}) {
    const alerts = [];
    const beds = predictions.beds;
    const bedCapacity = Number(beds?.total_bed_capacity) || 0;
    const bedUpper = Number(beds?.confidence_interval?.[1]);
    const bedRisk = bedCapacity > 0 && Number.isFinite(bedUpper)
        ? Math.max(Number(beds.predicted_utilization_percent) || 0, (bedUpper / bedCapacity) * 100)
        : Number(beds?.predicted_utilization_percent) || 0;

    if (bedRisk >= 75) {
        alerts.push({
            id: "forecast-bed-capacity",
            type: "Forecast",
            severity: bedRisk >= 90 ? "Critical" : "Warning",
            title: "Projected bed capacity pressure",
            message: `The next-day upper estimate indicates ${Math.round(bedRisk)}% staffed-bed utilization.`,
            target: "Hospital beds"
        });
    }

    const icu = predictions.icu;
    const icuCapacity = Number(icu?.icu_capacity) || 0;
    const icuUpper = Number(icu?.confidence_interval?.[1]);
    const icuRisk = icuCapacity > 0 && Number.isFinite(icuUpper)
        ? (icuUpper / icuCapacity) * 100
        : Number(icu?.predicted_utilization_percent) || 0;

    if (icuRisk >= 85) {
        alerts.push({
            id: "forecast-icu-capacity",
            type: "Forecast",
            severity: icuRisk >= 100 ? "Critical" : "Warning",
            title: "Projected ICU capacity pressure",
            message: `The next-day upper estimate indicates ${Math.round(icuRisk)}% ICU utilization.`,
            target: "ICU"
        });
    }

    const emergency = predictions.emergency;
    const emergencyUpper = Number(emergency?.confidence_interval?.[1]);
    if (Number.isFinite(emergencyUpper) && emergencyUpper >= 28) {
        alerts.push({
            id: "forecast-emergency-demand",
            type: "Forecast",
            severity: emergencyUpper >= 35 ? "Critical" : "Warning",
            title: "Projected emergency demand",
            message: `The next-day upper estimate reaches ${Math.round(emergencyUpper)} visits.`,
            target: "Emergency department"
        });
    }

    (predictions.medicines?.medicines || []).forEach((medicine) => {
        if (!["OUT OF STOCK", "REORDER"].includes(medicine.stock_status)) return;
        alerts.push({
            id: `forecast-medicine-${medicine.medicine_id}`,
            type: "Forecast",
            severity: medicine.stock_status === "OUT OF STOCK" ? "Critical" : "Warning",
            title: `${medicine.medicine_name} stock forecast`,
            message: `${medicine.stock_status}; forecast remaining stock is ${medicine.stock_after_demand}.`,
            target: medicine.medicine_name
        });
    });

    return alerts;
}


function Alerts() {

    const [alerts, setAlerts] =
        useState([]);

    const [summary, setSummary] =
        useState({
            total: 0,
            critical: 0,
            warning: 0,
            info: 0
        });

    const [loading, setLoading] =
        useState(true);

    const [error, setError] =
        useState("");

    const [search, setSearch] =
        useState("");

    const [severityFilter, setSeverityFilter] =
        useState("All");

    const [typeFilter, setTypeFilter] =
        useState("All");


    // ==================================================
    // LOAD
    // ==================================================

    const loadAlerts = async () => {

        try {

            setLoading(true);
            setError("");


            const [response, predictionResponse] = await Promise.allSettled([
                api.get("/alerts"),
                api.get("/ml-predictions")
            ]);
            if (response.status !== "fulfilled") throw response.reason;

            const operationalAlerts = response.value.data.alerts || [];
            const predictions = predictionResponse.status === "fulfilled"
                ? predictionResponse.value.data.predictions || {}
                : {};
            const combinedAlerts = [
                ...operationalAlerts,
                ...buildForecastAlerts(predictions)
            ];

            setAlerts(combinedAlerts);
            setSummary({
                total: combinedAlerts.length,
                critical: combinedAlerts.filter((alert) => alert.severity === "Critical").length,
                warning: combinedAlerts.filter((alert) => alert.severity === "Warning").length,
                info: combinedAlerts.filter((alert) => alert.severity === "Info").length
            });


        } catch (err) {

            console.error(
                "Alert load error:",
                err
            );


            setError(
                err.response?.data?.message ||
                "Unable to load alerts."
            );


        } finally {

            setLoading(false);
        }
    };


    // ==================================================
    // INITIAL LOAD
    // ==================================================

    useEffect(() => {

        loadAlerts();

    }, []);


    // ==================================================
    // TYPE LIST
    // ==================================================

    const alertTypes =
        useMemo(
            () => {

                return [
                    ...new Set(
                        alerts
                            .map(
                                alert =>
                                    alert.type
                            )
                            .filter(Boolean)
                    )
                ].sort();

            },
            [alerts]
        );


    // ==================================================
    // FILTER
    // ==================================================

    const filteredAlerts =
        useMemo(
            () => {

                const text =
                    search
                        .trim()
                        .toLowerCase();


                return alerts.filter(
                    alert => {

                        const matchesSearch =
                            !text ||

                            String(
                                alert.title ||
                                ""
                            )
                                .toLowerCase()
                                .includes(text)

                            ||

                            String(
                                alert.message ||
                                ""
                            )
                                .toLowerCase()
                                .includes(text)

                            ||

                            String(
                                alert.target ||
                                ""
                            )
                                .toLowerCase()
                                .includes(text);


                        const matchesSeverity =
                            severityFilter ===
                                "All"

                            ||

                            alert.severity ===
                                severityFilter;


                        const matchesType =
                            typeFilter ===
                                "All"

                            ||

                            alert.type ===
                                typeFilter;


                        return (
                            matchesSearch &&
                            matchesSeverity &&
                            matchesType
                        );
                    }
                );

            },
            [
                alerts,
                search,
                severityFilter,
                typeFilter
            ]
        );


    // ==================================================
    // CSS CLASS
    // ==================================================

    const getSeverityClass =
        severity => {

            const value =
                String(
                    severity || ""
                )
                    .trim()
                    .toLowerCase();


            if (value === "critical") {
                return "alert-critical";
            }


            if (value === "warning") {
                return "alert-warning";
            }


            return "alert-info";
        };


    // ==================================================
    // LOADING
    // ==================================================

    if (loading) {

        return (

            <div className="message">

                Loading alerts...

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
                    onClick={loadAlerts}
                >
                    Retry
                </button>

            </div>
        );
    }


    // ==================================================
    // JSX
    // ==================================================

    return (

        <div>


            {/* HEADER */}

            <div className="page-header">

                <div>

                    <h1>
                        Alerts
                    </h1>


                    <p>
                        Real-time hospital operational
                        warnings and notifications
                    </p>

                </div>


                <button
                    type="button"
                    className="secondary-button"
                    onClick={loadAlerts}
                >
                    Refresh Alerts
                </button>

            </div>


            {/* SUMMARY */}

            <div className="bed-summary">


                <div className="mini-stat-card">

                    <span>
                        Total Alerts
                    </span>

                    <strong>
                        {summary.total}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        Critical
                    </span>

                    <strong>
                        {summary.critical}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        Warning
                    </span>

                    <strong>
                        {summary.warning}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        Information
                    </span>

                    <strong>
                        {summary.info}
                    </strong>

                </div>


            </div>


            {/* FILTERS */}

            <div className="bed-toolbar">


                <input
                    className="search-input"
                    type="text"
                    placeholder=
                        "Search alerts..."
                    value={search}
                    onChange={
                        event =>
                            setSearch(
                                event.target.value
                            )
                    }
                />


                <select
                    className="filter-select"
                    value={severityFilter}
                    onChange={
                        event =>
                            setSeverityFilter(
                                event.target.value
                            )
                    }
                >

                    <option value="All">
                        All Severity
                    </option>

                    <option value="Critical">
                        Critical
                    </option>

                    <option value="Warning">
                        Warning
                    </option>

                    <option value="Info">
                        Info
                    </option>

                </select>


                <select
                    className="filter-select"
                    value={typeFilter}
                    onChange={
                        event =>
                            setTypeFilter(
                                event.target.value
                            )
                    }
                >

                    <option value="All">
                        All Types
                    </option>


                    {alertTypes.map(
                        type => (

                            <option
                                key={type}
                                value={type}
                            >
                                {type}
                            </option>

                        )
                    )}


                </select>


            </div>


            {/* ALERTS */}

            <div className="alerts-list">


                {filteredAlerts.length ===
                0 ? (

                    <div className="alerts-empty">

                        No alerts match the
                        selected filters.

                    </div>

                ) : (

                    filteredAlerts.map(
                        alert => (

                            <div
                                key={alert.id}

                                className={
                                    `alert-card ${getSeverityClass(
                                        alert.severity
                                    )}`
                                }
                            >


                                <div className="alert-card-header">


                                    <div>

                                        <span className="alert-type">

                                            {alert.type}

                                        </span>


                                        <h3>

                                            {alert.title}

                                        </h3>

                                    </div>


                                    <span
                                        className={
                                            `alert-severity ${getSeverityClass(
                                                alert.severity
                                            )}`
                                        }
                                    >

                                        {alert.severity}

                                    </span>


                                </div>


                                <p className="alert-message">

                                    {alert.message}

                                </p>


                                {alert.target && (

                                    <div className="alert-target">

                                        <strong>
                                            Target:
                                        </strong>

                                        {" "}

                                        {alert.target}

                                    </div>

                                )}


                            </div>

                        )
                    )

                )}


            </div>


        </div>
    );
}


export default Alerts;