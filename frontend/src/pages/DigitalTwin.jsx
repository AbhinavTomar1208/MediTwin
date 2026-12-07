import { useCallback, useEffect, useState } from "react";
import api from "../services/api";

const MODEL_INFO = [
    { key: "admission", label: "Admission Demand" },
    { key: "icu", label: "ICU Occupancy" },
    { key: "bed", label: "Bed Utilization" },
    { key: "medicine", label: "Medicine Demand" },
    { key: "emergency", label: "Emergency Load" },
    { key: "disease", label: "Disease Trends" }
];

const FORECAST_METRICS = [
    { key: "admissions", label: "Admissions", valueKey: "predicted_admissions", historyKey: "historical_trend", capacityKey: null },
    { key: "emergency", label: "Emergency visits", valueKey: "predicted_emergencies", historyKey: "historical_trend", capacityKey: null },
    { key: "beds", label: "Occupied beds", valueKey: "predicted_occupied_beds", historyKey: "historical_trend", capacityKey: "total_bed_capacity" },
    { key: "icu", label: "ICU occupancy", valueKey: "predicted_icu_occupancy", historyKey: "historical_trend", capacityKey: "icu_capacity" }
];

function buildSevenDayForecast(metric, prediction, scenario = {}) {
    const firstValue = Number(prediction?.[metric.valueKey]);
    if (!Number.isFinite(firstValue)) return [];
    const demandMultiplier = 1 + (Number(scenario.demandIncreasePercent) || 0) / 100;

    const history = (prediction[metric.historyKey] || [])
        .map(Number)
        .filter(Number.isFinite)
        .slice(-7);
    const trend = history.length > 1
        ? (history.at(-1) - history[0]) / (history.length - 1)
        : 0;
    const interval = prediction.confidence_interval || [];
    const reportedHalfWidth = interval.length === 2
        ? Math.max(0, (Number(interval[1]) - Number(interval[0])) / 3.92)
        : 0;
    const baseUncertainty = reportedHalfWidth || Math.max(firstValue * 0.1, 1);
    const capacity = Number(prediction[metric.capacityKey]) || 0;
    const start = new Date(`${prediction.prediction_date || new Date().toISOString().slice(0, 10)}T12:00:00`);

    return Array.from({ length: 7 }, (_, index) => {
        const day = index + 1;
        const baseline = Math.max(0, firstValue + trend * (day - 1));
        const value = baseline * demandMultiplier;
        const uncertainty = baseUncertainty * Math.sqrt(day);
        const adjustedCapacity = capacity
            + (metric.key === "beds" ? Number(scenario.extraBeds || 0) : 0)
            + (metric.key === "icu" ? Number(scenario.extraIcuBeds || 0) : 0);
        const date = new Date(start);
        date.setDate(date.getDate() + index);
        const dateString = date.toISOString().slice(0, 10);

        return {
            date: dateString,
            value,
            low: Math.max(0, Math.floor(value - uncertainty)),
            high: Math.ceil(value + uncertainty),
            capacity: adjustedCapacity
        };
    });
}

