import { useEffect, useState } from "react";
import api from "../services/api";
import Pagination from "../components/Pagination";

const emptyForm = {
    FirstName: "",
    LastName: "",
    DateOfBirth: "",
    Gender: "",
    BloodGroup: "",
    Phone: "",
    Email: "",
    Address: ""
};

function Patients() {

    const [patients, setPatients] = useState([]);
    const [activeTab, setActiveTab] = useState("records");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [showForm, setShowForm] = useState(false);
    const [editingID, setEditingID] = useState(null);

    const [form, setForm] = useState(emptyForm);


    // =============================================
    // LOAD PATIENTS
    // =============================================

    const loadPatients = async () => {

        try {

            setLoading(true);
            setError("");

            const response =
                await api.get("/patients");

            setPatients(
                response.data.patients || []
            );

        } catch (err) {

            console.error(err);

            setError(
                "Unable to load patients."
            );

        } finally {

            setLoading(false);

        }
    };


    useEffect(() => {
        loadPatients();
    }, []);


    // =============================================
    // INPUT CHANGE
    // =============================================

    const handleChange = (event) => {

        const { name, value } =
            event.target;

        setForm(prev => ({
            ...prev,
            [name]: value
        }));
    };


    // =============================================
    // OPEN ADD FORM
    // =============================================

    const openAddForm = () => {

        setEditingID(null);

        setForm(emptyForm);

        setShowForm(true);
    };


    // =============================================
    // OPEN EDIT FORM
    // =============================================

    const openEditForm = (patient) => {

        setEditingID(patient.PatientID);

        setForm({

            FirstName:
                patient.FirstName || "",

            LastName:
                patient.LastName || "",

            DateOfBirth:
                patient.DateOfBirth
                    ? patient.DateOfBirth.substring(0, 10)
                    : "",

            Gender:
                patient.Gender || "",

            BloodGroup:
                patient.BloodGroup || "",

            Phone:
                patient.Phone || "",

            Email:
                patient.Email || "",

            Address:
                patient.Address || ""
        });

        setShowForm(true);
    };


    // =============================================
    // SAVE PATIENT
    // =============================================

    const handleSubmit = async (event) => {

        event.preventDefault();

        try {

            if (editingID) {

                await api.put(
                    `/patients/${editingID}`,
                    form
                );

            } else {

                await api.post(
                    "/patients",
                    form
                );
            }


            setShowForm(false);
            setEditingID(null);
            setForm(emptyForm);

            await loadPatients();

        } catch (err) {

            console.error(err);

            alert(
                err.response?.data?.message ||
                "Unable to save patient."
            );
        }
    };


    // =============================================
    // DELETE PATIENT
    // =============================================

    const deletePatient = async (id) => {

        const confirmed =
            window.confirm(
                "Are you sure you want to delete this patient?"
            );

        if (!confirmed) {
            return;
        }


        try {

            await api.delete(
                `/patients/${id}`
            );

            await loadPatients();

        } catch (err) {

            console.error(err);

            alert(
                err.response?.data?.message ||
                "Unable to delete patient."
            );
        }
    };


    // =============================================
    // SEARCH
    // =============================================

    const filteredPatients =
        patients.filter(patient => {

            const text = search.toLowerCase();

            return (
                patient.FirstName
                    ?.toLowerCase()
                    .includes(text) ||

                patient.LastName
                    ?.toLowerCase()
                    .includes(text) ||

                patient.Phone
                    ?.toLowerCase()
                    .includes(text) ||

                patient.Email
                    ?.toLowerCase()
                    .includes(text) ||

                patient.BloodGroup
                    ?.toLowerCase()
                    .includes(text)
            );
        });

    const pageSize = 50;
    const pageCount = Math.max(1, Math.ceil(filteredPatients.length / pageSize));
    const visiblePatients = filteredPatients.slice((page - 1) * pageSize, page * pageSize);


    return (
        <div>

            {/* HEADER */}

            <div className="page-header">

                <div>
                    <h1>Patients</h1>

                    <p>
                        Manage hospital patient records
                    </p>
                </div>

                <button
                    className="primary-button"
                    onClick={openAddForm}
                >
                    + Add Patient
                </button>

            </div>

            <div className="page-tabs" role="tablist" aria-label="Patient views">
                <button type="button" className={activeTab === "records" ? "active" : ""} onClick={() => setActiveTab("records")} role="tab" aria-selected={activeTab === "records"}>
                    Patient records
                </button>
                <button type="button" className={activeTab === "contact" ? "active" : ""} onClick={() => setActiveTab("contact")} role="tab" aria-selected={activeTab === "contact"}>
                    Contact details
                </button>
            </div>


            {/* SEARCH */}

            <div className="toolbar">

                <input
                    className="search-input"
                    type="text"
                    placeholder="Search patient..."
                    value={search}
                    onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                    }}
                />

                <div className="record-count">
                    {filteredPatients.length} patients
                </div>

            </div>


            {/* ERROR */}

            {error && (
                <div className="error-message">
                    {error}
                </div>
            )}


            {/* TABLE */}

            {loading ? (

                <div className="message">
                    Loading patients...
                </div>

            ) : (

                <div className="table-container">

                    <table className="data-table">

                        <thead>
                            <tr>
                                <th>ID</th>
                                <th>Patient</th>
                                {activeTab === "records" && <th>Gender</th>}
                                {activeTab === "records" && <th>Blood Group</th>}
                                {activeTab === "contact" && <th>Phone</th>}
                                {activeTab === "contact" && <th>Email</th>}
                                {activeTab === "contact" && <th>Location</th>}
                                <th>Actions</th>
                            </tr>
                        </thead>


                        <tbody>

                            {visiblePatients.map(
                                patient => (

                                <tr key={patient.PatientID}>

                                    <td>
                                        #{patient.PatientID}
                                    </td>

                                    <td>
                                        <strong>
                                            {patient.FirstName}{" "}
                                            {patient.LastName}
                                        </strong>
                                    </td>

                                    {activeTab === "records" && <td>{patient.Gender || "-"}</td>}
                                    {activeTab === "records" && <td>{patient.BloodGroup || "-"}</td>}
                                    {activeTab === "contact" && <td>{patient.Phone || "-"}</td>}
                                    {activeTab === "contact" && <td>{patient.Email || "-"}</td>}
                                    {activeTab === "contact" && <td>{patient.Address || "-"}</td>}

                                    <td>

                                        <div className="action-buttons">

                                            <button
                                                className="edit-button"
                                                onClick={() =>
                                                    openEditForm(patient)
                                                }
                                            >
                                                Edit
                                            </button>

                                            <button
                                                className="delete-button"
                                                onClick={() =>
                                                    deletePatient(
                                                        patient.PatientID
                                                    )
                                                }
                                            >
                                                Delete
                                            </button>

                                        </div>

                                    </td>

                                </tr>

                            ))}


                            {filteredPatients.length === 0 && (

                                <tr>
                                    <td
                                        colSpan="8"
                                        className="empty-table"
                                    >
                                        No patients found.
                                    </td>
                                </tr>

                            )}

                        </tbody>

                    </table>

                </div>

            )}

            <Pagination page={page} pageCount={pageCount} onChange={setPage} />


            {/* ADD / EDIT MODAL */}

            {showForm && (

                <div className="modal-overlay">

                    <div className="modal">

                        <div className="modal-header">

                            <h2>
                                {editingID
                                    ? "Edit Patient"
                                    : "Add Patient"}
                            </h2>

                            <button
                                className="close-button"
                                onClick={() =>
                                    setShowForm(false)
                                }
                            >
                                ×
                            </button>

                        </div>


                        <form
                            onSubmit={handleSubmit}
                            className="patient-form"
                        >

                            <div className="form-grid">

                                <div className="form-group">

                                    <label>
                                        First Name
                                    </label>

                                    <input
                                        name="FirstName"
                                        value={form.FirstName}
                                        onChange={handleChange}
                                        required
                                    />

                                </div>


                                <div className="form-group">

                                    <label>
                                        Last Name
                                    </label>

                                    <input
                                        name="LastName"
                                        value={form.LastName}
                                        onChange={handleChange}
                                        required
                                    />

                                </div>


                                <div className="form-group">

                                    <label>
                                        Date of Birth
                                    </label>

                                    <input
                                        type="date"
                                        name="DateOfBirth"
                                        value={form.DateOfBirth}
                                        onChange={handleChange}
                                    />

                                </div>


                                <div className="form-group">

                                    <label>
                                        Gender
                                    </label>

                                    <select
                                        name="Gender"
                                        value={form.Gender}
                                        onChange={handleChange}
                                    >

                                        <option value="">
                                            Select
                                        </option>

                                        <option value="Male">
                                            Male
                                        </option>

                                        <option value="Female">
                                            Female
                                        </option>

                                        <option value="Other">
                                            Other
                                        </option>

                                    </select>

                                </div>


                                <div className="form-group">

                                    <label>
                                        Blood Group
                                    </label>

                                    <select
                                        name="BloodGroup"
                                        value={form.BloodGroup}
                                        onChange={handleChange}
                                    >

                                        <option value="">
                                            Select
                                        </option>

                                        <option value="A+">A+</option>
                                        <option value="A-">A-</option>
                                        <option value="B+">B+</option>
                                        <option value="B-">B-</option>
                                        <option value="AB+">AB+</option>
                                        <option value="AB-">AB-</option>
                                        <option value="O+">O+</option>
                                        <option value="O-">O-</option>

                                    </select>

                                </div>


                                <div className="form-group">

                                    <label>
                                        Phone
                                    </label>

                                    <input
                                        name="Phone"
                                        value={form.Phone}
                                        onChange={handleChange}
                                    />

                                </div>


                                <div className="form-group form-full">

                                    <label>
                                        Email
                                    </label>

                                    <input
                                        type="email"
                                        name="Email"
                                        value={form.Email}
                                        onChange={handleChange}
                                    />

                                </div>


                                <div className="form-group form-full">

                                    <label>
                                        Address
                                    </label>

                                    <textarea
                                        name="Address"
                                        value={form.Address}
                                        onChange={handleChange}
                                        rows="3"
                                    />

                                </div>

                            </div>


                            <div className="form-actions">

                                <button
                                    type="button"
                                    className="secondary-button"
                                    onClick={() =>
                                        setShowForm(false)
                                    }
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="primary-button"
                                >
                                    {editingID
                                        ? "Update Patient"
                                        : "Add Patient"}
                                </button>

                            </div>

                        </form>

                    </div>

                </div>

            )}

        </div>
    );
}

export default Patients;