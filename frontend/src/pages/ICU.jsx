import { useEffect, useState } from "react";
import api from "../services/api";

const emptyForm = {
    PatientID: "",
    BedID: "",
    AdmissionTime: "",
    DischargeTime: "",
    Severity: "",
    Status: "Admitted"
};

function ICU() {

    const [records, setRecords] = useState([]);
    const [patients, setPatients] = useState([]);
    const [beds, setBeds] = useState([]);

    const [search, setSearch] = useState("");
    const [severityFilter, setSeverityFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [showForm, setShowForm] = useState(false);
    const [editingID, setEditingID] = useState(null);

    const [form, setForm] = useState(emptyForm);

    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState("");


    // ==================================================
    // HELPERS
    // ==================================================

    const normalize = value =>
        String(value || "")
            .trim()
            .toLowerCase();


    const toDateTimeLocal = value => {

        if (!value) return "";

        const date =
            new Date(value);

        if (
            isNaN(
                date.getTime()
            )
        ) {
            return "";
        }

        const offset =
            date.getTimezoneOffset() *
            60000;

        return new Date(
            date.getTime() - offset
        )
            .toISOString()
            .slice(0, 16);
    };


    // ==================================================
    // LOAD
    // ==================================================

    const loadRecords = async () => {

        try {

            setLoading(true);
            setError("");

            const response =
                await api.get(
                    "/icu-records"
                );

            setRecords(
                response.data.icuRecords ||
                []
            );

        } catch (err) {

            console.error(err);

            setError(
                err.response?.data?.message ||
                "Unable to load ICU records."
            );

        } finally {

            setLoading(false);
        }
    };


    const loadPatients = async () => {

        try {

            const response =
                await api.get(
                    "/patients"
                );

            setPatients(
                response.data.patients ||
                []
            );

        } catch (err) {
            console.error(err);
        }
    };


    const loadBeds = async () => {

        try {

            const response =
                await api.get(
                    "/beds"
                );

            setBeds(
                response.data.beds ||
                []
            );

        } catch (err) {
            console.error(err);
        }
    };


    useEffect(() => {

        loadRecords();
        loadPatients();
        loadBeds();

    }, []);


    // ==================================================
    // ICU BEDS
    // ==================================================

    const icuBeds =
        beds.filter(
            bed =>
                normalize(
                    bed.BedType
                ) === "icu"
        );


    const availableICUBeds =
        icuBeds.filter(
            bed =>
                normalize(
                    bed.Status
                ) === "available"
        );


    // ==================================================
    // FORM
    // ==================================================

    const handleChange = event => {

        const { name, value } =
            event.target;

        setForm(prev => ({
            ...prev,
            [name]: value
        }));
    };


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


    const openEditForm = record => {

        setEditingID(
            record.ICURecordID
        );

        setForm({

            PatientID:
                record.PatientID ?? "",

            BedID:
                record.BedID ?? "",

            AdmissionTime:
                toDateTimeLocal(
                    record.AdmissionTime
                ),

            DischargeTime:
                toDateTimeLocal(
                    record.DischargeTime
                ),

            Severity:
                record.Severity || "",

            Status:
                record.Status || "Admitted"
        });

        setFormError("");
        setShowForm(true);
    };


    const closeForm = () => {

        if (saving) return;

        setShowForm(false);
        setEditingID(null);
        setForm(emptyForm);
        setFormError("");
    };


    // ==================================================
    // BEDS AVAILABLE TO FORM
    // ==================================================

    const formBeds =
        editingID
            ? icuBeds.filter(
                bed =>
                    normalize(
                        bed.Status
                    ) === "available" ||
                    String(
                        bed.BedID
                    ) ===
                    String(
                        form.BedID
                    )
            )
            : availableICUBeds;


    // ==================================================
    // SAVE
    // ==================================================

    const handleSubmit = async event => {

        event.preventDefault();

        try {

            setSaving(true);
            setFormError("");


            if (!form.PatientID) {

                setFormError(
                    "Please select a patient."
                );

                return;
            }


            if (!form.BedID) {

                setFormError(
                    "Please select an ICU bed."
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
                new Date(
                    form.DischargeTime
                ) <
                new Date(
                    form.AdmissionTime
                )
            ) {

                setFormError(
                    "Discharge time cannot be before admission."
                );

                return;
            }


            const payload = {

                PatientID:
                    Number(
                        form.PatientID
                    ),

                BedID:
                    Number(
                        form.BedID
                    ),

                AdmissionTime:
                    form.AdmissionTime,

                DischargeTime:
                    form.DischargeTime ||
                    null,

                Severity:
                    form.Severity ||
                    null,

                Status:
                    form.Status
            };


            if (editingID) {

                await api.put(
                    `/icu-records/${editingID}`,
                    payload
                );

            } else {

                await api.post(
                    "/icu-records",
                    payload
                );
            }


            setShowForm(false);
            setEditingID(null);
            setForm(emptyForm);

            await Promise.all([
                loadRecords(),
                loadBeds()
            ]);

        } catch (err) {

            console.error(err);

            setFormError(
                err.response?.data?.message ||
                "Unable to save ICU record."
            );

        } finally {

            setSaving(false);
        }
    };


    // ==================================================
    // DELETE
    // ==================================================

    const deleteRecord =
        async record => {

            if (
                ![
                    "discharged",
                    "cancelled"
                ].includes(
                    normalize(
                        record.Status
                    )
                )
            ) {

                alert(
                    "Discharge or cancel the ICU record before deleting it."
                );

                return;
            }


            const confirmed =
                window.confirm(
                    "Delete this ICU record?"
                );

            if (!confirmed) return;


            try {

                await api.delete(
                    `/icu-records/${record.ICURecordID}`
                );

                await Promise.all([
                    loadRecords(),
                    loadBeds()
                ]);

            } catch (err) {

                alert(
                    err.response?.data?.message ||
                    "Unable to delete ICU record."
                );
            }
        };


    // ==================================================
    // FILTER
    // ==================================================

    const filteredRecords =
        records.filter(record => {

            const text =
                search
                    .trim()
                    .toLowerCase();


            const matchesSearch =
                !text ||

                String(
                    record.PatientName ||
                    ""
                )
                    .toLowerCase()
                    .includes(text) ||

                String(
                    record.BedNumber ||
                    ""
                )
                    .toLowerCase()
                    .includes(text);


            const matchesSeverity =
                !severityFilter ||
                normalize(
                    record.Severity
                ) ===
                normalize(
                    severityFilter
                );


            const matchesStatus =
                !statusFilter ||
                normalize(
                    record.Status
                ) ===
                normalize(
                    statusFilter
                );


            return (
                matchesSearch &&
                matchesSeverity &&
                matchesStatus
            );
        });


    // ==================================================
    // SUMMARY
    // ==================================================

    const activeICU =
        records.filter(
            record =>
                ![
                    "discharged",
                    "cancelled"
                ].includes(
                    normalize(
                        record.Status
                    )
                )
        ).length;


    const criticalPatients =
        records.filter(
            record =>
                normalize(
                    record.Severity
                ) ===
                "critical" &&
                ![
                    "discharged",
                    "cancelled"
                ].includes(
                    normalize(
                        record.Status
                    )
                )
        ).length;


    const occupancy =
        icuBeds.length === 0
            ? 0
            : (
                (
                    icuBeds.filter(
                        bed =>
                            normalize(
                                bed.Status
                            ) ===
                            "occupied"
                    ).length /
                    icuBeds.length
                ) *
                100
            ).toFixed(1);


    // ==================================================
    // STAY
    // ==================================================

    const getStayDays = record => {

        if (!record.AdmissionTime) {
            return 0;
        }

        const start =
            new Date(
                record.AdmissionTime
            );

        const end =
            record.DischargeTime
                ? new Date(
                    record.DischargeTime
                )
                : new Date();

        return Math.max(
            0,

            Math.ceil(
                (
                    end.getTime() -
                    start.getTime()
                ) /
                86400000
            )
        );
    };


    // ==================================================
    // JSX
    // ==================================================

    return (

        <div>


            {/* HEADER */}

            <div className="page-header">

                <div>

                    <h1>
                        ICU Management
                    </h1>

                    <p>
                        Monitor ICU patients and
                        intensive-care bed utilization
                    </p>

                </div>


                <button
                    className="primary-button"
                    onClick={openAddForm}
                >
                    + ICU Admission
                </button>

            </div>


            {/* SUMMARY */}

            <div className="bed-summary">

                <div className="mini-stat-card">
                    <span>
                        ICU Beds
                    </span>
                    <strong>
                        {icuBeds.length}
                    </strong>
                </div>


                <div className="mini-stat-card">
                    <span>
                        Available ICU Beds
                    </span>
                    <strong>
                        {
                            availableICUBeds.length
                        }
                    </strong>
                </div>


                <div className="mini-stat-card">
                    <span>
                        ICU Patients
                    </span>
                    <strong>
                        {activeICU}
                    </strong>
                </div>


                <div className="mini-stat-card">
                    <span>
                        Critical
                    </span>
                    <strong>
                        {criticalPatients}
                    </strong>
                </div>


                <div className="mini-stat-card">
                    <span>
                        ICU Occupancy
                    </span>
                    <strong>
                        {occupancy}%
                    </strong>
                </div>

            </div>


            {/* FILTER */}

            <div className="bed-toolbar">

                <input
                    className="search-input"
                    placeholder=
                        "Search patient or ICU bed..."
                    value={search}
                    onChange={e =>
                        setSearch(
                            e.target.value
                        )
                    }
                />


                <select
                    className="filter-select"
                    value={severityFilter}
                    onChange={e =>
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


                <select
                    className="filter-select"
                    value={statusFilter}
                    onChange={e =>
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

            </div>


            {error && (
                <div className="error-message">
                    {error}
                </div>
            )}


            {/* TABLE */}

            {loading ? (

                <div className="message">
                    Loading ICU records...
                </div>

            ) : (

                <div className="table-container">

                    <table className="data-table">

                        <thead>

                            <tr>
                                <th>ID</th>
                                <th>Patient</th>
                                <th>ICU Bed</th>
                                <th>Severity</th>
                                <th>Admission</th>
                                <th>Discharge</th>
                                <th>Stay</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>

                        </thead>


                        <tbody>

                            {filteredRecords.map(
                                record => (

                                    <tr
                                        key={
                                            record.ICURecordID
                                        }
                                    >

                                        <td>
                                            #
                                            {
                                                record.ICURecordID
                                            }
                                        </td>


                                        <td>
                                            <strong>
                                                {
                                                    record.PatientName
                                                }
                                            </strong>
                                        </td>


                                        <td>
                                            {
                                                record.BedNumber
                                            }
                                        </td>


                                        <td>

                                            <span
                                                className={`status-badge severity-${normalize(
                                                    record.Severity
                                                )}`}
                                            >
                                                {
                                                    record.Severity ||
                                                    "-"
                                                }
                                            </span>

                                        </td>


                                        <td>

                                            {
                                                new Date(
                                                    record.AdmissionTime
                                                ).toLocaleString()
                                            }

                                        </td>


                                        <td>

                                            {
                                                record.DischargeTime
                                                    ? new Date(
                                                        record.DischargeTime
                                                    ).toLocaleString()
                                                    : "-"
                                            }

                                        </td>


                                        <td>

                                            <span className="stay-badge">
                                                {
                                                    getStayDays(
                                                        record
                                                    )
                                                }{" "}
                                                day(s)
                                            </span>

                                        </td>


                                        <td>

                                            <span
                                                className={`status-badge status-${normalize(
                                                    record.Status
                                                )}`}
                                            >
                                                {
                                                    record.Status
                                                }
                                            </span>

                                        </td>


                                        <td>

                                            <div className="action-buttons">

                                                <button
                                                    className="edit-button"
                                                    onClick={() =>
                                                        openEditForm(
                                                            record
                                                        )
                                                    }
                                                >
                                                    Edit
                                                </button>


                                                <button
                                                    className="delete-button"
                                                    onClick={() =>
                                                        deleteRecord(
                                                            record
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


                            {filteredRecords.length === 0 && (

                                <tr>

                                    <td
                                        colSpan="9"
                                        className="empty-table"
                                    >
                                        No ICU records found.
                                    </td>

                                </tr>

                            )}

                        </tbody>

                    </table>

                </div>

            )}


            {/* MODAL */}

            {showForm && (

                <div className="modal-overlay">

                    <div className="modal">

                        <div className="modal-header">

                            <h2>
                                {
                                    editingID
                                        ? "Edit ICU Record"
                                        : "ICU Admission"
                                }
                            </h2>

                            <button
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
                                                </option>

                                            )
                                        )}

                                    </select>

                                </div>


                                <div className="form-group">

                                    <label>
                                        ICU Bed
                                    </label>

                                    <select
                                        name="BedID"
                                        value={
                                            form.BedID
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        required
                                    >

                                        <option value="">
                                            Select ICU Bed
                                        </option>


                                        {formBeds.map(
                                            bed => (

                                                <option
                                                    key={
                                                        bed.BedID
                                                    }
                                                    value={
                                                        bed.BedID
                                                    }
                                                >
                                                    {
                                                        bed.BedNumber
                                                    }
                                                    {" — "}
                                                    {
                                                        bed.Status
                                                    }
                                                </option>

                                            )
                                        )}

                                    </select>

                                </div>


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


                            </div>


                            <div className="form-actions">

                                <button
                                    type="button"
                                    className="secondary-button"
                                    onClick={closeForm}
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
                                                ? "Update ICU Record"
                                                : "Admit to ICU"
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

export default ICU;