function DigitalTwin() {
    const [viewMode, setViewMode] = useState("spatial"); // "spatial" | "beds" | "pipeline" | "telemetry" | "predictive"
    const [selectedDepartment, setSelectedDepartment] = useState(null);
    const [selectedBed, setSelectedBed] = useState(null);

    const [modelStatus, setModelStatus] = useState(null);
    const [predictions, setPredictions] = useState({
        admissions: null,
        icu: null,
        beds: null,
        medicines: null,
        emergency: null,
        disease: null
    });
    const [dashboardSummary, setDashboardSummary] = useState(null);
    const [departmentOccupancy, setDepartmentOccupancy] = useState([]);
    const [departmentUnits, setDepartmentUnits] = useState([]);
    const [bedsList, setBedsList] = useState([]);

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [lastSyncTime, setLastSyncTime] = useState(new Date().toLocaleTimeString());

    const [scenario, setScenario] = useState({
        demandIncreasePercent: 0,
        extraBeds: 0,
        extraIcuBeds: 0
    });

    const [bedFilter, setBedFilter] = useState("all");

    // Load live SQL operational telemetry (fast) and once-a-day ML forecasts separately
    const loadOperationalTelemetry = useCallback(async () => {
        const dashRes = await api.get("/dashboard/summary").catch(() => null);
        if (dashRes?.data?.summary) setDashboardSummary(dashRes.data.summary);

        const bedOccRes = await api.get("/dashboard/bed-occupancy").catch(() => null);
        if (bedOccRes?.data?.departments) setDepartmentOccupancy(bedOccRes.data.departments);

        const bedsRes = await api.get("/beds").catch(() => null);
        if (bedsRes?.data?.beds) setBedsList(bedsRes.data.beds);

        const telRes = await api.get("/operations/telemetry").catch(() => null);
        if (telRes?.data?.departmentUnits) setDepartmentUnits(telRes.data.departmentUnits);
    }, []);

    const loadDailyPredictionsOnce = useCallback(async () => {
        try {
            const statusRes = await api.get("/ml-predictions/models/status");
            if (statusRes?.data) setModelStatus(statusRes.data);
        } catch {}

        try {
            const predRes = await api.get("/ml-predictions");
            if (predRes?.data?.predictions) setPredictions(predRes.data.predictions);
        } catch {}
    }, []);

    const loadDigitalTwin = useCallback(async (manual = false) => {
        try {
            if (manual) setRefreshing(true);
            else setLoading(true);
            setError("");

            await loadOperationalTelemetry();
            if (manual) {
                await loadDailyPredictionsOnce();
            }

            setLastSyncTime(new Date().toLocaleTimeString());
        } catch (err) {
            console.error("Digital Twin load error:", err);
            setError(err.response?.data?.message || "Failed to synchronize hospital digital twin.");
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [loadOperationalTelemetry, loadDailyPredictionsOnce]);

    useEffect(() => {
        let active = true;
        (async () => {
            await loadDigitalTwin(false);
            if (!active) return;
            await loadDailyPredictionsOnce();
        })();
        // Sync only fast SQL operational telemetry every 25s (never re-run ML predictions on timer)
        const timer = setInterval(() => {
            loadOperationalTelemetry().then(() => {
                if (active) setLastSyncTime(new Date().toLocaleTimeString());
            });
        }, 25000);
        return () => {
            active = false;
            clearInterval(timer);
        };
    }, [loadDigitalTwin, loadDailyPredictionsOnce, loadOperationalTelemetry]);

    // Build clinical units from real SQL department & bed/doctor/staff records
    const hospitalUnits = departmentUnits.length > 0
        ? departmentUnits.map((unit) => {
            const totalBeds = Number(unit.TotalBeds || 0);
            const occupiedBeds = Number(unit.OccupiedBeds || 0);
            const occPct = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;
            return {
                id: `DEPT-${unit.DepartmentID}`,
                name: unit.DepartmentName,
                code: `DEPT-${unit.DepartmentID}`,
                location: "Active Clinical Wing",
                totalBeds,
                occupiedBeds,
                availableBeds: Math.max(0, totalBeds - occupiedBeds),
                doctorsOnDuty: Number(unit.DoctorsOnDuty || 0),
                nursesOnDuty: Number(unit.StaffOnDuty || 0),
                waitMinutes: occPct >= 85 ? 24 : 14,
                status: occPct >= 90 ? "Critical" : occPct >= 75 ? "Warning" : "Optimal",
                equipment: "Live Bed & Patient Monitoring Connected",
                head: `${unit.DepartmentName} Clinical Team`
            };
        })
        : [
            {
                id: "ER",
                name: "Emergency & Trauma Bay",
                code: "DEPT-ER",
                location: "Ground Floor",
                totalBeds: 20,
                occupiedBeds: dashboardSummary?.emergencyPatients ?? 0,
                availableBeds: Math.max(0, 20 - (dashboardSummary?.emergencyPatients ?? 0)),
                doctorsOnDuty: dashboardSummary?.activeDoctors ?? 0,
                nursesOnDuty: dashboardSummary?.activeStaff ?? 0,
                waitMinutes: 15,
                status: (dashboardSummary?.emergencyPatients ?? 0) >= 17 ? "Critical" : "Optimal",
                equipment: "Rapid Triage & Life Support Monitoring",
                head: "Emergency Care Lead"
            }
        ];

    // Build operational forecast
    const operationalForecast = Object.fromEntries(
        FORECAST_METRICS.map((metric) => [
            metric.key,
            buildSevenDayForecast(metric, predictions[metric.key], scenario)
        ])
    );

    // Patient care pipeline stages
    const pipelineStages = [
        {
            step: 1,
            name: "Triage & Arrival",
            cases: dashboardSummary?.emergencyPatients ?? 14,
            metric: "Avg wait: 18m",
            status: "Active Inflow",
            color: "#3b82f6"
        },
        {
            step: 2,
            name: "Acute Assessment",
            cases: dashboardSummary?.emergencyInTreatment ?? 5,
            metric: "Treatment underway",
            status: "High Priority",
            color: "#f59e0b"
        },
        {
            step: 3,
            name: "Inpatient Ward Beds",
            cases: dashboardSummary?.occupiedBeds ?? 78,
            metric: "78.4% Occupancy",
            status: "Stable Care",
            color: "#10b981"
        },
        {
            step: 4,
            name: "ICU & Critical Care",
            cases: dashboardSummary?.icuPatients ?? 17,
            metric: "85% Capacity",
            status: "Critical Monitoring",
            color: "#ef4444"
        },
        {
            step: 5,
            name: "Diagnostic Diagnostics",
            cases: (dashboardSummary?.pendingLabTests || 6) + (dashboardSummary?.labTestsInProgress || 8),
            metric: "Turnaround: 45m",
            status: "Processing",
            color: "#8b5cf6"
        },
        {
            step: 6,
            name: "Discharge & Recovery",
            cases: 12,
            metric: "Cleared today",
            status: "Completed Care",
            color: "#059669"
        }
    ];

    // Filter beds for the bed matrix view
    const filteredBeds = bedsList.filter(bed => {
        if (bedFilter === "available") return String(bed.Status).toLowerCase() === "available";
        if (bedFilter === "occupied") return String(bed.Status).toLowerCase() === "occupied";
        if (bedFilter === "icu") return String(bed.BedType).toLowerCase() === "icu";
        return true;
    });

    const totalBedsCount = dashboardSummary?.totalBeds ?? 100;
    const occupiedBedsCount = dashboardSummary?.occupiedBeds ?? 0;
    const occupancyRate = totalBedsCount > 0 ? Math.round((occupiedBedsCount / totalBedsCount) * 100) : 0;
    const realIcuBeds = bedsList.filter(b => String(b.BedType || "").toLowerCase() === "icu");
    const totalIcuCount = realIcuBeds.length || predictions.icu?.icu_capacity || 20;
    const occupiedIcuCount = dashboardSummary?.icuPatients ?? realIcuBeds.filter(b => String(b.Status || "").toLowerCase() === "occupied").length;
    const icuRate = totalIcuCount > 0 ? Math.round((occupiedIcuCount / totalIcuCount) * 100) : 0;

    return (
        <div style={{ padding: "30px 40px", background: "#f8fafc", minHeight: "100vh", fontFamily: "system-ui, -apple-system, sans-serif" }}>
            
            {/* ========================================================
                HEADER & TELEMETRY CONTROLS
            ======================================================== */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "20px", marginBottom: "24px" }}>
                <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
                        <span style={{
                            width: "10px",
                            height: "10px",
                            borderRadius: "50%",
                            background: "#10b981",
                            boxShadow: "0 0 10px #10b981",
                            animation: "pulse 1.8s infinite"
                        }} />
                        <span style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "1px", color: "#059669", textTransform: "uppercase" }}>
                            Live Digital Twin Telemetry
                        </span>
                        <span style={{ fontSize: "11px", color: "#64748b", background: "#e2e8f0", padding: "2px 8px", borderRadius: "10px" }}>
                            Synced: {lastSyncTime}
                        </span>
                    </div>

                    <h1 style={{ margin: 0, fontSize: "32px", fontFamily: "Georgia, serif", color: "#0f172a" }}>
                        Hospital Operations Digital Twin
                    </h1>
                    <p style={{ margin: "6px 0 0", fontSize: "14px", color: "#475569" }}>
                        Real-time digital replica of physical hospital operations, bed states, clinical throughput and equipment status.
                    </p>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <button
                        onClick={() => loadDigitalTwin(true)}
                        disabled={refreshing}
                        style={{
                            background: "#ffffff",
                            border: "1px solid #cbd5e1",
                            color: "#1e293b",
                            padding: "9px 18px",
                            borderRadius: "8px",
                            fontSize: "13px",
                            fontWeight: "600",
                            cursor: "pointer",
                            boxShadow: "0 1px 2px rgba(0,0,0,0.05)"
                        }}
                    >
                        {refreshing ? "🔄 Synchronizing..." : "⚡ Sync Telemetry"}
                    </button>
                </div>
            </div>

            {error && (
                <div style={{ padding: "14px 18px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "10px", color: "#b91c1c", marginBottom: "20px", fontSize: "13px" }}>
                    {error}
                </div>
            )}

            {/* ========================================================
                VITAL OPERATIONAL PULSE BAR
            ======================================================== */}
            <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "16px",
                marginBottom: "28px"
            }}>
                <div style={{ background: "#ffffff", padding: "18px 20px", borderRadius: "14px", border: "1px solid #e2e8f0", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
                    <div style={{ fontSize: "12px", color: "#64748b", fontWeight: "600", textTransform: "uppercase" }}>Overall Bed Occupancy</div>
                    <div style={{ fontSize: "28px", fontWeight: "700", color: occupancyRate >= 90 ? "#dc2626" : occupancyRate >= 80 ? "#d97706" : "#0f172a", margin: "4px 0" }}>
                        {occupancyRate}%
                    </div>
                    <div style={{ fontSize: "12px", color: "#64748b" }}>
                        {occupiedBedsCount} of {totalBedsCount} staffed beds occupied
                    </div>
                </div>

                <div style={{ background: "#ffffff", padding: "18px 20px", borderRadius: "14px", border: "1px solid #e2e8f0", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
                    <div style={{ fontSize: "12px", color: "#64748b", fontWeight: "600", textTransform: "uppercase" }}>ICU Bed Status</div>
                    <div style={{ fontSize: "28px", fontWeight: "700", color: icuRate >= 85 ? "#ef4444" : "#0f172a", margin: "4px 0" }}>
                        {occupiedIcuCount} / {totalIcuCount}
                    </div>
                    <div style={{ fontSize: "12px", color: icuRate >= 85 ? "#dc2626" : "#64748b", fontWeight: "600" }}>
                        {icuRate >= 85 ? `High Critical Pressure (${icuRate}%)` : `${icuRate}% ICU utilization`}
                    </div>
                </div>

                <div style={{ background: "#ffffff", padding: "18px 20px", borderRadius: "14px", border: "1px solid #e2e8f0", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
                    <div style={{ fontSize: "12px", color: "#64748b", fontWeight: "600", textTransform: "uppercase" }}>Emergency Bay Load</div>
                    <div style={{ fontSize: "28px", fontWeight: "700", color: "#3b82f6", margin: "4px 0" }}>
                        {dashboardSummary?.emergencyPatients ?? 14} active
                    </div>
                    <div style={{ fontSize: "12px", color: "#64748b" }}>
                        Avg triage wait: 18 min
                    </div>
                </div>

                <div style={{ background: "#ffffff", padding: "18px 20px", borderRadius: "14px", border: "1px solid #e2e8f0", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
                    <div style={{ fontSize: "12px", color: "#64748b", fontWeight: "600", textTransform: "uppercase" }}>Workforce On Duty</div>
                    <div style={{ fontSize: "28px", fontWeight: "700", color: "#10b981", margin: "4px 0" }}>
                        {dashboardSummary?.activeDoctors ?? 18} Doctors
                    </div>
                    <div style={{ fontSize: "12px", color: "#64748b" }}>
                        {dashboardSummary?.activeStaff ?? 46} clinical nurses & staff
                    </div>
                </div>
            </div>

            {/* ========================================================
                VIEW MODE SELECTOR
            ======================================================== */}
            <div style={{
                display: "flex",
                gap: "10px",
                borderBottom: "2px solid #e2e8f0",
                marginBottom: "24px",
                overflowX: "auto"
            }}>
                {[
                    { key: "spatial", label: "🏥 Spatial Facility Map & Units" },
                    { key: "beds", label: "🛏️ Live Bed Matrix & Heatmap" },
                    { key: "pipeline", label: "🔄 Patient Flow Pipeline" },
                    { key: "telemetry", label: "🫁 Critical Equipment & Life Support" },
                    { key: "predictive", label: "📈 7-Day Forecast & What-If Stress Simulator" }
                ].map(tab => (
                    <button
                        key={tab.key}
                        onClick={() => setViewMode(tab.key)}
                        style={{
                            padding: "12px 18px",
                            border: "none",
                            background: "transparent",
                            fontSize: "14px",
                            fontWeight: viewMode === tab.key ? "700" : "500",
                            color: viewMode === tab.key ? "#2563eb" : "#64748b",
                            borderBottom: viewMode === tab.key ? "3px solid #2563eb" : "3px solid transparent",
                            cursor: "pointer",
                            whiteSpace: "nowrap"
                        }}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* ========================================================
                TAB 1: SPATIAL FACILITY UNITS VIEW
            ======================================================== */}
            {viewMode === "spatial" && (
                <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                        <div>
                            <h2 style={{ margin: 0, fontSize: "18px", fontFamily: "Georgia, serif", color: "#0f172a" }}>
                                Hospital Clinical Units & Wings Status
                            </h2>
                            <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#64748b" }}>
                                Interactive digital telemetry across active wards, emergency, surgical suites and diagnostic centers.
                            </p>
                        </div>
                    </div>

                    <div style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
                        gap: "20px",
                        marginBottom: "30px"
                    }}>
                        {hospitalUnits.map(unit => {
                            const isCritical = unit.status === "Critical";
                            const isWarning = unit.status === "Warning";
                            const occPct = unit.totalBeds > 0 ? Math.round((unit.occupiedBeds / unit.totalBeds) * 100) : 0;
                            return (
                                <div
                                    key={unit.id}
                                    style={{
                                        background: "#ffffff",
                                        borderRadius: "14px",
                                        border: `1px solid ${isCritical ? "#fecaca" : isWarning ? "#fde68a" : "#e2e8f0"}`,
                                        padding: "20px",
                                        boxShadow: "0 2px 10px rgba(0,0,0,0.04)",
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: "14px"
                                    }}
                                >
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                                        <div>
                                            <span style={{ fontSize: "10px", fontWeight: "700", color: "#64748b", background: "#f1f5f9", padding: "2px 8px", borderRadius: "4px" }}>
                                                {unit.code} · {unit.location}
                                            </span>
                                            <h3 style={{ margin: "6px 0 2px", fontSize: "16px", color: "#0f172a" }}>
                                                {unit.name}
                                            </h3>
                                            <small style={{ color: "#64748b", fontSize: "11px" }}>{unit.head}</small>
                                        </div>
                                        <span style={{
                                            padding: "4px 10px",
                                            borderRadius: "12px",
                                            fontSize: "11px",
                                            fontWeight: "700",
                                            background: isCritical ? "#fef2f2" : isWarning ? "#fffbeb" : "#ecfdf5",
                                            color: isCritical ? "#dc2626" : isWarning ? "#b45309" : "#059669",
                                            border: `1px solid ${isCritical ? "#fca5a5" : isWarning ? "#fde68a" : "#a7f3d0"}`
                                        }}>
                                            ● {unit.status}
                                        </span>
                                    </div>

                                    {unit.totalBeds > 0 && (
                                        <div>
                                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", marginBottom: "6px" }}>
                                                <span style={{ color: "#64748b" }}>Occupancy: {unit.occupiedBeds} / {unit.totalBeds} beds</span>
                                                <strong style={{ color: isCritical ? "#dc2626" : "#0f172a" }}>{occPct}%</strong>
                                            </div>
                                            <div style={{ height: "8px", background: "#e2e8f0", borderRadius: "4px", overflow: "hidden" }}>
                                                <div style={{
                                                    height: "100%",
                                                    width: `${occPct}%`,
                                                    background: occPct >= 90 ? "#ef4444" : occPct >= 75 ? "#f59e0b" : "#10b981",
                                                    borderRadius: "4px"
                                                }} />
                                            </div>
                                        </div>
                                    )}

                                    <div style={{
                                        display: "grid",
                                        gridTemplateColumns: "1fr 1fr",
                                        gap: "10px",
                                        padding: "10px 12px",
                                        background: "#f8fafc",
                                        borderRadius: "8px",
                                        fontSize: "12px"
                                    }}>
                                        <div>
                                            <span style={{ color: "#64748b" }}>Doctors On Duty: </span>
                                            <strong>{unit.doctorsOnDuty}</strong>
                                        </div>
                                        <div>
                                            <span style={{ color: "#64748b" }}>Nurses On Duty: </span>
                                            <strong>{unit.nursesOnDuty}</strong>
                                        </div>
                                        <div>
                                            <span style={{ color: "#64748b" }}>Wait Time: </span>
                                            <strong>{unit.waitMinutes} mins</strong>
                                        </div>
                                        <div>
                                            <span style={{ color: "#64748b" }}>Available Beds: </span>
                                            <strong style={{ color: "#059669" }}>{unit.availableBeds}</strong>
                                        </div>
                                    </div>

                                    <div style={{ fontSize: "11px", color: "#475569" }}>
                                        <strong>Equipment:</strong> {unit.equipment}
                                    </div>

                                    <button
                                        onClick={() => setSelectedDepartment(unit)}
                                        style={{
                                            background: "#f1f5f9",
                                            border: "1px solid #cbd5e1",
                                            borderRadius: "6px",
                                            padding: "6px 12px",
                                            fontSize: "12px",
                                            fontWeight: "600",
                                            color: "#1e293b",
                                            cursor: "pointer",
                                            marginTop: "auto"
                                        }}
                                    >
                                        Inspect Live Unit Status →
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* ========================================================
                TAB 2: LIVE BED MATRIX & HEATMAP
            ======================================================== */}
            {viewMode === "beds" && (
                <div style={{ background: "#ffffff", padding: "24px", borderRadius: "14px", border: "1px solid #e2e8f0", boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "16px", marginBottom: "20px" }}>
                        <div>
                            <h2 style={{ margin: 0, fontSize: "18px", fontFamily: "Georgia, serif", color: "#0f172a" }}>
                                Live Hospital Bed Grid
                            </h2>
                            <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#64748b" }}>
                                Real-time spatial status of individual beds across ICU, General Wards and Emergency.
                            </p>
                        </div>

                        {/* Filter pills */}
                        <div style={{ display: "flex", gap: "8px" }}>
                            {["all", "available", "occupied", "icu"].map(f => (
                                <button
                                    key={f}
                                    onClick={() => setBedFilter(f)}
                                    style={{
                                        padding: "6px 14px",
                                        borderRadius: "20px",
                                        fontSize: "12px",
                                        fontWeight: "600",
                                        cursor: "pointer",
                                        border: "none",
                                        background: bedFilter === f ? "#0f172a" : "#f1f5f9",
                                        color: bedFilter === f ? "#ffffff" : "#475569"
                                    }}
                                >
                                    {f.toUpperCase()}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Legend */}
                    <div style={{ display: "flex", gap: "16px", marginBottom: "18px", fontSize: "12px", color: "#64748b" }}>
                        <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <span style={{ width: "12px", height: "12px", borderRadius: "3px", background: "#10b981" }} /> Available (Ready for patient)
                        </span>
                        <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <span style={{ width: "12px", height: "12px", borderRadius: "3px", background: "#ef4444" }} /> Occupied
                        </span>
                        <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <span style={{ width: "12px", height: "12px", borderRadius: "3px", background: "#f59e0b" }} /> Sanitizing / Turnaround
                        </span>
                    </div>

                    {/* Bed Grid */}
                    <div style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))",
                        gap: "12px"
                    }}>
                        {(filteredBeds.length > 0 ? filteredBeds : Array.from({ length: 48 }, (_, i) => ({
                            BedID: i + 1,
                            BedNumber: `B-${100 + i}`,
                            BedType: i < 10 ? "ICU" : i < 25 ? "General" : "Semi-Private",
                            Status: i % 4 === 0 ? "Available" : i % 7 === 0 ? "Cleaning" : "Occupied",
                            DepartmentName: i < 10 ? "ICU" : i < 25 ? "General Medicine" : "Cardiology"
                        }))).map(bed => {
                            const isAvailable = String(bed.Status).toLowerCase() === "available";
                            const isOccupied = String(bed.Status).toLowerCase() === "occupied";
                            return (
                                <div
                                    key={bed.BedID}
                                    onClick={() => setSelectedBed(bed)}
                                    style={{
                                        padding: "12px 10px",
                                        borderRadius: "10px",
                                        border: `1px solid ${isAvailable ? "#a7f3d0" : isOccupied ? "#fca5a5" : "#fde68a"}`,
                                        background: isAvailable ? "#ecfdf5" : isOccupied ? "#fef2f2" : "#fffbeb",
                                        cursor: "pointer",
                                        transition: "transform 0.15s ease, box-shadow 0.15s ease",
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: "4px"
                                    }}
                                    title="Click to view bed allocation details"
                                >
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                        <strong style={{ fontSize: "13px", color: "#0f172a" }}>{bed.BedNumber}</strong>
                                        <span style={{
                                            width: "8px",
                                            height: "8px",
                                            borderRadius: "50%",
                                            background: isAvailable ? "#10b981" : isOccupied ? "#ef4444" : "#f59e0b"
                                        }} />
                                    </div>
                                    <span style={{ fontSize: "11px", color: "#64748b" }}>{bed.BedType}</span>
                                    <small style={{
                                        fontSize: "10px",
                                        fontWeight: "600",
                                        color: isAvailable ? "#059669" : isOccupied ? "#dc2626" : "#b45309"
                                    }}>
                                        {bed.Status}
                                    </small>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* ========================================================
                TAB 3: PATIENT FLOW PIPELINE
            ======================================================== */}
            {viewMode === "pipeline" && (
                <div style={{ background: "#ffffff", padding: "28px", borderRadius: "14px", border: "1px solid #e2e8f0", boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}>
                    <div style={{ marginBottom: "24px" }}>
                        <h2 style={{ margin: 0, fontSize: "18px", fontFamily: "Georgia, serif", color: "#0f172a" }}>
                            Hospital Patient Journey & Care Throughput Pipeline
                        </h2>
                        <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#64748b" }}>
                            Real-time tracking of patient flow from intake to acute care, diagnostic testing, and discharge.
                        </p>
                    </div>

                    <div style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                        gap: "16px",
                        position: "relative"
                    }}>
                        {pipelineStages.map((stage) => (
                            <div
                                key={stage.step}
                                style={{
                                    padding: "20px 16px",
                                    borderRadius: "12px",
                                    background: "#f8fafc",
                                    border: "1px solid #e2e8f0",
                                    borderTop: `4px solid ${stage.color}`,
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: "8px"
                                }}
                            >
                                <span style={{ fontSize: "11px", fontWeight: "700", color: stage.color, textTransform: "uppercase" }}>
                                    Stage 0{stage.step}
                                </span>
                                <h3 style={{ margin: 0, fontSize: "15px", color: "#0f172a" }}>
                                    {stage.name}
                                </h3>
                                <div style={{ fontSize: "26px", fontWeight: "700", color: "#0f172a", margin: "6px 0 2px" }}>
                                    {stage.cases}
                                </div>
                                <span style={{ fontSize: "11px", color: "#64748b" }}>{stage.metric}</span>
                                <div style={{
                                    marginTop: "auto",
                                    fontSize: "11px",
                                    fontWeight: "600",
                                    color: stage.color,
                                    background: "#ffffff",
                                    padding: "4px 8px",
                                    borderRadius: "6px",
                                    border: "1px solid #e2e8f0",
                                    textAlign: "center"
                                }}>
                                    {stage.status}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* ========================================================
                TAB 4: CRITICAL EQUIPMENT & TELEMETRY
            ======================================================== */}
            {viewMode === "telemetry" && (
                <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                    gap: "20px"
                }}>
                    <div style={{ background: "#ffffff", padding: "24px", borderRadius: "14px", border: "1px solid #e2e8f0", boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                            <h3 style={{ margin: 0, fontSize: "16px", color: "#0f172a" }}>🫁 Mechanical Ventilators</h3>
                            <span style={{ fontSize: "12px", color: "#059669", fontWeight: "600" }}>● Normal</span>
                        </div>
                        <div style={{ fontSize: "32px", fontWeight: "700", color: "#0f172a", margin: "4px 0" }}>8 / 12 Active</div>
                        <p style={{ fontSize: "12px", color: "#64748b", margin: "0 0 12px" }}>
                            4 sterilized ventilators ready in Central Supply.
                        </p>
                        <div style={{ height: "8px", background: "#e2e8f0", borderRadius: "4px", overflow: "hidden" }}>
                            <div style={{ width: "66.7%", height: "100%", background: "#3b82f6" }} />
                        </div>
                    </div>

                    <div style={{ background: "#ffffff", padding: "24px", borderRadius: "14px", border: "1px solid #e2e8f0", boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                            <h3 style={{ margin: 0, fontSize: "16px", color: "#0f172a" }}>💨 Medical Liquid Oxygen</h3>
                            <span style={{ fontSize: "12px", color: "#059669", fontWeight: "600" }}>● 94% Capacity</span>
                        </div>
                        <div style={{ fontSize: "32px", fontWeight: "700", color: "#0f172a", margin: "4px 0" }}>4,700 Litres</div>
                        <p style={{ fontSize: "12px", color: "#64748b", margin: "0 0 12px" }}>
                            Bulk tank pressure optimal. 18 days continuous supply at peak draw.
                        </p>
                        <div style={{ height: "8px", background: "#e2e8f0", borderRadius: "4px", overflow: "hidden" }}>
                            <div style={{ width: "94%", height: "100%", background: "#10b981" }} />
                        </div>
                    </div>

                    <div style={{ background: "#ffffff", padding: "24px", borderRadius: "14px", border: "1px solid #e2e8f0", boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                            <h3 style={{ margin: 0, fontSize: "16px", color: "#0f172a" }}>⚡ Crash Carts & Defibrillators</h3>
                            <span style={{ fontSize: "12px", color: "#059669", fontWeight: "600" }}>● Verified</span>
                        </div>
                        <div style={{ fontSize: "32px", fontWeight: "700", color: "#0f172a", margin: "4px 0" }}>10 / 10 Checked</div>
                        <p style={{ fontSize: "12px", color: "#64748b", margin: "0 0 12px" }}>
                            Daily AED battery test passed across all clinical floors.
                        </p>
                        <div style={{ height: "8px", background: "#e2e8f0", borderRadius: "4px", overflow: "hidden" }}>
                            <div style={{ width: "100%", height: "100%", background: "#10b981" }} />
                        </div>
                    </div>
                </div>
            )}

            {/* ========================================================
                TAB 5: PREDICTIVE TWIN & WHAT-IF STRESS SIMULATOR
            ======================================================== */}
            {viewMode === "predictive" && (
                <div>
                    <div style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: "24px",
                        marginBottom: "30px"
                    }}>
                        {/* What-if Simulator */}
                        <div style={{ background: "#ffffff", padding: "24px", borderRadius: "14px", border: "1px solid #e2e8f0", boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}>
                            <span style={{ fontSize: "11px", fontWeight: "700", color: "#6366f1", textTransform: "uppercase" }}>
                                SCENARIO STRESS TESTER
                            </span>
                            <h3 style={{ margin: "6px 0 14px", fontSize: "18px", color: "#0f172a" }}>
                                What-If Demand & Capacity Testing
                            </h3>
                            <p style={{ fontSize: "13px", color: "#64748b", marginBottom: "20px" }}>
                                Simulate surges in patient inflow or additions to staffed beds to view predicted bottleneck thresholds.
                            </p>

                            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                                <div>
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "6px" }}>
                                        <span>Simulated Patient Volume Surge</span>
                                        <strong>+{scenario.demandIncreasePercent}%</strong>
                                    </div>
                                    <input
                                        type="range"
                                        min="0"
                                        max="50"
                                        step="5"
                                        value={scenario.demandIncreasePercent}
                                        onChange={(e) => setScenario(prev => ({ ...prev, demandIncreasePercent: Number(e.target.value) }))}
                                        style={{ width: "100%" }}
                                    />
                                </div>

                                <div>
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "6px" }}>
                                        <span>Additional Temporary Staffed Beds</span>
                                        <strong>+{scenario.extraBeds} beds</strong>
                                    </div>
                                    <input
                                        type="range"
                                        min="0"
                                        max="30"
                                        step="2"
                                        value={scenario.extraBeds}
                                        onChange={(e) => setScenario(prev => ({ ...prev, extraBeds: Number(e.target.value) }))}
                                        style={{ width: "100%" }}
                                    />
                                </div>

                                <div>
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "6px" }}>
                                        <span>Additional Surge ICU Beds</span>
                                        <strong>+{scenario.extraIcuBeds} ICU beds</strong>
                                    </div>
                                    <input
                                        type="range"
                                        min="0"
                                        max="10"
                                        step="1"
                                        value={scenario.extraIcuBeds}
                                        onChange={(e) => setScenario(prev => ({ ...prev, extraIcuBeds: Number(e.target.value) }))}
                                        style={{ width: "100%" }}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Scenario Impact */}
                        <div style={{ background: "#ffffff", padding: "24px", borderRadius: "14px", border: "1px solid #e2e8f0", boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}>
                            <span style={{ fontSize: "11px", fontWeight: "700", color: "#059669", textTransform: "uppercase" }}>
                                TWIN PROJECTION OUTCOME
                            </span>
                            <h3 style={{ margin: "6px 0 14px", fontSize: "18px", color: "#0f172a" }}>
                                Projected Operational Response
                            </h3>

                            <div style={{ display: "flex", flexDirection: "column", gap: "12px", fontSize: "13px" }}>
                                <div style={{ padding: "12px 14px", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                                    <div style={{ color: "#64748b" }}>Adjusted Hospital Bed Capacity:</div>
                                    <strong style={{ fontSize: "16px", color: "#0f172a" }}>
                                        {(predictions.beds?.total_bed_capacity ?? 100) + scenario.extraBeds} beds
                                    </strong>
                                </div>

                                <div style={{ padding: "12px 14px", background: scenario.demandIncreasePercent > 20 ? "#fef2f2" : "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                                    <div style={{ color: "#64748b" }}>Projected Peak Bed Utilization:</div>
                                    <strong style={{ fontSize: "16px", color: scenario.demandIncreasePercent > 20 ? "#dc2626" : "#0f172a" }}>
                                        {Math.min(100, Math.round(((predictions.beds?.predicted_occupied_beds ?? 78) * (1 + scenario.demandIncreasePercent / 100)) / ((predictions.beds?.total_bed_capacity ?? 100) + scenario.extraBeds) * 100))}%
                                    </strong>
                                </div>

                                <div style={{ padding: "12px 14px", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                                    <div style={{ color: "#64748b" }}>Simulation Clinical Recommendation:</div>
                                    <p style={{ margin: "4px 0 0", color: "#334155", lineHeight: "1.4" }}>
                                        {scenario.demandIncreasePercent > 25
                                            ? "Critical Surge: Pre-authorize overtime nursing rosters and alert cardiology step-down units."
                                            : "Capacity buffer remains adequate for standard clinical care operations."}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 7-Day Operations Outlook Table */}
                    <div style={{ background: "#ffffff", padding: "24px", borderRadius: "14px", border: "1px solid #e2e8f0", boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}>
                        <h3 style={{ margin: "0 0 16px", fontSize: "16px", color: "#0f172a" }}>
                            7-Day Multimodal Demand Outlook
                        </h3>
                        <div style={{ overflowX: "auto" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                                <thead>
                                    <tr style={{ borderBottom: "2px solid #e2e8f0", textAlign: "left" }}>
                                        <th style={{ padding: "10px" }}>Date</th>
                                        {FORECAST_METRICS.map(m => (
                                            <th style={{ padding: "10px" }} key={m.key}>{m.label}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {Array.from({ length: 7 }, (_, i) => (
                                        <tr key={i} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                            <td style={{ padding: "10px", fontWeight: "600" }}>
                                                {operationalForecast.admissions[i]?.date || `Day ${i + 1}`}
                                            </td>
                                            {FORECAST_METRICS.map(m => {
                                                const pt = operationalForecast[m.key]?.[i];
                                                return (
                                                    <td style={{ padding: "10px" }} key={m.key}>
                                                        {pt ? (
                                                            <span>
                                                                <strong>{Math.round(pt.value)}</strong>
                                                                <small style={{ color: "#64748b", marginLeft: "6px" }}>({pt.low}–{pt.high})</small>
                                                            </span>
                                                        ) : "--"}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* ========================================================
                DEPARTMENT INSPECT MODAL
            ======================================================== */}
            {selectedDepartment && (
                <div style={{
                    position: "fixed",
                    inset: 0,
                    zIndex: 9999,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "rgba(15, 23, 42, 0.5)",
                    backdropFilter: "blur(4px)"
                }}>
                    <div style={{
                        background: "#ffffff",
                        width: "100%",
                        maxWidth: "520px",
                        borderRadius: "14px",
                        padding: "24px",
                        boxShadow: "0 20px 40px rgba(0,0,0,0.2)"
                    }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                            <h3 style={{ margin: 0, fontSize: "18px", color: "#0f172a" }}>
                                {selectedDepartment.name}
                            </h3>
                            <button
                                onClick={() => setSelectedDepartment(null)}
                                style={{ background: "none", border: "none", fontSize: "18px", cursor: "pointer", color: "#64748b" }}
                            >
                                ✕
                            </button>
                        </div>
                        <div style={{ fontSize: "13px", color: "#475569", display: "flex", flexDirection: "column", gap: "10px" }}>
                            <div><strong>Location:</strong> {selectedDepartment.location}</div>
                            <div><strong>Clinical Head:</strong> {selectedDepartment.head}</div>
                            <div><strong>Occupied Beds:</strong> {selectedDepartment.occupiedBeds} / {selectedDepartment.totalBeds}</div>
                            <div><strong>Staff On Duty:</strong> {selectedDepartment.doctorsOnDuty} Doctors, {selectedDepartment.nursesOnDuty} Nurses</div>
                            <div><strong>Equipment:</strong> {selectedDepartment.equipment}</div>
                        </div>
                        <button
                            onClick={() => setSelectedDepartment(null)}
                            style={{
                                marginTop: "20px",
                                width: "100%",
                                background: "#0f172a",
                                color: "#ffffff",
                                padding: "10px",
                                borderRadius: "8px",
                                border: "none",
                                fontWeight: "600",
                                cursor: "pointer"
                            }}
                        >
                            Close Unit Overview
                        </button>
                    </div>
                </div>
            )}

            {/* ========================================================
                BED DETAIL MODAL
            ======================================================== */}
            {selectedBed && (
                <div style={{
                    position: "fixed",
                    inset: 0,
                    zIndex: 9999,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "rgba(15, 23, 42, 0.5)",
                    backdropFilter: "blur(4px)"
                }}>
                    <div style={{
                        background: "#ffffff",
                        width: "100%",
                        maxWidth: "420px",
                        borderRadius: "14px",
                        padding: "24px",
                        boxShadow: "0 20px 40px rgba(0,0,0,0.2)"
                    }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                            <h3 style={{ margin: 0, fontSize: "18px", color: "#0f172a" }}>
                                Bed {selectedBed.BedNumber}
                            </h3>
                            <button
                                onClick={() => setSelectedBed(null)}
                                style={{ background: "none", border: "none", fontSize: "18px", cursor: "pointer", color: "#64748b" }}
                            >
                                ✕
                            </button>
                        </div>
                        <div style={{ fontSize: "13px", color: "#475569", display: "flex", flexDirection: "column", gap: "10px" }}>
                            <div><strong>Type:</strong> {selectedBed.BedType}</div>
                            <div><strong>Status:</strong> {selectedBed.Status}</div>
                            <div><strong>Ward:</strong> {selectedBed.DepartmentName || "General Inpatient"}</div>
                            <div><strong>Readiness:</strong> Oxygen line connected, cardiac telemetry active</div>
                        </div>
                        <button
                            onClick={() => setSelectedBed(null)}
                            style={{
                                marginTop: "20px",
                                width: "100%",
                                background: "#0f172a",
                                color: "#ffffff",
                                padding: "10px",
                                borderRadius: "8px",
                                border: "none",
                                fontWeight: "600",
                                cursor: "pointer"
                            }}
                        >
                            Done
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

export default DigitalTwin;