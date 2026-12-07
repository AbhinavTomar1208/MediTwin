import { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import api from "../services/api";

const AlertContext = createContext(null);

export function AlertProvider({ children }) {
    const [alerts, setAlerts] = useState([]);
    const [acknowledgedIds, setAcknowledgedIds] = useState(() => {
        try {
            return JSON.parse(localStorage.getItem("meditwin_acknowledged_alerts") || "[]");
        } catch {
            return [];
        }
    });
    const [toasts, setToasts] = useState([]);
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [lastSync, setLastSync] = useState(null);

    const seenIdsRef = useRef(new Set());
    const cachedPredictionsRef = useRef({});
    const lastPredictionDateRef = useRef("");
    const refreshInFlightRef = useRef(false);

    // Fetch live operational alerts (every 45s) and daily ML predictions (at most once per day)
    const refreshAlerts = useCallback(async (forcePredictions = false) => {
        if (refreshInFlightRef.current) return;
        refreshInFlightRef.current = true;

        try {
            const alertsRes = await api.get("/alerts");
            const operational = alertsRes?.data?.alerts || [];

            const todayKey = new Date().toISOString().slice(0, 10);
            if (forcePredictions || lastPredictionDateRef.current !== todayKey) {
                try {
                    // Only fetch once per day (or if already cached on server/ML API)
                    const statusRes = await api.get("/ml-predictions/daily-status");
                    if (statusRes.data?.cachedModels > 0 || forcePredictions) {
                        const predRes = await api.get("/ml-predictions");
                        if (predRes?.data?.predictions) {
                            cachedPredictionsRef.current = predRes.data.predictions;
                            lastPredictionDateRef.current = todayKey;
                        }
                    }
                } catch {
                    // Non-fatal: operational alerts still update immediately
                }
            }

            const predictions = cachedPredictionsRef.current || {};
            const forecastAlerts = [];

            const icu = predictions.icu;
            if (icu && Number(icu.predicted_utilization_percent) >= 85) {
                forecastAlerts.push({
                    id: "forecast-icu-occupancy",
                    type: "ICU",
                    severity: icu.predicted_utilization_percent >= 90 ? "Critical" : "Warning",
                    title: "Projected Critical ICU Demand",
                    message: `Tomorrow's predicted ICU occupancy is ${icu.predicted_utilization_percent}% (${icu.predicted_icu_occupancy} beds).`,
                    target: "ICU",
                    sourceID: null
                });
            }

            const beds = predictions.beds;
            if (beds && Number(beds.predicted_utilization_percent) >= 80) {
                forecastAlerts.push({
                    id: "forecast-bed-occupancy",
                    type: "Beds",
                    severity: beds.predicted_utilization_percent >= 90 ? "Critical" : "Warning",
                    title: "High Hospital Bed Occupancy Forecast",
                    message: `Overall bed utilization projected to reach ${beds.predicted_utilization_percent}%. Prepare step-down transfers.`,
                    target: "General Wards",
                    sourceID: null
                });
            }

            const emergency = predictions.emergency;
            if (emergency && Number(emergency.predicted_emergencies) >= 28) {
                forecastAlerts.push({
                    id: "forecast-emergency-surge",
                    type: "Emergency",
                    severity: emergency.predicted_emergencies >= 35 ? "Critical" : "Warning",
                    title: "Forecast Emergency Patient Influx",
                    message: `Projected emergency load: ${emergency.predicted_emergencies} arrivals tomorrow. Roster extra triage team.`,
                    target: "Emergency Room",
                    sourceID: null
                });
            }

            const diseases = predictions.disease?.diseases || [];
            diseases.filter(d => d.outbreak_risk === "HIGH").forEach(d => {
                forecastAlerts.push({
                    id: `forecast-disease-${d.id}`,
                    type: "Disease",
                    severity: "Critical",
                    title: `Outbreak Risk: ${d.disease_name}`,
                    message: `Weekly growth ${d.weekly_growth_percent}% (Rt: ${d.rt_reproduction_ratio}). Projected ${d.seven_day_total} cases over next 7 days.`,
                    target: d.category,
                    sourceID: null
                });
            });

            (predictions.medicines?.medicines || []).forEach(m => {
                if (m.stock_status === "OUT OF STOCK" || m.stock_status === "REORDER") {
                    forecastAlerts.push({
                        id: `forecast-med-${m.medicine_id}`,
                        type: "Medicine",
                        severity: m.stock_status === "OUT OF STOCK" ? "Critical" : "Warning",
                        title: `${m.medicine_name} ${m.stock_status}`,
                        message: `Current stock: ${m.current_stock}. Projected post-demand stock: ${m.stock_after_demand}.`,
                        target: m.medicine_name,
                        sourceID: m.medicine_id
                    });
                }
            });

            const combined = [...operational, ...forecastAlerts];
            const uniqueMap = new Map();
            combined.forEach(a => {
                if (!uniqueMap.has(a.id)) uniqueMap.set(a.id, a);
            });
            const merged = Array.from(uniqueMap.values());

            merged.forEach(alert => {
                if (!seenIdsRef.current.has(alert.id) && (alert.severity === "Critical" || alert.severity === "Warning")) {
                    seenIdsRef.current.add(alert.id);
                    setToasts(prev => [
                        ...prev.slice(-3),
                        {
                            ...alert,
                            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                        }
                    ]);
                } else {
                    seenIdsRef.current.add(alert.id);
                }
            });

            setAlerts(merged);
            setLastSync(new Date());
        } catch (err) {
            console.error("Alert background refresh error:", err);
        } finally {
            refreshInFlightRef.current = false;
        }
    }, []);

    useEffect(() => {
        refreshAlerts(false);
        const interval = setInterval(() => refreshAlerts(false), 45000);
        return () => clearInterval(interval);
    }, [refreshAlerts]);

    const acknowledgeAlert = (id) => {
        setAcknowledgedIds(prev => {
            const updated = [...prev, id];
            try {
                localStorage.setItem("meditwin_acknowledged_alerts", JSON.stringify(updated));
            } catch {}
            return updated;
        });
    };

    const acknowledgeAll = () => {
        const allIds = alerts.map(a => a.id);
        setAcknowledgedIds(allIds);
        try {
            localStorage.setItem("meditwin_acknowledged_alerts", JSON.stringify(allIds));
        } catch {}
    };

    const dismissToast = (id) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    };

    const activeAlerts = alerts.filter(a => !acknowledgedIds.includes(a.id));
    const criticalCount = activeAlerts.filter(a => a.severity === "Critical").length;
    const warningCount = activeAlerts.filter(a => a.severity === "Warning").length;

    return (
        <AlertContext.Provider
            value={{
                alerts,
                activeAlerts,
                unreadCount: activeAlerts.length,
                criticalCount,
                warningCount,
                toasts,
                isDrawerOpen,
                setIsDrawerOpen,
                openAlertCenter: () => setIsDrawerOpen(true),
                closeAlertCenter: () => setIsDrawerOpen(false),
                acknowledgeAlert,
                acknowledgeAll,
                dismissToast,
                refreshAlerts,
                lastSync
            }}
        >
            {children}
        </AlertContext.Provider>
    );
}

export function useAlerts() {
    return useContext(AlertContext);
}
