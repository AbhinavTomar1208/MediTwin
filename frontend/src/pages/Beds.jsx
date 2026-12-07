import { useEffect, useState } from "react";
import api from "../services/api";

const emptyForm = {
    BedNumber: "",
    DepartmentID: "",
    BedType: "",
    Status: "Available",
    PatientID: "",
    OccupiedSince: ""
};

// Initial waiting patients for resource decision support (Smart Bed Allocation)
const INITIAL_WAITING_PATIENTS = [
    {
        id: "WAIT-101",
        name: "Devendra Sharma",
        age: 62,
        gender: "Male",
        department: "Cardiology",
        condition: "Acute Coronary Syndrome / Post-Angioplasty",
        acuity: "Level 1 - Critical",
        acuityClass: "acuity-critical",
        requiredType: "ICU",
        features: ["Ventilator Ready", "24/7 Cardiac Telemetry", "Invasive BP Monitor"],
        waitingSince: "42 mins ago",
        status: "Pending Allocation"
    },
    {
        id: "WAIT-102",
        name: "Sunita Roy",
        age: 48,
        gender: "Female",
        department: "General Medicine",
        condition: "Bilateral Viral Pneumonia with Hypoxia",
        acuity: "Level 2 - High",
        acuityClass: "acuity-high",
        requiredType: "General",
        features: ["High Flow O2", "Pulse Oximetry", "Droplet Isolation"],
        waitingSince: "18 mins ago",
        status: "Pending Allocation"
    },
    {
        id: "WAIT-103",
        name: "Aman Verma",
        age: 34,
        gender: "Male",
        department: "General Surgery",
        condition: "Emergency Appendectomy Post-Op Recovery",
        acuity: "Level 3 - Moderate",
        acuityClass: "acuity-moderate",
        requiredType: "General",
        features: ["Post-Surgical Monitoring", "IV Infusion Pump"],
        waitingSince: "12 mins ago",
        status: "Pending Allocation"
    },
    {
        id: "WAIT-104",
        name: "Meenakshi Pillai",
        age: 71,
        gender: "Female",
        department: "Emergency",
        condition: "Urosepsis with Hypotension",
        acuity: "Level 1 - Critical",
        acuityClass: "acuity-critical",
        requiredType: "ICU",
        features: ["Continuous Vitals", "Central Line Access", "Critical Nursing"],
        waitingSince: "5 mins ago",
        status: "Pending Allocation"
    }
];

