import { useState } from "react";
import { Link } from "react-router-dom";
import { useAlerts } from "../context/AlertContext";

export default function AlertNotificationCenter() {
    const {
        alerts,
        activeAlerts,
        unreadCount,
        criticalCount,
        warningCount,
        toasts,
        isDrawerOpen,
        closeAlertCenter,
        acknowledgeAlert,
        acknowledgeAll,
        dismissToast,
        refreshAlerts
    } = useAlerts();

    const [filter, setFilter] = useState("all");

    const getRouteForType = (type) => {
        switch (type?.toLowerCase()) {
            case "beds": return "/beds";
            case "icu": return "/icu";
            case "emergency": return "/emergency";
            case "medicine": return "/medicines";
            case "disease": return "/predictions";
            case "billing": return "/billing";
            case "lab": return "/lab-tests";
            case "staffing": return "/doctors";
            default: return "/alerts";
        }
    };

    const filteredAlerts = alerts.filter(a => {
        if (filter === "critical") return a.severity === "Critical";
        if (filter === "warning") return a.severity === "Warning";
        if (filter === "unread") return activeAlerts.some(act => act.id === a.id);
        return true;
    });

    return (
        <>
            {/* ========================================================
                FLOATING TOAST NOTIFICATIONS (Top Right)
            ======================================================== */}
            <div style={{
                position: "fixed",
                top: "24px",
                right: "24px",
                zIndex: 9999,
                display: "flex",
                flexDirection: "column",
                gap: "12px",
                maxWidth: "380px",
                pointerEvents: "none"
            }}>
                {toasts.map(toast => {
                    const isCritical = toast.severity === "Critical";
                    return (
                        <div
                            key={toast.id}
                            style={{
                                pointerEvents: "auto",
                                background: isCritical
                                    ? "linear-gradient(135deg, rgba(239, 68, 68, 0.95), rgba(185, 28, 28, 0.98))"
                                    : "linear-gradient(135deg, rgba(245, 158, 11, 0.95), rgba(217, 119, 6, 0.98))",
                                color: "#ffffff",
                                padding: "14px 18px",
                                borderRadius: "12px",
                                boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.25), 0 8px 10px -6px rgba(0, 0, 0, 0.2)",
                                display: "flex",
                                flexDirection: "column",
                                gap: "6px",
                                animation: "slideInRight 0.35s cubic-bezier(0.16, 1, 0.3, 1)",
                                border: isCritical ? "1px solid rgba(254, 202, 202, 0.3)" : "1px solid rgba(254, 243, 199, 0.3)",
                                backdropFilter: "blur(8px)"
                            }}
                        >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                    <span style={{
                                        width: "10px",
                                        height: "10px",
                                        borderRadius: "50%",
                                        background: "#ffffff",
                                        boxShadow: "0 0 8px #ffffff",
                                        animation: "pulse 1.5s infinite"
                                    }} />
                                    <strong style={{ fontSize: "14px", fontWeight: "700", letterSpacing: "0.2px" }}>
                                        {isCritical ? "CRITICAL ALERT" : "WARNING ALERT"}
                                    </strong>
                                </div>
                                <button
                                    onClick={() => dismissToast(toast.id)}
                                    style={{
                                        background: "transparent",
                                        border: "none",
                                        color: "rgba(255, 255, 255, 0.8)",
                                        fontSize: "18px",
                                        cursor: "pointer",
                                        padding: "0 4px",
                                        lineHeight: 1
                                    }}
                                    title="Dismiss notification"
                                >
                                    ✕
                                </button>
                            </div>
                            <div style={{ fontSize: "13px", fontWeight: "600", marginTop: "2px" }}>
                                {toast.title}
                            </div>
                            <p style={{ margin: 0, fontSize: "12px", lineHeight: "1.4", opacity: 0.95 }}>
                                {toast.message}
                            </p>
                            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "6px" }}>
                                <Link
                                    to={getRouteForType(toast.type)}
                                    onClick={() => dismissToast(toast.id)}
                                    style={{
                                        fontSize: "11px",
                                        fontWeight: "600",
                                        background: "rgba(255, 255, 255, 0.25)",
                                        color: "#ffffff",
                                        padding: "4px 10px",
                                        borderRadius: "6px",
                                        textDecoration: "none"
                                    }}
                                >
                                    Review & Action →
                                </Link>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* ========================================================
                SLIDE-OVER ALERT DRAWER
            ======================================================== */}
            {isDrawerOpen && (
                <div style={{
                    position: "fixed",
                    inset: 0,
                    zIndex: 9998,
                    display: "flex",
                    justifyContent: "flex-end",
                    background: "rgba(15, 23, 42, 0.5)",
                    backdropFilter: "blur(4px)",
                    animation: "fadeIn 0.2s ease-out"
                }}>
                    {/* Backdrop click to dismiss */}
                    <div
                        style={{ flex: 1 }}
                        onClick={closeAlertCenter}
                    />

                    {/* Drawer Content */}
                    <div style={{
                        width: "100%",
                        maxWidth: "460px",
                        background: "#ffffff",
                        height: "100vh",
                        boxShadow: "-10px 0 35px rgba(0, 0, 0, 0.2)",
                        display: "flex",
                        flexDirection: "column",
                        animation: "slideInRight 0.3s cubic-bezier(0.16, 1, 0.3, 1)"
                    }}>
                        {/* Drawer Header */}
                        <div style={{
                            padding: "24px",
                            borderBottom: "1px solid #e2e8f0",
                            background: "linear-gradient(135deg, #0f172a, #1e293b)",
                            color: "#ffffff"
                        }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                    <span style={{
                                        width: "12px",
                                        height: "12px",
                                        borderRadius: "50%",
                                        background: criticalCount > 0 ? "#ef4444" : "#10b981",
                                        boxShadow: `0 0 10px ${criticalCount > 0 ? "#ef4444" : "#10b981"}`,
                                        animation: "pulse 1.8s infinite"
                                    }} />
                                    <h2 style={{ margin: 0, fontSize: "18px", fontFamily: "Georgia, serif", color: "#ffffff" }}>
                                        Hospital Alert Center
                                    </h2>
                                </div>
                                <button
                                    onClick={closeAlertCenter}
                                    style={{
                                        background: "rgba(255, 255, 255, 0.1)",
                                        border: "none",
                                        color: "#ffffff",
                                        width: "32px",
                                        height: "32px",
                                        borderRadius: "8px",
                                        cursor: "pointer",
                                        fontSize: "16px",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center"
                                    }}
                                >
                                    ✕
                                </button>
                            </div>

                            <p style={{ margin: "0 0 14px", fontSize: "12px", color: "#94a3b8" }}>
                                Real-time monitoring across beds, ICU, emergency, disease trends & pharmacy inventory.
                            </p>

                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <div style={{ display: "flex", gap: "12px" }}>
                                    <span style={{ fontSize: "12px", color: "#f87171", fontWeight: "600" }}>
                                        ● {criticalCount} Critical
                                    </span>
                                    <span style={{ fontSize: "12px", color: "#fbbf24", fontWeight: "600" }}>
                                        ● {warningCount} Warnings
                                    </span>
                                </div>
                                <button
                                    onClick={acknowledgeAll}
                                    style={{
                                        background: "rgba(255, 255, 255, 0.15)",
                                        border: "1px solid rgba(255, 255, 255, 0.2)",
                                        color: "#ffffff",
                                        fontSize: "11px",
                                        padding: "4px 10px",
                                        borderRadius: "6px",
                                        cursor: "pointer",
                                        fontWeight: "600"
                                    }}
                                >
                                    Mark all acknowledged
                                </button>
                            </div>
                        </div>

                        {/* Filter Tabs */}
                        <div style={{
                            display: "flex",
                            padding: "10px 16px",
                            background: "#f8fafc",
                            borderBottom: "1px solid #e2e8f0",
                            gap: "8px"
                        }}>
                            {[
                                { key: "all", label: `All (${alerts.length})` },
                                { key: "unread", label: `Unread (${unreadCount})` },
                                { key: "critical", label: `Critical (${criticalCount})` },
                                { key: "warning", label: `Warnings (${warningCount})` }
                            ].map(tab => (
                                <button
                                    key={tab.key}
                                    onClick={() => setFilter(tab.key)}
                                    style={{
                                        padding: "6px 12px",
                                        borderRadius: "6px",
                                        fontSize: "12px",
                                        fontWeight: "600",
                                        cursor: "pointer",
                                        border: "none",
                                        background: filter === tab.key ? "#0f172a" : "transparent",
                                        color: filter === tab.key ? "#ffffff" : "#64748b"
                                    }}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>

                        {/* Alert Cards List */}
                        <div style={{
                            flex: 1,
                            overflowY: "auto",
                            padding: "16px",
                            display: "flex",
                            flexDirection: "column",
                            gap: "12px"
                        }}>
                            {filteredAlerts.length === 0 ? (
                                <div style={{
                                    padding: "60px 20px",
                                    textAlign: "center",
                                    color: "#94a3b8"
                                }}>
                                    <div style={{ fontSize: "36px", marginBottom: "8px" }}>🛡️</div>
                                    <div style={{ fontWeight: "600", color: "#334155" }}>All clear in this view</div>
                                    <div style={{ fontSize: "12px", marginTop: "4px" }}>No alerts matching the selected filter.</div>
                                </div>
                            ) : (
                                filteredAlerts.map(alert => {
                                    const isCritical = alert.severity === "Critical";
                                    const isWarning = alert.severity === "Warning";
                                    return (
                                        <div
                                            key={alert.id}
                                            style={{
                                                padding: "14px 16px",
                                                borderRadius: "10px",
                                                background: isCritical ? "#fef2f2" : isWarning ? "#fffbeb" : "#f8fafc",
                                                border: `1px solid ${isCritical ? "#fecaca" : isWarning ? "#fde68a" : "#e2e8f0"}`,
                                                boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: "6px"
                                            }}
                                        >
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                                                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                                    <span style={{
                                                        padding: "2px 7px",
                                                        borderRadius: "4px",
                                                        fontSize: "10px",
                                                        fontWeight: "700",
                                                        textTransform: "uppercase",
                                                        background: isCritical ? "#fee2e2" : isWarning ? "#fef3c7" : "#e2e8f0",
                                                        color: isCritical ? "#dc2626" : isWarning ? "#b45309" : "#475569"
                                                    }}>
                                                        {alert.type || "System"}
                                                    </span>
                                                    <strong style={{ fontSize: "13px", color: "#0f172a" }}>
                                                        {alert.title}
                                                    </strong>
                                                </div>
                                                <button
                                                    onClick={() => acknowledgeAlert(alert.id)}
                                                    style={{
                                                        background: "none",
                                                        border: "none",
                                                        color: "#94a3b8",
                                                        cursor: "pointer",
                                                        fontSize: "13px",
                                                        padding: "2px"
                                                    }}
                                                    title="Acknowledge alert"
                                                >
                                                    ✓
                                                </button>
                                            </div>

                                            <p style={{ margin: 0, fontSize: "12px", color: "#475569", lineHeight: "1.4" }}>
                                                {alert.message}
                                            </p>

                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "4px" }}>
                                                <span style={{ fontSize: "11px", color: "#94a3b8" }}>
                                                    Target: {alert.target || "Hospital General"}
                                                </span>
                                                <Link
                                                    to={getRouteForType(alert.type)}
                                                    onClick={closeAlertCenter}
                                                    style={{
                                                        fontSize: "11px",
                                                        fontWeight: "600",
                                                        color: isCritical ? "#dc2626" : isWarning ? "#d97706" : "#2563eb",
                                                        textDecoration: "none"
                                                    }}
                                                >
                                                    Open Action View →
                                                </Link>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Drawer Footer */}
                        <div style={{
                            padding: "16px 20px",
                            borderTop: "1px solid #e2e8f0",
                            background: "#f8fafc",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center"
                        }}>
                            <button
                                onClick={refreshAlerts}
                                style={{
                                    background: "#ffffff",
                                    border: "1px solid #cbd5e1",
                                    padding: "8px 14px",
                                    borderRadius: "8px",
                                    fontSize: "12px",
                                    fontWeight: "600",
                                    color: "#334155",
                                    cursor: "pointer"
                                }}
                            >
                                🔄 Refresh Telemetry
                            </button>
                            <Link
                                to="/alerts"
                                onClick={closeAlertCenter}
                                style={{
                                    fontSize: "12px",
                                    fontWeight: "600",
                                    color: "#2563eb",
                                    textDecoration: "none"
                                }}
                            >
                                Open Full Alerts Console →
                            </Link>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
