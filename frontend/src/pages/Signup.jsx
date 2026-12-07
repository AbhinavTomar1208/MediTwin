import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../services/api";

function Signup() {
    const navigate = useNavigate();
    const [form, setForm] = useState({ hospitalName: "", fullName: "", email: "", password: "" });
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [busy, setBusy] = useState(false);

    const update = (event) => setForm({ ...form, [event.target.name]: event.target.value });
    const submit = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
            const response = await api.post("/auth/signup", form);
            setSuccess(response.data.message);
            window.setTimeout(() => navigate("/login"), 900);
        } catch (err) {
            setError(err.response?.data?.message || "Unable to create workspace");
        } finally {
            setBusy(false);
        }
    };

    return <main className="auth-page">
        <Link className="auth-brand" to="/">Medi<span>Twin</span></Link>
        <section className="auth-shell">
            <div className="auth-aside"><p className="eyebrow">A CLEARER WAY TO OPERATE</p><h1>Build your<br /><em>hospital twin.</em></h1><p>Bring every operational signal into focus, then give your teams the confidence to move.</p><div className="auth-note"><span>01</span><p>One workspace for the whole hospital.</p></div></div>
            <form className="auth-card" onSubmit={submit}><p className="eyebrow">CREATE WORKSPACE</p><h2>Start with the basics.</h2><p className="auth-muted">Create an administrator account for your hospital.</p>
                <label>Hospital name<input name="hospitalName" value={form.hospitalName} onChange={update} required /></label>
                <label>Your full name<input name="fullName" value={form.fullName} onChange={update} required /></label>
                <label>Work email<input type="email" name="email" value={form.email} onChange={update} required /></label>
                <label>Password<input type="password" name="password" value={form.password} onChange={update} minLength="8" required /><small>Use at least 8 characters.</small></label>
                {error && <div className="error-message">{error}</div>}{success && <div className="success-message">{success}</div>}
                <button className="primary-button auth-submit" disabled={busy}>{busy ? "Creating workspace..." : "Create workspace ↗"}</button>
                <p className="auth-switch">Already have access? <Link to="/login">Sign in</Link></p>
            </form>
        </section>
    </main>;
}

export default Signup;
