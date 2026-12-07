import { useEffect, useState } from "react";
import api from "../services/api";


// ======================================================
// EMPTY FORM
// ======================================================

const emptyForm = {
    PatientID: "",
    ArrivalTime: "",
    TriageLevel: "",
    Severity: "",
    DoctorID: "",
    TreatmentStart: "",
    DischargeTime: "",
    Status: "Waiting"
};


// ======================================================
// EMERGENCY COMPONENT
// ======================================================

function Emergency() {

    // ==================================================
    // DATA
    // ==================================================

    const [visits, setVisits] = useState([]);
    const [patients, setPatients] = useState([]);
    const [doctors, setDoctors] = useState([]);


    // ==================================================
    // FILTERS
    // ==================================================

    const [search, setSearch] = useState("");
    const [triageFilter, setTriageFilter] = useState("");
    const [severityFilter, setSeverityFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");


    // ==================================================
    // UI STATE
    // ==================================================

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [showForm, setShowForm] = useState(false);
    const [editingID, setEditingID] = useState(null);

    const [form, setForm] = useState(emptyForm);

    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState("");


    // ==================================================
    // NORMALIZE
    // ==================================================

    const normalize = (value) => {
        return String(value || "")
            .trim()
            .toLowerCase();
    };


    // ==================================================
    // NORMALIZE EMERGENCY STATUS
    // ==================================================
    //
    // This allows old database values such as:
    //
    // Treating
    // Treatment
    // Under Treatment
    // In-Treatment
    //
    // to behave as "In Treatment"
    // ==================================================

    const normalizeEmergencyStatus = (status) => {

        const value = normalize(status);

        if (
            value === "treating" ||
            value === "treatment" ||
            value === "under treatment" ||
            value === "in-treatment" ||
            value === "in treatment"
        ) {
            return "in treatment";
        }

        return value;
    };


    // ==================================================
    // DATETIME LOCAL FORMATTER
    // ==================================================

    const toDateTimeLocal = (value) => {

        if (!value) {
            return "";
        }

        const date = new Date(value);

        if (isNaN(date.getTime())) {
            return "";
        }

        const offset =
            date.getTimezoneOffset() * 60000;

        return new Date(
            date.getTime() - offset
        )
            .toISOString()
            .slice(0, 16);
    };


    // ==================================================
    // LOAD EMERGENCY VISITS
    // ==================================================

    const loadVisits = async () => {

        try {

            setLoading(true);
            setError("");

            const response =
                await api.get("/emergency-visits");

            setVisits(
                response.data.emergencyVisits ||
                response.data.visits ||
                []
            );

        } catch (err) {

            console.error(
                "Unable to load emergency visits:",
                err
            );

            setError(
                err.response?.data?.message ||
                "Unable to load emergency visits."
            );

        } finally {

            setLoading(false);
        }
    };


    // ==================================================
    // LOAD PATIENTS
    // ==================================================

    const loadPatients = async () => {

        try {

            const response =
                await api.get("/patients");

            setPatients(
                response.data.patients || []
            );

        } catch (err) {

            console.error(
                "Unable to load patients:",
                err
            );
        }
    };


    // ==================================================
    // LOAD DOCTORS
    // ==================================================

    const loadDoctors = async () => {

        try {

            const response =
                await api.get("/doctors");

            setDoctors(
                response.data.doctors || []
            );

        } catch (err) {

            console.error(
                "Unable to load doctors:",
                err
            );
        }
    };


    // ==================================================
    // INITIAL LOAD
    // ==================================================

    useEffect(() => {

        loadVisits();
        loadPatients();
        loadDoctors();

    }, []);


    // ==================================================
    // ASSIGNABLE DOCTORS
    //
    // Active    -> allowed
    // Available -> allowed
    // Inactive  -> hidden
    // ==================================================

    const assignableDoctors =
        doctors.filter((doctor) => {

            const status =
                normalize(doctor.Status);

            return (
                status === "active" ||
                status === "available"
            );
        });


    // ==================================================
    // HANDLE FORM CHANGE
    // ==================================================

    const handleChange = (event) => {

        const {
            name,
            value
        } = event.target;


        // ----------------------------------------------
        // If TreatmentStart is entered while Waiting,
        // automatically move form to In Treatment.
        // ----------------------------------------------

        if (
            name === "TreatmentStart" &&
            value &&
            normalizeEmergencyStatus(form.Status) === "waiting"
        ) {

            setForm((prev) => ({
                ...prev,
                TreatmentStart: value,
                Status: "In Treatment"
            }));

            return;
        }


        setForm((prev) => ({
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
            ...emptyForm,

            ArrivalTime:
                toDateTimeLocal(
                    new Date()
                )
        });

        setFormError("");
        setShowForm(true);
    };


    // ==================================================
    // OPEN EDIT FORM
    // ==================================================

    const openEditForm = (visit) => {

        setEditingID(
            visit.EmergencyID
        );


        let status =
            visit.Status || "Waiting";


        if (
            normalizeEmergencyStatus(status) ===
            "in treatment"
        ) {
            status = "In Treatment";
        }


        setForm({

            PatientID:
                visit.PatientID ?? "",

            ArrivalTime:
                toDateTimeLocal(
                    visit.ArrivalTime
                ),

            TriageLevel:
                visit.TriageLevel ?? "",

            Severity:
                visit.Severity || "",

            DoctorID:
                visit.DoctorID ?? "",

            TreatmentStart:
                toDateTimeLocal(
                    visit.TreatmentStart
                ),

            DischargeTime:
                toDateTimeLocal(
                    visit.DischargeTime
                ),

            Status:
                status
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
    // SAVE EMERGENCY VISIT
    // ==================================================

    const handleSubmit = async (event) => {

        event.preventDefault();


        try {

            setSaving(true);
            setFormError("");


            // ==========================================
            // PATIENT VALIDATION
            // ==========================================

            if (!form.PatientID) {

                setFormError(
                    "Please select a patient."
                );

                return;
            }


            // ==========================================
            // ARRIVAL VALIDATION
            // ==========================================

            if (!form.ArrivalTime) {

                setFormError(
                    "Arrival time is required."
                );

                return;
            }


            // ==========================================
            // TRIAGE VALIDATION
            // ==========================================

            if (
                form.TriageLevel &&
                (
                    Number(form.TriageLevel) < 1 ||
                    Number(form.TriageLevel) > 5
                )
            ) {

                setFormError(
                    "Triage level must be between 1 and 5."
                );

                return;
            }


            // ==========================================
            // TREATMENT TIME VALIDATION
            // ==========================================

            if (
                form.TreatmentStart &&
                new Date(form.TreatmentStart) <
                new Date(form.ArrivalTime)
            ) {

                setFormError(
                    "Treatment start cannot be before arrival time."
                );

                return;
            }


            // ==========================================
            // DISCHARGE TIME VALIDATION
            // ==========================================

            if (
                form.DischargeTime &&
                new Date(form.DischargeTime) <
                new Date(form.ArrivalTime)
            ) {

                setFormError(
                    "Discharge time cannot be before arrival time."
                );

                return;
            }


            if (
                form.DischargeTime &&
                form.TreatmentStart &&
                new Date(form.DischargeTime) <
                new Date(form.TreatmentStart)
            ) {

                setFormError(
                    "Discharge time cannot be before treatment start."
                );

                return;
            }


            // ==========================================
            // STATUS LOGIC
            // ==========================================

            let finalStatus =
                form.Status;


            if (
                normalizeEmergencyStatus(finalStatus) ===
                "in treatment"
            ) {

                finalStatus =
                    "In Treatment";
            }


            // If discharged, require discharge time.

            if (
                normalizeEmergencyStatus(finalStatus) ===
                    "discharged" &&
                !form.DischargeTime
            ) {

                setFormError(
                    "Please enter discharge time before marking the patient as discharged."
                );

                return;
            }


            // In Treatment should have treatment start.

            if (
                normalizeEmergencyStatus(finalStatus) ===
                    "in treatment" &&
                !form.TreatmentStart
            ) {

                setFormError(
                    "Treatment start time is required when status is In Treatment."
                );

                return;
            }


            // ==========================================
            // PAYLOAD
            // ==========================================

            const payload = {

                PatientID:
                    Number(
                        form.PatientID
                    ),

                ArrivalTime:
                    form.ArrivalTime,

                TriageLevel:
                    form.TriageLevel === ""
                        ? null
                        : Number(
                            form.TriageLevel
                        ),

                Severity:
                    form.Severity || null,

                DoctorID:
                    form.DoctorID === ""
                        ? null
                        : Number(
                            form.DoctorID
                        ),

                TreatmentStart:
                    form.TreatmentStart ||
                    null,

                DischargeTime:
                    form.DischargeTime ||
                    null,

                Status:
                    finalStatus
            };


            // ==========================================
            // UPDATE
            // ==========================================

            if (editingID) {

                await api.put(
                    `/emergency-visits/${editingID}`,
                    payload
                );

            }

            // ==========================================
            // CREATE
            // ==========================================

            else {

                await api.post(
                    "/emergency-visits",
                    payload
                );
            }


            setShowForm(false);

            setEditingID(null);

            setForm({
                ...emptyForm
            });


            await loadVisits();


        } catch (err) {

            console.error(
                "Unable to save emergency visit:",
                err
            );


            setFormError(
                err.response?.data?.message ||
                "Unable to save emergency visit."
            );

        } finally {

            setSaving(false);
        }
    };


    // ==================================================
    // DELETE VISIT
    // ==================================================

    const deleteVisit = async (id) => {

        const confirmed =
            window.confirm(
                "Are you sure you want to delete this emergency visit?"
            );


        if (!confirmed) {
            return;
        }


        try {

            await api.delete(
                `/emergency-visits/${id}`
            );


            await loadVisits();


        } catch (err) {

            console.error(
                "Unable to delete emergency visit:",
                err
            );


            alert(
                err.response?.data?.message ||
                "Unable to delete emergency visit."
            );
        }
    };


    // ==================================================
    // FILTER VISITS
    // ==================================================

    const filteredVisits =
        visits.filter((visit) => {

            const text =
                search
                    .trim()
                    .toLowerCase();


            // ------------------------------------------
            // SEARCH
            // ------------------------------------------

            const matchesSearch =
                !text ||

                String(
                    visit.PatientName || ""
                )
                    .toLowerCase()
                    .includes(text) ||

                String(
                    visit.DoctorName || ""
                )
                    .toLowerCase()
                    .includes(text) ||

                String(
                    visit.Severity || ""
                )
                    .toLowerCase()
                    .includes(text);


            // ------------------------------------------
            // TRIAGE
            // ------------------------------------------

            const matchesTriage =
                !triageFilter ||

                String(
                    visit.TriageLevel
                ) ===
                String(
                    triageFilter
                );


            // ------------------------------------------
            // SEVERITY
            // ------------------------------------------

            const matchesSeverity =
                !severityFilter ||

                normalize(
                    visit.Severity
                ) ===
                normalize(
                    severityFilter
                );


            // ------------------------------------------
            // STATUS
            // ------------------------------------------

            const matchesStatus =
                !statusFilter ||

                normalizeEmergencyStatus(
                    visit.Status
                ) ===
                normalizeEmergencyStatus(
                    statusFilter
                );


            return (
                matchesSearch &&
                matchesTriage &&
                matchesSeverity &&
                matchesStatus
            );
        });


    // ==================================================
    // SUMMARY
    // ==================================================

    const totalVisits =
        visits.length;


    // ----------------------------------------------
    // Waiting
    // ----------------------------------------------

    const waitingVisits =
        visits.filter((visit) => {

            return (
                normalizeEmergencyStatus(
                    visit.Status
                ) === "waiting"
            );

        }).length;


    // ----------------------------------------------
    // IN TREATMENT
    // ----------------------------------------------

    const treatingVisits =
        visits.filter((visit) => {

            return (
                normalizeEmergencyStatus(
                    visit.Status
                ) === "in treatment"
            );

        }).length;


    // ----------------------------------------------
    // Critical
    // ----------------------------------------------

    const criticalVisits =
        visits.filter((visit) => {

            return (
                normalize(
                    visit.Severity
                ) === "critical" &&

                ![
                    "discharged",
                    "cancelled"
                ].includes(
                    normalizeEmergencyStatus(
                        visit.Status
                    )
                )
            );

        }).length;


    // ----------------------------------------------
    // Current Emergency
    // Waiting + In Treatment
    // ----------------------------------------------

    const activeVisits =
        visits.filter((visit) => {

            const status =
                normalizeEmergencyStatus(
                    visit.Status
                );

            return (
                status === "waiting" ||
                status === "in treatment"
            );

        }).length;


    // ----------------------------------------------
    // Discharged
    // ----------------------------------------------

    const dischargedVisits =
        visits.filter((visit) => {

            return (
                normalizeEmergencyStatus(
                    visit.Status
                ) === "discharged"
            );

        }).length;


    // ==================================================
    // WAIT TIME
    // ==================================================

    const getWaitMinutes = (visit) => {

        if (!visit.ArrivalTime) {
            return "-";
        }


        const start =
            new Date(
                visit.ArrivalTime
            );


        const end =
            visit.TreatmentStart
                ? new Date(
                    visit.TreatmentStart
                )
                : new Date();


        const difference =
            end.getTime() -
            start.getTime();


        const minutes =
            Math.max(
                0,
                Math.floor(
                    difference /
                    60000
                )
            );


        return `${minutes} min`;
    };


    // ==================================================
    // DISPLAY STATUS
    // ==================================================

    const getDisplayStatus = (status) => {

        const value =
            normalizeEmergencyStatus(
                status
            );


        if (value === "waiting") {
            return "Waiting";
        }


        if (value === "in treatment") {
            return "In Treatment";
        }


        if (value === "discharged") {
            return "Discharged";
        }


        if (value === "cancelled") {
            return "Cancelled";
        }


        return status || "-";
    };


    // ==================================================
    // STATUS CSS
    // ==================================================

    const getStatusClass = (status) => {

        const value =
            normalizeEmergencyStatus(
                status
            );


        return `status-${value.replace(
            /\s+/g,
            ""
        )}`;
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

                    <h1>
                        Emergency
                    </h1>

                    <p>
                        Manage emergency arrivals,
                        triage and treatment
                    </p>

                </div>


                <button
                    type="button"
                    className="primary-button"
                    onClick={openAddForm}
                >
                    + Emergency Visit
                </button>

            </div>


            {/* =========================================
                SUMMARY
            ========================================== */}

            <div className="bed-summary">


                <div className="mini-stat-card">

                    <span>
                        Total Visits
                    </span>

                    <strong>
                        {totalVisits}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        Current Emergency
                    </span>

                    <strong>
                        {activeVisits}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        Waiting
                    </span>

                    <strong>
                        {waitingVisits}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        In Treatment
                    </span>

                    <strong>
                        {treatingVisits}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        Critical
                    </span>

                    <strong>
                        {criticalVisits}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        Discharged
                    </span>

                    <strong>
                        {dischargedVisits}
                    </strong>

                </div>


            </div>


            {/* =========================================
                FILTERS
            ========================================== */}

            <div className="bed-toolbar">


                <input
                    className="search-input"
                    placeholder="Search patient, doctor, severity..."
                    value={search}
                    onChange={(e) =>
                        setSearch(
                            e.target.value
                        )
                    }
                />


                {/* TRIAGE */}

                <select
                    className="filter-select"
                    value={triageFilter}
                    onChange={(e) =>
                        setTriageFilter(
                            e.target.value
                        )
                    }
                >

                    <option value="">
                        All Triage Levels
                    </option>

                    <option value="1">
                        Level 1
                    </option>

                    <option value="2">
                        Level 2
                    </option>

                    <option value="3">
                        Level 3
                    </option>

                    <option value="4">
                        Level 4
                    </option>

                    <option value="5">
                        Level 5
                    </option>

                </select>


                {/* SEVERITY */}

                <select
                    className="filter-select"
                    value={severityFilter}
                    onChange={(e) =>
                        setSeverityFilter(
                            e.target.value
                        )
                    }
                >

                    <option value="">
                        All Severity
                    </option>

                    <option value="Mild">
                        Mild
                    </option>

                    <option value="Moderate">
                        Moderate
                    </option>

                    <option value="Severe">
                        Severe
                    </option>

                    <option value="Critical">
                        Critical
                    </option>

                </select>


                {/* STATUS */}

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
                        All Status
                    </option>

                    <option value="Waiting">
                        Waiting
                    </option>

                    <option value="In Treatment">
                        In Treatment
                    </option>

                    <option value="Discharged">
                        Discharged
                    </option>

                    <option value="Cancelled">
                        Cancelled
                    </option>

                </select>


            </div>


            {/* =========================================
                ERROR
            ========================================== */}

            {error && (

                <div className="error-message">
                    {error}
                </div>

            )}


            {/* =========================================
                TABLE
            ========================================== */}

            {loading ? (

                <div className="message">
                    Loading emergency visits...
                </div>

            ) : (

                <div className="table-container">

                    <table className="data-table">


                        <thead>

                            <tr>

                                <th>ID</th>

                                <th>Patient</th>

                                <th>Triage</th>

                                <th>Severity</th>

                                <th>Doctor</th>

                                <th>Arrival</th>

                                <th>Treatment Start</th>

                                <th>Wait Time</th>

                                <th>Discharge</th>

                                <th>Status</th>

                                <th>Actions</th>

                            </tr>

                        </thead>


                        <tbody>


                            {filteredVisits.map(
                                (visit) => (

                                    <tr
                                        key={
                                            visit.EmergencyID
                                        }
                                    >


                                        <td>

                                            #
                                            {
                                                visit.EmergencyID
                                            }

                                        </td>


                                        <td>

                                            <strong>

                                                {
                                                    visit.PatientName ||
                                                    `Patient #${visit.PatientID}`
                                                }

                                            </strong>

                                        </td>


                                        <td>

                                            <span className="triage-badge">

                                                {
                                                    visit.TriageLevel ||
                                                    "-"
                                                }

                                            </span>

                                        </td>


                                        <td>

                                            {
                                                visit.Severity
                                                    ? (

                                                        <span
                                                            className={`status-badge severity-${normalize(
                                                                visit.Severity
                                                            )}`}
                                                        >

                                                            {
                                                                visit.Severity
                                                            }

                                                        </span>

                                                    )
                                                    : "-"
                                            }

                                        </td>


                                        <td>

                                            {
                                                visit.DoctorName
                                                    ? `Dr. ${visit.DoctorName}`
                                                    : "-"
                                            }


                                            {
                                                visit.DoctorStatus &&
                                                (

                                                    <div className="table-secondary">

                                                        {
                                                            visit.DoctorStatus
                                                        }

                                                    </div>

                                                )
                                            }

                                        </td>


                                        <td>

                                            {
                                                visit.ArrivalTime
                                                    ? new Date(
                                                        visit.ArrivalTime
                                                    ).toLocaleString()
                                                    : "-"
                                            }

                                        </td>


                                        <td>

                                            {
                                                visit.TreatmentStart
                                                    ? new Date(
                                                        visit.TreatmentStart
                                                    ).toLocaleString()
                                                    : "-"
                                            }

                                        </td>


                                        <td>

                                            <span className="stay-badge">

                                                {
                                                    getWaitMinutes(
                                                        visit
                                                    )
                                                }

                                            </span>

                                        </td>


                                        <td>

                                            {
                                                visit.DischargeTime
                                                    ? new Date(
                                                        visit.DischargeTime
                                                    ).toLocaleString()
                                                    : "-"
                                            }

                                        </td>


                                        <td>

                                            <span
                                                className={`status-badge ${getStatusClass(
                                                    visit.Status
                                                )}`}
                                            >

                                                {
                                                    getDisplayStatus(
                                                        visit.Status
                                                    )
                                                }

                                            </span>

                                        </td>


                                        <td>

                                            <div className="action-buttons">


                                                <button
                                                    type="button"
                                                    className="edit-button"
                                                    onClick={() =>
                                                        openEditForm(
                                                            visit
                                                        )
                                                    }
                                                >
                                                    Edit
                                                </button>


                                                <button
                                                    type="button"
                                                    className="delete-button"
                                                    onClick={() =>
                                                        deleteVisit(
                                                            visit.EmergencyID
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


                            {filteredVisits.length === 0 && (

                                <tr>

                                    <td
                                        colSpan="11"
                                        className="empty-table"
                                    >
                                        No emergency visits found.
                                    </td>

                                </tr>

                            )}


                        </tbody>


                    </table>

                </div>

            )}


            {/* =========================================
                MODAL
            ========================================== */}

            {showForm && (

                <div className="modal-overlay">


                    <div className="modal">


                        <div className="modal-header">


                            <h2>

                                {
                                    editingID
                                        ? "Edit Emergency Visit"
                                        : "New Emergency Visit"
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


                        <form
                            className="patient-form"
                            onSubmit={handleSubmit}
                        >


                            {formError && (

                                <div className="error-message form-error">

                                    {formError}

                                </div>

                            )}


                            <div className="form-grid">


                                {/* PATIENT */}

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
                                            Select Patient
                                        </option>


                                        {patients.map(
                                            (patient) => (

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
                                                    }

                                                    {" (#"}
                                                    {
                                                        patient.PatientID
                                                    }
                                                    {")"}

                                                </option>

                                            )
                                        )}


                                    </select>

                                </div>


                                {/* ARRIVAL TIME */}

                                <div className="form-group">

                                    <label>
                                        Arrival Time
                                    </label>


                                    <input
                                        type="datetime-local"
                                        name="ArrivalTime"
                                        value={
                                            form.ArrivalTime
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        required
                                    />

                                </div>


                                {/* TRIAGE */}

                                <div className="form-group">

                                    <label>
                                        Triage Level
                                    </label>


                                    <select
                                        name="TriageLevel"
                                        value={
                                            form.TriageLevel
                                        }
                                        onChange={
                                            handleChange
                                        }
                                    >

                                        <option value="">
                                            Select Level
                                        </option>

                                        <option value="1">
                                            1 - Immediate
                                        </option>

                                        <option value="2">
                                            2 - Emergency
                                        </option>

                                        <option value="3">
                                            3 - Urgent
                                        </option>

                                        <option value="4">
                                            4 - Less Urgent
                                        </option>

                                        <option value="5">
                                            5 - Non Urgent
                                        </option>

                                    </select>

                                </div>


                                {/* SEVERITY */}

                                <div className="form-group">

                                    <label>
                                        Severity
                                    </label>


                                    <select
                                        name="Severity"
                                        value={
                                            form.Severity
                                        }
                                        onChange={
                                            handleChange
                                        }
                                    >

                                        <option value="">
                                            Select Severity
                                        </option>

                                        <option value="Mild">
                                            Mild
                                        </option>

                                        <option value="Moderate">
                                            Moderate
                                        </option>

                                        <option value="Severe">
                                            Severe
                                        </option>

                                        <option value="Critical">
                                            Critical
                                        </option>

                                    </select>

                                </div>


                                {/* DOCTOR */}

                                <div className="form-group">

                                    <label>
                                        Doctor
                                    </label>


                                    <select
                                        name="DoctorID"
                                        value={
                                            form.DoctorID
                                        }
                                        onChange={
                                            handleChange
                                        }
                                    >

                                        <option value="">
                                            Select Doctor
                                        </option>


                                        {assignableDoctors.map(
                                            (doctor) => (

                                                <option
                                                    key={
                                                        doctor.DoctorID
                                                    }
                                                    value={
                                                        doctor.DoctorID
                                                    }
                                                >

                                                    Dr.{" "}

                                                    {
                                                        doctor.FirstName
                                                    }{" "}

                                                    {
                                                        doctor.LastName
                                                    }

                                                    {" — "}

                                                    {
                                                        doctor.Status
                                                    }

                                                </option>

                                            )
                                        )}


                                    </select>


                                    {
                                        assignableDoctors.length === 0 &&
                                        (

                                            <small className="form-help">

                                                No Active or Available doctors.

                                            </small>

                                        )
                                    }

                                </div>


                                {/* TREATMENT START */}

                                <div className="form-group">

                                    <label>
                                        Treatment Start
                                    </label>


                                    <input
                                        type="datetime-local"
                                        name="TreatmentStart"
                                        value={
                                            form.TreatmentStart
                                        }
                                        onChange={
                                            handleChange
                                        }
                                    />

                                </div>


                                {/* DISCHARGE */}

                                <div className="form-group">

                                    <label>
                                        Discharge Time
                                    </label>


                                    <input
                                        type="datetime-local"
                                        name="DischargeTime"
                                        value={
                                            form.DischargeTime
                                        }
                                        onChange={
                                            handleChange
                                        }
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

                                        <option value="Waiting">
                                            Waiting
                                        </option>

                                        <option value="In Treatment">
                                            In Treatment
                                        </option>

                                        <option value="Discharged">
                                            Discharged
                                        </option>

                                        <option value="Cancelled">
                                            Cancelled
                                        </option>

                                    </select>

                                </div>


                            </div>


                            {/* =================================
                                FORM ACTIONS
                            ================================== */}

                            <div className="form-actions">


                                <button
                                    type="button"
                                    className="secondary-button"
                                    onClick={closeForm}
                                    disabled={saving}
                                >
                                    Cancel
                                </button>


                                <button
                                    type="submit"
                                    className="primary-button"
                                    disabled={saving}
                                >

                                    {
                                        saving
                                            ? "Saving..."
                                            : editingID
                                                ? "Update Visit"
                                                : "Create Visit"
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

export default Emergency;