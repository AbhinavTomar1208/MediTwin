import { useEffect, useState } from "react";
import api from "../services/api";


const emptyForm = {
    PatientID: "",
    AdmissionID: "",
    BillDate: "",
    Description: "",
    TotalAmount: "",
    PaidAmount: "0",
    PaymentMethod: "",
    Status: "Pending"
};


function Billing() {

    const [bills, setBills] = useState([]);
    const [activeTab, setActiveTab] = useState("register");
    const [patients, setPatients] = useState([]);
    const [admissions, setAdmissions] = useState([]);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("");

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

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

        const date =
            new Date(value);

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
                billsResponse,
                patientsResponse,
                admissionsResponse
            ] = await Promise.all([
                api.get("/billing"),
                api.get("/patients"),
                api.get("/admissions")
            ]);


            setBills(
                billsResponse.data.bills ||
                []
            );

            setPatients(
                patientsResponse.data.patients ||
                []
            );

            setAdmissions(
                admissionsResponse.data.admissions ||
                []
            );

        } catch (err) {

            console.error(err);

            setError(
                "Unable to load billing data."
            );

        } finally {

            setLoading(false);
        }
    };


    useEffect(() => {
        loadData();
    }, []);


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
            BillDate:
                toDateTimeLocal(
                    new Date()
                )
        });

        setFormError("");
        setShowForm(true);
    };


    const openEditForm = bill => {

        setEditingID(
            bill.BillID
        );

        setForm({
            PatientID:
                bill.PatientID ?? "",

            AdmissionID:
                bill.AdmissionID ?? "",

            BillDate:
                toDateTimeLocal(
                    bill.BillDate
                ),

            Description:
                bill.Description || "",

            TotalAmount:
                bill.TotalAmount ?? "",

            PaidAmount:
                bill.PaidAmount ?? 0,

            PaymentMethod:
                bill.PaymentMethod || "",

            Status:
                bill.Status || "Pending"
        });

        setFormError("");
        setShowForm(true);
    };


    const closeForm = () => {

        if (saving) return;

        setShowForm(false);
        setEditingID(null);
        setForm(emptyForm);
    };


    const handleSubmit = async event => {

        event.preventDefault();

        try {

            setSaving(true);
            setFormError("");


            if (
                Number(form.PaidAmount) >
                Number(form.TotalAmount)
            ) {

                setFormError(
                    "Paid amount cannot exceed total amount."
                );

                setSaving(false);
                return;
            }


            const payload = {
                ...form,

                PatientID:
                    Number(form.PatientID),

                AdmissionID:
                    form.AdmissionID
                        ? Number(
                            form.AdmissionID
                        )
                        : null,

                TotalAmount:
                    Number(
                        form.TotalAmount
                    ),

                PaidAmount:
                    Number(
                        form.PaidAmount
                    )
            };


            if (editingID) {

                await api.put(
                    `/billing/${editingID}`,
                    payload
                );

            } else {

                await api.post(
                    "/billing",
                    payload
                );
            }


            setShowForm(false);

            await loadData();

        } catch (err) {

            setFormError(
                err.response?.data?.message ||
                "Unable to save bill."
            );

        } finally {

            setSaving(false);
        }
    };


    const deleteBill =
        async billID => {

            if (
                !window.confirm(
                    "Delete this bill?"
                )
            ) return;


            try {
                await api.delete(`/billing/${billID}`);
                await loadData();
            } catch (err) {
                setError(
                    err.response?.data?.message ||
                    "Unable to delete bill."
                );
            }
        };


    const filteredBills =
        bills.filter(bill => {

            const text =
                normalize(search);


            return (

                (
                    !text ||

                    normalize(
                        bill.PatientName
                    ).includes(text) ||

                    normalize(
                        bill.Description
                    ).includes(text)
                )

                &&

                (
                    !statusFilter ||

                    normalize(
                        bill.Status
                    ) ===
                    normalize(
                        statusFilter
                    )
                )
            );
        });


    const totalAmount =
        bills.reduce(
            (sum, bill) =>
                sum +
                Number(
                    bill.TotalAmount || 0
                ),
            0
        );


    const totalPaid =
        bills.reduce(
            (sum, bill) =>
                sum +
                Number(
                    bill.PaidAmount || 0
                ),
            0
        );


    const pendingAmount =
        totalAmount -
        totalPaid;


    return (

        <div>

            <div className="page-header">

                <div>
                    <h1>Billing & Payments</h1>

                    <p>
                        Manage patient bills and
                        payment status
                    </p>
                </div>


                <button
                    className="primary-button"
                    onClick={openAddForm}
                >
                    + New Bill
                </button>

            </div>

            <div className="page-tabs" role="tablist" aria-label="Billing views">
                <button type="button" className={activeTab === "register" ? "active" : ""} onClick={() => setActiveTab("register")} role="tab" aria-selected={activeTab === "register"}>
                    Bill register
                </button>
                <button type="button" className={activeTab === "amounts" ? "active" : ""} onClick={() => setActiveTab("amounts")} role="tab" aria-selected={activeTab === "amounts"}>
                    Amount summary
                </button>
            </div>


            <div className="bed-summary">

                <div className="mini-stat-card">
                    <span>Total Bills</span>
                    <strong>{bills.length}</strong>
                </div>

                <div className="mini-stat-card">
                    <span>Total Billing</span>
                    <strong>
                        ₹{totalAmount.toFixed(2)}
                    </strong>
                </div>

                <div className="mini-stat-card">
                    <span>Collected</span>
                    <strong>
                        ₹{totalPaid.toFixed(2)}
                    </strong>
                </div>

                <div className="mini-stat-card">
                    <span>Pending</span>
                    <strong>
                        ₹{pendingAmount.toFixed(2)}
                    </strong>
                </div>

            </div>

            {activeTab === "amounts" && (
                <section className="amount-summary-panel">
                    <h2>Billing amounts</h2>
                    <p>Collected and outstanding balances across the current bill register.</p>
                    <div className="amount-summary-grid">
                        <strong>Total billed <span>₹{totalAmount.toFixed(2)}</span></strong>
                        <strong>Collected <span>₹{totalPaid.toFixed(2)}</span></strong>
                        <strong>Outstanding <span>₹{pendingAmount.toFixed(2)}</span></strong>
                    </div>
                </section>
            )}


            {activeTab === "register" && <div className="bed-toolbar">

                <input
                    className="search-input"
                    placeholder=
                        "Search patient or description..."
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

                    <option value="Partially Paid">
                        Partially Paid
                    </option>

                    <option value="Paid">
                        Paid
                    </option>

                    <option value="Cancelled">
                        Cancelled
                    </option>
                </select>

            </div>}


            {activeTab === "register" && (loading ? (

                <div className="message">
                    Loading bills...
                </div>

            ) : (

                <div className="table-container">

                    <table className="data-table">

                        <thead>
                            <tr>
                                <th>ID</th>
                                <th>Patient</th>
                                <th>Date</th>
                                <th>Description</th>
                                <th>Total</th>
                                <th>Paid</th>
                                <th>Balance</th>
                                <th>Method</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>
                        </thead>


                        <tbody>

                            {filteredBills.map(
                                bill => (

                                    <tr key={bill.BillID}>

                                        <td>
                                            #{bill.BillID}
                                        </td>

                                        <td>
                                            <strong>
                                                {bill.PatientName}
                                            </strong>
                                        </td>

                                        <td>
                                            {new Date(
                                                bill.BillDate
                                            ).toLocaleString()}
                                        </td>

                                        <td>
                                            {bill.Description || "-"}
                                        </td>

                                        <td>
                                            ₹{Number(
                                                bill.TotalAmount
                                            ).toFixed(2)}
                                        </td>

                                        <td>
                                            ₹{Number(
                                                bill.PaidAmount
                                            ).toFixed(2)}
                                        </td>

                                        <td>
                                            ₹{Number(
                                                bill.BalanceAmount
                                            ).toFixed(2)}
                                        </td>

                                        <td>
                                            {bill.PaymentMethod || "-"}
                                        </td>

                                        <td>
                                            <span
                                                className={`status-badge status-${normalize(
                                                    bill.Status
                                                ).replace(
                                                    /\s+/g,
                                                    "-"
                                                )}`}
                                            >
                                                {bill.Status}
                                            </span>
                                        </td>

                                        <td>

                                            <div className="action-buttons">

                                                <button
                                                    className="edit-button"
                                                    onClick={() =>
                                                        openEditForm(
                                                            bill
                                                        )
                                                    }
                                                >
                                                    Edit
                                                </button>

                                                <button
                                                    className="delete-button"
                                                    onClick={() =>
                                                        deleteBill(
                                                            bill.BillID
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

            ))}


            {showForm && (

                <div className="modal-overlay">

                    <div className="modal">

                        <div className="modal-header">

                            <h2>
                                {editingID
                                    ? "Edit Bill"
                                    : "New Bill"}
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

                                    <label>Admission</label>

                                    <select
                                        name="AdmissionID"
                                        value={form.AdmissionID}
                                        onChange={handleChange}
                                    >
                                        <option value="">
                                            None
                                        </option>

                                        {admissions.map(admission => (
                                            <option
                                                key={admission.AdmissionID}
                                                value={admission.AdmissionID}
                                            >
                                                #{admission.AdmissionID}
                                                {" — "}
                                                {admission.PatientName}
                                            </option>
                                        ))}
                                    </select>

                                </div>


                                <div className="form-group">

                                    <label>Bill Date</label>

                                    <input
                                        type="datetime-local"
                                        name="BillDate"
                                        value={form.BillDate}
                                        onChange={handleChange}
                                        required
                                    />

                                </div>


                                <div className="form-group">

                                    <label>Total Amount</label>

                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        name="TotalAmount"
                                        value={form.TotalAmount}
                                        onChange={handleChange}
                                        required
                                    />

                                </div>


                                <div className="form-group">

                                    <label>Paid Amount</label>

                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        name="PaidAmount"
                                        value={form.PaidAmount}
                                        onChange={handleChange}
                                    />

                                </div>


                                <div className="form-group">

                                    <label>
                                        Payment Method
                                    </label>

                                    <select
                                        name="PaymentMethod"
                                        value={form.PaymentMethod}
                                        onChange={handleChange}
                                    >
                                        <option value="">
                                            Select Method
                                        </option>

                                        <option value="Cash">
                                            Cash
                                        </option>

                                        <option value="Card">
                                            Card
                                        </option>

                                        <option value="UPI">
                                            UPI
                                        </option>

                                        <option value="Insurance">
                                            Insurance
                                        </option>

                                        <option value="Bank Transfer">
                                            Bank Transfer
                                        </option>
                                    </select>

                                </div>


                                <div className="form-group form-full">

                                    <label>Description</label>

                                    <textarea
                                        name="Description"
                                        value={form.Description}
                                        onChange={handleChange}
                                        rows="4"
                                    />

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
                                    {saving
                                        ? "Saving..."
                                        : "Save Bill"}
                                </button>

                            </div>

                        </form>

                    </div>

                </div>

            )}

        </div>
    );
}


export default Billing;