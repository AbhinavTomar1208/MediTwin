import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
    getModelStatus,
    getDailyPredictionStatus,
    getAdmissionPrediction,
    getICUPrediction,
    getBedPrediction,
    getEmergencyPrediction,
    getMedicinePrediction,
    getDiseasePrediction,
    getExplanation,
    getDoctorSchedule,
    autoBalanceDoctorSchedule,
    sendStaffingAlert
} from "../services/predictionService";
import { useAlerts } from "../context/AlertContext";

// Inline SVG Sparkline Component for 7-day trend visualization
const Sparkline = ({ data = [], color = "#3b82f6", width = 110, height = 32 }) => {
    if (!data || !Array.isArray(data) || data.length < 2) {
        return (
            <div style={{ height: `${height}px`, display: "flex", alignItems: "center", color: "#94a3b8", fontSize: "11px" }}>
                Trend unavailable
            </div>
        );
    }

    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min === 0 ? 1 : max - min;

    const points = data.map((val, idx) => {
        const x = (idx / (data.length - 1)) * (width - 8) + 4;
        const y = height - 4 - ((val - min) / range) * (height - 8);
        return `${x},${y}`;
    }).join(" ");

    const areaPoints = `${width - 4},${height} 4,${height} ` + points;
    const gradientId = `grad-${color.replace("#", "")}-${data.length}`;

    return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <svg width={width} height={height} style={{ overflow: "visible" }}>
                <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={color} stopOpacity="0.3" />
                        <stop offset="100%" stopColor={color} stopOpacity="0.0" />
                    </linearGradient>
                </defs>
                <polygon points={areaPoints} fill={`url(#${gradientId})`} />
                <polyline
                    fill="none"
                    stroke={color}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={points}
                />
                {data.map((val, idx) => {
                    const x = (idx / (data.length - 1)) * (width - 8) + 4;
                    const y = height - 4 - ((val - min) / range) * (height - 8);
                    if (idx === data.length - 1) {
                        return <circle key={idx} cx={x} cy={y} r="3.5" fill={color} stroke="#ffffff" strokeWidth="1.5" />;
                    }
                    return null;
                })}
            </svg>
            <span style={{ fontSize: "9px", color: "#64748b", marginTop: "2px", letterSpacing: "0.5px" }}>Recent Trend</span>
        </div>
    );
};

const HistoryLineChart = ({ title, data = {}, color, loading = false }) => {
    if (loading) {
        return (
            <article style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "18px", minHeight: "230px", display: "flex", alignItems: "center", justifyContent: "center", color: "#64748b", fontSize: "13px" }}>
                Loading {title}...
            </article>
        );
    }

    const rawValues = Array.isArray(data.historical_trend) ? data.historical_trend : [];
    const rawDates = Array.isArray(data.historical_dates) ? data.historical_dates : [];
    const validPoints = rawValues
        .map((value, index) => ({ value: Number(value), date: rawDates[index] }))
        .filter(({ value }) => Number.isFinite(value));
    const values = validPoints.map(({ value }) => value);
    const dates = validPoints.every(({ date }) => date) ? validPoints.map(({ date }) => date) : [];

    if (values.length < 2) {
        return (
            <article style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "18px", color: "#64748b", fontSize: "12px" }}>
                <strong>{title}</strong>: 30-day history unavailable
            </article>
        );
    }

    const width = 640;
    const height = 190;
    const padding = 22;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    const points = values.map((value, index) => {
        const x = padding + (index / (values.length - 1)) * (width - padding * 2);
        const y = height - padding - ((value - min) / range) * (height - padding * 2);
        return `${x},${y}`;
    }).join(" ");

    const lastPoint = points.split(" ").at(-1) || "0,0";
    const lastPointXY = lastPoint.split(",");
    const startLabel = dates[0] || "Start";
    const endLabel = dates[dates.length - 1] || "Latest";

    return (
        <article style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "18px", boxShadow: "0 2px 8px rgba(0,0,0,0.05)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <h3 style={{ margin: 0, color: "#0f172a", fontSize: "16px" }}>{title}</h3>
                <span style={{ color: "#64748b", fontSize: "11px" }}>{startLabel} to {endLabel}</span>
            </div>
            <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "190px" }} role="img" aria-label={`${title} last 30 days`}>
                <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="#cbd5e1" />
                <polyline fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={points} />
                <circle cx={lastPointXY[0]} cy={lastPointXY[1]} r="4" fill={color} />
            </svg>
            <div style={{ display: "flex", justifyContent: "space-between", color: "#64748b", fontSize: "11px" }}>
                <span>{startLabel}</span>
                <strong style={{ color }}>{values.at(-1)} latest</strong>
                <span>{endLabel}</span>
            </div>
        </article>
    );
};

const getRiskBadge = (utilizationPercent, defaultLevel = "NORMAL") => {
    if (utilizationPercent == null) {
        return { label: defaultLevel, bg: "#f1f5f9", color: "#475569", border: "#cbd5e1" };
    }
    if (utilizationPercent >= 85) {
        return { label: "CRITICAL", bg: "#fef2f2", color: "#dc2626", border: "#fca5a5" };
    }
    if (utilizationPercent >= 70) {
        return { label: "HIGH", bg: "#fffbe8", color: "#d97706", border: "#fde68a" };
    }
    return { label: "NORMAL", bg: "#ecfdf5", color: "#059669", border: "#a7f3d0" };
};

const EXPLAIN_METHODS = [
    {
        key: "counterfactual",
        label: "⚡ Counterfactual Levers",
        badge: "Recourse",
        color: "#0f766e",
        bg: "#f0fdfa",
        border: "#99f6e4",
        title: "Counterfactual Recourse (Actionable What-If — Beyond LIME & SHAP)",
        footerNote: "Computes minimum realistic operational changes on controllable inputs to reach a safer target."
    },
    {
        key: "sensitivity",
        label: "📊 Global Sensitivity (PFI+PDP)",
        badge: "Global",
        color: "#0369a1",
        bg: "#f0f9ff",
        border: "#bae6fd",
        title: "Global Permutation & Partial-Dependence Sensitivity (PFI + PDP)",
        footerNote: "Evaluates out-of-sample permutation sensitivity (ΔRMSE) & partial-dependence curves across historical days."
    },
    {
        key: "shap",
        label: "🌿 SHAP Values",
        badge: "Additive",
        color: "#4f46e5",
        bg: "#f5f3ff",
        border: "#ddd6fe",
        title: "SHAP Cooperative Feature Attribution",
        footerNote: "Computes exact Tree/Linear/Kernel Shapley contributions relative to historical baseline."
    },
    {
        key: "lime",
        label: "🍋 LIME Surrogate",
        badge: "Local",
        color: "#d97706",
        bg: "#fffbeb",
        border: "#fde68a",
        title: "LIME Local Interpretable Linear Surrogate",
        footerNote: "Fits a local weighted surrogate regression around real historical feature neighborhoods."
    }
];

