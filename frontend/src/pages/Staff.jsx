import { useEffect, useState } from "react";
import api from "../services/api";


const emptyForm = {
    FirstName: "",
    LastName: "",
    Role: "",
    DepartmentID: "",
    Shift: "",
    Status: "Active"
};


function Staff() {

    const [staff, setStaff] = useState([]);
    const [departments, setDepartments] = useState([]);

    const [search, setSearch] = useState("");
    const [departmentFilter, setDepartmentFilter] = useState("");
    const [roleFilter, setRoleFilter] = useState("");
    const [shiftFilter, setShiftFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [showForm, setShowForm] = useState(false);
    const [editingID, setEditingID] = useState(null);

    const [form, setForm] = useState(emptyForm);

    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);


    // ==================================================
    // HELPERS
    // ==================================================

    const normalize = value =>
        String(value || "")
            .trim()
            .toLowerCase();


    // ==================================================
    // LOAD STAFF
    // ==================================================

    const loadStaff = async () => {

        try {

            setLoading(true);
            setError("");

            const response =
                await api.get("/staff");

            setStaff(
                response.data.staff || []
            );

        } catch (err) {

            console.error(err);

            setError(
                err.response?.data?.message ||
                "Unable to load staff."
            );

        } finally {

            setLoading(false);
        }
    };


    // ==================================================
    // LOAD DEPARTMENTS
    // ==================================================

    const loadDepartments = async () => {

        try {

            const response =
                await api.get(
                    "/departments"
                );

            setDepartments(
                response.data.departments ||
                []
            );

        } catch (err) {

            console.error(
                "Department load error:",
                err
            );
        }
    };


    useEffect(() => {

        loadStaff();
        loadDepartments();

    }, []);


    // ==================================================
    // FORM
    // ==================================================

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
            ...emptyForm
        });

        setFormError("");

        setShowForm(true);
    };


    const openEditForm = member => {

        setEditingID(
            member.StaffID
        );


        setForm({

            FirstName:
                member.FirstName || "",

            LastName:
                member.LastName || "",

            Role:
                member.Role || "",

            DepartmentID:
                member.DepartmentID ?? "",

            Shift:
                member.Shift || "",

            Status:
                member.Status || "Active"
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
    // SAVE
    // ==================================================

    const handleSubmit = async event => {

        event.preventDefault();


        try {

            setSaving(true);
            setFormError("");


            if (
                !form.FirstName.trim() ||
                !form.LastName.trim()
            ) {

                setFormError(
                    "First name and last name are required."
                );

                return;
            }


            if (!form.Role.trim()) {

                setFormError(
                    "Role is required."
                );

                return;
            }


            const payload = {

                FirstName:
                    form.FirstName.trim(),

                LastName:
                    form.LastName.trim(),

                Role:
                    form.Role.trim(),

                DepartmentID:
                    form.DepartmentID === ""
                        ? null
                        : Number(
                            form.DepartmentID
                        ),

                Shift:
                    form.Shift || null,

                Status:
                    form.Status
            };


            if (editingID) {

                await api.put(
                    `/staff/${editingID}`,
                    payload
                );

            } else {

                await api.post(
                    "/staff",
                    payload
                );
            }


            setShowForm(false);
            setEditingID(null);
            setForm(emptyForm);

            await loadStaff();


        } catch (err) {

            console.error(err);

            setFormError(
                err.response?.data?.message ||
                "Unable to save staff member."
            );

        } finally {

            setSaving(false);
        }
    };


    // ==================================================
    // DELETE
    // ==================================================

    const deleteStaff =
        async staffID => {

            if (
                !window.confirm(
                    "Are you sure you want to delete this staff member?"
                )
            ) {
                return;
            }


            try {

                await api.delete(
                    `/staff/${staffID}`
                );

                await loadStaff();

            } catch (err) {

                alert(
                    err.response?.data?.message ||
                    "Unable to delete staff member."
                );
            }
        };


    // ==================================================
    // FILTER OPTIONS
    // ==================================================

    const roles =
        [
            ...new Set(
                staff
                    .map(
                        member =>
                            member.Role
                    )
                    .filter(Boolean)
            )
        ].sort();


    const shifts =
        [
            ...new Set(
                staff
                    .map(
                        member =>
                            member.Shift
                    )
                    .filter(Boolean)
            )
        ].sort();


    // ==================================================
    // FILTER STAFF
    // ==================================================

    const filteredStaff =
        staff.filter(member => {

            const text =
                normalize(search);


            const fullName =
                normalize(
                    `${member.FirstName || ""} ${
                        member.LastName || ""
                    }`
                );


            const matchesSearch =
                !text ||

                fullName.includes(text) ||

                normalize(
                    member.Role
                ).includes(text) ||

                normalize(
                    member.DepartmentName
                ).includes(text) ||

                normalize(
                    member.Shift
                ).includes(text);


            const matchesDepartment =
                !departmentFilter ||

                String(
                    member.DepartmentID
                ) ===
                String(
                    departmentFilter
                );


            const matchesRole =
                !roleFilter ||

                normalize(
                    member.Role
                ) ===
                normalize(
                    roleFilter
                );


            const matchesShift =
                !shiftFilter ||

                normalize(
                    member.Shift
                ) ===
                normalize(
                    shiftFilter
                );


            const matchesStatus =
                !statusFilter ||

                normalize(
                    member.Status
                ) ===
                normalize(
                    statusFilter
                );


            return (
                matchesSearch &&
                matchesDepartment &&
                matchesRole &&
                matchesShift &&
                matchesStatus
            );
        });


    // ==================================================
    // SUMMARY
    // ==================================================

    const activeStaff =
        staff.filter(
            member =>
                normalize(
                    member.Status
                ) === "active"
        ).length;


    const inactiveStaff =
        staff.filter(
            member =>
                normalize(
                    member.Status
                ) === "inactive"
        ).length;


    // ==================================================
    // JSX
    // ==================================================

    return (

        <div>


            <div className="page-header">

                <div>

                    <h1>
                        Staff
                    </h1>

                    <p>
                        Manage hospital staff,
                        departments and shifts
                    </p>

                </div>


                <button
                    className="primary-button"
                    onClick={openAddForm}
                >
                    + Add Staff
                </button>

            </div>


            {/* SUMMARY */}

            <div className="bed-summary">

                <div className="mini-stat-card">

                    <span>
                        Total Staff
                    </span>

                    <strong>
                        {staff.length}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        Active Staff
                    </span>

                    <strong>
                        {activeStaff}
                    </strong>

                </div>


                <div className="mini-stat-card">

                    <span>
                        Inactive Staff
                    </span>

                    <strong>
                        {inactiveStaff}
                    </strong>

                </div>

            </div>


            {/* FILTER */}

            <div className="bed-toolbar">

                <input
                    className="search-input"
                    placeholder=
                        "Search staff, role, department..."
                    value={search}
                    onChange={e =>
                        setSearch(
                            e.target.value
                        )
                    }
                />


                <select
                    className="filter-select"
                    value={departmentFilter}
                    onChange={e =>
                        setDepartmentFilter(
                            e.target.value
                        )
                    }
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


                <select
                    className="filter-select"
                    value={roleFilter}
                    onChange={e =>
                        setRoleFilter(
                            e.target.value
                        )
                    }
                >

                    <option value="">
                        All Roles
                    </option>

                    {roles.map(role => (

                        <option
                            key={role}
                            value={role}
                        >
                            {role}
                        </option>

                    ))}

                </select>


                <select
                    className="filter-select"
                    value={shiftFilter}
                    onChange={e =>
                        setShiftFilter(
                            e.target.value
                        )
                    }
                >

                    <option value="">
                        All Shifts
                    </option>

                    {shifts.map(shift => (

                        <option
                            key={shift}
                            value={shift}
                        >
                            {shift}
                        </option>

                    ))}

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

                    <option value="Active">
                        Active
                    </option>

                    <option value="Inactive">
                        Inactive
                    </option>

                </select>

            </div>


            {error && (
                <div className="error-message">
                    {error}
                </div>
            )}


            {loading ? (

                <div className="message">
                    Loading staff...
                </div>

            ) : (

                <div className="table-container">

                    <table className="data-table">

                        <thead>

                            <tr>
                                <th>ID</th>
                                <th>Name</th>
                                <th>Role</th>
                                <th>Department</th>
                                <th>Shift</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>

                        </thead>


                        <tbody>

                            {filteredStaff.map(
                                member => (

                                    <tr
                                        key={
                                            member.StaffID
                                        }
                                    >

                                        <td>
                                            #
                                            {
                                                member.StaffID
                                            }
                                        </td>


                                        <td>

                                            <strong>
                                                {
                                                    member.FirstName
                                                }{" "}
                                                {
                                                    member.LastName
                                                }
                                            </strong>

                                        </td>


                                        <td>
                                            {
                                                member.Role
                                            }
                                        </td>


                                        <td>
                                            {
                                                member.DepartmentName ||
                                                "-"
                                            }
                                        </td>


                                        <td>
                                            {
                                                member.Shift ||
                                                "-"
                                            }
                                        </td>


                                        <td>

                                            <span
                                                className={`status-badge status-${normalize(
                                                    member.Status
                                                )}`}
                                            >
                                                {
                                                    member.Status
                                                }
                                            </span>

                                        </td>


                                        <td>

                                            <div className="action-buttons">

                                                <button
                                                    className="edit-button"
                                                    onClick={() =>
                                                        openEditForm(
                                                            member
                                                        )
                                                    }
                                                >
                                                    Edit
                                                </button>


                                                <button
                                                    className="delete-button"
                                                    onClick={() =>
                                                        deleteStaff(
                                                            member.StaffID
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


                            {
                                filteredStaff.length ===
                                    0 && (

                                    <tr>

                                        <td
                                            colSpan="7"
                                            className="empty-table"
                                        >
                                            No staff members found.
                                        </td>

                                    </tr>
                                )
                            }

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
                                        ? "Edit Staff"
                                        : "Add Staff"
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

                                <div className="error-message form-error">
                                    {formError}
                                </div>

                            )}


                            <div className="form-grid">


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


                                <div className="form-group">

                                    <label>
                                        Role
                                    </label>

                                    <input
                                        name="Role"
                                        value={
                                            form.Role
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        placeholder=
                                            "e.g. Nurse"
                                        required
                                    />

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


                                <div className="form-group">

                                    <label>
                                        Shift
                                    </label>

                                    <select
                                        name="Shift"
                                        value={
                                            form.Shift
                                        }
                                        onChange={
                                            handleChange
                                        }
                                    >

                                        <option value="">
                                            Select Shift
                                        </option>

                                        <option value="Morning">
                                            Morning
                                        </option>

                                        <option value="Evening">
                                            Evening
                                        </option>

                                        <option value="Night">
                                            Night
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

                                        <option value="Active">
                                            Active
                                        </option>

                                        <option value="Inactive">
                                            Inactive
                                        </option>

                                    </select>

                                </div>


                            </div>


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
                                                ? "Update Staff"
                                                : "Add Staff"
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


export default Staff;