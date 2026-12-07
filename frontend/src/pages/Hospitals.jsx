import { useEffect, useState } from "react";
import api from "../services/api";

export default function Hospitals() {
    const [hospitals, setHospitals] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    // Create Hospital state
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [newHospitalName, setNewHospitalName] = useState("");
    const [creating, setCreating] = useState(false);

    // Data Ingestion state
    const [showDataModal, setShowDataModal] = useState(false);
    const [selectedHospital, setSelectedHospital] = useState(null);
    const [admCount, setAdmCount] = useState(12);
    const [emgCount, setEmgCount] = useState(18);
    const [apptCount, setApptCount] = useState(25);
    const [ingesting, setIngesting] = useState(false);

    // Training state
    const [trainingHospitalId, setTrainingHospitalId] = useState(null);

    const loadHospitals = async () => {
        try {
            setLoading(true);
            setError("");
            const res = await api.get("/platform/hospitals");
            if (res.data?.success) {
                setHospitals(res.data.hospitals || []);
            }
        } catch (err) {
            console.error(err);
            setError(err.response?.data?.message || "Unable to load hospital nodes.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadHospitals();
    }, []);

    const handleCreateHospital = async (e) => {
        e.preventDefault();
        if (!newHospitalName.trim()) return;

        try {
            setCreating(true);
            setMessage("");
            const res = await api.post("/platform/hospitals", { hospitalName: newHospitalName });
            if (res.data?.success) {
                setMessage(`Hospital "${newHospitalName}" created successfully!`);
                setNewHospitalName("");
                setShowCreateModal(false);
                loadHospitals();
            }
        } catch (err) {
            setError(err.response?.data?.message || "Failed to create hospital.");
        } finally {
            setCreating(false);
        }
    };

    const handleIngestData = async (e) => {
        e.preventDefault();
        if (!selectedHospital) return;

        try {
            setIngesting(true);
            setMessage("");
            const res = await api.post(`/platform/hospitals/${selectedHospital.HospitalID}/data`, {
                admissionsCount: admCount,
                emergencyCount: emgCount,
                appointmentsCount: apptCount,
                date: new Date().toISOString()
            });

            if (res.data?.success) {
                setMessage(res.data.message);
                setShowDataModal(false);
            }
        } catch (err) {
            setError(err.response?.data?.message || "Data ingestion failed.");
        } finally {
            setIngesting(false);
        }
    };

    const handleTrainAllModels = async (hospitalId) => {
        try {
            setTrainingHospitalId(hospitalId);
            setMessage(`Training ML models (XGBoost, LightGBM, Prophet, SARIMAX, Random Forest) for Hospital ${hospitalId}...`);
            const res = await api.post(`/platform/hospitals/${hospitalId}/train-all`);

            if (res.data?.success) {
                setMessage(`Model cross-validation training complete for Hospital ${hospitalId}! MAE & RMSE updated.`);
                loadHospitals();
            }
        } catch (err) {
            setError(err.response?.data?.message || "Training trigger failed.");
        } finally {
            setTrainingHospitalId(null);
        }
    };

    return (
        <div style={{ padding: "30px", minHeight: "100vh", background: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)", color: "#f8fafc" }}>
            
            {/* Header Banner */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "30px", background: "rgba(30, 41, 59, 0.7)", padding: "24px", borderRadius: "16px", backdropFilter: "blur(12px)", border: "1px solid rgba(255, 255, 255, 0.1)" }}>
                <div>
                    <h1 style={{ margin: 0, fontSize: "28px", fontWeight: "700", background: "linear-gradient(90deg, #38bdf8, #818cf8)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                        Multi-Hospital Node Management
                    </h1>
                    <p style={{ margin: "6px 0 0 0", color: "#94a3b8", fontSize: "14px" }}>
                        Create hospital nodes, ingest daily operational data, and execute cross-validation ML training.
                    </p>
                </div>
                <button
                    onClick={() => setShowCreateModal(true)}
                    style={{ background: "linear-gradient(90deg, #6366f1, #4f46e5)", color: "#fff", border: "none", padding: "12px 24px", borderRadius: "10px", fontWeight: "600", cursor: "pointer", boxShadow: "0 4px 14px rgba(99, 102, 241, 0.4)", transition: "all 0.2s" }}
                >
                    + Create New Hospital
                </button>
            </div>

            {/* Notifications */}
            {message && (
                <div style={{ background: "rgba(16, 185, 129, 0.2)", border: "1px solid #10b981", color: "#6ee7b7", padding: "14px", borderRadius: "12px", marginBottom: "20px" }}>
                    ✅ {message}
                </div>
            )}
            {error && (
                <div style={{ background: "rgba(239, 68, 68, 0.2)", border: "1px solid #ef4444", color: "#fca5a5", padding: "14px", borderRadius: "12px", marginBottom: "20px" }}>
                    ⚠️ {error}
                </div>
            )}

            {/* Hospital Nodes Grid */}
            {loading ? (
                <div style={{ padding: "40px", textAlign: "center", color: "#94a3b8" }}>Loading multi-hospital network...</div>
            ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: "24px" }}>
                    {hospitals.map((h) => (
                        <div
                            key={h.HospitalID}
                            style={{ background: "rgba(30, 41, 59, 0.6)", borderRadius: "16px", padding: "24px", border: "1px solid rgba(255, 255, 255, 0.08)", backdropFilter: "blur(10px)", boxShadow: "0 8px 32px rgba(0,0,0,0.2)" }}
                        >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                                <span style={{ background: "rgba(99, 102, 241, 0.2)", color: "#a5b4fc", padding: "4px 12px", borderRadius: "20px", fontSize: "12px", fontWeight: "700" }}>
                                    Node ID #{h.HospitalID}
                                </span>
                                <span style={{ background: h.Status === "Active" ? "rgba(16, 185, 129, 0.2)" : "rgba(239, 68, 68, 0.2)", color: h.Status === "Active" ? "#34d399" : "#f87171", padding: "4px 10px", borderRadius: "20px", fontSize: "12px" }}>
                                    ● {h.Status}
                                </span>
                            </div>

                            <h3 style={{ margin: "0 0 8px 0", fontSize: "20px", color: "#f8fafc" }}>{h.HospitalName}</h3>
                            <p style={{ margin: "0 0 20px 0", fontSize: "13px", color: "#94a3b8" }}>
                                Registered Staff/Users: <strong>{h.UserCount || 1}</strong>
                            </p>

                            <div style={{ display: "flex", gap: "10px" }}>
                                <button
                                    onClick={() => { setSelectedHospital(h); setShowDataModal(true); }}
                                    style={{ flex: 1, background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8", border: "1px solid rgba(56, 189, 248, 0.3)", padding: "10px", borderRadius: "8px", fontWeight: "600", cursor: "pointer" }}
                                >
                                    + Add Daily Data
                                </button>
                                <button
                                    onClick={() => handleTrainAllModels(h.HospitalID)}
                                    disabled={trainingHospitalId === h.HospitalID}
                                    style={{ flex: 1, background: "rgba(129, 140, 248, 0.2)", color: "#c7d2fe", border: "1px solid rgba(129, 140, 248, 0.3)", padding: "10px", borderRadius: "8px", fontWeight: "600", cursor: "pointer" }}
                                >
                                    {trainingHospitalId === h.HospitalID ? "Training..." : "⚡ Train ML Models"}
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Create Hospital Modal */}
            {showCreateModal && (
                <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.7)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
                    <div style={{ background: "#1e293b", padding: "30px", borderRadius: "20px", width: "450px", border: "1px solid rgba(255, 255, 255, 0.1)", boxShadow: "0 20px 50px rgba(0,0,0,0.5)" }}>
                        <h2 style={{ margin: "0 0 16px 0", color: "#f8fafc" }}>Create New Hospital Node</h2>
                        <form onSubmit={handleCreateHospital}>
                            <div style={{ marginBottom: "20px" }}>
                                <label style={{ display: "block", color: "#94a3b8", fontSize: "14px", marginBottom: "8px" }}>Hospital Name</label>
                                <input
                                    type="text"
                                    value={newHospitalName}
                                    onChange={(e) => setNewHospitalName(e.target.value)}
                                    placeholder="e.g. St. Jude General Hospital"
                                    required
                                    style={{ width: "100%", padding: "12px", borderRadius: "8px", background: "#0f172a", border: "1px solid #334155", color: "#fff", outline: "none" }}
                                />
                            </div>
                            <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px" }}>
                                <button type="button" onClick={() => setShowCreateModal(false)} style={{ background: "transparent", color: "#94a3b8", border: "none", padding: "10px 16px", cursor: "pointer" }}>Cancel</button>
                                <button type="submit" disabled={creating} style={{ background: "#6366f1", color: "#fff", border: "none", padding: "10px 20px", borderRadius: "8px", fontWeight: "600", cursor: "pointer" }}>
                                    {creating ? "Creating..." : "Save Hospital"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Data Ingestion Modal */}
            {showDataModal && selectedHospital && (
                <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.7)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
                    <div style={{ background: "#1e293b", padding: "30px", borderRadius: "20px", width: "480px", border: "1px solid rgba(255, 255, 255, 0.1)", boxShadow: "0 20px 50px rgba(0,0,0,0.5)" }}>
                        <h2 style={{ margin: "0 0 8px 0", color: "#f8fafc" }}>Ingest Daily Data</h2>
                        <p style={{ margin: "0 0 20px 0", color: "#94a3b8", fontSize: "13px" }}>Hospital: {selectedHospital.HospitalName} (ID: {selectedHospital.HospitalID})</p>
                        <form onSubmit={handleIngestData}>
                            <div style={{ marginBottom: "16px" }}>
                                <label style={{ display: "block", color: "#94a3b8", fontSize: "13px", marginBottom: "6px" }}>Admissions Count (0 if none)</label>
                                <input type="number" min="0" step="1" value={admCount} onChange={(e) => setAdmCount(e.target.value)} required style={{ width: "100%", padding: "10px", borderRadius: "8px", background: "#0f172a", border: "1px solid #334155", color: "#fff" }} />
                            </div>
                            <div style={{ marginBottom: "16px" }}>
                                <label style={{ display: "block", color: "#94a3b8", fontSize: "13px", marginBottom: "6px" }}>Emergency Visits</label>
                                <input type="number" min="0" step="1" value={emgCount} onChange={(e) => setEmgCount(e.target.value)} required style={{ width: "100%", padding: "10px", borderRadius: "8px", background: "#0f172a", border: "1px solid #334155", color: "#fff" }} />
                            </div>
                            <div style={{ marginBottom: "20px" }}>
                                <label style={{ display: "block", color: "#94a3b8", fontSize: "13px", marginBottom: "6px" }}>Scheduled Appointments</label>
                                <input type="number" min="0" step="1" value={apptCount} onChange={(e) => setApptCount(e.target.value)} required style={{ width: "100%", padding: "10px", borderRadius: "8px", background: "#0f172a", border: "1px solid #334155", color: "#fff" }} />
                            </div>
                            <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px" }}>
                                <button type="button" onClick={() => setShowDataModal(false)} style={{ background: "transparent", color: "#94a3b8", border: "none", padding: "10px 16px", cursor: "pointer" }}>Cancel</button>
                                <button type="submit" disabled={ingesting} style={{ background: "#38bdf8", color: "#0f172a", border: "none", padding: "10px 20px", borderRadius: "8px", fontWeight: "700", cursor: "pointer" }}>
                                    {ingesting ? "Submitting..." : "Submit Records"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
