import { useEffect, useState } from "react";
import api from "../services/api";


const emptyForm = {
    PatientID: "",
    DoctorID: "",
    TestName: "",
    TestDate: "",
    Result: "",
    Status: "Pending",
    Notes: ""
};


function LabTests() {

    const [tests, setTests] = useState([]);
    const [patients, setPatients] = useState([]);
    const [doctors, setDoctors] = useState([]);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("");

    const [loading, setLoading] = useState(true);

    const [showForm, setShowForm] = useState(false);
    const [editingID, setEditingID] = useState(null);

    const [form, setForm] = useState(emptyForm);
    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);


    const normalize = value =>
        String(value || "")
            .trim()
            .toLowerCase();


    const toDateTimeLocal = value => {

        if (!value) return "";

        const date = new Date(value);

        const offset =
            date.getTimezoneOffset() *
            60000;

        return new Date(
            date.getTime() - offset
        )
            .toISOString()
            .slice(0, 16);
    };


    const loadData = async () => {

        try {

            setLoading(true);


            const [
                testsResponse,
                patientsResponse,
                doctorsResponse
            ] = await Promise.all([
                api.get("/lab-tests"),
                api.get("/patients"),
                api.get("/doctors")
            ]);


            setTests(
                testsResponse.data.labTests ||
                []
            );

            setPatients(
                patientsResponse.data.patients ||
                []
            );

            setDoctors(
                doctorsResponse.data.doctors ||
                []
            );

        } finally {

            setLoading(false);
        }
    };


    useEffect(() => {
        loadData();
    }, []);


    const availableDoctors =
        doctors.filter(doctor =>
            normalize(
                doctor.Status
            ) !== "inactive"
        );


    const handleChange = event => {

        const {
            name,
            value
        } = event.target;

        setForm(prev => ({
            ...prev,
            [name]: value
        }));
    };


    const openAddForm = () => {

        setEditingID(null);

        setForm({
            ...emptyForm,
            TestDate:
                toDateTimeLocal(
                    new Date()
                )
        });

        setShowForm(true);
    };


    const openEditForm = test => {

        setEditingID(
            test.LabTestID
        );

        setForm({

            PatientID:
                test.PatientID ?? "",

            DoctorID:
                test.DoctorID ?? "",

            TestName:
                test.TestName || "",

            TestDate:
                toDateTimeLocal(
                    test.TestDate
                ),

            Result:
                test.Result || "",

            Status:
                test.Status || "Pending",

            Notes:
                test.Notes || ""
        });

        setShowForm(true);
    };


    const handleSubmit = async event => {

        event.preventDefault();

        try {

            setSaving(true);
            setFormError("");


            const payload = {

                ...form,

                PatientID:
                    Number(
                        form.PatientID
                    ),

                DoctorID:
                    form.DoctorID
                        ? Number(
                            form.DoctorID
                        )
                        : null
            };


            if (editingID) {

                await api.put(
                    `/lab-tests/${editingID}`,
                    payload
                );

            } else {

                await api.post(
                    "/lab-tests",
                    payload
                );
            }


            setShowForm(false);

            await loadData();

        } catch (err) {

            setFormError(
                err.response?.data?.message ||
                "Unable to save lab test."
            );

        } finally {

            setSaving(false);
        }
    };


    const deleteTest =
        async id => {

            if (
                !window.confirm(
                    "Delete this lab test?"
                )
            ) return;


            await api.delete(
                `/lab-tests/${id}`
            );

            await loadData();
        };


    const filteredTests =
        tests.filter(test => {

            const text =
                normalize(search);


            return (

                (
                    !text ||

                    normalize(
                        test.PatientName
                    ).includes(text) ||

                    normalize(
                        test.TestName
                    ).includes(text) ||

                    normalize(
                        test.DoctorName
                    ).includes(text)
                )

                &&

                (
                    !statusFilter ||

                    normalize(
                        test.Status
                    ) ===
                    normalize(
                        statusFilter
                    )
                )
            );
        });


    const pending =
        tests.filter(
            test =>
                normalize(
                    test.Status
                ) === "pending"
        ).length;


    const inProgress =
        tests.filter(
            test =>
                normalize(
                    test.Status
                ) === "in progress"
        ).length;


    const completed =
        tests.filter(
            test =>
                normalize(
                    test.Status
                ) === "completed"
        ).length;


    return (

        <div>

            <div className="page-header">

                <div>
                    <h1>Lab Tests</h1>

                    <p>
                        Manage laboratory tests
                        and patient results
                    </p>
                </div>


                <button
                    className="primary-button"
                    onClick={openAddForm}
                >
                    + New Lab Test
                </button>

            </div>


            <div className="bed-summary">

                <div className="mini-stat-card">
                    <span>Total Tests</span>
                    <strong>{tests.length}</strong>
                </div>

                <div className="mini-stat-card">
                    <span>Pending</span>
                    <strong>{pending}</strong>
                </div>

                <div className="mini-stat-card">
                    <span>In Progress</span>
                    <strong>{inProgress}</strong>
                </div>

                <div className="mini-stat-card">
                    <span>Completed</span>
                    <strong>{completed}</strong>
                </div>

            </div>


            <div className="bed-toolbar">

                <input
                    className="search-input"
                    placeholder=
                        "Search patient, test, doctor..."
                    value={search}
                    onChange={e =>
                        setSearch(
                            e.target.value
                        )
                    }
                />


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

                    <option value="Pending">
                        Pending
                    </option>

                    <option value="In Progress">
                        In Progress
                    </option>

                    <option value="Completed">
                        Completed
                    </option>

                    <option value="Cancelled">
                        Cancelled
                    </option>
                </select>

            </div>


            {loading ? (

                <div className="message">
                    Loading lab tests...
                </div>

            ) : (

                <div className="table-container">

                    <table className="data-table">

                        <thead>
                            <tr>
                                <th>ID</th>
                                <th>Patient</th>
                                <th>Test</th>
                                <th>Doctor</th>
                                <th>Date</th>
                                <th>Result</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>
                        </thead>


                        <tbody>

                            {filteredTests.map(
                                test => (

                                    <tr
                                        key={
                                            test.LabTestID
                                        }
                                    >

                                        <td>
                                            #{test.LabTestID}
                                        </td>

                                        <td>
                                            <strong>
                                                {test.PatientName}
                                            </strong>
                                        </td>

                                        <td>
                                            {test.TestName}
                                        </td>

                                        <td>
                                            {test.DoctorName
                                                ? `Dr. ${test.DoctorName}`
                                                : "-"}
                                        </td>

                                        <td>
                                            {new Date(
                                                test.TestDate
                                            ).toLocaleString()}
                                        </td>

                                        <td>
                                            {test.Result || "-"}
                                        </td>

                                        <td>
                                            <span
                                                className={`status-badge status-${normalize(
                                                    test.Status
                                                ).replace(
                                                    /\s+/g,
                                                    "-"
                                                )}`}
                                            >
                                                {test.Status}
                                            </span>
                                        </td>

                                        <td>

                                            <div className="action-buttons">

                                                <button
                                                    className="edit-button"
                                                    onClick={() =>
                                                        openEditForm(
                                                            test
                                                        )
                                                    }
                                                >
                                                    Edit
                                                </button>

                                                <button
                                                    className="delete-button"
                                                    onClick={() =>
                                                        deleteTest(
                                                            test.LabTestID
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

                        </tbody>

                    </table>

                </div>

            )}


            {showForm && (

                <div className="modal-overlay">

                    <div className="modal">

                        <div className="modal-header">

                            <h2>
                                {editingID
                                    ? "Edit Lab Test"
                                    : "New Lab Test"}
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
                            className="patient-form"
                            onSubmit={handleSubmit}
                        >

                            {formError && (
                                <div className="error-message">
                                    {formError}
                                </div>
                            )}


                            <div className="form-grid">

                                <div className="form-group">

                                    <label>Patient</label>

                                    <select
                                        name="PatientID"
                                        value={form.PatientID}
                                        onChange={handleChange}
                                        required
                                    >
                                        <option value="">
                                            Select Patient
                                        </option>

                                        {patients.map(patient => (
                                            <option
                                                key={patient.PatientID}
                                                value={patient.PatientID}
                                            >
                                                {patient.FirstName}{" "}
                                                {patient.LastName}
                                            </option>
                                        ))}
                                    </select>

                                </div>


                                <div className="form-group">

                                    <label>Doctor</label>

                                    <select
                                        name="DoctorID"
                                        value={form.DoctorID}
                                        onChange={handleChange}
                                    >
                                        <option value="">
                                            Select Doctor
                                        </option>

                                        {availableDoctors.map(
                                            doctor => (
                                                <option
                                                    key={doctor.DoctorID}
                                                    value={doctor.DoctorID}
                                                >
                                                    Dr.{" "}
                                                    {doctor.FirstName}{" "}
                                                    {doctor.LastName}
                                                    {" — "}
                                                    {doctor.Status}
                                                </option>
                                            )
                                        )}
                                    </select>

                                </div>


                                <div className="form-group">

                                    <label>Test Name</label>

                                    <input
                                        name="TestName"
                                        value={form.TestName}
                                        onChange={handleChange}
                                        placeholder=
                                            "e.g. Complete Blood Count"
                                        required
                                    />

                                </div>


                                <div className="form-group">

                                    <label>Test Date</label>

                                    <input
                                        type="datetime-local"
                                        name="TestDate"
                                        value={form.TestDate}
                                        onChange={handleChange}
                                        required
                                    />

                                </div>


                                <div className="form-group">

                                    <label>Status</label>

                                    <select
                                        name="Status"
                                        value={form.Status}
                                        onChange={handleChange}
                                    >
                                        <option value="Pending">
                                            Pending
                                        </option>

                                        <option value="In Progress">
                                            In Progress
                                        </option>

                                        <option value="Completed">
                                            Completed
                                        </option>

                                        <option value="Cancelled">
                                            Cancelled
                                        </option>
                                    </select>

                                </div>


                                <div className="form-group form-full">

                                    <label>Result</label>

                                    <textarea
                                        name="Result"
                                        value={form.Result}
                                        onChange={handleChange}
                                        rows="4"
                                    />

                                </div>


                                <div className="form-group form-full">

                                    <label>Notes</label>

                                    <textarea
                                        name="Notes"
                                        value={form.Notes}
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
                                    disabled={saving}
                                >
                                    {saving
                                        ? "Saving..."
                                        : "Save Test"}
                                </button>

                            </div>

                        </form>

                    </div>

                </div>

            )}

        </div>
    );
}


export default LabTests;