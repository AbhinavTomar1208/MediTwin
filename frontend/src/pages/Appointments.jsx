import { useEffect, useState } from "react";
import api from "../services/api";

const emptyForm = {
    PatientID: "",
    DoctorID: "",
    DepartmentID: "",
    AppointmentTime: "",
    Status: "Scheduled",
    Reason: ""
};

function Appointments() {
    const [appointments, setAppointments] = useState([]);
    const [patients, setPatients] = useState([]);
    const [doctors, setDoctors] = useState([]);
    const [departments, setDepartments] = useState([]);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [doctorFilter, setDoctorFilter] = useState("");
    const [departmentFilter, setDepartmentFilter] = useState("");

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [showForm, setShowForm] = useState(false);
    const [editingID, setEditingID] = useState(null);
    const [form, setForm] = useState(emptyForm);

    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);


    // =========================================
    // LOAD DATA
    // =========================================

    const loadAppointments = async () => {
        try {
            setLoading(true);
            setError("");

            const response = await api.get("/appointments");

            setAppointments(
                response.data.appointments || []
            );

        } catch (err) {
            console.error(err);
            setError("Unable to load appointments.");
        } finally {
            setLoading(false);
        }
    };


    const loadPatients = async () => {
        try {
            const response = await api.get("/patients");
            setPatients(response.data.patients || []);
        } catch (err) {
            console.error(err);
        }
    };


    const loadDoctors = async () => {
        try {
            const response = await api.get("/doctors");
            setDoctors(response.data.doctors || []);
        } catch (err) {
            console.error(err);
        }
    };


    const loadDepartments = async () => {
        try {
            const response = await api.get("/departments");
            setDepartments(
                response.data.departments || []
            );
        } catch (err) {
            console.error(err);
        }
    };


    useEffect(() => {
        loadAppointments();
        loadPatients();
        loadDoctors();
        loadDepartments();
    }, []);


    // =========================================
    // FORM
    // =========================================

    const handleChange = (event) => {
        const { name, value } = event.target;

        setForm((prev) => ({
            ...prev,
            [name]: value
        }));


        // Auto-select doctor's department
        if (name === "DoctorID") {
            const doctor = doctors.find(
                (d) =>
                    String(d.DoctorID) ===
                    String(value)
            );

            if (doctor?.DepartmentID) {
                setForm((prev) => ({
                    ...prev,
                    DoctorID: value,
                    DepartmentID:
                        String(doctor.DepartmentID)
                }));
            }
        }
    };


    const openAddForm = () => {
        setEditingID(null);
        setForm(emptyForm);
        setFormError("");
        setShowForm(true);
    };


    const openEditForm = (appointment) => {
        setEditingID(
            appointment.AppointmentID
        );

        setForm({
            PatientID:
                appointment.PatientID ?? "",

            DoctorID:
                appointment.DoctorID ?? "",

            DepartmentID:
                appointment.DepartmentID ?? "",

            AppointmentTime:
                appointment.AppointmentTime
                    ? new Date(
                          appointment.AppointmentTime
                      )
                          .toISOString()
                          .slice(0, 16)
                    : "",

            Status:
                appointment.Status || "Scheduled",

            Reason:
                appointment.Reason || ""
        });

        setFormError("");
        setShowForm(true);
    };


    const handleSubmit = async (event) => {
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

            if (!form.DoctorID) {
                setFormError(
                    "Please select a doctor."
                );
                return;
            }

            if (!form.AppointmentTime) {
                setFormError(
                    "Appointment date and time are required."
                );
                return;
            }


            const payload = {
                PatientID: Number(form.PatientID),

                DoctorID: Number(form.DoctorID),

                DepartmentID:
                    form.DepartmentID
                        ? Number(form.DepartmentID)
                        : null,

                AppointmentTime:
                    form.AppointmentTime,

                Status: form.Status,

                Reason:
                    form.Reason.trim() || null
            };


            if (editingID) {
                await api.put(
                    `/appointments/${editingID}`,
                    payload
                );
            } else {
                await api.post(
                    "/appointments",
                    payload
                );
            }


            setShowForm(false);
            setEditingID(null);
            setForm(emptyForm);

            await loadAppointments();

        } catch (err) {
            console.error(err);

            setFormError(
                err.response?.data?.message ||
                    "Unable to save appointment."
            );

        } finally {
            setSaving(false);
        }
    };


    // =========================================
    // DELETE
    // =========================================

    const deleteAppointment = async (id) => {
        const confirmed = window.confirm(
            "Delete this appointment?"
        );

        if (!confirmed) return;

        try {
            await api.delete(
                `/appointments/${id}`
            );

            await loadAppointments();

        } catch (err) {
            console.error(err);

            alert(
                err.response?.data?.message ||
                    "Unable to delete appointment."
            );
        }
    };


    // =========================================
    // FILTER
    // =========================================

    const filteredAppointments =
        appointments.filter((appointment) => {

            const text =
                search.trim().toLowerCase();

            const matchesSearch =
                !text ||
                String(
                    appointment.PatientName || ""
                )
                    .toLowerCase()
                    .includes(text) ||
                String(
                    appointment.DoctorName || ""
                )
                    .toLowerCase()
                    .includes(text) ||
                String(
                    appointment.DepartmentName || ""
                )
                    .toLowerCase()
                    .includes(text) ||
                String(
                    appointment.Reason || ""
                )
                    .toLowerCase()
                    .includes(text);


            const matchesStatus =
                !statusFilter ||
                String(appointment.Status || "")
                    .trim()
                    .toLowerCase() ===
                    statusFilter
                        .trim()
                        .toLowerCase();


            const matchesDoctor =
                !doctorFilter ||
                String(
                    appointment.DoctorID
                ) === String(doctorFilter);


            const matchesDepartment =
                !departmentFilter ||
                String(
                    appointment.DepartmentID
                ) ===
                    String(
                        departmentFilter
                    );


            return (
                matchesSearch &&
                matchesStatus &&
                matchesDoctor &&
                matchesDepartment
            );
        });


    // =========================================
    // SUMMARY
    // =========================================

    const totalAppointments =
        appointments.length;

    const scheduledAppointments =
        appointments.filter(
            (appointment) =>
                appointment.Status
                    ?.trim()
                    .toLowerCase() ===
                "scheduled"
        ).length;

    const completedAppointments =
        appointments.filter(
            (appointment) =>
                appointment.Status
                    ?.trim()
                    .toLowerCase() ===
                "completed"
        ).length;

    const cancelledAppointments =
        appointments.filter(
            (appointment) =>
                appointment.Status
                    ?.trim()
                    .toLowerCase() ===
                "cancelled"
        ).length;


    const today = new Date();

    const todaysAppointments =
        appointments.filter(
            (appointment) => {
                if (!appointment.AppointmentTime) {
                    return false;
                }

                const appointmentDate =
                    new Date(
                        appointment.AppointmentTime
                    );

                return (
                    appointmentDate.getFullYear() ===
                        today.getFullYear() &&
                    appointmentDate.getMonth() ===
                        today.getMonth() &&
                    appointmentDate.getDate() ===
                        today.getDate()
                );
            }
        ).length;


    const getStatusClass = (status) => {
        const normalized =
            status
                ?.trim()
                .toLowerCase()
                .replace(/\s+/g, "");

        return `status-${normalized}`;
    };


    return (
        <div>

            {/* HEADER */}

            <div className="page-header">
                <div>
                    <h1>Appointments</h1>

                    <p>
                        Manage patient appointments and
                        doctor schedules
                    </p>
                </div>

                <button
                    className="primary-button"
                    onClick={openAddForm}
                >
                    + Add Appointment
                </button>
            </div>


            {/* SUMMARY */}

            <div className="bed-summary">

                <div className="mini-stat-card">
                    <span>Total</span>
                    <strong>
                        {totalAppointments}
                    </strong>
                </div>

                <div className="mini-stat-card">
                    <span>Today</span>
                    <strong>
                        {todaysAppointments}
                    </strong>
                </div>

                <div className="mini-stat-card">
                    <span>Scheduled</span>
                    <strong>
                        {scheduledAppointments}
                    </strong>
                </div>

                <div className="mini-stat-card">
                    <span>Completed</span>
                    <strong>
                        {completedAppointments}
                    </strong>
                </div>

                <div className="mini-stat-card">
                    <span>Cancelled</span>
                    <strong>
                        {cancelledAppointments}
                    </strong>
                </div>

            </div>


            {/* FILTERS */}

            <div className="bed-toolbar">

                <input
                    className="search-input"
                    placeholder="Search patient, doctor, reason..."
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

                    {doctors.map((doctor) => (
                        <option
                            key={doctor.DoctorID}
                            value={doctor.DoctorID}
                        >
                            Dr. {doctor.FirstName}{" "}
                            {doctor.LastName}
                        </option>
                    ))}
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

                    <option value="Scheduled">
                        Scheduled
                    </option>

                    <option value="Completed">
                        Completed
                    </option>

                    <option value="Cancelled">
                        Cancelled
                    </option>

                    <option value="No Show">
                        No Show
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
                    Loading appointments...
                </div>
            ) : (
                <div className="table-container">

                    <table className="data-table">

                        <thead>
                            <tr>
                                <th>ID</th>
                                <th>Patient</th>
                                <th>Doctor</th>
                                <th>Department</th>
                                <th>Date / Time</th>
                                <th>Status</th>
                                <th>Reason</th>
                                <th>Actions</th>
                            </tr>
                        </thead>

                        <tbody>

                            {filteredAppointments.map(
                                (appointment) => (

                                    <tr
                                        key={
                                            appointment.AppointmentID
                                        }
                                    >

                                        <td>
                                            #
                                            {
                                                appointment.AppointmentID
                                            }
                                        </td>

                                        <td>
                                            <strong>
                                                {
                                                    appointment.PatientName
                                                }
                                            </strong>
                                        </td>

                                        <td>
                                            Dr.{" "}
                                            {
                                                appointment.DoctorName
                                            }
                                        </td>

                                        <td>
                                            {appointment.DepartmentName ||
                                                "-"}
                                        </td>

                                        <td>
                                            {appointment.AppointmentTime
                                                ? new Date(
                                                      appointment.AppointmentTime
                                                  ).toLocaleString()
                                                : "-"}
                                        </td>

                                        <td>
                                            <span
                                                className={`status-badge ${getStatusClass(
                                                    appointment.Status
                                                )}`}
                                            >
                                                {
                                                    appointment.Status
                                                }
                                            </span>
                                        </td>

                                        <td>
                                            {appointment.Reason ||
                                                "-"}
                                        </td>

                                        <td>
                                            <div className="action-buttons">

                                                <button
                                                    className="edit-button"
                                                    onClick={() =>
                                                        openEditForm(
                                                            appointment
                                                        )
                                                    }
                                                >
                                                    Edit
                                                </button>

                                                <button
                                                    className="delete-button"
                                                    onClick={() =>
                                                        deleteAppointment(
                                                            appointment.AppointmentID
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


                            {filteredAppointments.length ===
                                0 && (
                                <tr>
                                    <td
                                        colSpan="8"
                                        className="empty-table"
                                    >
                                        No appointments
                                        found.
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
                                {editingID
                                    ? "Edit Appointment"
                                    : "Add Appointment"}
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
                                <div className="error-message form-error">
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
                                        required
                                    >
                                        <option value="">
                                            Select Doctor
                                        </option>

                                        {doctors.map(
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
                                                </option>
                                            )
                                        )}
                                    </select>

                                </div>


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

                                </div>


                                <div className="form-group">

                                    <label>
                                        Appointment Time
                                    </label>

                                    <input
                                        type="datetime-local"
                                        name="AppointmentTime"
                                        value={
                                            form.AppointmentTime
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        required
                                    />

                                </div>


                                <div className="form-group">

                                    <label>
                                        Status
                                    </label>

                                    <select
                                        name="Status"
                                        value={form.Status}
                                        onChange={
                                            handleChange
                                        }
                                        required
                                    >
                                        <option value="Scheduled">
                                            Scheduled
                                        </option>

                                        <option value="Completed">
                                            Completed
                                        </option>

                                        <option value="Cancelled">
                                            Cancelled
                                        </option>

                                        <option value="No Show">
                                            No Show
                                        </option>
                                    </select>

                                </div>


                                <div className="form-group form-full">

                                    <label>
                                        Reason
                                    </label>

                                    <textarea
                                        name="Reason"
                                        value={form.Reason}
                                        onChange={
                                            handleChange
                                        }
                                        rows="4"
                                        maxLength="500"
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
                                        : editingID
                                          ? "Update Appointment"
                                          : "Create Appointment"}
                                </button>

                            </div>

                        </form>

                    </div>
                </div>
            )}

        </div>
    );
}

export default Appointments;