import { useEffect, useState } from "react";
import api from "../services/api";
import Pagination from "../components/Pagination";
import {
    getDoctorSchedule,
    autoBalanceDoctorSchedule,
    updateDoctorScheduleSlot
} from "../services/predictionService";


// ======================================================
// EMPTY FORM
// ======================================================

const emptyForm = {
    FirstName: "",
    LastName: "",
    Specialization: "",
    DepartmentID: "",
    Phone: "",
    Email: "",
    Status: "Available"
};


// ======================================================
// DOCTORS COMPONENT
// ======================================================

function Doctors() {

    // ==================================================
    // DATA STATES
    // ==================================================

    const [doctors, setDoctors] = useState([]);
    const [departments, setDepartments] = useState([]);
    const [activeTab, setActiveTab] = useState("directory"); // "directory" | "scheduling"
    const [rebalanceAlert, setRebalanceAlert] = useState("");
    const [weeklyRoster, setWeeklyRoster] = useState({});
    const [demandDrivers, setDemandDrivers] = useState(null);
    const [scheduleLoading, setScheduleLoading] = useState(false);
    const [autoBalancing, setAutoBalancing] = useState(false);
    const [scheduleError, setScheduleError] = useState("");

    // Filter states
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [departmentFilter, setDepartmentFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");

    // UI states
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [showForm, setShowForm] = useState(false);
    const [editingID, setEditingID] = useState(null);
    const [form, setForm] = useState(emptyForm);
    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);

    // Load Doctors (real hospital records)
    const loadDoctors = async () => {
        try {
            setLoading(true);
            setError("");
            const response = await api.get("/doctors");
            setDoctors(Array.isArray(response.data?.doctors) ? response.data.doctors : []);
        } catch (err) {
            console.error("Unable to load doctors:", err);
            setError(err.response?.data?.message || "Unable to load doctors.");
        } finally {
            setLoading(false);
        }
    };

    // Load Departments
    const loadDepartments = async () => {
        try {
            const response = await api.get("/departments");
            setDepartments(Array.isArray(response.data?.departments) ? response.data.departments : []);
        } catch (err) {
            console.warn("Unable to load departments:", err.message);
        }
    };

    // Load Interconnected Doctor Shift Schedule (ML + Appointments + ER + ICU driven)
    const loadSchedule = async () => {
        try {
            setScheduleLoading(true);
            setScheduleError("");
            const res = await getDoctorSchedule();
            if (res?.roster) setWeeklyRoster(res.roster);
            if (res?.demandDrivers) setDemandDrivers(res.demandDrivers);
            if (Array.isArray(res?.doctors) && res.doctors.length > 0) {
                setDoctors(res.doctors);
            }
        } catch (err) {
            console.error("Unable to load doctor schedule:", err);
            setScheduleError(err.response?.data?.message || "Unable to load shift schedule.");
        } finally {
            setScheduleLoading(false);
        }
    };

    useEffect(() => {
        let active = true;
        (async () => {
            await loadDoctors();
            if (!active) return;
            await loadDepartments();
            if (!active) return;
            await loadSchedule();
        })();
        return () => { active = false; };
    }, []);

    // ⚡ Resource Decision: Persisted AI Shift Auto-Rebalancer
    const handleAutoBalanceRoster = async () => {
        try {
            setAutoBalancing(true);
            setScheduleError("");
            const res = await autoBalanceDoctorSchedule();
            if (res?.roster) setWeeklyRoster(res.roster);
            if (res?.demandDrivers) setDemandDrivers(res.demandDrivers);
            if (Array.isArray(res?.doctors) && res.doctors.length > 0) {
                setDoctors(res.doctors);
            }
            setRebalanceAlert(`⚡ ${res?.message || "AI Staffing Optimization completed."}`);
            setTimeout(() => setRebalanceAlert(""), 8000);
        } catch (err) {
            setScheduleError(err.response?.data?.message || "Unable to auto-rebalance roster.");
        } finally {
            setAutoBalancing(false);
        }
    };

    // Persist manual doctor assignment/removal in a slot
    const handleToggleDoctorSlot = async (slotKey, doctorId) => {
        const currentSlot = weeklyRoster[slotKey];
        const isAssigned = currentSlot?.assigned?.includes(doctorId);
        const action = isAssigned ? "remove" : "add";
        try {
            setScheduleError("");
            const res = await updateDoctorScheduleSlot(slotKey, doctorId, action);
            if (res?.roster) setWeeklyRoster(res.roster);
            if (res?.demandDrivers) setDemandDrivers(res.demandDrivers);
        } catch (err) {
            setScheduleError(err.response?.data?.message || "Unable to update shift assignment.");
        }
    };


    // ==================================================
    // FORM CHANGE
    // ==================================================

    const handleChange = (event) => {

        const { name, value } =
            event.target;

        setForm(prev => ({
            ...prev,
            [name]: value
        }));
    };


    // ==================================================
    // OPEN ADD FORM
    // ==================================================

    const openAddForm = () => {

        setEditingID(null);

        setForm({
            ...emptyForm
        });

        setFormError("");

        setShowForm(true);
    };


    // ==================================================
    // OPEN EDIT FORM
    // ==================================================

    const openEditForm = (doctor) => {

        setEditingID(
            doctor.DoctorID
        );

        setForm({

            FirstName:
                doctor.FirstName || "",

            LastName:
                doctor.LastName || "",

            Specialization:
                doctor.Specialization || "",

            DepartmentID:
                doctor.DepartmentID ?? "",

            Phone:
                doctor.Phone || "",

            Email:
                doctor.Email || "",

            Status:
                doctor.Status || "Available"
        });

        setFormError("");

        setShowForm(true);
    };


    // ==================================================
    // CLOSE FORM
    // ==================================================

    const closeForm = () => {

        if (saving) {
            return;
        }

        setShowForm(false);

        setEditingID(null);

        setForm({
            ...emptyForm
        });

        setFormError("");
    };


    // ==================================================
    // SUBMIT FORM
    // ==================================================

    const handleSubmit = async (event) => {

        event.preventDefault();

        try {

            setSaving(true);

            setFormError("");


            // ------------------------------------------
            // Basic validation
            // ------------------------------------------

            if (
                !form.FirstName.trim() ||
                !form.LastName.trim()
            ) {

                setFormError(
                    "First name and last name are required."
                );

                return;
            }


            // ------------------------------------------
            // Payload
            // ------------------------------------------

            const payload = {

                FirstName:
                    form.FirstName.trim(),

                LastName:
                    form.LastName.trim(),

                Specialization:
                    form.Specialization.trim(),

                DepartmentID:
                    form.DepartmentID === ""
                        ? null
                        : Number(
                            form.DepartmentID
                        ),

                Phone:
                    form.Phone.trim(),

                Email:
                    form.Email.trim(),

                Status:
                    form.Status
            };


            // ------------------------------------------
            // UPDATE
            // ------------------------------------------

            if (editingID) {

                await api.put(
                    `/doctors/${editingID}`,
                    payload
                );

            }

            // ------------------------------------------
            // CREATE
            // ------------------------------------------

            else {

                await api.post(
                    "/doctors",
                    payload
                );
            }


            // ------------------------------------------
            // Reset
            // ------------------------------------------

            setShowForm(false);

            setEditingID(null);

            setForm({
                ...emptyForm
            });


            // Reload updated data

            await loadDoctors();


        } catch (err) {

            console.error(
                "Unable to save doctor:",
                err
            );

            setFormError(
                err.response?.data?.message ||
                "Unable to save doctor."
            );

        } finally {

            setSaving(false);
        }
    };


    // ==================================================
    // DELETE DOCTOR
    // ==================================================

    const deleteDoctor = async (doctorID) => {

        const confirmed =
            window.confirm(
                "Are you sure you want to delete this doctor?"
            );

        if (!confirmed) {
            return;
        }


        try {

            await api.delete(
                `/doctors/${doctorID}`
            );

            await loadDoctors();

        } catch (err) {

            console.error(
                "Unable to delete doctor:",
                err
            );

            alert(
                err.response?.data?.message ||
                "Unable to delete doctor."
            );
        }
    };


    // ==================================================
    // NORMALIZE STATUS
    // ==================================================

    const getStatus = (status) => {

        return String(status || "")
            .trim()
            .toLowerCase();
    };


    // ==================================================
    // DOCTOR COUNTS
    // ==================================================

    const activeDoctors =
        doctors.filter(
            doctor =>
                getStatus(
                    doctor.Status
                ) === "active"
        ).length;


    const availableDoctors =
        doctors.filter(
            doctor =>
                getStatus(
                    doctor.Status
                ) === "available"
        ).length;


    const inactiveDoctors =
        doctors.filter(
            doctor =>
                getStatus(
                    doctor.Status
                ) === "inactive"
        ).length;


    // ==================================================
    // FILTER DOCTORS
    // ==================================================

    const filteredDoctors =
        doctors.filter(doctor => {

            const text =
                search
                    .trim()
                    .toLowerCase();


            const fullName =
                `${
                    doctor.FirstName || ""
                } ${
                    doctor.LastName || ""
                }`
                    .trim()
                    .toLowerCase();


            // ------------------------------------------
            // SEARCH
            // ------------------------------------------

            const matchesSearch =
                !text ||

                fullName.includes(text) ||

                String(
                    doctor.Specialization || ""
                )
                    .toLowerCase()
                    .includes(text) ||

                String(
                    doctor.DepartmentName || ""
                )
                    .toLowerCase()
                    .includes(text) ||

                String(
                    doctor.Phone || ""
                )
                    .toLowerCase()
                    .includes(text) ||

                String(
                    doctor.Email || ""
                )
                    .toLowerCase()
                    .includes(text) ||

                getStatus(
                    doctor.Status
                ).includes(text);


            // ------------------------------------------
            // DEPARTMENT FILTER
            // ------------------------------------------

            const matchesDepartment =
                !departmentFilter ||

                String(
                    doctor.DepartmentID
                ) ===
                String(
                    departmentFilter
                );


            // ------------------------------------------
            // STATUS FILTER
            // ------------------------------------------

            const matchesStatus =
                !statusFilter ||

                getStatus(
                    doctor.Status
                ) ===
                getStatus(
                    statusFilter
                );


            return (
                matchesSearch &&
                matchesDepartment &&
                matchesStatus
            );
        });

    const pageSize = 50;
    const pageCount = Math.max(1, Math.ceil(filteredDoctors.length / pageSize));
    const visibleDoctors = filteredDoctors.slice((page - 1) * pageSize, page * pageSize);


    // ==================================================
    // STATUS CLASS
    // ==================================================

    const getStatusClass = (status) => {

        const value =
            getStatus(status);

        if (value === "active") {
            return "status-badge status-active";
        }

        if (value === "available") {
            return "status-badge status-available";
        }

        if (value === "inactive") {
            return "status-badge status-inactive";
        }

        return "status-badge";
    };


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
                    <h1>Doctor Management &amp; Auto-Scheduling</h1>
                    <p>
                        Manage physician credentials, live patient caseloads, and demand-matched AI shift coverage
                    </p>
                </div>

                <button
                    type="button"
                    className="primary-button"
                    onClick={openAddForm}
                >
                    + Add Doctor
                </button>
            </div>

            {/* TAB SELECTOR */}
            {(() => {
                const understaffedCount = Object.values(weeklyRoster).filter(slot => slot.assigned.length < slot.required).length;

                return (
                    <div className="page-tabs" style={{ display: "flex", gap: "12px", borderBottom: "2px solid #e2e8f0", marginBottom: "24px" }}>
                        <button
                            type="button"
                            onClick={() => setActiveTab("directory")}
                            style={{
                                padding: "10px 18px",
                                background: "none",
                                border: "none",
                                borderBottom: activeTab === "directory" ? "3px solid #2563eb" : "3px solid transparent",
                                fontWeight: activeTab === "directory" ? "700" : "500",
                                color: activeTab === "directory" ? "#2563eb" : "#64748b",
                                fontSize: "14px",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                gap: "8px"
                            }}
                        >
                            👨‍⚕️ Doctor Directory & Profiles
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab("scheduling")}
                            style={{
                                padding: "10px 18px",
                                background: "none",
                                border: "none",
                                borderBottom: activeTab === "scheduling" ? "3px solid #2563eb" : "3px solid transparent",
                                fontWeight: activeTab === "scheduling" ? "700" : "500",
                                color: activeTab === "scheduling" ? "#2563eb" : "#64748b",
                                fontSize: "14px",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                gap: "8px"
                            }}
                        >
                            📅 Shift Scheduling & Coverage Roster (Resource Decisions)
                            {understaffedCount > 0 && (
                                <span style={{
                                    background: "#ef4444",
                                    color: "#fff",
                                    fontSize: "11px",
                                    fontWeight: "700",
                                    padding: "2px 8px",
                                    borderRadius: "10px"
                                }}>
                                    {understaffedCount} Understaffed
                                </span>
                            )}
                        </button>
                    </div>
                );
            })()}

            {/* REBALANCE SUCCESS NOTIFICATION */}
            {rebalanceAlert && (
                <div style={{
                    background: "#ecfdf5",
                    border: "1px solid #10b981",
                    color: "#065f46",
                    padding: "14px 18px",
                    borderRadius: "10px",
                    marginBottom: "20px",
                    fontSize: "14px",
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    boxShadow: "0 4px 12px rgba(16, 185, 129, 0.15)"
                }}>
                    <span style={{ fontSize: "18px" }}>⚡</span>
                    <strong>{rebalanceAlert}</strong>
                </div>
            )}

            {/* TAB 1: DOCTOR DIRECTORY */}
            {activeTab === "directory" && (
                <>
                    {/* SUMMARY */}
                    <div className="bed-summary">
                        <div className="mini-stat-card">
                            <span>Total Doctors</span>
                            <strong>{doctors.length}</strong>
                        </div>

                        <div className="mini-stat-card">
                            <span>Active Doctors</span>
                            <strong>{activeDoctors}</strong>
                        </div>

                        <div className="mini-stat-card">
                            <span>Available Doctors</span>
                            <strong>{availableDoctors}</strong>
                        </div>

                        <div className="mini-stat-card">
                            <span>Inactive Doctors</span>
                            <strong>{inactiveDoctors}</strong>
                        </div>
                    </div>

                    {/* SEARCH + FILTER */}
                    <div className="toolbar">
                        <input
                            className="search-input"
                            placeholder="Search name, specialization, department..."
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setPage(1);
                            }}
                        />

                        <select
                            className="filter-select"
                            value={departmentFilter}
                            onChange={(e) =>
                                setDepartmentFilter(e.target.value)
                            }
                        >
                            <option value="">All Departments</option>
                            {departments.map(department => (
                                <option
                                    key={department.DepartmentID}
                                    value={department.DepartmentID}
                                >
                                    {department.DepartmentName}
                                </option>
                            ))}
                        </select>

                        <select
                            className="filter-select"
                            value={statusFilter}
                            onChange={(e) =>
                                setStatusFilter(e.target.value)
                            }
                        >
                            <option value="">All Statuses</option>
                            <option value="Active">Active</option>
                            <option value="Available">Available</option>
                            <option value="Inactive">Inactive</option>
                        </select>

                        <div className="record-count">
                            {filteredDoctors.length} doctors
                        </div>
                    </div>

                    {error && (
                        <div className="error-message">
                            {error}
                        </div>
                    )}

                    {/* TABLE */}
                    {loading ? (
                        <div className="message">
                            Loading doctors...
                        </div>
                    ) : (
                        <div className="table-container">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>ID</th>
                                        <th>Doctor</th>
                                        <th>Specialization</th>
                                        <th>Department</th>
                                        <th>Phone</th>
                                        <th>Email</th>
                                        <th>Status</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleDoctors.map(doctor => (
                                        <tr key={doctor.DoctorID}>
                                            <td>#{doctor.DoctorID}</td>
                                            <td><strong>Dr. {doctor.FirstName} {doctor.LastName}</strong></td>
                                            <td>{doctor.Specialization || "-"}</td>
                                            <td>{doctor.DepartmentName || "-"}</td>
                                            <td>{doctor.Phone || "-"}</td>
                                            <td>{doctor.Email || "-"}</td>
                                            <td><span className={getStatusClass(doctor.Status)}>{doctor.Status || "-"}</span></td>
                                            <td>
                                                <div className="action-buttons">
                                                    <button type="button" className="edit-button" onClick={() => openEditForm(doctor)}>Edit</button>
                                                    <button type="button" className="delete-button" onClick={() => deleteDoctor(doctor.DoctorID)}>Delete</button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                    {filteredDoctors.length === 0 && (
                                        <tr><td colSpan={8} className="empty-table">No doctors found.</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}

                    <Pagination page={page} pageCount={pageCount} onChange={setPage} />
                </>
            )}

            {/* TAB 2: SHIFT SCHEDULING & COVERAGE ROSTER */}
            {activeTab === "scheduling" && (() => {
                const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
                const dayLabels = {
                    "Mon": "Monday",
                    "Tue": "Tuesday",
                    "Wed": "Wednesday",
                    "Thu": "Thursday",
                    "Fri": "Friday",
                    "Sat": "Saturday",
                    "Sun": "Sunday"
                };
                const shifts = [
                    { id: "Morning", title: "🌅 Morning", time: "08:00 - 16:00", description: "Outpatient & Planned Surgeries" },
                    { id: "Evening", title: "🌇 Evening", time: "16:00 - 00:00", description: "Peak Emergency Inflow Window" },
                    { id: "Night", title: "🌙 Night", time: "00:00 - 08:00", description: "Life Support & Emergency On-Call" }
                ];

                const totalSlots = Math.max(1, Object.keys(weeklyRoster).length);
                let optimalSlots = 0;
                let understaffedSlots = 0;

                Object.values(weeklyRoster).forEach(slot => {
                    if (slot.assigned.length >= slot.required) optimalSlots++;
                    else understaffedSlots++;
                });

                const alignmentRate = Object.keys(weeklyRoster).length > 0
                    ? Math.round((optimalSlots / totalSlots) * 100)
                    : 100;

                // Calculate Doctor weekly workload
                const doctorWorkloads = doctors.map(doc => {
                    let shiftCount = 0;
                    Object.values(weeklyRoster).forEach(slot => {
                        if (slot.assigned.includes(doc.DoctorID)) shiftCount++;
                    });
                    const totalHours = shiftCount * 8;
                    return {
                        ...doc,
                        shiftCount,
                        totalHours,
                        fatigueRisk: totalHours >= 48 ? "High Fatigue Risk" : totalHours >= 40 ? "Near Max Cap" : "Safe & Balanced"
                    };
                });

                return (
                    <div className="scheduling-assistant-view" style={{ display: "grid", gap: "24px" }}>
                        {/* DECISION SUPPORT HERO */}
                        <div style={{
                            background: "linear-gradient(135deg, #1e293b, #0f172a)",
                            color: "#fff",
                            padding: "22px 26px",
                            borderRadius: "14px",
                            border: "1px solid rgba(99, 102, 241, 0.3)",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            flexWrap: "wrap",
                            gap: "16px"
                        }}>
                            <div>
                                <span style={{ background: "rgba(99, 102, 241, 0.2)", color: "#a5b4fc", fontSize: "11px", fontWeight: "700", padding: "4px 10px", borderRadius: "10px", letterSpacing: "0.5px" }}>
                                    ⚡ AI RESOURCE DECISION SUPPORT • DOCTOR ROSTERING
                                </span>
                                <h2 style={{ margin: "8px 0 4px 0", fontSize: "20px", color: "#f8fafc" }}>
                                    Demand-Matched Clinical Shift Scheduling
                                </h2>
                                <p style={{ margin: 0, color: "#94a3b8", fontSize: "13px", maxWidth: "720px", lineHeight: "1.5" }}>
                                    Dynamically aligns physician duty rosters against predicted emergency arrival surges, ICU admissions, and departmental patient acuity to ensure 24/7 safe clinical coverage.
                                </p>
                            </div>

                            <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
                                <div style={{ background: "rgba(255,255,255,0.06)", padding: "10px 16px", borderRadius: "10px", textAlign: "center" }}>
                                    <div style={{ fontSize: "11px", color: "#94a3b8" }}>Coverage Alignment</div>
                                    <strong style={{ fontSize: "22px", color: alignmentRate >= 90 ? "#10b981" : "#f59e0b" }}>{alignmentRate}%</strong>
                                </div>
                                <div style={{ background: "rgba(255,255,255,0.06)", padding: "10px 16px", borderRadius: "10px", textAlign: "center" }}>
                                    <div style={{ fontSize: "11px", color: "#94a3b8" }}>Deficit Shifts</div>
                                    <strong style={{ fontSize: "22px", color: understaffedSlots > 0 ? "#ef4444" : "#10b981" }}>{understaffedSlots}</strong>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleAutoBalanceRoster}
                                    disabled={autoBalancing || scheduleLoading}
                                    style={{
                                        background: "linear-gradient(135deg, #4f46e5, #3b82f6)",
                                        color: "#fff",
                                        border: "none",
                                        padding: "12px 20px",
                                        borderRadius: "10px",
                                        fontWeight: "700",
                                        fontSize: "14px",
                                        cursor: autoBalancing ? "not-allowed" : "pointer",
                                        opacity: autoBalancing ? 0.7 : 1,
                                        boxShadow: "0 4px 14px rgba(79, 70, 229, 0.4)",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "8px"
                                    }}
                                >
                                    {autoBalancing ? "Balancing Roster..." : "⚡ AI Auto-Rebalance Roster"}
                                </button>
                            </div>
                        </div>

                        {scheduleError && (
                            <div className="error-message">{scheduleError}</div>
                        )}

                        {demandDrivers && (
                            <div style={{
                                background: "#f8fafc",
                                border: "1px solid #cbd5e1",
                                borderRadius: "10px",
                                padding: "12px 18px",
                                display: "flex",
                                flexWrap: "wrap",
                                gap: "18px",
                                fontSize: "12px",
                                color: "#334155"
                            }}>
                                <span><strong>Interconnected Demand Drivers:</strong></span>
                                <span>Predicted Admissions: <b>{demandDrivers.predictedAdmissions}</b></span>
                                <span>Predicted Emergency Load: <b>{demandDrivers.predictedEmergency}</b></span>
                                <span>Predicted ICU Load: <b>{demandDrivers.icuUtilizationPercent}%</b></span>
                                <span>Active Ward Admissions: <b>{demandDrivers.activeAdmissions}</b></span>
                                <span>Scheduled Appointments (Week): <b>{demandDrivers.totalScheduledAppointments}</b></span>
                            </div>
                        )}

                        {/* WEEKLY SHIFT ROSTER MATRIX TABLE */}
                        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "20px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: "16px", color: "#1e293b", fontWeight: "700" }}>
                                        Weekly Coverage Matrix (Current Week)
                                    </h3>
                                    <span style={{ fontSize: "12px", color: "#64748b" }}>
                                        Click "+ Assign Doctor" to add coverage or "×" to remove. Required count derived from surge forecasts.
                                    </span>
                                </div>

                                <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                                    <div style={{ display: "flex", gap: "6px", alignItems: "center", fontSize: "11px", color: "#64748b" }}>
                                        <span style={{ width: "10px", height: "10px", borderRadius: "50%", background: "#10b981", display: "inline-block" }}></span> Optimal
                                        <span style={{ width: "10px", height: "10px", borderRadius: "50%", background: "#ef4444", display: "inline-block", marginLeft: "8px" }}></span> Understaffed
                                    </div>
                                </div>
                            </div>

                            <div className="table-container" style={{ overflowX: "auto" }}>
                                <table className="data-table" style={{ minWidth: "1000px" }}>
                                    <thead>
                                        <tr>
                                            <th style={{ width: "160px" }}>Shift / Window</th>
                                            {days.map(d => (
                                                <th key={d} style={{ textAlign: "center" }}>
                                                    <strong>{d}</strong>
                                                    <div style={{ fontSize: "10px", color: "#64748b", textTransform: "none" }}>{dayLabels[d]}</div>
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {shifts.map(shift => (
                                            <tr key={shift.id}>
                                                <td style={{ verticalAlign: "top", background: "#f8fafc" }}>
                                                    <strong style={{ fontSize: "13px", color: "#1e293b" }}>{shift.title}</strong>
                                                    <div style={{ fontSize: "11px", color: "#2563eb", fontWeight: "600", marginTop: "2px" }}>{shift.time}</div>
                                                    <div style={{ fontSize: "10px", color: "#64748b", marginTop: "4px" }}>{shift.description}</div>
                                                </td>

                                                {days.map(day => {
                                                    const slotKey = `${day}-${shift.id}`;
                                                    const slot = weeklyRoster[slotKey] || { required: 2, assigned: [] };
                                                    const isUnderstaffed = slot.assigned.length < slot.required;
                                                    const assignedDocs = doctors.filter(d => slot.assigned.includes(d.DoctorID));

                                                    return (
                                                        <td key={slotKey} style={{
                                                            verticalAlign: "top",
                                                            background: isUnderstaffed ? "#fff1f2" : "#fff",
                                                            border: isUnderstaffed ? "1px solid #fecdd3" : "1px solid #e2e8f0",
                                                            padding: "10px",
                                                            minWidth: "125px"
                                                        }}>
                                                            {/* STATUS BADGE */}
                                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                                                                <span style={{
                                                                    fontSize: "10px",
                                                                    fontWeight: "700",
                                                                    padding: "2px 6px",
                                                                    borderRadius: "4px",
                                                                    background: isUnderstaffed ? "#fee2e2" : "#ecfdf5",
                                                                    color: isUnderstaffed ? "#dc2626" : "#059669"
                                                                }}>
                                                                    {isUnderstaffed ? `⚠️ Under (${slot.assigned.length}/${slot.required})` : `✔ Optimal (${slot.assigned.length}/${slot.required})`}
                                                                </span>
                                                            </div>

                                                            {/* ASSIGNED DOCTORS LIST */}
                                                            <div style={{ display: "grid", gap: "4px", marginBottom: "8px" }}>
                                                                {assignedDocs.map(doc => (
                                                                    <div
                                                                        key={doc.DoctorID}
                                                                        style={{
                                                                            display: "flex",
                                                                            justifyContent: "space-between",
                                                                            alignItems: "center",
                                                                            background: "#f1f5f9",
                                                                            padding: "4px 6px",
                                                                            borderRadius: "4px",
                                                                            fontSize: "11px"
                                                                        }}
                                                                    >
                                                                        <span style={{ color: "#1e293b", fontWeight: "600", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                                            Dr. {doc.LastName}
                                                                        </span>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleToggleDoctorSlot(slotKey, doc.DoctorID)}
                                                                            title="Remove doctor from shift"
                                                                            style={{
                                                                                background: "transparent",
                                                                                border: "none",
                                                                                color: "#94a3b8",
                                                                                cursor: "pointer",
                                                                                fontSize: "12px",
                                                                                padding: "0 2px"
                                                                            }}
                                                                        >
                                                                            ×
                                                                        </button>
                                                                    </div>
                                                                ))}
                                                            </div>

                                                            {/* QUICK ASSIGN SELECTOR */}
                                                            <select
                                                                value=""
                                                                onChange={(e) => {
                                                                    if (e.target.value) {
                                                                        handleToggleDoctorSlot(slotKey, Number(e.target.value));
                                                                    }
                                                                }}
                                                                style={{
                                                                    width: "100%",
                                                                    fontSize: "10px",
                                                                    padding: "3px 4px",
                                                                    border: "1px dashed #cbd5e1",
                                                                    borderRadius: "4px",
                                                                    background: "#fff",
                                                                    cursor: "pointer",
                                                                    color: "#475569"
                                                                }}
                                                            >
                                                                <option value="">+ Assign Doctor</option>
                                                                {doctors
                                                                    .filter(doc =>
                                                                        !slot.assigned.includes(doc.DoctorID) &&
                                                                        String(doc.Status || "").trim().toLowerCase() !== "inactive"
                                                                    )
                                                                    .map(doc => (
                                                                        <option key={doc.DoctorID} value={doc.DoctorID}>
                                                                            + Dr. {doc.LastName} ({doc.Specialization ? doc.Specialization.slice(0, 15) : "Staff"})
                                                                        </option>
                                                                    ))}
                                                            </select>
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* DOCTOR WORKLOAD & FATIGUE MONITOR */}
                        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "20px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: "16px", color: "#1e293b", fontWeight: "700" }}>
                                        ⚖️ Doctor Workload & Fatigue Compliance Monitor
                                    </h3>
                                    <p style={{ margin: "4px 0 0 0", fontSize: "12px", color: "#64748b" }}>
                                        Ensures compliance with maximum clinical shift guidelines (≤ 40h standard, ≤ 48h emergency cap) and mandatory rest intervals
                                    </p>
                                </div>
                                <span style={{ background: "#ecfdf5", color: "#065f46", fontSize: "11px", fontWeight: "700", padding: "4px 10px", borderRadius: "10px" }}>
                                    Fatigue Protocol Active
                                </span>
                            </div>

                            <div className="table-container">
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th>Doctor Name</th>
                                            <th>Specialization</th>
                                            <th>Department</th>
                                            <th>Weekly Shifts</th>
                                            <th>Active Caseload</th>
                                            <th>Cumulative Hours</th>
                                            <th>Capacity Bar</th>
                                            <th>Compliance Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {doctorWorkloads.map(doc => {
                                            const pct = Math.min(100, Math.round((doc.totalHours / 48) * 100));
                                            return (
                                                <tr key={doc.DoctorID}>
                                                    <td><strong>Dr. {doc.FirstName} {doc.LastName}</strong></td>
                                                    <td>{doc.Specialization}</td>
                                                    <td>{doc.DepartmentName}</td>
                                                    <td><strong style={{ color: "#2563eb" }}>{doc.shiftCount} shifts</strong></td>
                                                    <td><span style={{ color: "#475569", fontSize: "12px" }}>{doc.totalActiveCases ?? 0} active</span></td>
                                                    <td><strong>{doc.totalHours} hrs / 48h cap</strong></td>
                                                    <td style={{ width: "160px" }}>
                                                        <div style={{ background: "#e2e8f0", height: "8px", borderRadius: "4px", overflow: "hidden" }}>
                                                            <div style={{
                                                                height: "100%",
                                                                width: `${pct}%`,
                                                                background: pct >= 90 ? "#ef4444" : pct >= 75 ? "#f59e0b" : "#10b981"
                                                            }}></div>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <span style={{
                                                            fontSize: "11px",
                                                            fontWeight: "700",
                                                            padding: "3px 8px",
                                                            borderRadius: "8px",
                                                            background: doc.fatigueRisk === "High Fatigue Risk" ? "#fee2e2" : doc.fatigueRisk === "Near Max Cap" ? "#fef3c7" : "#ecfdf5",
                                                            color: doc.fatigueRisk === "High Fatigue Risk" ? "#dc2626" : doc.fatigueRisk === "Near Max Cap" ? "#d97706" : "#059669"
                                                        }}>
                                                            {doc.fatigueRisk}
                                                        </span>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                );
            })()}


            {/* =========================================
                ADD / EDIT MODAL
            ========================================== */}

            {showForm && (

                <div className="modal-overlay">


                    <div className="modal">


                        {/* MODAL HEADER */}

                        <div className="modal-header">


                            <h2>

                                {
                                    editingID
                                        ? "Edit Doctor"
                                        : "Add Doctor"
                                }

                            </h2>


                            <button
                                type="button"
                                className="close-button"
                                onClick={closeForm}
                            >
                                ×
                            </button>


                        </div>


                        {/* FORM */}

                        <form
                            onSubmit={handleSubmit}
                            className="patient-form"
                        >


                            {/* FORM ERROR */}

                            {formError && (

                                <div className=
                                    "error-message form-error"
                                >
                                    {formError}
                                </div>

                            )}


                            <div className="form-grid">


                                {/* FIRST NAME */}

                                <div className="form-group">

                                    <label>
                                        First Name
                                    </label>

                                    <input
                                        name="FirstName"
                                        value={
                                            form.FirstName
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        required
                                    />

                                </div>


                                {/* LAST NAME */}

                                <div className="form-group">

                                    <label>
                                        Last Name
                                    </label>

                                    <input
                                        name="LastName"
                                        value={
                                            form.LastName
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        required
                                    />

                                </div>


                                {/* SPECIALIZATION */}

                                <div className="form-group">

                                    <label>
                                        Specialization
                                    </label>

                                    <input
                                        name="Specialization"
                                        value={
                                            form.Specialization
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        placeholder=
                                            "e.g. Cardiology"
                                    />

                                </div>


                                {/* DEPARTMENT */}

                                <div className="form-group">

                                    <label>
                                        Department
                                    </label>

                                    <select
                                        name="DepartmentID"
                                        value={
                                            form.DepartmentID
                                        }
                                        onChange={
                                            handleChange
                                        }
                                    >

                                        <option value="">
                                            Select Department
                                        </option>


                                        {departments.map(
                                            department => (

                                                <option
                                                    key={
                                                        department.DepartmentID
                                                    }
                                                    value={
                                                        department.DepartmentID
                                                    }
                                                >

                                                    {
                                                        department.DepartmentName
                                                    }

                                                </option>

                                            )
                                        )}


                                    </select>

                                </div>


                                {/* PHONE */}

                                <div className="form-group">

                                    <label>
                                        Phone
                                    </label>

                                    <input
                                        name="Phone"
                                        value={
                                            form.Phone
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        placeholder=
                                            "Phone number"
                                    />

                                </div>


                                {/* STATUS */}

                                <div className="form-group">

                                    <label>
                                        Status
                                    </label>

                                    <select
                                        name="Status"
                                        value={
                                            form.Status
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        required
                                    >

                                        <option value="Available">
                                            Available
                                        </option>

                                        <option value="Active">
                                            Active
                                        </option>

                                        <option value="Inactive">
                                            Inactive
                                        </option>

                                    </select>

                                </div>


                                {/* EMAIL */}

                                <div className=
                                    "form-group form-full"
                                >

                                    <label>
                                        Email
                                    </label>

                                    <input
                                        type="email"
                                        name="Email"
                                        value={
                                            form.Email
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        placeholder=
                                            "doctor@example.com"
                                    />

                                </div>


                            </div>


                            {/* FORM BUTTONS */}

                            <div className="form-actions">


                                <button
                                    type="button"
                                    className=
                                        "secondary-button"
                                    onClick={
                                        closeForm
                                    }
                                    disabled={
                                        saving
                                    }
                                >
                                    Cancel
                                </button>


                                <button
                                    type="submit"
                                    className=
                                        "primary-button"
                                    disabled={
                                        saving
                                    }
                                >

                                    {
                                        saving
                                            ? "Saving..."
                                            : editingID
                                                ? "Update Doctor"
                                                : "Add Doctor"
                                    }

                                </button>


                            </div>


                        </form>


                    </div>


                </div>

            )}


        </div>
    );
}


// ======================================================
// DEFAULT EXPORT
// ======================================================

export default Doctors;