const Predictions = () => {
    const { refreshAlerts } = useAlerts();

    const [data, setData] = useState({});
    const [diseaseData, setDiseaseData] = useState(null);
    const [modelStatus, setModelStatus] = useState({});
    const [modelSummary, setModelSummary] = useState(null);
    const [dailyInfo, setDailyInfo] = useState(null);

    const [stepLoading, setStepLoading] = useState({
        status: true,
        admissions: true,
        icu: true,
        beds: true,
        emergency: true,
        medicines: true,
        disease: true,
        schedule: true
    });
    const [activeStepLabel, setActiveStepLabel] = useState("Checking daily forecast cache...");
    const [isSequenceRunning, setIsSequenceRunning] = useState(true);
    const [error, setError] = useState("");
    const [lastSynced, setLastSynced] = useState(null);

    // Interconnected Doctor Schedule state
    const [scheduleOverview, setScheduleOverview] = useState(null);
    const [autoScheduling, setAutoScheduling] = useState(false);
    const [scheduleActionMsg, setScheduleActionMsg] = useState("");

    // UI state features
    const [medicineFilter, setMedicineFilter] = useState("risks_only");
    const [isStaffingModalOpen, setIsStaffingModalOpen] = useState(false);
    const [alertDepartment, setAlertDepartment] = useState("ICU & Emergency");
    const [alertNotes, setAlertNotes] = useState("");
    const [alertSending, setAlertSending] = useState(false);
    const [alertSuccessMsg, setAlertSuccessMsg] = useState("");

    // Explainability Modal State (defaults to Counterfactual Recourse, distinct from LIME & SHAP)
    const [isExplainModalOpen, setIsExplainModalOpen] = useState(false);
    const [selectedExplainModel, setSelectedExplainModel] = useState("admission");
    const [explainMethod, setExplainMethod] = useState("counterfactual");
    const [explanationData, setExplanationData] = useState(null);
    const [explainLoading, setExplainLoading] = useState(false);

    const runIdRef = useRef(0);

    const markStepDone = (key) => {
        setStepLoading(prev => ({ ...prev, [key]: false }));
    };

    const loadPredictionsSequentially = async (forceRecompute = false) => {
        const runId = ++runIdRef.current;
        setIsSequenceRunning(true);
        setError("");
        setStepLoading({
            status: true,
            admissions: true,
            icu: true,
            beds: true,
            emergency: true,
            medicines: true,
            disease: true,
            schedule: true
        });

        const steps = [
            {
                key: "status",
                label: "1/8: Checking model status & daily cache...",
                fn: async () => {
                    try {
                        const dailyRes = await getDailyPredictionStatus();
                        if (runId === runIdRef.current) setDailyInfo(dailyRes);
                    } catch (err) {
                        console.warn("Unable to load daily prediction status:", err);
                    }
                    try {
                        const statusResult = await getModelStatus();
                        if (runId === runIdRef.current) {
                            setModelStatus(statusResult.models || {});
                            setModelSummary(statusResult);
                        }
                    } catch (err) {
                        console.warn("Unable to load model metrics:", err);
                    }
                }
            },
            {
                key: "admissions",
                label: "2/8: Loading Admission Demand forecast...",
                fn: async () => {
                    const res = await getAdmissionPrediction(forceRecompute);
                    if (runId === runIdRef.current && res?.data) {
                        setData(prev => ({ ...prev, admissions: res.data }));
                        setDailyInfo(prev => ({ ...(prev || {}), cacheDate: res.cacheDate, fromCache: res.fromCache, generatedAt: res.generatedAt }));
                    }
                }
            },
            {
                key: "icu",
                label: "3/8: Loading ICU Occupancy forecast...",
                fn: async () => {
                    const res = await getICUPrediction(forceRecompute);
                    if (runId === runIdRef.current && res?.data) {
                        setData(prev => ({ ...prev, icu: res.data }));
                    }
                }
            },
            {
                key: "beds",
                label: "4/8: Loading Bed Utilization forecast...",
                fn: async () => {
                    const res = await getBedPrediction(forceRecompute);
                    if (runId === runIdRef.current && res?.data) {
                        setData(prev => ({ ...prev, beds: res.data }));
                    }
                }
            },
            {
                key: "emergency",
                label: "5/8: Loading Emergency Load forecast...",
                fn: async () => {
                    const res = await getEmergencyPrediction(forceRecompute);
                    if (runId === runIdRef.current && res?.data) {
                        setData(prev => ({ ...prev, emergency: res.data }));
                    }
                }
            },
            {
                key: "medicines",
                label: "6/8: Loading Medicine Stock Demand forecast...",
                fn: async () => {
                    const res = await getMedicinePrediction(forceRecompute);
                    if (runId === runIdRef.current && res?.data) {
                        setData(prev => ({ ...prev, medicines: res.data }));
                    }
                }
            },
            {
                key: "disease",
                label: "7/8: Loading Disease Trends & Outbreak surveillance...",
                fn: async () => {
                    const res = await getDiseasePrediction(forceRecompute);
                    if (runId === runIdRef.current && res?.data) {
                        setDiseaseData(res.data);
                        setData(prev => ({ ...prev, disease: res.data }));
                    }
                }
            },
            {
                key: "schedule",
                label: "8/8: Syncing Doctor Shift Scheduling alignment...",
                fn: async () => {
                    const schedRes = await getDoctorSchedule();
                    if (runId === runIdRef.current && schedRes?.roster) {
                        const slots = Object.values(schedRes.roster);
                        const optimal = slots.filter(s => s.assigned.length >= s.required).length;
                        const deficits = slots.length - optimal;
                        setScheduleOverview({
                            alignmentRate: slots.length ? Math.round((optimal / slots.length) * 100) : 100,
                            deficitShifts: deficits,
                            totalSlots: slots.length,
                            demandDrivers: schedRes.demandDrivers
                        });
                    }
                }
            }
        ];

        let failedModels = 0;
        for (const step of steps) {
            if (runId !== runIdRef.current) return;
            setActiveStepLabel(step.label);
            try {
                await step.fn();
            } catch (err) {
                console.warn(`Sequential step ${step.key} failed:`, err?.message || err);
                if (["admissions", "icu", "beds", "emergency", "medicines"].includes(step.key)) {
                    failedModels += 1;
                }
            } finally {
                if (runId === runIdRef.current) {
                    markStepDone(step.key);
                }
            }
        }

        if (runId === runIdRef.current) {
            if (failedModels === 5) {
                setError("ML prediction service did not respond for any model. Please verify the FastAPI service is running.");
            }
            setLastSynced(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
            setActiveStepLabel("");
            setIsSequenceRunning(false);
        }
    };

    const startInitialLoading = useEffectEvent(() => {
        loadPredictionsSequentially(false);
    });

    useEffect(() => {
        const timer = window.setTimeout(() => {
            startInitialLoading();
        }, 0);
        return () => {
            window.clearTimeout(timer);
            runIdRef.current += 1;
        };
    }, []);

    const handleAutoScheduleFromPredictions = async () => {
        try {
            setAutoScheduling(true);
            setScheduleActionMsg("");
            const res = await autoBalanceDoctorSchedule();
            if (res?.roster) {
                const slots = Object.values(res.roster);
                const optimal = slots.filter(s => s.assigned.length >= s.required).length;
                setScheduleOverview({
                    alignmentRate: slots.length ? Math.round((optimal / slots.length) * 100) : 100,
                    deficitShifts: slots.length - optimal,
                    totalSlots: slots.length,
                    demandDrivers: res.demandDrivers
                });
            }
            setScheduleActionMsg(res?.message || "Doctor schedule updated to match predicted hospital demand.");
            setTimeout(() => setScheduleActionMsg(""), 7000);
        } catch (err) {
            setScheduleActionMsg(err?.response?.data?.message || "Unable to auto-schedule doctors.");
        } finally {
            setAutoScheduling(false);
        }
    };

    const loadExplanation = async (modelType, method) => {
        setExplainLoading(true);
        try {
            const res = await getExplanation(modelType, method);
            setExplanationData(res.explanation || null);
        } catch (err) {
            console.error("Failed to load explanation:", err);
        } finally {
            setExplainLoading(false);
        }
    };

    const handleOpenExplanation = async (modelType = "admission", method = explainMethod) => {
        setSelectedExplainModel(modelType);
        setExplainMethod(method);
        setIsExplainModalOpen(true);
        await loadExplanation(modelType, method);
    };

    const handleSwitchExplainMethod = async (method) => {
        setExplainMethod(method);
        await loadExplanation(selectedExplainModel, method);
    };

    const handleSwitchExplainModel = async (modelType) => {
        setSelectedExplainModel(modelType);
        await loadExplanation(modelType, explainMethod);
    };

    const handleExportReport = () => {
        const admissions = data.admissions || {};
        const icu = data.icu || {};
        const beds = data.beds || {};
        const emergency = data.emergency || {};
        const medicineList = data.medicines?.medicines || [];

        const rows = [
            ["MediTwin Hospital ML Resource Prediction Report"],
            [`Generated Date: ${new Date().toLocaleString()}`],
            [`Forecast Cache Date: ${dailyInfo?.cacheDate || new Date().toISOString().slice(0, 10)}`],
            [],
            ["Metric Name", "Predicted Value", "95% Confidence Interval", "Demand / Utilization Level", "Active Model", "MAE", "RMSE", "R2", "Fallback Mode"],
            ["Expected Admissions", admissions.predicted_admissions ?? "-", admissions.confidence_interval ? `${admissions.confidence_interval[0]} - ${admissions.confidence_interval[1]}` : "-", admissions.demand_level ?? "-", admissions.model ?? "-", admissions.mae ?? "-", admissions.rmse ?? "-", admissions.r2 ?? "-", admissions.is_fallback ? "Yes" : "No"],
            ["ICU Occupancy", `${icu.predicted_icu_occupancy ?? "-"} / ${icu.icu_capacity ?? "-"} (${icu.predicted_utilization_percent ?? "-"}%)`, icu.confidence_interval ? `${icu.confidence_interval[0]} - ${icu.confidence_interval[1]} beds` : "-", icu.utilization_level ?? "-", icu.model ?? "-", icu.mae ?? "-", icu.rmse ?? "-", icu.r2 ?? "-", icu.is_fallback ? "Yes" : "No"],
            ["Bed Utilization", `${beds.predicted_occupied_beds ?? "-"} / ${beds.total_bed_capacity ?? "-"} (${beds.predicted_utilization_percent ?? "-"}%)`, beds.confidence_interval ? `${beds.confidence_interval[0]} - ${beds.confidence_interval[1]} beds` : "-", beds.predicted_utilization_percent >= 85 ? "CRITICAL" : beds.predicted_utilization_percent >= 70 ? "HIGH" : "NORMAL", beds.model ?? "-", beds.mae ?? "-", beds.rmse ?? "-", beds.r2 ?? "-", beds.is_fallback ? "Yes" : "No"],
            ["Emergency Load", emergency.predicted_emergencies ?? "-", emergency.confidence_interval ? `${emergency.confidence_interval[0]} - ${emergency.confidence_interval[1]}` : "-", emergency.emergency_load_level ?? "-", emergency.model ?? "-", emergency.mae ?? "-", emergency.rmse ?? "-", emergency.r2 ?? "-", emergency.is_fallback ? "Yes" : "No"],
            [],
            ["Medicine Stock Risk Forecasts"],
            ["Medicine ID", "Medicine Name", "Predicted Demand", "Current Stock", "Stock After Demand", "Stock Status", "Days Remaining"]
        ];

        medicineList.forEach(m => {
            rows.push([
                m.medicine_id,
                `"${m.medicine_name}"`,
                m.predicted_demand,
                m.current_stock,
                m.stock_after_demand,
                m.stock_status,
                m.estimated_days_remaining ?? "-"
            ]);
        });

        const csvContent = "data:text/csv;charset=utf-8," + rows.map(e => e.join(",")).join("\n");
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `MediTwin_Prediction_Report_${new Date().toISOString().slice(0, 10)}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const handleSendStaffingAlert = async () => {
        try {
            setAlertSending(true);
            const res = await sendStaffingAlert({
                department: alertDepartment,
                notes: alertNotes,
                severity: (data?.icu?.predicted_utilization_percent >= 85 || data?.emergency?.predicted_emergencies >= 28) ? "Critical" : "High"
            });
            setAlertSuccessMsg(`✅ ${res?.message || `Staffing alert persisted for ${alertDepartment}.`}`);
            refreshAlerts(false);
            setTimeout(() => {
                setIsStaffingModalOpen(false);
                setAlertSuccessMsg("");
                setAlertNotes("");
            }, 1800);
        } catch (err) {
            setAlertSuccessMsg(`⚠️ ${err?.response?.data?.message || "Failed to persist staffing alert."}`);
        } finally {
            setAlertSending(false);
        }
    };

    const admissions = data?.admissions || {};
    const icu = data?.icu || {};
    const beds = data?.beds || {};
    const medicines = data?.medicines || {};
    const emergency = data?.emergency || {};

    const medicineList = medicines?.medicines || [];
    const filteredMedicines = medicineFilter === "risks_only"
        ? medicineList.filter((m) => ["OUT OF STOCK", "CRITICAL", "REORDER", "LOW STOCK"].includes(m.stock_status))
        : medicineList;
    const criticalMedicineCount = medicineList.filter(m => ["OUT OF STOCK", "CRITICAL"].includes(m.stock_status)).length;

    const metricModels = [
        ["admission", "Admission Demand"],
        ["icu", "ICU Occupancy"],
        ["bed", "Bed Utilization"],
        ["medicine", "Medicine Demand"],
        ["emergency", "Emergency Load"],
        ["disease", "Disease Trends"]
    ];

    const learningMethods = {
        admission: "RandomForestRegressor",
        icu: "ExtraTreesRegressor",
        bed: "ExtraTreesRegressor",
        medicine: "ExtraTreesRegressor",
        emergency: "ExtraTreesRegressor (CV)",
        disease: "SEIR-Time-Series Ensemble"
    };

    const icuRisk = getRiskBadge(icu.predicted_utilization_percent, icu.utilization_level);
    const bedRisk = getRiskBadge(beds.predicted_utilization_percent, "NORMAL");
    const activeMethodConfig = EXPLAIN_METHODS.find(m => m.key === explainMethod) || EXPLAIN_METHODS[0];

    return (
        <div style={{ padding: "30px 40px", background: "#f8fafc", minHeight: "100vh", fontFamily: "system-ui, -apple-system, sans-serif" }}>
            <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>

            {/* Top Bar Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "20px", marginBottom: "20px" }}>
                <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "6px", flexWrap: "wrap" }}>
                        <h1 style={{ margin: 0, fontSize: "32px", fontFamily: "Georgia, serif", color: "#0f172a" }}>
                            Hospital Predictions & Explainability
                        </h1>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#ecfdf5", color: "#047857", padding: "4px 10px", borderRadius: "20px", fontSize: "12px", fontWeight: "600", border: "1px solid #a7f3d0" }}>
                            <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#10b981" }} />
                            Once-Daily Forecast {dailyInfo?.cacheDate ? `(${dailyInfo.cacheDate})` : ""}
                        </span>
                    </div>
                    <p style={{ margin: 0, color: "#64748b", fontSize: "14px" }}>
                        Sequential one-at-a-time daily predictions with Counterfactual Recourse, Global Sensitivity, SHAP & LIME
                        {lastSynced ? ` • Synced at ${lastSynced}` : ""}
                    </p>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <button
                        onClick={() => handleOpenExplanation("admission", "counterfactual")}
                        style={{
                            background: "linear-gradient(135deg, #0f766e, #0d9488)",
                            color: "#ffffff",
                            border: "none",
                            padding: "9px 16px",
                            borderRadius: "8px",
                            fontSize: "13px",
                            fontWeight: "600",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "8px",
                            boxShadow: "0 2px 8px rgba(15, 118, 110, 0.25)"
                        }}
                    >
                        <span>🧠 Explainability Studio</span>
                    </button>

                    <button
                        onClick={handleExportReport}
                        style={{
                            background: "#ffffff",
                            color: "#334155",
                            border: "1px solid #cbd5e1",
                            padding: "9px 14px",
                            borderRadius: "8px",
                            fontSize: "13px",
                            fontWeight: "600",
                            cursor: "pointer"
                        }}
                    >
                        📥 Export CSV
                    </button>

                    <button
                        onClick={() => setIsStaffingModalOpen(true)}
                        style={{
                            background: criticalMedicineCount > 0 || icu.predicted_utilization_percent >= 80 ? "#ef4444" : "#eab308",
                            color: "#ffffff",
                            border: "none",
                            padding: "9px 14px",
                            borderRadius: "8px",
                            fontSize: "13px",
                            fontWeight: "600",
                            cursor: "pointer"
                        }}
                    >
                        🚨 Staffing Alert
                    </button>

                    <button
                        onClick={() => loadPredictionsSequentially(false)}
                        disabled={isSequenceRunning}
                        style={{
                            background: "#0f172a",
                            color: "#ffffff",
                            border: "none",
                            padding: "9px 14px",
                            borderRadius: "8px",
                            fontSize: "13px",
                            fontWeight: "600",
                            cursor: isSequenceRunning ? "not-allowed" : "pointer",
                            opacity: isSequenceRunning ? 0.7 : 1
                        }}
                    >
                        🔄 Load Daily Cache
                    </button>

                    <button
                        onClick={() => loadPredictionsSequentially(true)}
                        disabled={isSequenceRunning}
                        title="Force re-compute today's predictions sequentially one model at a time"
                        style={{
                            background: "#ffffff",
                            color: "#1e293b",
                            border: "1px solid #cbd5e1",
                            padding: "9px 14px",
                            borderRadius: "8px",
                            fontSize: "13px",
                            fontWeight: "600",
                            cursor: isSequenceRunning ? "not-allowed" : "pointer",
                            opacity: isSequenceRunning ? 0.7 : 1
                        }}
                    >
                        ⚡ Re-run Today&apos;s Forecast
                    </button>
                </div>
            </div>

            {/* SEQUENTIAL LOADING PROGRESS BANNER */}
            {isSequenceRunning && (
                <div style={{
                    background: "#eff6ff",
                    border: "1px solid #bfdbfe",
                    color: "#1e40af",
                    padding: "12px 18px",
                    borderRadius: "10px",
                    marginBottom: "20px",
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    fontSize: "13px",
                    fontWeight: "600"
                }}>
                    <div style={{ width: "16px", height: "16px", borderRadius: "50%", border: "2.5px solid #93c5fd", borderTopColor: "#2563eb", animation: "spin 0.9s linear infinite" }} />
                    <span>Sequential Loading (One at a Time): {activeStepLabel}</span>
                </div>
            )}

            {error && (
                <div style={{ padding: "16px 20px", background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: "10px", color: "#991b1b", marginBottom: "20px", fontSize: "13px" }}>
                    <strong>ML Service Notice:</strong> {error}
                </div>
            )}

            {/* INTERCONNECTED CLINICAL OPERATIONS & AUTO-SCHEDULING BAR */}
            <div style={{
                background: "linear-gradient(135deg, #0f172a, #1e293b)",
                color: "#ffffff",
                borderRadius: "12px",
                padding: "18px 22px",
                marginBottom: "24px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "16px"
            }}>
                <div>
                    <span style={{ fontSize: "11px", fontWeight: "700", color: "#38bdf8", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                        INTERCONNECTED HOSPITAL OPERATIONS
                    </span>
                    <div style={{ fontSize: "16px", fontWeight: "700", marginTop: "4px" }}>
                        {stepLoading.schedule
                            ? "Syncing ML demand with Doctor Shift Roster..."
                            : scheduleOverview
                                ? `Doctor Shift Coverage: ${scheduleOverview.alignmentRate}% Aligned • ${scheduleOverview.deficitShifts} Understaffed Window(s)`
                                : "Doctor Scheduling Ready"}
                    </div>
                    <div style={{ fontSize: "12px", color: "#cbd5e1", marginTop: "4px" }}>
                        Tomorrow&apos;s predicted Admissions ({admissions.predicted_admissions ?? "-"}), Emergency ({emergency.predicted_emergencies ?? "-"}), and ICU ({icu.predicted_utilization_percent ?? "-"}%) automatically drive doctor shift requirements.
                    </div>
                    {scheduleActionMsg && (
                        <div style={{ marginTop: "8px", fontSize: "12px", color: "#6ee7b7", fontWeight: "600" }}>
                            ✅ {scheduleActionMsg}
                        </div>
                    )}
                </div>

                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    <button
                        onClick={handleAutoScheduleFromPredictions}
                        disabled={autoScheduling}
                        style={{
                            background: "linear-gradient(135deg, #4f46e5, #3b82f6)",
                            color: "#ffffff",
                            border: "none",
                            padding: "9px 16px",
                            borderRadius: "8px",
                            fontSize: "13px",
                            fontWeight: "600",
                            cursor: "pointer"
                        }}
                    >
                        {autoScheduling ? "Scheduling..." : "⚡ Auto-Schedule Doctors"}
                    </button>
                    <Link
                        to="/doctors"
                        style={{
                            background: "rgba(255,255,255,0.12)",
                            color: "#ffffff",
                            textDecoration: "none",
                            padding: "9px 14px",
                            borderRadius: "8px",
                            fontSize: "13px",
                            fontWeight: "600"
                        }}
                    >
                        View Roster →
                    </Link>
                    <Link
                        to="/medicines"
                        style={{
                            background: "rgba(255,255,255,0.12)",
                            color: "#ffffff",
                            textDecoration: "none",
                            padding: "9px 14px",
                            borderRadius: "8px",
                            fontSize: "13px",
                            fontWeight: "600"
                        }}
                    >
                        Inventory →
                    </Link>
                </div>
            </div>

            {/* ========================================= */}
            {/* MAIN PREDICTION CARDS (LOAD PROGRESSIVELY) */}
            {/* ========================================= */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "20px", marginBottom: "28px" }}>
                {/* Admissions */}
                <div style={{ position: "relative" }}>
                    <PredictionCard
                        title="Expected Admissions"
                        loading={stepLoading.admissions}
                        value={admissions.predicted_admissions ?? "-"}
                        unit="patients"
                        ci={admissions.confidence_interval}
                        statusLabel={admissions.demand_level || "NORMAL"}
                        statusColor="#3b82f6"
                        sparklineData={admissions.historical_trend}
                        sparklineColor="#3b82f6"
                        isFallback={admissions.is_fallback}
                    />
                    <button
                        onClick={() => handleOpenExplanation("admission", "counterfactual")}
                        style={explainCardBtnStyle}
                    >
                        🧠 Explain & Counterfactuals →
                    </button>
                </div>

                {/* ICU Occupancy */}
                <div style={{ position: "relative" }}>
                    <PredictionCard
                        title="Predicted ICU Occupancy"
                        loading={stepLoading.icu}
                        value={`${icu.predicted_icu_occupancy ?? "-"} / ${icu.icu_capacity ?? "-"}`}
                        unit={`${icu.predicted_utilization_percent ?? "-"}% utilization`}
                        ci={icu.confidence_interval}
                        ciUnit="beds"
                        statusLabel={icuRisk.label}
                        statusBg={icuRisk.bg}
                        statusColor={icuRisk.color}
                        statusBorder={icuRisk.border}
                        sparklineData={icu.historical_trend}
                        sparklineColor={icuRisk.color}
                        isFallback={icu.is_fallback}
                    />
                    <button
                        onClick={() => handleOpenExplanation("icu", "counterfactual")}
                        style={explainCardBtnStyle}
                    >
                        🧠 Explain & Counterfactuals →
                    </button>
                </div>

                {/* Occupied Beds */}
                <div style={{ position: "relative" }}>
                    <PredictionCard
                        title="Occupied Beds"
                        loading={stepLoading.beds}
                        value={`${beds.predicted_occupied_beds ?? "-"} / ${beds.total_bed_capacity ?? "-"}`}
                        unit={`${beds.predicted_utilization_percent ?? "-"}% utilization`}
                        ci={beds.confidence_interval}
                        ciUnit="beds"
                        statusLabel={bedRisk.label}
                        statusBg={bedRisk.bg}
                        statusColor={bedRisk.color}
                        statusBorder={bedRisk.border}
                        sparklineData={beds.historical_trend}
                        sparklineColor="#6366f1"
                        isFallback={beds.is_fallback}
                    />
                    <button
                        onClick={() => handleOpenExplanation("bed", "counterfactual")}
                        style={explainCardBtnStyle}
                    >
                        🧠 Explain & Counterfactuals →
                    </button>
                </div>

                {/* Emergency Visits */}
                <div style={{ position: "relative" }}>
                    <PredictionCard
                        title="Emergency Visits"
                        loading={stepLoading.emergency}
                        value={emergency.predicted_emergencies ?? "-"}
                        unit="cases forecast"
                        ci={emergency.confidence_interval}
                        statusLabel={emergency.emergency_load_level || "MODERATE"}
                        statusColor="#10b981"
                        sparklineData={emergency.historical_trend}
                        sparklineColor="#10b981"
                        isFallback={emergency.is_fallback}
                    />
                    <button
                        onClick={() => handleOpenExplanation("emergency", "counterfactual")}
                        style={explainCardBtnStyle}
                    >
                        🧠 Explain & Counterfactuals →
                    </button>
                </div>
            </div>

            {/* DISEASE TRENDS FORECASTING SECTION */}
            <div style={{ ...sectionStyle, marginBottom: "30px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "14px", marginBottom: "20px" }}>
                    <div>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            <span style={{ fontSize: "11px", fontWeight: "700", background: "#fef2f2", color: "#dc2626", padding: "3px 8px", borderRadius: "10px" }}>
                                EPIDEMIOLOGICAL SURVEILLANCE
                            </span>
                            <span style={{ fontSize: "12px", color: "#64748b" }}>
                                SEIR-Time-Series Outbreak Engine
                            </span>
                        </div>
                        <h2 style={{ ...sectionTitleStyle, margin: "6px 0 0" }}>
                            Disease Trends & Epidemic Outbreak Forecasts
                        </h2>
                    </div>

                    <button
                        onClick={() => handleOpenExplanation("disease", "counterfactual")}
                        style={{
                            background: "#f1f5f9",
                            border: "1px solid #cbd5e1",
                            padding: "6px 12px",
                            borderRadius: "6px",
                            fontSize: "12px",
                            fontWeight: "600",
                            color: "#0f172a",
                            cursor: "pointer"
                        }}
                    >
                        🧠 Explain Outbreak Levers →
                    </button>
                </div>

                {stepLoading.disease ? (
                    <div style={{ padding: "24px", textAlign: "center", color: "#64748b", fontSize: "13px" }}>
                        Loading Disease Trends & SEIR surveillance...
                    </div>
                ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "16px" }}>
                        {(diseaseData?.diseases || []).map((disease) => {
                            const isHigh = disease.outbreak_risk === "HIGH";
                            const isMod = disease.outbreak_risk === "MODERATE";
                            return (
                                <div
                                    key={disease.id}
                                    style={{
                                        padding: "18px",
                                        borderRadius: "12px",
                                        border: `1px solid ${isHigh ? "#fecaca" : isMod ? "#fde68a" : "#e2e8f0"}`,
                                        background: isHigh ? "#fef2f2" : isMod ? "#fffbeb" : "#ffffff",
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: "10px",
                                        boxShadow: "0 2px 6px rgba(0,0,0,0.03)"
                                    }}
                                >
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                                        <div>
                                            <span style={{ fontSize: "10px", fontWeight: "700", color: "#64748b", textTransform: "uppercase" }}>
                                                {disease.category}
                                            </span>
                                            <h3 style={{ margin: "4px 0 0", fontSize: "15px", color: "#0f172a" }}>
                                                {disease.disease_name}
                                            </h3>
                                        </div>
                                        <span style={{
                                            padding: "3px 8px",
                                            borderRadius: "12px",
                                            fontSize: "10px",
                                            fontWeight: "700",
                                            background: isHigh ? "#fee2e2" : isMod ? "#fef3c7" : "#ecfdf5",
                                            color: isHigh ? "#dc2626" : isMod ? "#b45309" : "#059669",
                                            border: `1px solid ${isHigh ? "#fca5a5" : isMod ? "#fde68a" : "#a7f3d0"}`
                                        }}>
                                            {disease.outbreak_risk} RISK
                                        </span>
                                    </div>

                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", margin: "6px 0" }}>
                                        <div>
                                            <div style={{ fontSize: "24px", fontWeight: "700", color: "#0f172a" }}>
                                                {disease.next_day_cases}
                                                <small style={{ fontSize: "12px", color: "#64748b", fontWeight: "normal", marginLeft: "4px" }}>cases / day</small>
                                            </div>
                                            <div style={{ fontSize: "11px", color: "#64748b" }}>
                                                7-Day Total: <strong>{disease.seven_day_total}</strong> cases
                                            </div>
                                        </div>
                                        <div style={{ textAlign: "right" }}>
                                            <div style={{ fontSize: "12px", fontWeight: "700", color: disease.weekly_growth_percent > 0 ? "#dc2626" : "#059669" }}>
                                                {disease.weekly_growth_percent > 0 ? `▲ +${disease.weekly_growth_percent}%` : `▼ ${disease.weekly_growth_percent}%`}
                                            </div>
                                            <div style={{ fontSize: "11px", color: "#64748b" }}>
                                                Rt: <strong>{disease.rt_reproduction_ratio}</strong>
                                            </div>
                                        </div>
                                    </div>

                                    <div style={{ padding: "8px 10px", background: "#ffffff", borderRadius: "8px", fontSize: "11px", border: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between" }}>
                                        <span>Projected Ward Beds: <strong>{disease.projected_ward_beds}</strong></span>
                                        <span>Projected ICU: <strong>{disease.projected_icu_beds}</strong></span>
                                    </div>

                                    <div style={{ fontSize: "11px", color: "#475569", lineHeight: "1.4" }}>
                                        <strong>Recommendation:</strong> {disease.clinical_recommendation}
                                    </div>

                                    <button
                                        onClick={() => handleOpenExplanation("disease", "counterfactual")}
                                        style={{
                                            background: "transparent",
                                            border: "1px solid #cbd5e1",
                                            borderRadius: "6px",
                                            padding: "6px",
                                            fontSize: "11px",
                                            fontWeight: "600",
                                            color: "#334155",
                                            cursor: "pointer",
                                            marginTop: "auto"
                                        }}
                                    >
                                        Inspect Counterfactual & Sensitivity →
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* INTERACTIVE EXPLAINABILITY MODAL (COUNTERFACTUAL, SENSITIVITY, SHAP, LIME) */}
            {isExplainModalOpen && (
                <div style={{
                    position: "fixed",
                    inset: 0,
                    zIndex: 9999,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "rgba(15, 23, 42, 0.6)",
                    backdropFilter: "blur(6px)",
                    padding: "20px"
                }}>
                    <div style={{
                        background: "#ffffff",
                        width: "100%",
                        maxWidth: "880px",
                        maxHeight: "90vh",
                        overflowY: "auto",
                        borderRadius: "16px",
                        boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
                        border: "1px solid #e2e8f0",
                        display: "flex",
                        flexDirection: "column"
                    }}>
                        {/* Modal Header */}
                        <div style={{
                            padding: "22px 28px",
                            borderBottom: "1px solid #e2e8f0",
                            background: "linear-gradient(135deg, #0f172a, #1e293b)",
                            color: "#ffffff",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start"
                        }}>
                            <div>
                                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                                    <span style={{ fontSize: "11px", fontWeight: "700", background: "rgba(20, 184, 166, 0.25)", color: "#5eead4", padding: "3px 10px", borderRadius: "10px", letterSpacing: "0.5px" }}>
                                        MULTIMODAL EXPLAINABLE AI
                                    </span>
                                    <span style={{ fontSize: "12px", color: "#94a3b8" }}>
                                        Counterfactual Recourse • Global Sensitivity • SHAP • LIME
                                    </span>
                                </div>
                                <h2 style={{ margin: 0, fontSize: "22px", fontFamily: "Georgia, serif", color: "#ffffff" }}>
                                    Clinical Decision Explainability & Actionable Levers
                                </h2>
                                <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#cbd5e1" }}>
                                    Compare actionable Counterfactuals & Global Permutation Sensitivity against local SHAP & LIME attributions.
                                </p>
                            </div>
                            <button
                                onClick={() => setIsExplainModalOpen(false)}
                                style={{
                                    background: "rgba(255, 255, 255, 0.1)",
                                    border: "none",
                                    color: "#ffffff",
                                    width: "34px",
                                    height: "34px",
                                    borderRadius: "8px",
                                    fontSize: "18px",
                                    cursor: "pointer"
                                }}
                            >
                                ✕
                            </button>
                        </div>

                        {/* Model Selector & 4-Method Selector */}
                        <div style={{ padding: "16px 28px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", display: "flex", flexDirection: "column", gap: "12px" }}>
                            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                                {[
                                    { key: "admission", label: "Admissions" },
                                    { key: "icu", label: "ICU Occupancy" },
                                    { key: "bed", label: "Beds" },
                                    { key: "emergency", label: "Emergency" },
                                    { key: "medicine", label: "Medicines" },
                                    { key: "disease", label: "Disease Trends" }
                                ].map(m => (
                                    <button
                                        key={m.key}
                                        onClick={() => handleSwitchExplainModel(m.key)}
                                        style={{
                                            padding: "6px 12px",
                                            borderRadius: "6px",
                                            fontSize: "12px",
                                            fontWeight: "600",
                                            cursor: "pointer",
                                            border: "1px solid #cbd5e1",
                                            background: selectedExplainModel === m.key ? "#0f172a" : "#ffffff",
                                            color: selectedExplainModel === m.key ? "#ffffff" : "#475569"
                                        }}
                                    >
                                        {m.label}
                                    </button>
                                ))}
                            </div>

                            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                                {EXPLAIN_METHODS.map(m => {
                                    const active = explainMethod === m.key;
                                    return (
                                        <button
                                            key={m.key}
                                            onClick={() => handleSwitchExplainMethod(m.key)}
                                            style={{
                                                padding: "7px 14px",
                                                borderRadius: "8px",
                                                fontSize: "12px",
                                                fontWeight: "700",
                                                cursor: "pointer",
                                                border: active ? `1px solid ${m.color}` : "1px solid #cbd5e1",
                                                background: active ? m.color : "#ffffff",
                                                color: active ? "#ffffff" : "#475569"
                                            }}
                                        >
                                            {m.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Modal Body */}
                        <div style={{ padding: "24px 28px" }}>
                            {explainLoading ? (
                                <div style={{ padding: "40px", textAlign: "center" }}>
                                    <div style={{ width: "32px", height: "32px", borderRadius: "50%", border: "3px solid #cbd5e1", borderTopColor: activeMethodConfig.color, animation: "spin 1s linear infinite", margin: "0 auto" }} />
                                    <p style={{ marginTop: "12px", color: "#64748b", fontSize: "13px" }}>
                                        Computing {activeMethodConfig.label} for {selectedExplainModel}...
                                    </p>
                                </div>
                            ) : explanationData ? (
                                <div>
                                    {/* Executive Summary Banner */}
                                    <div style={{
                                        background: activeMethodConfig.bg,
                                        border: `1px solid ${activeMethodConfig.border}`,
                                        padding: "16px 20px",
                                        borderRadius: "10px",
                                        marginBottom: "20px"
                                    }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px", flexWrap: "wrap", gap: "8px" }}>
                                            <strong style={{ fontSize: "14px", color: activeMethodConfig.color }}>
                                                {explanationData.method || activeMethodConfig.title}
                                            </strong>
                                            <span style={{ fontSize: "11px", color: "#64748b", fontWeight: "600" }}>
                                                {explanationData.evaluatedDays
                                                    ? `Evaluated across ${explanationData.evaluatedDays} hospital days`
                                                    : `${explanationData.positiveFactors} Upward · ${explanationData.negativeFactors} Moderating`}
                                            </span>
                                        </div>
                                        <p style={{ margin: 0, fontSize: "13px", color: "#334155", lineHeight: "1.5" }}>
                                            {explanationData.summary}
                                        </p>

                                        {explainMethod === "counterfactual" && explanationData.baselinePrediction != null && (
                                            <div style={{ display: "flex", gap: "12px", marginTop: "12px", flexWrap: "wrap" }}>
                                                <div style={{ background: "#ffffff", padding: "8px 12px", borderRadius: "8px", border: "1px solid #ccfbf1", fontSize: "12px" }}>
                                                    <span style={{ color: "#64748b" }}>Baseline Forecast: </span>
                                                    <strong style={{ color: "#0f172a" }}>{explanationData.baselinePrediction}</strong>
                                                </div>
                                                <div style={{ background: "#ffffff", padding: "8px 12px", borderRadius: "8px", border: "1px solid #ccfbf1", fontSize: "12px" }}>
                                                    <span style={{ color: "#64748b" }}>Safe Target: </span>
                                                    <strong style={{ color: "#0369a1" }}>≤ {explanationData.targetPrediction}</strong>
                                                </div>
                                                <div style={{ background: "#ffffff", padding: "8px 12px", borderRadius: "8px", border: "1px solid #ccfbf1", fontSize: "12px" }}>
                                                    <span style={{ color: "#64748b" }}>With Top Levers: </span>
                                                    <strong style={{ color: "#059669" }}>{explanationData.counterfactualPrediction}</strong>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    <h3 style={{ margin: "0 0 14px", fontSize: "15px", color: "#0f172a" }}>
                                        {explainMethod === "counterfactual"
                                            ? "Actionable Operational Levers (Minimum Change Recourse)"
                                            : explainMethod === "sensitivity"
                                                ? "Global Historical Permutation & Partial-Dependence Curves"
                                                : "Feature Importance & Direction of Impact"}
                                    </h3>

                                    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                                        {explanationData.features?.map((feature) => {
                                            const isPos = feature.direction === "positive";
                                            return (
                                                <div
                                                    key={feature.name}
                                                    style={{
                                                        padding: "12px 16px",
                                                        background: "#ffffff",
                                                        borderRadius: "8px",
                                                        border: "1px solid #e2e8f0",
                                                        boxShadow: "0 1px 3px rgba(0,0,0,0.03)"
                                                    }}
                                                >
                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px", flexWrap: "wrap", gap: "8px" }}>
                                                        <div>
                                                            <strong style={{ fontSize: "13px", color: "#0f172a" }}>
                                                                {feature.displayName}
                                                            </strong>
                                                            <span style={{ fontSize: "11px", color: "#64748b", marginLeft: "8px" }}>
                                                                Current: <b>{feature.observedValue}</b>
                                                                {feature.targetValue != null && (
                                                                    <> → Target: <b style={{ color: "#0f766e" }}>{feature.targetValue}</b></>
                                                                )}
                                                            </span>
                                                        </div>
                                                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                                            {feature.feasibility && (
                                                                <span style={{ fontSize: "10px", fontWeight: "700", background: "#f0fdfa", color: "#0f766e", border: "1px solid #99f6e4", padding: "2px 7px", borderRadius: "10px" }}>
                                                                    {feature.feasibility} Feasibility
                                                                </span>
                                                            )}
                                                            {feature.monotonicity && (
                                                                <span style={{ fontSize: "10px", fontWeight: "700", background: "#f0f9ff", color: "#0369a1", border: "1px solid #bae6fd", padding: "2px 7px", borderRadius: "10px" }}>
                                                                    {feature.monotonicity}
                                                                </span>
                                                            )}
                                                            <span style={{ fontSize: "12px", fontWeight: "700", color: isPos ? "#dc2626" : "#059669" }}>
                                                                {isPos ? `+${feature.impact}` : feature.impact}
                                                            </span>
                                                            <span style={{ fontSize: "11px", color: "#94a3b8" }}>
                                                                ({feature.percentage}%)
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <div style={{ height: "7px", background: "#f1f5f9", borderRadius: "4px", overflow: "hidden", marginBottom: "6px" }}>
                                                        <div style={{
                                                            height: "100%",
                                                            width: `${Math.min(100, Math.max(10, feature.percentage))}%`,
                                                            background: explainMethod === "counterfactual"
                                                                ? "linear-gradient(90deg, #14b8a6, #0f766e)"
                                                                : isPos
                                                                    ? "linear-gradient(90deg, #f87171, #ef4444)"
                                                                    : "linear-gradient(90deg, #34d399, #10b981)",
                                                            borderRadius: "4px"
                                                        }} />
                                                    </div>

                                                    <p style={{ margin: 0, fontSize: "11px", color: "#64748b", lineHeight: "1.4" }}>
                                                        {feature.insight}
                                                    </p>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : (
                                <div style={{ padding: "30px", textAlign: "center", color: "#64748b" }}>
                                    No explanation data currently returned for this model.
                                </div>
                            )}
                        </div>

                        {/* Modal Footer */}
                        <div style={{ padding: "16px 28px", borderTop: "1px solid #e2e8f0", background: "#f8fafc", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                            <span style={{ fontSize: "12px", color: "#64748b" }}>
                                {activeMethodConfig.footerNote}
                            </span>
                            <button
                                onClick={() => setIsExplainModalOpen(false)}
                                style={{
                                    background: "#0f172a",
                                    color: "#ffffff",
                                    border: "none",
                                    padding: "8px 18px",
                                    borderRadius: "8px",
                                    fontSize: "13px",
                                    fontWeight: "600",
                                    cursor: "pointer"
                                }}
                            >
                                Done
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODEL QUALITY & ACCURACY SECTION */}
            <section className="model-metrics-section" style={{ borderRadius: "12px", boxShadow: "0 10px 25px rgba(18, 63, 59, 0.2)", marginBottom: "30px" }}>
                <div className="section-heading">
                    <div>
                        <p className="eyebrow">MODEL QUALITY & RELIABILITY</p>
                        <h2 style={{ color: "#ffffff" }}>Prediction accuracy & cross-validated metrics</h2>
                    </div>
                    <span>
                        {modelSummary
                            ? `${modelSummary.trainedModels} of ${modelSummary.totalModels} models active`
                            : "Cross-validated evaluation scores"}
                    </span>
                </div>

                <div className="model-metrics-grid">
                    {metricModels.map(([modelType, title]) => {
                        const status = modelStatus[modelType] || {};
                        const modelData = data?.[modelType] || {};
                        const activeModelName = status.modelName || modelData.model || learningMethods[modelType];

                        const maeVal = status.mae ?? modelData.mae;
                        const rmseVal = status.rmse ?? modelData.rmse;
                        const r2Val = status.r2 ?? modelData.r2;

                        return (
                            <article className="model-metric-card" key={modelType} style={{ borderRadius: "8px" }}>
                                <div className="model-metric-title">
                                    <span className={`metric-dot metric-dot-${modelType}`} />
                                    <strong style={{ color: "#ffffff" }}>{title}</strong>
                                </div>

                                <div style={{ display: "flex", flexDirection: "column", gap: "6px", margin: "8px 0 12px 0" }}>
                                    <div className="active-model-badge" style={{ background: "rgba(255, 255, 255, 0.12)", color: "#79d6ba", padding: "4px 8px", borderRadius: "6px", fontSize: "11px", fontWeight: "700", width: "fit-content" }}>
                                        ⚡ {activeModelName}
                                    </div>
                                </div>

                                <div className="model-metric-values">
                                    <MetricValue label="MAE" value={maeVal} />
                                    <MetricValue label="RMSE" value={rmseVal} />
                                    <MetricValue label="R²" value={r2Val} />
                                </div>

                                <button
                                    onClick={() => handleOpenExplanation(modelType, "counterfactual")}
                                    style={{
                                        marginTop: "12px",
                                        background: "rgba(255, 255, 255, 0.1)",
                                        border: "1px solid rgba(255, 255, 255, 0.2)",
                                        color: "#ffffff",
                                        padding: "4px 10px",
                                        borderRadius: "6px",
                                        fontSize: "11px",
                                        cursor: "pointer",
                                        width: "100%"
                                    }}
                                >
                                    Explain & Counterfactuals →
                                </button>
                            </article>
                        );
                    })}
                </div>
            </section>

            {/* Historical charts */}
            <section style={{ marginBottom: "30px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
                    <HistoryLineChart title="Daily Bed Allocation Trend" data={beds} color="#6366f1" loading={stepLoading.beds} />
                    <HistoryLineChart title="Emergency Inflow Trend" data={emergency} color="#059669" loading={stepLoading.emergency} />
                </div>
            </section>

            {/* Medicine Stock Demands */}
            <div style={{ ...sectionStyle, marginTop: "30px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "15px", marginBottom: "20px" }}>
                    <div>
                        <h2 style={{ ...sectionTitleStyle, margin: 0 }}>
                            Medicine Stock Demand Forecast
                        </h2>
                        <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: "13px" }}>
                            {medicines.medicine_count ?? medicineList.length} medicines forecasted • {criticalMedicineCount} at critical stock risk
                        </p>
                    </div>

                    <div style={{ display: "flex", gap: "8px", background: "#f1f5f9", padding: "3px", borderRadius: "8px" }}>
                        <button
                            onClick={() => setMedicineFilter("risks_only")}
                            style={{
                                border: "none",
                                padding: "6px 12px",
                                borderRadius: "6px",
                                fontSize: "12px",
                                fontWeight: "600",
                                cursor: "pointer",
                                background: medicineFilter === "risks_only" ? "#ffffff" : "transparent",
                                color: medicineFilter === "risks_only" ? "#dc2626" : "#64748b",
                                boxShadow: medicineFilter === "risks_only" ? "0 1px 3px rgba(0,0,0,0.1)" : "none"
                            }}
                        >
                            Stock Risks Only ({medicineList.filter(m => ["OUT OF STOCK", "CRITICAL", "REORDER", "LOW STOCK"].includes(m.stock_status)).length})
                        </button>

                        <button
                            onClick={() => setMedicineFilter("all")}
                            style={{
                                border: "none",
                                padding: "6px 12px",
                                borderRadius: "6px",
                                fontSize: "12px",
                                fontWeight: "600",
                                cursor: "pointer",
                                background: medicineFilter === "all" ? "#ffffff" : "transparent",
                                color: medicineFilter === "all" ? "#0f172a" : "#64748b",
                                boxShadow: medicineFilter === "all" ? "0 1px 3px rgba(0,0,0,0.1)" : "none"
                            }}
                        >
                            All Medicines ({medicineList.length})
                        </button>
                    </div>
                </div>

                {stepLoading.medicines ? (
                    <div style={{ padding: "30px", textAlign: "center", color: "#64748b", fontSize: "13px" }}>
                        Loading Medicine Stock Demand forecast...
                    </div>
                ) : filteredMedicines.length === 0 ? (
                    <div style={{ padding: "30px", textAlign: "center", background: "#f8fafc", borderRadius: "8px", color: "#059669" }}>
                        ✅ No medicine stock risks detected. All inventory reserves are healthy.
                    </div>
                ) : (
                    <div style={{ overflowX: "auto" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                            <thead>
                                <tr>
                                    <th style={thStyle}>Medicine Name</th>
                                    <th style={thStyle}>Predicted Demand</th>
                                    <th style={thStyle}>Current Stock</th>
                                    <th style={thStyle}>Stock After Demand</th>
                                    <th style={thStyle}>Inventory Status</th>
                                    <th style={thStyle}>Est. Days Remaining</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredMedicines.map((medicine) => {
                                    const statusConfig = getMedicineStatusBadge(medicine.stock_status);
                                    return (
                                        <tr key={medicine.medicine_id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                            <td style={{ ...tdStyle, fontWeight: "600", color: "#0f172a" }}>
                                                {medicine.medicine_name}
                                                <div style={{ fontSize: "10px", color: "#94a3b8", fontWeight: "normal" }}>ID: {medicine.medicine_id}</div>
                                            </td>
                                            <td style={tdStyle}>
                                                <strong style={{ fontSize: "14px" }}>{medicine.predicted_demand}</strong> units
                                            </td>
                                            <td style={tdStyle}>{medicine.current_stock} units</td>
                                            <td style={tdStyle}>
                                                <span style={{ color: medicine.stock_after_demand < 0 ? "#dc2626" : "#1e293b", fontWeight: "600" }}>
                                                    {medicine.stock_after_demand} units
                                                </span>
                                            </td>
                                            <td style={tdStyle}>
                                                <span style={{
                                                    background: statusConfig.bg,
                                                    color: statusConfig.color,
                                                    border: `1px solid ${statusConfig.border}`,
                                                    padding: "4px 10px",
                                                    borderRadius: "12px",
                                                    fontSize: "11px",
                                                    fontWeight: "700",
                                                    display: "inline-block"
                                                }}>
                                                    {medicine.stock_status}
                                                </span>
                                            </td>
                                            <td style={tdStyle}>
                                                {medicine.estimated_days_remaining != null ? (
                                                    <span style={{ fontWeight: "600", color: medicine.estimated_days_remaining <= 2 ? "#dc2626" : "#334155" }}>
                                                        {medicine.estimated_days_remaining} {medicine.estimated_days_remaining === 1 ? "day" : "days"}
                                                    </span>
                                                ) : "-"}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Staffing alert modal */}
            {isStaffingModalOpen && (
                <div style={{
                    position: "fixed",
                    inset: 0,
                    background: "rgba(15, 23, 42, 0.6)",
                    backdropFilter: "blur(4px)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    zIndex: 1000
                }}>
                    <div style={{
                        background: "#ffffff",
                        borderRadius: "12px",
                        padding: "28px",
                        width: "90%",
                        maxWidth: "500px",
                        boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1)",
                        border: "1px solid #e2e8f0"
                    }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                            <h3 style={{ margin: 0, fontSize: "20px", fontFamily: "Georgia, serif", color: "#0f172a" }}>
                                🚨 Dispatch Capacity Staffing Alert
                            </h3>
                            <button
                                onClick={() => setIsStaffingModalOpen(false)}
                                style={{ background: "none", border: "none", fontSize: "18px", cursor: "pointer", color: "#64748b" }}
                            >
                                ✕
                            </button>
                        </div>

                        {alertSuccessMsg ? (
                            <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#065f46", padding: "16px", borderRadius: "8px", fontSize: "14px" }}>
                                {alertSuccessMsg}
                            </div>
                        ) : (
                            <>
                                <p style={{ color: "#64748b", fontSize: "13px", margin: "0 0 18px", lineHeight: "1.5" }}>
                                    Persist and broadcast a staffing alert to department leads and the hospital Alert Center based on today&apos;s predicted load.
                                </p>

                                <div style={{ marginBottom: "14px" }}>
                                    <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "#334155", marginBottom: "6px" }}>
                                        Target Department / Shift
                                    </label>
                                    <select
                                        value={alertDepartment}
                                        onChange={(e) => setAlertDepartment(e.target.value)}
                                        style={{ width: "100%", padding: "10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                                    >
                                        <option value="ICU & Emergency">ICU & Emergency Shift Leads</option>
                                        <option value="General Nursing Ward">General Nursing Ward Supervisor</option>
                                        <option value="Pharmacy Management">Pharmacy Inventory Manager</option>
                                        <option value="All Hospital Operations">All Hospital Operations Leads</option>
                                    </select>
                                </div>

                                <div style={{ marginBottom: "18px" }}>
                                    <label style={{ display: "block", fontSize: "12px", fontWeight: "700", color: "#334155", marginBottom: "6px" }}>
                                        Alert Context / Instructions (Optional)
                                    </label>
                                    <textarea
                                        rows={3}
                                        placeholder="e.g., ICU utilization predicted at 85%. Prepare 2 float nurses for evening shift."
                                        value={alertNotes}
                                        onChange={(e) => setAlertNotes(e.target.value)}
                                        style={{ width: "100%", padding: "10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px", fontFamily: "inherit" }}
                                    />
                                </div>

                                <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                                    <button
                                        onClick={() => setIsStaffingModalOpen(false)}
                                        style={{ background: "#f1f5f9", color: "#475569", border: "none", padding: "10px 16px", borderRadius: "6px", cursor: "pointer", fontWeight: "600" }}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleSendStaffingAlert}
                                        disabled={alertSending}
                                        style={{ background: "#dc2626", color: "#ffffff", border: "none", padding: "10px 18px", borderRadius: "6px", cursor: "pointer", fontWeight: "600" }}
                                    >
                                        {alertSending ? "Dispatching..." : "Dispatch Alert"}
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

const explainCardBtnStyle = {
    marginTop: "8px",
    background: "#f8fafc",
    border: "1px solid #cbd5e1",
    borderRadius: "6px",
    padding: "6px 10px",
    fontSize: "11px",
    fontWeight: "600",
    color: "#0f766e",
    cursor: "pointer",
    width: "100%",
    textAlign: "center"
};

const MetricValue = ({ label, value }) => (
    <div>
        <strong style={{ color: "#ffffff" }}>
            {value == null ? "-" : Number(value).toFixed(2)}
        </strong>
        <small>{label}</small>
    </div>
);

const PredictionCard = ({
    title,
    loading = false,
    value,
    unit,
    subtitle,
    ci,
    ciUnit = "",
    statusLabel,
    statusBg = "#f1f5f9",
    statusColor = "#334155",
    statusBorder = "#cbd5e1",
    sparklineData,
    sparklineColor = "#3b82f6",
    isFallback = false
}) => {
    return (
        <div
            style={{
                background: "white",
                padding: "22px",
                borderRadius: "12px",
                boxShadow: "0 2px 8px rgba(0,0,0,0.06)",
                border: "1px solid #e2e8f0",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                minHeight: "172px"
            }}
        >
            <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
                    <span style={{ fontSize: "13px", fontWeight: "600", color: "#475569" }}>
                        {title}
                    </span>

                    {!loading && statusLabel && (
                        <span
                            style={{
                                background: statusBg,
                                color: statusColor,
                                border: `1px solid ${statusBorder}`,
                                padding: "3px 8px",
                                borderRadius: "12px",
                                fontSize: "10px",
                                fontWeight: "700",
                                textTransform: "uppercase"
                            }}
                        >
                            {statusLabel}
                        </span>
                    )}
                </div>

                {loading ? (
                    <div style={{ padding: "24px 0", color: "#64748b", fontSize: "13px", display: "flex", alignItems: "center", gap: "10px" }}>
                        <div style={{ width: "16px", height: "16px", borderRadius: "50%", border: "2px solid #cbd5e1", borderTopColor: "#3b82f6", animation: "spin 0.9s linear infinite" }} />
                        <span>Loading forecast...</span>
                    </div>
                ) : (
                    <>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "8px" }}>
                            <div>
                                <h2 style={{ fontSize: "32px", margin: 0, fontWeight: "700", color: "#0f172a", fontFamily: "Georgia, serif" }}>
                                    {value}
                                </h2>
                                {unit && <span style={{ fontSize: "12px", color: "#64748b", fontWeight: "500" }}>{unit}</span>}
                            </div>

                            {sparklineData && <Sparkline data={sparklineData} color={sparklineColor} />}
                        </div>

                        {ci && Array.isArray(ci) && (
                            <div style={{ background: "#f8fafc", padding: "6px 10px", borderRadius: "6px", fontSize: "11px", color: "#475569", marginTop: "10px", border: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <span>95% Confidence Interval:</span>
                                <strong style={{ color: "#0f172a" }}>{ci[0]} – {ci[1]} {ciUnit}</strong>
                            </div>
                        )}

                        {subtitle && (
                            <p style={{ margin: "8px 0 0", fontSize: "12px", color: "#64748b" }}>
                                {subtitle}
                            </p>
                        )}
                    </>
                )}
            </div>

            {!loading && isFallback && (
                <div style={{ marginTop: "12px", paddingTop: "6px", borderTop: "1px dashed #e2e8f0", fontSize: "10px", color: "#0284c7", fontWeight: "600" }}>
                    ℹ️ Using baseline persistence fallback
                </div>
            )}
        </div>
    );
};

const getMedicineStatusBadge = (status) => {
    switch (status) {
        case "OUT OF STOCK":
            return { bg: "#fef2f2", color: "#991b1b", border: "#fca5a5" };
        case "CRITICAL":
            return { bg: "#fff7ed", color: "#c2410c", border: "#ffedd5" };
        case "REORDER":
            return { bg: "#fefce8", color: "#a16207", border: "#fef08a" };
        case "LOW STOCK":
            return { bg: "#eff6ff", color: "#1d4ed8", border: "#bfdbfe" };
        case "HEALTHY":
        default:
            return { bg: "#f0fdf4", color: "#15803d", border: "#bbf7d0" };
    }
};

const sectionStyle = {
    background: "white",
    padding: "24px",
    borderRadius: "12px",
    boxShadow: "0 2px 8px rgba(0,0,0,0.06)",
    border: "1px solid #e2e8f0"
};

const sectionTitleStyle = {
    fontSize: "20px",
    fontFamily: "Georgia, serif",
    color: "#0f172a",
    margin: "0 0 16px"
};

const thStyle = {
    textAlign: "left",
    padding: "12px",
    borderBottom: "2px solid #e2e8f0",
    color: "#475569",
    fontWeight: "700",
    fontSize: "12px",
    textTransform: "uppercase",
    letterSpacing: "0.5px"
};

const tdStyle = {
    padding: "12px",
    verticalAlign: "middle"
};

export default Predictions;