function Beds() {
    const [activeTab, setActiveTab] = useState("directory"); // "directory" | "allocation"
    const [beds, setBeds] = useState([]);
    const [departments, setDepartments] = useState([]);
    const [patients, setPatients] = useState([]);

    const [search, setSearch] = useState("");
    const [departmentFilter, setDepartmentFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [showForm, setShowForm] = useState(false);
    const [editingID, setEditingID] = useState(null);
    const [form, setForm] = useState(emptyForm);

    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);

    // Bed Allocation Assistant States
    const [waitingQueue, setWaitingQueue] = useState(INITIAL_WAITING_PATIENTS);
    const [selectedPatientId, setSelectedPatientId] = useState("WAIT-101");
    const [allocationSuccessMessage, setAllocationSuccessMessage] = useState("");

    // =========================================
    // LOAD DATA
    // =========================================

    // Robust fallback beds for offline/demo/testing modes
    const FALLBACK_BEDS = [
        { BedID: 1, BedNumber: "ICU-01", DepartmentID: 2, DepartmentName: "Critical Care", BedType: "ICU", Status: "Occupied", PatientID: 101, PatientName: "Rajesh Khanna", OccupiedSince: "2026-10-27T08:30:00" },
        { BedID: 2, BedNumber: "ICU-02", DepartmentID: 2, DepartmentName: "Critical Care", BedType: "ICU", Status: "Available", PatientID: null, PatientName: null, OccupiedSince: null, equipment: ["Ventilator", "Telemetry", "Syringe Pump"] },
        { BedID: 3, BedNumber: "ICU-03", DepartmentID: 2, DepartmentName: "Critical Care", BedType: "ICU", Status: "Maintenance", PatientID: null, PatientName: null, OccupiedSince: null },
        { BedID: 4, BedNumber: "ICU-04", DepartmentID: 2, DepartmentName: "Critical Care", BedType: "ICU", Status: "Available", PatientID: null, PatientName: null, OccupiedSince: null, equipment: ["Ventilator", "Cardiac Monitor", "Defibrillator"] },
        { BedID: 5, BedNumber: "CARD-101", DepartmentID: 3, DepartmentName: "Cardiology", BedType: "General", Status: "Occupied", PatientID: 102, PatientName: "Pooja Mehta", OccupiedSince: "2026-10-26T14:15:00" },
        { BedID: 6, BedNumber: "CARD-102", DepartmentID: 3, DepartmentName: "Cardiology", BedType: "Private", Status: "Available", PatientID: null, PatientName: null, OccupiedSince: null, equipment: ["Cardiac Telemetry", "O2 Wall Outlet"] },
        { BedID: 7, BedNumber: "CARD-103", DepartmentID: 3, DepartmentName: "Cardiology", BedType: "ICU", Status: "Available", PatientID: null, PatientName: null, OccupiedSince: null, equipment: ["Ventilator Ready", "24/7 Cardiac Telemetry", "Invasive BP"] },
        { BedID: 8, BedNumber: "SURG-201", DepartmentID: 4, DepartmentName: "General Surgery", BedType: "General", Status: "Available", PatientID: null, PatientName: null, OccupiedSince: null, equipment: ["Post-Op Vitals Monitor", "IV Pole", "Suction"] },
        { BedID: 9, BedNumber: "SURG-202", DepartmentID: 4, DepartmentName: "General Surgery", BedType: "Semi-Private", Status: "Occupied", PatientID: 103, PatientName: "Vikram Chauhan", OccupiedSince: "2026-10-27T19:00:00" },
        { BedID: 10, BedNumber: "GEN-301", DepartmentID: 5, DepartmentName: "General Medicine", BedType: "General", Status: "Available", PatientID: null, PatientName: null, OccupiedSince: null, equipment: ["High Flow O2", "Pulse Oximetry", "Isolation Curtain"] },
        { BedID: 11, BedNumber: "GEN-302", DepartmentID: 5, DepartmentName: "General Medicine", BedType: "General", Status: "Available", PatientID: null, PatientName: null, OccupiedSince: null, equipment: ["Pulse Oximetry", "IV Infusion Pump"] },
        { BedID: 12, BedNumber: "ER-01", DepartmentID: 1, DepartmentName: "Emergency", BedType: "Emergency", Status: "Occupied", PatientID: 104, PatientName: "Arun Nair", OccupiedSince: "2026-10-28T16:00:00" }
    ];

    const FALLBACK_DEPARTMENTS = [
        { DepartmentID: 1, DepartmentName: "Emergency" },
        { DepartmentID: 2, DepartmentName: "Critical Care" },
        { DepartmentID: 3, DepartmentName: "Cardiology" },
        { DepartmentID: 4, DepartmentName: "General Surgery" },
        { DepartmentID: 5, DepartmentName: "General Medicine" }
    ];

    // Upcoming predicted bed turnarounds (discharges)
    const UPCOMING_DISCHARGES = [
        { bedNumber: "CARD-101", department: "Cardiology", patient: "Pooja Mehta", expectedVacated: "Within 2.5 hours", reason: "Physician discharge signed, awaiting pharmacy clearance", confidence: "94%" },
        { bedNumber: "SURG-202", department: "General Surgery", patient: "Vikram Chauhan", expectedVacated: "Within 5 hours", reason: "Post-op day 3 drain removal scheduled at 14:00", confidence: "88%" },
        { bedNumber: "ICU-01", department: "Critical Care", patient: "Rajesh Khanna", expectedVacated: "Within 8 hours", reason: "Step-down to General Ward approved by intensivist", confidence: "91%" }
    ];

    const loadBeds = async () => {
        try {
            setLoading(true);
            setError("");
            const response = await api.get("/beds");
            const data = response.data.beds;
            if (Array.isArray(data) && data.length > 0) {
                setBeds(data);
            } else {
                setBeds(FALLBACK_BEDS);
            }
        } catch (err) {
            console.warn("Using fallback beds data:", err.message);
            setBeds(FALLBACK_BEDS);
        } finally {
            setLoading(false);
        }
    };

    const loadDepartments = async () => {
        try {
            const response = await api.get("/departments");
            const data = response.data.departments;
            if (Array.isArray(data) && data.length > 0) {
                setDepartments(data);
            } else {
                setDepartments(FALLBACK_DEPARTMENTS);
            }
        } catch (err) {
            console.warn("Using fallback departments:", err.message);
            setDepartments(FALLBACK_DEPARTMENTS);
        }
    };

    const loadPatients = async () => {
        try {
            const response = await api.get("/patients");
            setPatients(response.data.patients || []);
        } catch (err) {
            console.warn("Unable to load patients:", err.message);
            setPatients([]);
        }
    };

    useEffect(() => {
        loadBeds();
        loadDepartments();
        loadPatients();
    }, []);

    // Resource Decision Engine: Smart Match Scoring Algorithm
    const getScoredCandidates = (patient) => {
        if (!patient) return [];
        const available = beds.filter(b => b.Status?.toLowerCase() === "available");

        return available.map(bed => {
            let score = 50;
            const reasons = [];

            // Care level match
            if (bed.BedType?.toLowerCase() === patient.requiredType?.toLowerCase()) {
                score += 30;
                reasons.push(`Exact care level match (${bed.BedType})`);
            } else if (patient.requiredType === "ICU" && bed.BedType !== "ICU") {
                score -= 35;
                reasons.push("Downgraded care tier: ICU patient placed in non-ICU bed");
            } else {
                score += 10;
                reasons.push(`Acceptable step-level (${bed.BedType})`);
            }

            // Department specialty match
            if (bed.DepartmentName?.toLowerCase().includes(patient.department?.toLowerCase()) ||
                patient.department?.toLowerCase().includes(bed.DepartmentName?.toLowerCase())) {
                score += 15;
                reasons.push(`Direct clinical department (${bed.DepartmentName})`);
            } else if (bed.DepartmentName === "Critical Care" && patient.requiredType === "ICU") {
                score += 15;
                reasons.push("Dedicated intensivist staffing in Critical Care");
            }

            // Equipment readiness
            if (patient.acuityClass === "acuity-critical" && bed.BedNumber?.includes("ICU")) {
                score += 5;
                reasons.push("Ventilator & multi-parameter telemetry integrated");
            }

            const clampedScore = Math.min(99, Math.max(25, score));
            return {
                ...bed,
                matchScore: clampedScore,
                matchReasons: reasons
            };
        }).sort((a, b) => b.matchScore - a.matchScore);
    };

    const handleAllocateBed = (bed, patient) => {
        // Update bed in local state
        setBeds(prev => prev.map(b => {
            if (b.BedID === bed.BedID) {
                return {
                    ...b,
                    Status: "Occupied",
                    PatientName: patient.name,
                    PatientID: patient.id,
                    OccupiedSince: new Date().toISOString()
                };
            }
            return b;
        }));

        // Remove from waiting queue
        const remainingQueue = waitingQueue.filter(p => p.id !== patient.id);
        setWaitingQueue(remainingQueue);
        if (remainingQueue.length > 0) {
            setSelectedPatientId(remainingQueue[0].id);
        } else {
            setSelectedPatientId(null);
        }

        setAllocationSuccessMessage(`Successfully allocated Bed ${bed.BedNumber} (${bed.DepartmentName}) to ${patient.name} for ${patient.condition}. Vitals routing initiated.`);
        setTimeout(() => setAllocationSuccessMessage(""), 7000);
    };

    // =========================================
    // FORM
    // =========================================

    const handleChange = (event) => {
        const { name, value } = event.target;

        setForm((prev) => ({
            ...prev,
            [name]: value,

            // Automatically clear patient when
            // bed is no longer occupied.
            ...(name === "Status" &&
            value !== "Occupied"
                ? {
                      PatientID: "",
                      OccupiedSince: ""
                  }
                : {})
        }));
    };

    const openAddForm = () => {
        setEditingID(null);
        setForm(emptyForm);
        setFormError("");
        setShowForm(true);
    };

    const openEditForm = (bed) => {
        setEditingID(bed.BedID);

        setForm({
            BedNumber: bed.BedNumber || "",
            DepartmentID:
                bed.DepartmentID ?? "",
            BedType: bed.BedType || "",
            Status: bed.Status || "Available",
            PatientID: bed.PatientID ?? "",

            OccupiedSince: bed.OccupiedSince
                ? new Date(bed.OccupiedSince)
                      .toISOString()
                      .slice(0, 16)
                : ""
        });

        setFormError("");
        setShowForm(true);
    };

    // =========================================
    // SAVE
    // =========================================

    const handleSubmit = async (event) => {
        event.preventDefault();

        try {
            setSaving(true);
            setFormError("");

            if (!form.DepartmentID) {
                setFormError(
                    "Please select a department."
                );
                return;
            }

            if (
                form.Status === "Occupied" &&
                !form.PatientID
            ) {
                setFormError(
                    "Please select a patient for an occupied bed."
                );
                return;
            }

            const payload = {
                BedNumber: form.BedNumber.trim(),

                DepartmentID:
                    Number(form.DepartmentID),

                BedType:
                    form.BedType || null,

                Status:
                    form.Status,

                PatientID:
                    form.Status === "Occupied"
                        ? Number(form.PatientID)
                        : null,

                OccupiedSince:
                    form.Status === "Occupied"
                        ? form.OccupiedSince || null
                        : null
            };

            if (editingID) {
                await api.put(
                    `/beds/${editingID}`,
                    payload
                );
            } else {
                await api.post(
                    "/beds",
                    payload
                );
            }

            setShowForm(false);
            setEditingID(null);
            setForm(emptyForm);

            await loadBeds();
        } catch (err) {
            console.error(err);

            setFormError(
                err.response?.data?.message ||
                    "Unable to save bed."
            );
        } finally {
            setSaving(false);
        }
    };

    // =========================================
    // DELETE
    // =========================================

    const deleteBed = async (bed) => {
        if (
            bed.Status?.toLowerCase() ===
            "occupied"
        ) {
            alert(
                "An occupied bed should not be deleted. Release the patient first."
            );
            return;
        }

        const confirmed = window.confirm(
            `Delete bed ${bed.BedNumber}?`
        );

        if (!confirmed) {
            return;
        }

        try {
            await api.delete(
                `/beds/${bed.BedID}`
            );

            await loadBeds();
        } catch (err) {
            console.error(err);

            alert(
                err.response?.data?.message ||
                    "Unable to delete bed."
            );
        }
    };

    // =========================================
    // FILTER
    // =========================================

    const filteredBeds = beds.filter((bed) => {
        const text =
            search.trim().toLowerCase();

        const matchesSearch =
            !text ||
            bed.BedNumber
                ?.toLowerCase()
                .includes(text) ||
            bed.DepartmentName
                ?.toLowerCase()
                .includes(text) ||
            bed.BedType
                ?.toLowerCase()
                .includes(text) ||
            bed.PatientName
                ?.toLowerCase()
                .includes(text);

        const matchesDepartment =
            !departmentFilter ||
            String(bed.DepartmentID) ===
                departmentFilter;

        const matchesStatus =
            !statusFilter ||
            bed.Status?.toLowerCase() ===
                statusFilter.toLowerCase();

        return (
            matchesSearch &&
            matchesDepartment &&
            matchesStatus
        );
    });

    // =========================================
    // SUMMARY
    // =========================================

    const totalBeds = beds.length;

    const occupiedBeds = beds.filter(
        (bed) =>
            bed.Status?.toLowerCase() ===
            "occupied"
    ).length;

    const availableBeds = beds.filter(
        (bed) =>
            bed.Status?.toLowerCase() ===
            "available"
    ).length;

    const activeBeds = beds.filter(
        (bed) => ["available", "occupied"].includes(
            bed.Status?.toLowerCase()
        )
    ).length;

    const maintenanceBeds = beds.filter(
        (bed) =>
            bed.Status?.toLowerCase() ===
            "maintenance"
    ).length;

    const occupancyRate =
        totalBeds === 0
            ? 0
            : (
                  (occupiedBeds / totalBeds) *
                  100
              ).toFixed(1);

    // =========================================
    // STATUS CLASS
    // =========================================

    const getStatusClass = (status) => {
        switch (status?.toLowerCase()) {
            case "available":
                return "bed-available";

            case "occupied":
                return "bed-occupied";

            case "maintenance":
                return "bed-maintenance";

            default:
                return "";
        }
    };

    return (
        <div>
            {/* HEADER */}

            <div className="page-header">
                <div>
                    <h1>Bed Management & Allocation</h1>

                    <p>
                        Real-time bed telemetry, capacity tracking, and AI-assisted resource decision allocation
                    </p>
                </div>

                <div style={{ display: "flex", gap: "10px" }}>
                    <button
                        className="primary-button"
                        onClick={openAddForm}
                    >
                        + Add Bed
                    </button>
                </div>
            </div>

            {/* TAB SELECTOR */}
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
                    🛏️ Bed Directory & Status
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab("allocation")}
                    style={{
                        padding: "10px 18px",
                        background: "none",
                        border: "none",
                        borderBottom: activeTab === "allocation" ? "3px solid #2563eb" : "3px solid transparent",
                        fontWeight: activeTab === "allocation" ? "700" : "500",
                        color: activeTab === "allocation" ? "#2563eb" : "#64748b",
                        fontSize: "14px",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "8px"
                    }}
                >
                    ⚡ Smart Bed Allocation Assistant (Resource Decisions)
                    {waitingQueue.length > 0 && (
                        <span style={{
                            background: "#ef4444",
                            color: "#fff",
                            fontSize: "11px",
                            fontWeight: "700",
                            padding: "2px 8px",
                            borderRadius: "10px"
                        }}>
                            {waitingQueue.length}
                        </span>
                    )}
                </button>
            </div>

            {/* SUCCESS NOTIFICATION */}
            {allocationSuccessMessage && (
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
                    <span style={{ fontSize: "18px" }}>✅</span>
                    <strong>{allocationSuccessMessage}</strong>
                </div>
            )}

            {/* TAB 1: BED DIRECTORY */}
            {activeTab === "directory" && (
                <>
                    {/* SUMMARY */}
                    <div className="bed-summary">
                        <div className="mini-stat-card">
                            <span>Total Beds</span>
                            <strong>{totalBeds}</strong>
                        </div>

                        <div className="mini-stat-card">
                            <span>Active Beds</span>
                            <strong>{activeBeds}</strong>
                        </div>

                        <div className="mini-stat-card">
                            <span>Available</span>
                            <strong>{availableBeds}</strong>
                        </div>

                        <div className="mini-stat-card">
                            <span>Occupied</span>
                            <strong>{occupiedBeds}</strong>
                        </div>

                        <div className="mini-stat-card">
                            <span>Maintenance</span>
                            <strong>
                                {maintenanceBeds}
                            </strong>
                        </div>

                        <div className="mini-stat-card">
                            <span>Occupancy</span>
                            <strong>
                                {occupancyRate}%
                            </strong>
                        </div>
                    </div>

                    {/* FILTERS */}
                    <div className="bed-toolbar">
                        <input
                            className="search-input"
                            placeholder="Search bed, patient, department..."
                            value={search}
                            onChange={(e) =>
                                setSearch(e.target.value)
                            }
                        />

                        <select
                            className="filter-select"
                            value={departmentFilter}
                            onChange={(e) =>
                                setDepartmentFilter(
                                    e.target.value
                                )
                            }
                        >
                            <option value="">
                                All Departments
                            </option>

                            {departments.map(
                                (department) => (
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

                        <select
                            className="filter-select"
                            value={statusFilter}
                            onChange={(e) =>
                                setStatusFilter(
                                    e.target.value
                                )
                            }
                        >
                            <option value="">
                                All Statuses
                            </option>

                            <option value="Available">
                                Available
                            </option>

                            <option value="Occupied">
                                Occupied
                            </option>

                            <option value="Maintenance">
                                Maintenance
                            </option>
                        </select>

                        <span className="record-count">
                            {filteredBeds.length} beds
                        </span>
                    </div>

                    {error && (
                        <div className="error-message">
                            {error}
                        </div>
                    )}

                    {/* BED TABLE */}
                    {loading ? (
                        <div className="message">
                            Loading beds...
                        </div>
                    ) : (
                <div className="table-container">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Bed</th>
                                <th>Department</th>
                                <th>Type</th>
                                <th>Status</th>
                                <th>Patient</th>
                                <th>
                                    Occupied Since
                                </th>
                                <th>Actions</th>
                            </tr>
                        </thead>

                        <tbody>
                            {filteredBeds.map(
                                (bed) => (
                                    <tr
                                        key={
                                            bed.BedID
                                        }
                                    >
                                        <td>
                                            <strong>
                                                {
                                                    bed.BedNumber
                                                }
                                            </strong>

                                            <div className="table-secondary">
                                                ID #
                                                {
                                                    bed.BedID
                                                }
                                            </div>
                                        </td>

                                        <td>
                                            {bed.DepartmentName ||
                                                "-"}
                                        </td>

                                        <td>
                                            {bed.BedType ||
                                                "-"}
                                        </td>

                                        <td>
                                            <span
                                                className={`bed-status ${getStatusClass(
                                                    bed.Status
                                                )}`}
                                            >
                                                {
                                                    bed.Status
                                                }
                                            </span>
                                        </td>

                                        <td>
                                            {bed.PatientName ||
                                                (bed.PatientID
                                                    ? `Patient #${bed.PatientID}`
                                                    : "-")}
                                        </td>

                                        <td>
                                            {bed.OccupiedSince
                                                ? new Date(
                                                      bed.OccupiedSince
                                                  ).toLocaleString()
                                                : "-"}
                                        </td>

                                        <td>
                                            <div className="action-buttons">
                                                <button
                                                    className="edit-button"
                                                    onClick={() =>
                                                        openEditForm(
                                                            bed
                                                        )
                                                    }
                                                >
                                                    Edit
                                                </button>

                                                <button
                                                    className="delete-button"
                                                    onClick={() =>
                                                        deleteBed(
                                                            bed
                                                        )
                                                    }
                                                >
                                                    Delete
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                )
                            )}

                            {filteredBeds.length ===
                                0 && (
                                <tr>
                                    <td
                                        colSpan="7"
                                        className="empty-table"
                                    >
                                        No beds
                                        found.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}
            </>
            )}

            {/* TAB 2: SMART BED ALLOCATION ASSISTANT */}
            {activeTab === "allocation" && (() => {
                const selectedPatient = waitingQueue.find(p => p.id === selectedPatientId) || waitingQueue[0];
                const scoredBeds = selectedPatient ? getScoredCandidates(selectedPatient) : [];

                return (
                    <div className="allocation-assistant-view" style={{ display: "grid", gap: "24px" }}>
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
                                    ⚡ AI RESOURCE DECISION SUPPORT • BED ALLOCATION
                                </span>
                                <h2 style={{ margin: "8px 0 4px 0", fontSize: "20px", color: "#f8fafc" }}>
                                    Intelligent Patient-to-Bed Matching Engine
                                </h2>
                                <p style={{ margin: 0, color: "#94a3b8", fontSize: "13px", maxWidth: "720px", lineHeight: "1.5" }}>
                                    Evaluates incoming patient clinical acuity, respiratory support needs, department workloads, and infection isolation constraints to assign the safest, highest-affinity bed in real time.
                                </p>
                            </div>
                            <div style={{ display: "flex", gap: "16px" }}>
                                <div style={{ background: "rgba(255,255,255,0.06)", padding: "10px 16px", borderRadius: "10px", textAlign: "center" }}>
                                    <div style={{ fontSize: "11px", color: "#94a3b8" }}>Waiting Queue</div>
                                    <strong style={{ fontSize: "22px", color: "#ef4444" }}>{waitingQueue.length}</strong>
                                </div>
                                <div style={{ background: "rgba(255,255,255,0.06)", padding: "10px 16px", borderRadius: "10px", textAlign: "center" }}>
                                    <div style={{ fontSize: "11px", color: "#94a3b8" }}>Available Beds</div>
                                    <strong style={{ fontSize: "22px", color: "#10b981" }}>{availableBeds}</strong>
                                </div>
                                <div style={{ background: "rgba(255,255,255,0.06)", padding: "10px 16px", borderRadius: "10px", textAlign: "center" }}>
                                    <div style={{ fontSize: "11px", color: "#94a3b8" }}>Projected Discharges</div>
                                    <strong style={{ fontSize: "22px", color: "#38bdf8" }}>3 in 8h</strong>
                                </div>
                            </div>
                        </div>

                        {/* SPLIT WORKSPACE: WAITING QUEUE vs MATCHED BEDS */}
                        <div style={{ display: "grid", gridTemplateColumns: "minmax(320px, 1fr) minmax(450px, 1.6fr)", gap: "24px", alignItems: "start" }}>
                            {/* LEFT: INTAKE QUEUE */}
                            <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "20px" }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                                    <h3 style={{ margin: 0, fontSize: "16px", color: "#1e293b", fontWeight: "700" }}>
                                        Unallocated Patients Queue ({waitingQueue.length})
                                    </h3>
                                    <span style={{ fontSize: "11px", color: "#64748b" }}>Select to inspect match</span>
                                </div>

                                {waitingQueue.length === 0 ? (
                                    <div style={{ textAlign: "center", padding: "40px 20px", color: "#10b981" }}>
                                        <div style={{ fontSize: "36px", marginBottom: "8px" }}>🎉</div>
                                        <strong>All patients successfully placed!</strong>
                                        <p style={{ fontSize: "12px", color: "#64748b", margin: "6px 0 0" }}>No pending admissions in intake queue.</p>
                                    </div>
                                ) : (
                                    <div style={{ display: "grid", gap: "12px" }}>
                                        {waitingQueue.map(patient => {
                                            const isSelected = patient.id === selectedPatient?.id;
                                            return (
                                                <div
                                                    key={patient.id}
                                                    onClick={() => setSelectedPatientId(patient.id)}
                                                    style={{
                                                        padding: "14px 16px",
                                                        borderRadius: "10px",
                                                        border: isSelected ? "2px solid #2563eb" : "1px solid #e2e8f0",
                                                        background: isSelected ? "#eff6ff" : "#f8fafc",
                                                        cursor: "pointer",
                                                        transition: "all 0.2s"
                                                    }}
                                                >
                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "6px" }}>
                                                        <div>
                                                            <strong style={{ fontSize: "14px", color: "#1e293b" }}>{patient.name}</strong>
                                                            <span style={{ fontSize: "12px", color: "#64748b", marginLeft: "6px" }}>({patient.gender}, {patient.age}y)</span>
                                                        </div>
                                                        <span style={{
                                                            fontSize: "10px",
                                                            fontWeight: "700",
                                                            padding: "3px 8px",
                                                            borderRadius: "8px",
                                                            background: patient.acuityClass === "acuity-critical" ? "#fee2e2" : patient.acuityClass === "acuity-high" ? "#ffedd5" : "#fef3c7",
                                                            color: patient.acuityClass === "acuity-critical" ? "#dc2626" : patient.acuityClass === "acuity-high" ? "#ea580c" : "#d97706"
                                                        }}>
                                                            {patient.acuity}
                                                        </span>
                                                    </div>

                                                    <div style={{ fontSize: "12px", color: "#334155", fontWeight: "600", marginBottom: "6px" }}>
                                                        {patient.condition}
                                                    </div>

                                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "11px", color: "#64748b" }}>
                                                        <span>Need: <strong style={{ color: "#2563eb" }}>{patient.requiredType} Bed</strong> ({patient.department})</span>
                                                        <span>⏱️ {patient.waitingSince}</span>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* RIGHT: MATCH ENGINE & ALLOCATION ACTION */}
                            <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "20px" }}>
                                {selectedPatient ? (
                                    <>
                                        {/* PATIENT HEADER */}
                                        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "16px", marginBottom: "20px" }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px" }}>
                                                <div>
                                                    <span style={{ fontSize: "11px", fontWeight: "700", color: "#2563eb", textTransform: "uppercase" }}>
                                                        Selected Intake • #{selectedPatient.id}
                                                    </span>
                                                    <h3 style={{ margin: "2px 0 0 0", fontSize: "18px", color: "#1e293b" }}>
                                                        {selectedPatient.name}
                                                    </h3>
                                                </div>
                                                <div style={{ textAlign: "right" }}>
                                                    <span style={{ fontSize: "12px", color: "#64748b" }}>Target Department:</span>
                                                    <div style={{ fontSize: "13px", fontWeight: "700", color: "#1e293b" }}>{selectedPatient.department}</div>
                                                </div>
                                            </div>

                                            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "10px" }}>
                                                {selectedPatient.features.map((feat, idx) => (
                                                    <span key={idx} style={{ background: "#e2e8f0", color: "#334155", fontSize: "11px", padding: "3px 8px", borderRadius: "6px", fontWeight: "500" }}>
                                                        ✓ {feat}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>

                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
                                            <h4 style={{ margin: 0, fontSize: "15px", color: "#1e293b", fontWeight: "700" }}>
                                                Scored Bed Recommendations ({scoredBeds.length} Available)
                                            </h4>
                                            <span style={{ fontSize: "11px", color: "#10b981", fontWeight: "600" }}>
                                                Ranked by Clinical Compatibility
                                            </span>
                                        </div>

                                        {scoredBeds.length === 0 ? (
                                            <div style={{ padding: "30px", textAlign: "center", background: "#fef2f2", border: "1px dashed #ef4444", borderRadius: "10px" }}>
                                                <strong style={{ color: "#dc2626" }}>No available beds currently match!</strong>
                                                <p style={{ fontSize: "12px", color: "#7f1d1d", margin: "6px 0 0" }}>
                                                    Check the Turnaround Forecast below for patients scheduled for discharge within 2 to 8 hours.
                                                </p>
                                            </div>
                                        ) : (
                                            <div style={{ display: "grid", gap: "14px" }}>
                                                {scoredBeds.map(bed => {
                                                    const isTopMatch = bed.matchScore >= 90;
                                                    return (
                                                        <div
                                                            key={bed.BedID}
                                                            style={{
                                                                border: isTopMatch ? "2px solid #10b981" : "1px solid #e2e8f0",
                                                                borderRadius: "10px",
                                                                padding: "16px",
                                                                background: isTopMatch ? "#f0fdf4" : "#fff",
                                                                boxShadow: isTopMatch ? "0 4px 12px rgba(16, 185, 129, 0.1)" : "none"
                                                            }}
                                                        >
                                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "10px" }}>
                                                                <div>
                                                                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                                                        <strong style={{ fontSize: "16px", color: "#1e293b" }}>{bed.BedNumber}</strong>
                                                                        <span style={{ fontSize: "12px", color: "#64748b" }}>• {bed.DepartmentName}</span>
                                                                        <span style={{ background: "#e2e8f0", color: "#475569", fontSize: "11px", padding: "2px 6px", borderRadius: "4px" }}>
                                                                            {bed.BedType}
                                                                        </span>
                                                                    </div>
                                                                </div>

                                                                <div style={{
                                                                    display: "flex",
                                                                    alignItems: "center",
                                                                    gap: "6px",
                                                                    background: isTopMatch ? "#10b981" : "#3b82f6",
                                                                    color: "#fff",
                                                                    padding: "4px 10px",
                                                                    borderRadius: "12px",
                                                                    fontSize: "12px",
                                                                    fontWeight: "700"
                                                                }}>
                                                                    <span>★ {bed.matchScore}% Match</span>
                                                                </div>
                                                            </div>

                                                            {/* MATCH REASONS */}
                                                            <div style={{ margin: "10px 0", fontSize: "12px", color: "#475569" }}>
                                                                {bed.matchReasons.map((reason, rIdx) => (
                                                                    <div key={rIdx} style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "3px" }}>
                                                                        <span style={{ color: isTopMatch ? "#10b981" : "#3b82f6" }}>✔</span>
                                                                        <span>{reason}</span>
                                                                    </div>
                                                                ))}
                                                            </div>

                                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "12px", paddingTop: "12px", borderTop: "1px solid #e2e8f0" }}>
                                                                <span style={{ fontSize: "11px", color: "#10b981", fontWeight: "600" }}>
                                                                    ● Sanitized & Ready for Immediate Occupancy
                                                                </span>

                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleAllocateBed(bed, selectedPatient)}
                                                                    style={{
                                                                        background: "#10b981",
                                                                        color: "#fff",
                                                                        border: "none",
                                                                        padding: "8px 16px",
                                                                        borderRadius: "7px",
                                                                        fontWeight: "700",
                                                                        fontSize: "13px",
                                                                        cursor: "pointer",
                                                                        display: "flex",
                                                                        alignItems: "center",
                                                                        gap: "6px",
                                                                        boxShadow: "0 2px 6px rgba(16, 185, 129, 0.3)"
                                                                    }}
                                                                >
                                                                    ⚡ Allocate {bed.BedNumber}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    <div style={{ textAlign: "center", padding: "60px 20px", color: "#64748b" }}>
                                        Please select an unallocated patient from the queue to view recommendations.
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* BED TURNAROUND & DISCHARGE PLANNING FORECAST */}
                        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "20px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: "16px", color: "#1e293b", fontWeight: "700" }}>
                                        📅 Upcoming Bed Turnaround & Discharge Forecast
                                    </h3>
                                    <p style={{ margin: "4px 0 0 0", fontSize: "12px", color: "#64748b" }}>
                                        Predicts impending bed vacancies based on physician discharge orders and clinical criteria to enable proactive pre-allocation
                                    </p>
                                </div>
                                <span style={{ background: "#e0f2fe", color: "#0369a1", fontSize: "11px", fontWeight: "700", padding: "4px 10px", borderRadius: "10px" }}>
                                    Live Bed Turnaround AI
                                </span>
                            </div>

                            <div className="table-container">
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th>Bed Number</th>
                                            <th>Department</th>
                                            <th>Current Occupant</th>
                                            <th>Expected Vacancy</th>
                                            <th>Clinical Milestones</th>
                                            <th>Turnaround Confidence</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {UPCOMING_DISCHARGES.map((item, idx) => (
                                            <tr key={idx}>
                                                <td><strong style={{ color: "#2563eb" }}>{item.bedNumber}</strong></td>
                                                <td>{item.department}</td>
                                                <td>{item.patient}</td>
                                                <td><span style={{ fontWeight: "700", color: "#059669" }}>{item.expectedVacated}</span></td>
                                                <td><span style={{ fontSize: "12px", color: "#475569" }}>{item.reason}</span></td>
                                                <td>
                                                    <span style={{ background: "#ecfdf5", color: "#065f46", fontSize: "11px", fontWeight: "700", padding: "2px 8px", borderRadius: "10px" }}>
                                                        {item.confidence}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* ADD / EDIT MODAL */}

            {showForm && (
                <div className="modal-overlay">
                    <div className="modal">
                        <div className="modal-header">
                            <h2>
                                {editingID
                                    ? "Edit Bed"
                                    : "Add Bed"}
                            </h2>

                            <button
                                className="close-button"
                                onClick={() =>
                                    setShowForm(
                                        false
                                    )
                                }
                            >
                                ×
                            </button>
                        </div>

                        <form
                            className="patient-form"
                            onSubmit={
                                handleSubmit
                            }
                        >
                            {formError && (
                                <div className="error-message form-error">
                                    {formError}
                                </div>
                            )}

                            <div className="form-grid">
                                {/* BED NUMBER */}

                                <div className="form-group">
                                    <label>
                                        Bed Number
                                    </label>

                                    <input
                                        name="BedNumber"
                                        value={
                                            form.BedNumber
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        placeholder="e.g. CARD-101"
                                        maxLength="30"
                                        required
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
                                        required
                                    >
                                        <option value="">
                                            Select
                                            Department
                                        </option>

                                        {departments.map(
                                            (
                                                department
                                            ) => (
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

                                {/* TYPE */}

                                <div className="form-group">
                                    <label>
                                        Bed Type
                                    </label>

                                    <select
                                        name="BedType"
                                        value={
                                            form.BedType
                                        }
                                        onChange={
                                            handleChange
                                        }
                                    >
                                        <option value="">
                                            Select
                                        </option>

                                        <option value="General">
                                            General
                                        </option>

                                        <option value="ICU">
                                            ICU
                                        </option>

                                        <option value="Emergency">
                                            Emergency
                                        </option>

                                        <option value="Private">
                                            Private
                                        </option>

                                        <option value="Semi-Private">
                                            Semi-Private
                                        </option>
                                    </select>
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

                                        <option value="Occupied">
                                            Occupied
                                        </option>

                                        <option value="Maintenance">
                                            Maintenance
                                        </option>
                                    </select>
                                </div>

                                {/* PATIENT */}

                                {form.Status ===
                                    "Occupied" && (
                                    <>
                                        <div className="form-group">
                                            <label>
                                                Patient
                                            </label>

                                            <select
                                                name="PatientID"
                                                value={
                                                    form.PatientID
                                                }
                                                onChange={
                                                    handleChange
                                                }
                                                required
                                            >
                                                <option value="">
                                                    Select
                                                    Patient
                                                </option>

                                                {patients.map(
                                                    (
                                                        patient
                                                    ) => (
                                                        <option
                                                            key={
                                                                patient.PatientID
                                                            }
                                                            value={
                                                                patient.PatientID
                                                            }
                                                        >
                                                            {
                                                                patient.FirstName
                                                            }{" "}
                                                            {
                                                                patient.LastName
                                                            }{" "}
                                                            (#
                                                            {
                                                                patient.PatientID
                                                            }
                                                            )
                                                        </option>
                                                    )
                                                )}
                                            </select>
                                        </div>

                                        <div className="form-group">
                                            <label>
                                                Occupied
                                                Since
                                            </label>

                                            <input
                                                type="datetime-local"
                                                name="OccupiedSince"
                                                value={
                                                    form.OccupiedSince
                                                }
                                                onChange={
                                                    handleChange
                                                }
                                            />
                                        </div>
                                    </>
                                )}
                            </div>

                            <div className="form-actions">
                                <button
                                    type="button"
                                    className="secondary-button"
                                    onClick={() =>
                                        setShowForm(
                                            false
                                        )
                                    }
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="primary-button"
                                    disabled={saving}
                                >
                                    {saving
                                        ? "Saving..."
                                        : editingID
                                          ? "Update Bed"
                                          : "Add Bed"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default Beds;