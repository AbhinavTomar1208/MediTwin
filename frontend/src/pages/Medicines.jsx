import { useEffect, useState } from "react";
import api from "../services/api";


const emptyForm = {
    MedicineName: "",
    Category: "",
    Unit: "",
    CurrentStock: "",
    ReorderLevel: "",
    ExpiryDate: ""
};


function Medicines() {

    const [medicines, setMedicines] = useState([]);

    const [search, setSearch] = useState("");
    const [categoryFilter, setCategoryFilter] = useState("");
    const [stockFilter, setStockFilter] = useState("");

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


    const formatDateInput = value => {

        if (!value) {
            return "";
        }

        return new Date(value)
            .toISOString()
            .slice(0, 10);
    };


    const getMedicineStatus = medicine => {

        if (medicine.StockStatus) {
            return medicine.StockStatus;
        }


        if (
            medicine.ExpiryDate &&
            new Date(medicine.ExpiryDate) <
            new Date(
                new Date()
                    .toISOString()
                    .slice(0, 10)
            )
        ) {
            return "Expired";
        }


        if (
            Number(medicine.CurrentStock) === 0
        ) {
            return "Out of Stock";
        }


        if (
            Number(medicine.CurrentStock) <=
            Number(medicine.ReorderLevel)
        ) {
            return "Low Stock";
        }


        if (medicine.ExpiryDate) {

            const expiry =
                new Date(
                    medicine.ExpiryDate
                );

            const limit =
                new Date();

            limit.setDate(
                limit.getDate() + 30
            );


            if (expiry <= limit) {
                return "Expiring Soon";
            }
        }


        return "Normal";
    };


    // ==================================================
    // LOAD
    // ==================================================

    const loadMedicines = async () => {

        try {

            setLoading(true);
            setError("");

            const response =
                await api.get(
                    "/medicines"
                );

            setMedicines(
                response.data.medicines ||
                []
            );

        } catch (err) {

            console.error(err);

            setError(
                err.response?.data?.message ||
                "Unable to load medicines."
            );

        } finally {

            setLoading(false);
        }
    };


    useEffect(() => {

        loadMedicines();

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


    const openEditForm = medicine => {

        setEditingID(
            medicine.MedicineID
        );


        setForm({

            MedicineName:
                medicine.MedicineName || "",

            Category:
                medicine.Category || "",

            Unit:
                medicine.Unit || "",

            CurrentStock:
                medicine.CurrentStock ?? "",

            ReorderLevel:
                medicine.ReorderLevel ?? "",

            ExpiryDate:
                formatDateInput(
                    medicine.ExpiryDate
                )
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


            if (!form.MedicineName.trim()) {

                setFormError(
                    "Medicine name is required."
                );

                return;
            }


            if (
                form.CurrentStock === "" ||
                Number(form.CurrentStock) < 0
            ) {

                setFormError(
                    "Current stock must be zero or greater."
                );

                return;
            }


            if (
                form.ReorderLevel === "" ||
                Number(form.ReorderLevel) < 0
            ) {

                setFormError(
                    "Reorder level must be zero or greater."
                );

                return;
            }


            const payload = {

                MedicineName:
                    form.MedicineName.trim(),

                Category:
                    form.Category.trim() ||
                    null,

                Unit:
                    form.Unit.trim() ||
                    null,

                CurrentStock:
                    Number(
                        form.CurrentStock
                    ),

                ReorderLevel:
                    Number(
                        form.ReorderLevel
                    ),

                ExpiryDate:
                    form.ExpiryDate ||
                    null
            };


            if (editingID) {

                await api.put(
                    `/medicines/${editingID}`,
                    payload
                );

            } else {

                await api.post(
                    "/medicines",
                    payload
                );
            }


            setShowForm(false);
            setEditingID(null);
            setForm(emptyForm);

            await loadMedicines();


        } catch (err) {

            console.error(err);

            setFormError(
                err.response?.data?.message ||
                "Unable to save medicine."
            );

        } finally {

            setSaving(false);
        }
    };


    // ==================================================
    // DELETE
    // ==================================================

    const deleteMedicine =
        async medicineID => {

            if (
                !window.confirm(
                    "Are you sure you want to delete this medicine?"
                )
            ) {
                return;
            }


            try {

                await api.delete(
                    `/medicines/${medicineID}`
                );

                await loadMedicines();

            } catch (err) {

                alert(
                    err.response?.data?.message ||
                    "Unable to delete medicine."
                );
            }
        };


    // ==================================================
    // FILTERS
    // ==================================================

    const categories =
        [
            ...new Set(
                medicines
                    .map(
                        medicine =>
                            medicine.Category
                    )
                    .filter(Boolean)
            )
        ].sort();


    const filteredMedicines =
        medicines.filter(
            medicine => {

                const text =
                    normalize(search);


                const matchesSearch =
                    !text ||

                    normalize(
                        medicine.MedicineName
                    ).includes(text) ||

                    normalize(
                        medicine.Category
                    ).includes(text) ||

                    normalize(
                        medicine.Unit
                    ).includes(text);


                const matchesCategory =
                    !categoryFilter ||

                    normalize(
                        medicine.Category
                    ) ===
                    normalize(
                        categoryFilter
                    );


                const status =
                    normalize(
                        getMedicineStatus(
                            medicine
                        )
                    );


                const matchesStock =
                    !stockFilter ||

                    status ===
                    normalize(
                        stockFilter
                    );


                return (
                    matchesSearch &&
                    matchesCategory &&
                    matchesStock
                );
            }
        );


    // ==================================================
    // SUMMARY
    // ==================================================

    const lowStock =
        medicines.filter(
            medicine =>
                getMedicineStatus(
                    medicine
                ) === "Low Stock"
        ).length;


    const outOfStock =
        medicines.filter(
            medicine =>
                getMedicineStatus(
                    medicine
                ) === "Out of Stock"
        ).length;


    const expired =
        medicines.filter(
            medicine =>
                getMedicineStatus(
                    medicine
                ) === "Expired"
        ).length;


    const expiringSoon =
        medicines.filter(
            medicine =>
                getMedicineStatus(
                    medicine
                ) === "Expiring Soon"
        ).length;


    // ==================================================
    // JSX
    // ==================================================

    return (

        <div>


            <div className="page-header">

                <div>

                    <h1>
                        Medicines
                    </h1>

                    <p>
                        Manage medicine inventory,
                        stock and expiry alerts
                    </p>

                </div>


                <button
                    className="primary-button"
                    onClick={openAddForm}
                >
                    + Add Medicine
                </button>

            </div>


            {/* SUMMARY */}

            <div className="bed-summary">

                <div className="mini-stat-card">
                    <span>Total Medicines</span>
                    <strong>
                        {medicines.length}
                    </strong>
                </div>


                <div className="mini-stat-card">
                    <span>Low Stock</span>
                    <strong>
                        {lowStock}
                    </strong>
                </div>


                <div className="mini-stat-card">
                    <span>Out of Stock</span>
                    <strong>
                        {outOfStock}
                    </strong>
                </div>


                <div className="mini-stat-card">
                    <span>Expiring Soon</span>
                    <strong>
                        {expiringSoon}
                    </strong>
                </div>


                <div className="mini-stat-card">
                    <span>Expired</span>
                    <strong>
                        {expired}
                    </strong>
                </div>

            </div>


            {/* FILTER */}

            <div className="bed-toolbar">

                <input
                    className="search-input"
                    placeholder=
                        "Search medicine, category..."
                    value={search}
                    onChange={e =>
                        setSearch(
                            e.target.value
                        )
                    }
                />


                <select
                    className="filter-select"
                    value={categoryFilter}
                    onChange={e =>
                        setCategoryFilter(
                            e.target.value
                        )
                    }
                >

                    <option value="">
                        All Categories
                    </option>

                    {categories.map(category => (

                        <option
                            key={category}
                            value={category}
                        >
                            {category}
                        </option>

                    ))}

                </select>


                <select
                    className="filter-select"
                    value={stockFilter}
                    onChange={e =>
                        setStockFilter(
                            e.target.value
                        )
                    }
                >

                    <option value="">
                        All Stock Status
                    </option>

                    <option value="Normal">
                        Normal
                    </option>

                    <option value="Low Stock">
                        Low Stock
                    </option>

                    <option value="Out of Stock">
                        Out of Stock
                    </option>

                    <option value="Expiring Soon">
                        Expiring Soon
                    </option>

                    <option value="Expired">
                        Expired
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
                    Loading medicines...
                </div>

            ) : (

                <div className="table-container">

                    <table className="data-table">

                        <thead>

                            <tr>
                                <th>ID</th>
                                <th>Medicine</th>
                                <th>Category</th>
                                <th>Unit</th>
                                <th>Stock</th>
                                <th>Reorder Level</th>
                                <th>Expiry</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>

                        </thead>


                        <tbody>

                            {filteredMedicines.map(
                                medicine => {

                                    const status =
                                        getMedicineStatus(
                                            medicine
                                        );

                                    return (

                                        <tr
                                            key={
                                                medicine.MedicineID
                                            }
                                        >

                                            <td>
                                                #
                                                {
                                                    medicine.MedicineID
                                                }
                                            </td>


                                            <td>
                                                <strong>
                                                    {
                                                        medicine.MedicineName
                                                    }
                                                </strong>
                                            </td>


                                            <td>
                                                {
                                                    medicine.Category ||
                                                    "-"
                                                }
                                            </td>


                                            <td>
                                                {
                                                    medicine.Unit ||
                                                    "-"
                                                }
                                            </td>


                                            <td>
                                                {
                                                    medicine.CurrentStock
                                                }
                                            </td>


                                            <td>
                                                {
                                                    medicine.ReorderLevel
                                                }
                                            </td>


                                            <td>

                                                {
                                                    medicine.ExpiryDate
                                                        ? new Date(
                                                            medicine.ExpiryDate
                                                        )
                                                            .toLocaleDateString()
                                                        : "-"
                                                }

                                            </td>


                                            <td>

                                                <span
                                                    className={`status-badge medicine-${normalize(
                                                        status
                                                    )
                                                        .replace(
                                                            /\s+/g,
                                                            "-"
                                                        )}`}
                                                >
                                                    {status}
                                                </span>

                                            </td>


                                            <td>

                                                <div className="action-buttons">

                                                    <button
                                                        className="edit-button"
                                                        onClick={() =>
                                                            openEditForm(
                                                                medicine
                                                            )
                                                        }
                                                    >
                                                        Edit
                                                    </button>


                                                    <button
                                                        className="delete-button"
                                                        onClick={() =>
                                                            deleteMedicine(
                                                                medicine.MedicineID
                                                            )
                                                        }
                                                    >
                                                        Delete
                                                    </button>

                                                </div>

                                            </td>

                                        </tr>

                                    );
                                }
                            )}


                            {
                                filteredMedicines.length ===
                                    0 && (

                                    <tr>

                                        <td
                                            colSpan="9"
                                            className="empty-table"
                                        >
                                            No medicines found.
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
                                        ? "Edit Medicine"
                                        : "Add Medicine"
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
                                        Medicine Name
                                    </label>

                                    <input
                                        name="MedicineName"
                                        value={
                                            form.MedicineName
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        required
                                    />

                                </div>


                                <div className="form-group">

                                    <label>
                                        Category
                                    </label>

                                    <input
                                        name="Category"
                                        value={
                                            form.Category
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        placeholder=
                                            "e.g. Antibiotic"
                                    />

                                </div>


                                <div className="form-group">

                                    <label>
                                        Unit
                                    </label>

                                    <input
                                        name="Unit"
                                        value={
                                            form.Unit
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        placeholder=
                                            "e.g. Tablet"
                                    />

                                </div>


                                <div className="form-group">

                                    <label>
                                        Current Stock
                                    </label>

                                    <input
                                        type="number"
                                        min="0"
                                        name="CurrentStock"
                                        value={
                                            form.CurrentStock
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        required
                                    />

                                </div>


                                <div className="form-group">

                                    <label>
                                        Reorder Level
                                    </label>

                                    <input
                                        type="number"
                                        min="0"
                                        name="ReorderLevel"
                                        value={
                                            form.ReorderLevel
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        required
                                    />

                                </div>


                                <div className="form-group">

                                    <label>
                                        Expiry Date
                                    </label>

                                    <input
                                        type="date"
                                        name="ExpiryDate"
                                        value={
                                            form.ExpiryDate
                                        }
                                        onChange={
                                            handleChange
                                        }
                                    />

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
                                                ? "Update Medicine"
                                                : "Add Medicine"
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


export default Medicines;