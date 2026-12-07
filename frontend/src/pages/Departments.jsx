import { useEffect, useState } from "react";
import api from "../services/api";

const emptyForm = {
    DepartmentName: "",
    TotalBeds: "",
    ICUBeds: ""
};

function Departments() {

    const [departments, setDepartments] = useState([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [showForm, setShowForm] = useState(false);
    const [editingID, setEditingID] = useState(null);
    const [form, setForm] = useState(emptyForm);

    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);


    // =========================================
    // LOAD DEPARTMENTS
    // =========================================

    const loadDepartments = async () => {
        try {

            setLoading(true);
            setError("");

            const response =
                await api.get("/departments");

            setDepartments(
                response.data.departments || []
            );

        } catch (err) {

            console.error(err);
            setError("Unable to load departments.");

        } finally {

            setLoading(false);
        }
    };


    useEffect(() => {
        loadDepartments();
    }, []);


    // =========================================
    // INPUT CHANGE
    // =========================================

    const handleChange = (event) => {

        const { name, value } = event.target;

        setForm(prev => ({
            ...prev,
            [name]: value
        }));
    };


    // =========================================
    // ADD
    // =========================================

    const openAddForm = () => {

        setEditingID(null);
        setForm(emptyForm);
        setFormError("");
        setShowForm(true);
    };


    // =========================================
    // EDIT
    // =========================================

    const openEditForm = (department) => {

        setEditingID(department.DepartmentID);

        setForm({
            DepartmentName:
                department.DepartmentName || "",

            TotalBeds:
                department.TotalBeds ?? "",

            ICUBeds:
                department.ICUBeds ?? ""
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

            const totalBeds = Number(form.TotalBeds);
            const icuBeds = Number(form.ICUBeds);


            if (totalBeds < 0 || icuBeds < 0) {
                setFormError(
                    "Bed counts cannot be negative."
                );
                return;
            }


            if (icuBeds > totalBeds) {
                setFormError(
                    "ICU beds cannot be greater than total beds."
                );
                return;
            }


            const payload = {

                DepartmentName:
                    form.DepartmentName.trim(),

                TotalBeds:
                    totalBeds,

                ICUBeds:
                    icuBeds
            };


            if (editingID) {

                await api.put(
                    `/departments/${editingID}`,
                    payload
                );

            } else {

                await api.post(
                    "/departments",
                    payload
                );
            }


            setShowForm(false);
            setEditingID(null);
            setForm(emptyForm);

            await loadDepartments();

        } catch (err) {

            console.error(err);

            setFormError(
                err.response?.data?.message ||
                "Unable to save department."
            );

        } finally {

            setSaving(false);
        }
    };


    // =========================================
    // DELETE
    // =========================================

    const deleteDepartment = async (id) => {

        const confirmed = window.confirm(
            "Are you sure you want to delete this department?"
        );

        if (!confirmed) {
            return;
        }


        try {

            await api.delete(
                `/departments/${id}`
            );

            await loadDepartments();

        } catch (err) {

            console.error(err);

            alert(
                err.response?.data?.message ||
                "Unable to delete department."
            );
        }
    };


    // =========================================
    // SEARCH
    // =========================================

    const filteredDepartments =
        departments.filter(department => {

            const text =
                search.trim().toLowerCase();

            if (!text) {
                return true;
            }

            return department.DepartmentName
                ?.toLowerCase()
                .includes(text);
        });


    // =========================================
    // TOTALS
    // =========================================

    const totalBeds = departments.reduce(
        (sum, department) =>
            sum + Number(department.TotalBeds || 0),
        0
    );

    const totalICUBeds = departments.reduce(
        (sum, department) =>
            sum + Number(department.ICUBeds || 0),
        0
    );


    return (
        <div>

            {/* HEADER */}

            <div className="page-header">

                <div>
                    <h1>Departments</h1>

                    <p>
                        Manage hospital departments
                        and bed capacity
                    </p>
                </div>

                <button
                    className="primary-button"
                    onClick={openAddForm}
                >
                    + Add Department
                </button>

            </div>


            {/* SUMMARY */}

            <div className="department-summary">

                <div className="mini-stat-card">
                    <span>Departments</span>
                    <strong>
                        {departments.length}
                    </strong>
                </div>

                <div className="mini-stat-card">
                    <span>Configured Beds</span>
                    <strong>
                        {totalBeds}
                    </strong>
                </div>

                <div className="mini-stat-card">
                    <span>Configured ICU Beds</span>
                    <strong>
                        {totalICUBeds}
                    </strong>
                </div>

            </div>


            {/* SEARCH */}

            <div className="toolbar">

                <input
                    className="search-input"
                    type="text"
                    placeholder="Search department..."
                    value={search}
                    onChange={(e) =>
                        setSearch(e.target.value)
                    }
                />

                <div className="record-count">
                    {filteredDepartments.length} departments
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
                    Loading departments...
                </div>

            ) : (

                <div className="table-container">

                    <table className="data-table">

                        <thead>
                            <tr>
                                <th>ID</th>
                                <th>Department</th>
                                <th>Total Beds</th>
                                <th>ICU Beds</th>
                                <th>General Beds</th>
                                <th>Created</th>
                                <th>Actions</th>
                            </tr>
                        </thead>


                        <tbody>

                            {filteredDepartments.map(
                                department => (

                                <tr
                                    key={
                                        department.DepartmentID
                                    }
                                >

                                    <td>
                                        #{department.DepartmentID}
                                    </td>

                                    <td>
                                        <strong>
                                            {
                                                department.DepartmentName
                                            }
                                        </strong>
                                    </td>

                                    <td>
                                        {department.TotalBeds}
                                    </td>

                                    <td>
                                        {department.ICUBeds}
                                    </td>

                                    <td>
                                        {Number(
                                            department.TotalBeds
                                        ) -
                                            Number(
                                                department.ICUBeds
                                            )}
                                    </td>

                                    <td>
                                        {department.CreatedAt
                                            ? new Date(
                                                department.CreatedAt
                                            ).toLocaleDateString()
                                            : "-"}
                                    </td>

                                    <td>

                                        <div className="action-buttons">

                                            <button
                                                className="edit-button"
                                                onClick={() =>
                                                    openEditForm(
                                                        department
                                                    )
                                                }
                                            >
                                                Edit
                                            </button>

                                            <button
                                                className="delete-button"
                                                onClick={() =>
                                                    deleteDepartment(
                                                        department.DepartmentID
                                                    )
                                                }
                                            >
                                                Delete
                                            </button>

                                        </div>

                                    </td>

                                </tr>
                            ))}


                            {filteredDepartments.length === 0 && (

                                <tr>
                                    <td
                                        colSpan="7"
                                        className="empty-table"
                                    >
                                        No departments found.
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
                                    ? "Edit Department"
                                    : "Add Department"}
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

                            {formError && (
                                <div className="error-message form-error">
                                    {formError}
                                </div>
                            )}


                            <div className="form-grid">

                                <div className="form-group form-full">

                                    <label>
                                        Department Name
                                    </label>

                                    <input
                                        name="DepartmentName"
                                        value={
                                            form.DepartmentName
                                        }
                                        onChange={handleChange}
                                        placeholder="e.g. Cardiology"
                                        maxLength="100"
                                        required
                                    />

                                </div>


                                <div className="form-group">

                                    <label>
                                        Total Beds
                                    </label>

                                    <input
                                        type="number"
                                        name="TotalBeds"
                                        value={form.TotalBeds}
                                        onChange={handleChange}
                                        min="0"
                                        required
                                    />

                                </div>


                                <div className="form-group">

                                    <label>
                                        ICU Beds
                                    </label>

                                    <input
                                        type="number"
                                        name="ICUBeds"
                                        value={form.ICUBeds}
                                        onChange={handleChange}
                                        min="0"
                                        required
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
                                            ? "Update Department"
                                            : "Add Department"}
                                </button>

                            </div>

                        </form>

                    </div>

                </div>
            )}

        </div>
    );
}

export default Departments;