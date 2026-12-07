import { useEffect, useState } from "react";
import api from "../services/api";
import Pagination from "../components/Pagination";


// ======================================================
// EMPTY FORM
// ======================================================

const emptyForm = {
    PatientID: "",
    DepartmentID: "",
    DoctorID: "",
    AdmissionTime: "",
    DischargeTime: "",
    AdmissionType: "",
    Severity: "",
    Diagnosis: "",
    Status: "Admitted"
};


// ======================================================
// ADMISSIONS COMPONENT
// ======================================================

function Admissions() {

    // ==================================================
    // DATA
    // ==================================================

    const [admissions, setAdmissions] = useState([]);
    const [patients, setPatients] = useState([]);
    const [doctors, setDoctors] = useState([]);
    const [departments, setDepartments] = useState([]);


    // ==================================================
    // FILTERS
    // ==================================================

    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [departmentFilter, setDepartmentFilter] = useState("");
    const [doctorFilter, setDoctorFilter] = useState("");
    const [severityFilter, setSeverityFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [typeFilter, setTypeFilter] = useState("");


    // ==================================================
    // UI STATE
    // ==================================================

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [showForm, setShowForm] = useState(false);
    const [editingID, setEditingID] = useState(null);

    const [form, setForm] = useState(emptyForm);

    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);


    // ==================================================
    // DATE FORMATTER FOR datetime-local
    // ==================================================

    const toDateTimeLocal = (dateValue) => {

        if (!dateValue) {
            return "";
        }

        const date = new Date(dateValue);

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
    // NORMALIZE STATUS
    // ==================================================

    const normalize = (value) => {

        return String(value || "")
            .trim()
            .toLowerCase();
    };


    // ==================================================
    // LOAD ADMISSIONS
    // ==================================================

    const loadAdmissions = async () => {

        try {

            setLoading(true);
            setError("");

            const response =
                await api.get("/admissions");

            setAdmissions(
                response.data.admissions || []
            );

        } catch (err) {

            console.error(
                "Unable to load admissions:",
                err
            );

            setError(
                err.response?.data?.message ||
                "Unable to load admissions."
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
    // LOAD DEPARTMENTS
    // ==================================================

    const loadDepartments = async () => {

        try {

            const response =
                await api.get("/departments");

            setDepartments(
                response.data.departments || []
            );

        } catch (err) {

            console.error(
                "Unable to load departments:",
                err
            );
        }
    };


    // ==================================================
    // INITIAL LOAD
    // ==================================================

    useEffect(() => {

        loadAdmissions();
        loadPatients();
        loadDoctors();
        loadDepartments();

    }, []);


    // ==================================================
    // HANDLE FORM CHANGE
    // ==================================================

    const handleChange = (event) => {

        const {
            name,
            value
        } = event.target;


        // ------------------------------------------
        // DEPARTMENT CHANGE
        // ------------------------------------------

        if (name === "DepartmentID") {

            setForm(prev => ({

                ...prev,

                DepartmentID: value,

                // Reset doctor because previous
                // doctor may belong to another dept.
                DoctorID: ""
            }));

            return;
        }


        // ------------------------------------------
        // DOCTOR CHANGE
        // Auto-fill department when possible
        // ------------------------------------------

        if (name === "DoctorID") {

            const doctor =
                doctors.find(
                    item =>
                        String(
                            item.DoctorID
                        ) ===
                        String(value)
                );


            setForm(prev => ({

                ...prev,

                DoctorID: value,

                DepartmentID:
                    doctor?.DepartmentID
                        ? String(
                            doctor.DepartmentID
                        )
                        : prev.DepartmentID
            }));

            return;
        }


        // ------------------------------------------
        // NORMAL CHANGE
        // ------------------------------------------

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
            ...emptyForm,
            AdmissionTime:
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

    const openEditForm = (admission) => {

        setEditingID(
            admission.AdmissionID
        );


        setForm({

            PatientID:
                admission.PatientID ?? "",

            DepartmentID:
                admission.DepartmentID ?? "",

            DoctorID:
                admission.DoctorID ?? "",

            AdmissionTime:
                toDateTimeLocal(
                    admission.AdmissionTime
                ),

            DischargeTime:
                toDateTimeLocal(
                    admission.DischargeTime
                ),

            AdmissionType:
                admission.AdmissionType || "",

            Severity:
                admission.Severity || "",

            Diagnosis:
                admission.Diagnosis || "",

            Status:
                admission.Status || "Admitted"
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
    // SAVE ADMISSION
    // ==================================================

    const handleSubmit = async (event) => {

        event.preventDefault();


        try {

            setSaving(true);
            setFormError("");


            // ------------------------------------------
            // VALIDATION
            // ------------------------------------------

            if (!form.PatientID) {

                setFormError(
                    "Please select a patient."
                );

                return;
            }


            if (!form.AdmissionTime) {

                setFormError(
                    "Admission time is required."
                );

                return;
            }


            if (
                form.DischargeTime &&
                new Date(form.DischargeTime) <
                new Date(form.AdmissionTime)
            ) {

                setFormError(
                    "Discharge time cannot be before admission time."
                );

                return;
            }


            // ------------------------------------------
            // PAYLOAD
            // ------------------------------------------

            const payload = {

                PatientID:
                    Number(
                        form.PatientID
                    ),

                DepartmentID:
                    form.DepartmentID === ""
                        ? null
                        : Number(
                            form.DepartmentID
                        ),

                DoctorID:
                    form.DoctorID === ""
                        ? null
                        : Number(
                            form.DoctorID
                        ),

                AdmissionTime:
                    form.AdmissionTime,

                DischargeTime:
                    form.DischargeTime || null,

                AdmissionType:
                    form.AdmissionType || null,

                Severity:
                    form.Severity || null,

                Diagnosis:
                    form.Diagnosis.trim() || null,

                Status:
                    form.Status
            };


            // ------------------------------------------
            // UPDATE
            // ------------------------------------------

            if (editingID) {

                await api.put(
                    `/admissions/${editingID}`,
                    payload
                );

            }

            // ------------------------------------------
            // CREATE
            // ------------------------------------------

            else {

                await api.post(
                    "/admissions",
                    payload
                );
            }


            closeForm();

            await loadAdmissions();


        } catch (err) {

            console.error(
                "Unable to save admission:",
                err
            );


            setFormError(
                err.response?.data?.message ||
                "Unable to save admission."
            );

        } finally {

            setSaving(false);
        }
    };


    // ==================================================
    // DISCHARGE PATIENT
    // ==================================================
    //
    // We do NOT automatically set discharge time here.
    //
    // User should use Edit Admission and provide
    // DischargeTime if required.
    //
    // This button changes Status only.
    // ==================================================

    const dischargePatient = async (admission) => {

        const confirmed =
            window.confirm(
                `Mark ${admission.PatientName} as discharged?`
            );


        if (!confirmed) {
            return;
        }


        try {

            const payload = {

                PatientID:
                    admission.PatientID,

                DepartmentID:
                    admission.DepartmentID || null,

                DoctorID:
                    admission.DoctorID || null,

                AdmissionTime:
                    admission.AdmissionTime,

                DischargeTime:
                    admission.DischargeTime || null,

                AdmissionType:
                    admission.AdmissionType || null,

                Severity:
                    admission.Severity || null,

                Diagnosis:
                    admission.Diagnosis || null,

                Status:
                    "Discharged"
            };


            await api.put(
                `/admissions/${admission.AdmissionID}`,
                payload
            );


            await loadAdmissions();


        } catch (err) {

            console.error(
                "Unable to discharge patient:",
                err
            );


            alert(
                err.response?.data?.message ||
                "Unable to discharge patient."
            );
        }
    };


    // ==================================================
    // DELETE ADMISSION
    // ==================================================

    const deleteAdmission = async (id) => {

        const confirmed =
            window.confirm(
                "Are you sure you want to delete this admission?"
            );


        if (!confirmed) {
            return;
        }


        try {

            await api.delete(
                `/admissions/${id}`
            );


            await loadAdmissions();


        } catch (err) {

            console.error(
                "Unable to delete admission:",
                err
            );


            alert(
                err.response?.data?.message ||
                "Unable to delete admission."
            );
        }
    };


    // ==================================================
    // ACTIVE / AVAILABLE DOCTORS
    // ==================================================

    const assignableDoctors =
        doctors.filter(doctor => {

            const status =
                normalize(
                    doctor.Status
                );


            return (
                status === "active" ||
                status === "available"
            );
        });


    // ==================================================
    // DOCTORS FOR SELECTED DEPARTMENT
    // ==================================================

    const formDoctors =
        assignableDoctors.filter(
            doctor => {

                if (!form.DepartmentID) {
                    return true;
                }


                return (
                    String(
                        doctor.DepartmentID
                    ) ===
                    String(
                        form.DepartmentID
                    )
                );
            }
        );


    // ==================================================
    // FILTERED DOCTORS FOR PAGE FILTER
    // ==================================================

    const filterDoctors =
        assignableDoctors.filter(
            doctor => {

                if (!departmentFilter) {
                    return true;
                }


                return (
                    String(
                        doctor.DepartmentID
                    ) ===
                    String(
                        departmentFilter
                    )
                );
            }
        );


    // ==================================================
    // FILTER ADMISSIONS
    // ==================================================

    const filteredAdmissions =
        admissions.filter(admission => {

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
                    admission.PatientName || ""
                )
                    .toLowerCase()
                    .includes(text) ||

                String(
                    admission.DoctorName || ""
                )
                    .toLowerCase()
                    .includes(text) ||

                String(
                    admission.DepartmentName || ""
                )
                    .toLowerCase()
                    .includes(text) ||

                String(
                    admission.Diagnosis || ""
                )
                    .toLowerCase()
                    .includes(text);


            // ------------------------------------------
            // DEPARTMENT
            // ------------------------------------------

            const matchesDepartment =
                !departmentFilter ||

                String(
                    admission.DepartmentID
                ) ===
                String(
                    departmentFilter
                );


            // ------------------------------------------
            // DOCTOR
            // ------------------------------------------

            const matchesDoctor =
                !doctorFilter ||

                String(
                    admission.DoctorID
                ) ===
                String(
                    doctorFilter
                );


            // ------------------------------------------
            // SEVERITY
            // ------------------------------------------

            const matchesSeverity =
                !severityFilter ||

                normalize(
                    admission.Severity
                ) ===
                normalize(
                    severityFilter
                );


            // ------------------------------------------
            // STATUS
            // ------------------------------------------

            const matchesStatus =
                !statusFilter ||

                normalize(
                    admission.Status
                ) ===
                normalize(
                    statusFilter
                );


            // ------------------------------------------
            // ADMISSION TYPE
            // ------------------------------------------

            const matchesType =
                !typeFilter ||

                normalize(
                    admission.AdmissionType
                ) ===
                normalize(
                    typeFilter
                );


            return (
                matchesSearch &&
                matchesDepartment &&
                matchesDoctor &&
                matchesSeverity &&
                matchesStatus &&
                matchesType
            );
        });

    const pageSize = 50;
    const pageCount = Math.max(1, Math.ceil(filteredAdmissions.length / pageSize));
    const visibleAdmissions = filteredAdmissions.slice((page - 1) * pageSize, page * pageSize);


    // ==================================================
    // SUMMARY
    // ==================================================

    const totalAdmissions =
        admissions.length;


    const activeAdmissions =
        admissions.filter(
            admission =>
                ![
                    "discharged",
                    "cancelled"
                ].includes(
                    normalize(
                        admission.Status
                    )
                )
        ).length;


    const criticalPatients =
        admissions.filter(
            admission =>
                normalize(
                    admission.Severity
                ) === "critical"
        ).length;


    const dischargedPatients =
        admissions.filter(
            admission =>
                normalize(
                    admission.Status
                ) === "discharged"
        ).length;


    // ==================================================
    // STAY DAYS
    // ==================================================

    const getStayDays = (admission) => {

        if (!admission.AdmissionTime) {
            return 0;
        }


        const start =
            new Date(
                admission.AdmissionTime
            );


        const end =
            admission.DischargeTime
                ? new Date(
                    admission.DischargeTime
                )
                : new Date();


        const difference =
            end.getTime() -
            start.getTime();


        return Math.max(
            0,

            Math.ceil(
                difference /
                (
                    1000 *
                    60 *
                    60 *
                    24
                )
            )
        );
    };


    // ==================================================
    // SEVERITY CLASS
    // ==================================================

    const getSeverityClass = (severity) => {

        return `severity-${normalize(
            severity
        )}`;
    };


    // ==================================================
    // STATUS CLASS
    // ==================================================

    const getStatusClass = (status) => {

        return `status-${normalize(
            status
        ).replace(/\s+/g, "")}`;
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
                        Admissions
                    </h1>

                    <p>
                        Manage patient admissions,
                        doctors and discharge records
                    </p>

                </div>


                <button
                    type="button"
                    className="primary-button"
                    onClick={openAddForm}
                >
                    + New Admission
                </button>

            </div>


            {/* =========================================
                SUMMARY
            ========================================== */}

            <div className="bed-summary">


                <div className="mini-stat-card">

                    <span>
                        Total Admissions
                    </span>

                    <strong>
                        {totalAdmissions}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        Active Admissions
                    </span>

                    <strong>
                        {activeAdmissions}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        Critical Patients
                    </span>

                    <strong>
                        {criticalPatients}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        Discharged
                    </span>

                    <strong>
                        {dischargedPatients}
                    </strong>

                </div>


            </div>


            {/* =========================================
                FILTERS
            ========================================== */}

            <div className="bed-toolbar">


                {/* SEARCH */}

                <input
                    className="search-input"
                    placeholder=
                        "Search patient, doctor, diagnosis..."
                    value={search}
                    onChange={(e) =>
                        setSearch(
                            e.target.value
                        )
                    }
                />


                {/* DEPARTMENT FILTER */}

                <select
                    className="filter-select"
                    value={departmentFilter}
                    onChange={(e) => {

                        setDepartmentFilter(
                            e.target.value
                        );

                        setDoctorFilter("");
                    }}
                >

                    <option value="">
                        All Departments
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


                {/* DOCTOR FILTER */}

                <select
                    className="filter-select"
                    value={doctorFilter}
                    onChange={(e) =>
                        setDoctorFilter(
                            e.target.value
                        )
                    }
                >

                    <option value="">
                        All Doctors
                    </option>


                    {filterDoctors.map(
                        doctor => (

                            <option
                                key={
                                    doctor.DoctorID
                                }
                                value={
                                    doctor.DoctorID
                                }
                            >

                                Dr.{" "}
                                {doctor.FirstName}{" "}
                                {doctor.LastName}

                            </option>

                        )
                    )}

                </select>


                {/* SEVERITY FILTER */}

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


                {/* STATUS FILTER */}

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

                    <option value="Admitted">
                        Admitted
                    </option>

                    <option value="Discharged">
                        Discharged
                    </option>

                    <option value="Cancelled">
                        Cancelled
                    </option>

                </select>


                {/* TYPE FILTER */}

                <select
                    className="filter-select"
                    value={typeFilter}
                    onChange={(e) =>
                        setTypeFilter(
                            e.target.value
                        )
                    }
                >

                    <option value="">
                        All Types
                    </option>

                    <option value="Emergency">
                        Emergency
                    </option>

                    <option value="OPD">
                        OPD
                    </option>

                    <option value="Referral">
                        Referral
                    </option>

                    <option value="Walk-In">
                        Walk-In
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
                    Loading admissions...
                </div>

            ) : (

                <div className="table-container">

                    <table className="data-table">


                        <thead>

                            <tr>

                                <th>ID</th>

                                <th>Patient</th>

                                <th>Department</th>

                                <th>Doctor</th>

                                <th>Type</th>

                                <th>Severity</th>

                                <th>Diagnosis</th>

                                <th>Admission</th>

                                <th>Discharge</th>

                                <th>Stay</th>

                                <th>Status</th>

                                <th>Actions</th>

                            </tr>

                        </thead>


                        <tbody>


                            {visibleAdmissions.map(
                                admission => (

                                    <tr
                                        key={
                                            admission.AdmissionID
                                        }
                                    >


                                        <td>

                                            #
                                            {
                                                admission.AdmissionID
                                            }

                                        </td>


                                        <td>

                                            <strong>

                                                {
                                                    admission.PatientName
                                                }

                                            </strong>

                                        </td>


                                        <td>

                                            {
                                                admission.DepartmentName ||
                                                "-"
                                            }

                                        </td>


                                        <td>

                                            {
                                                admission.DoctorName
                                                    ? `Dr. ${admission.DoctorName}`
                                                    : "-"
                                            }

                                            {
                                                admission.DoctorStatus &&
                                                (
                                                    <div className="table-secondary">
                                                        {
                                                            admission.DoctorStatus
                                                        }
                                                    </div>
                                                )
                                            }

                                        </td>


                                        <td>

                                            {
                                                admission.AdmissionType ||
                                                "-"
                                            }

                                        </td>


                                        <td>

                                            {
                                                admission.Severity
                                                    ? (
                                                        <span
                                                            className={`status-badge ${
                                                                getSeverityClass(
                                                                    admission.Severity
                                                                )
                                                            }`}
                                                        >

                                                            {
                                                                admission.Severity
                                                            }

                                                        </span>
                                                    )
                                                    : "-"
                                            }

                                        </td>


                                        <td>

                                            {
                                                admission.Diagnosis ||
                                                "-"
                                            }

                                        </td>


                                        <td>

                                            {
                                                admission.AdmissionTime
                                                    ? new Date(
                                                        admission.AdmissionTime
                                                    ).toLocaleString()
                                                    : "-"
                                            }

                                        </td>


                                        <td>

                                            {
                                                admission.DischargeTime
                                                    ? new Date(
                                                        admission.DischargeTime
                                                    ).toLocaleString()
                                                    : "-"
                                            }

                                        </td>


                                        <td>

                                            <span className="stay-badge">

                                                {
                                                    getStayDays(
                                                        admission
                                                    )
                                                }{" "}
                                                day(s)

                                            </span>

                                        </td>


                                        <td>

                                            <span
                                                className={`status-badge ${
                                                    getStatusClass(
                                                        admission.Status
                                                    )
                                                }`}
                                            >

                                                {
                                                    admission.Status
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
                                                            admission
                                                        )
                                                    }
                                                >
                                                    Edit
                                                </button>


                                                {![
                                                    "discharged",
                                                    "cancelled"
                                                ].includes(
                                                    normalize(
                                                        admission.Status
                                                    )
                                                ) && (

                                                    <button
                                                        type="button"
                                                        className="discharge-button"
                                                        onClick={() =>
                                                            dischargePatient(
                                                                admission
                                                            )
                                                        }
                                                    >
                                                        Discharge
                                                    </button>

                                                )}


                                                <button
                                                    type="button"
                                                    className="delete-button"
                                                    onClick={() =>
                                                        deleteAdmission(
                                                            admission.AdmissionID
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


                            {filteredAdmissions.length === 0 && (

                                <tr>

                                    <td
                                        colSpan="12"
                                        className="empty-table"
                                    >
                                        No admissions found.
                                    </td>

                                </tr>

                            )}


                        </tbody>


                    </table>

                </div>

            )}

            <Pagination page={page} pageCount={pageCount} onChange={setPage} />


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
                                        ? "Edit Admission"
                                        : "New Admission"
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

                                <div className=
                                    "error-message form-error"
                                >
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
                                            patient => (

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


                                        {formDoctors.map(
                                            doctor => (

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
                                        form.DepartmentID &&
                                        formDoctors.length === 0 &&
                                        (
                                            <small className="form-help">
                                                No Active or Available doctors
                                                in this department.
                                            </small>
                                        )
                                    }

                                </div>


                                {/* ADMISSION TIME */}

                                <div className="form-group">

                                    <label>
                                        Admission Time
                                    </label>

                                    <input
                                        type="datetime-local"
                                        name="AdmissionTime"
                                        value={
                                            form.AdmissionTime
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        required
                                    />

                                </div>


                                {/* DISCHARGE TIME */}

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


                                {/* ADMISSION TYPE */}

                                <div className="form-group">

                                    <label>
                                        Admission Type
                                    </label>

                                    <select
                                        name="AdmissionType"
                                        value={
                                            form.AdmissionType
                                        }
                                        onChange={
                                            handleChange
                                        }
                                    >

                                        <option value="">
                                            Select Type
                                        </option>

                                        <option value="Emergency">
                                            Emergency
                                        </option>

                                        <option value="OPD">
                                            OPD
                                        </option>

                                        <option value="Referral">
                                            Referral
                                        </option>

                                        <option value="Walk-In">
                                            Walk-In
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

                                        <option value="Admitted">
                                            Admitted
                                        </option>

                                        <option value="Discharged">
                                            Discharged
                                        </option>

                                        <option value="Cancelled">
                                            Cancelled
                                        </option>

                                    </select>

                                </div>


                                {/* DIAGNOSIS */}

                                <div className=
                                    "form-group form-full"
                                >

                                    <label>
                                        Diagnosis
                                    </label>

                                    <textarea
                                        name="Diagnosis"
                                        value={
                                            form.Diagnosis
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        rows="4"
                                        maxLength="500"
                                        placeholder=
                                            "Enter diagnosis..."
                                    />

                                </div>


                            </div>


                            {/* BUTTONS */}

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
                                                ? "Update Admission"
                                                : "Create Admission"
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

export default Admissions;