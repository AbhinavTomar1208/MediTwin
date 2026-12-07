import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { Link } from "react-router-dom";


function Login() {

    const { login } = useAuth();

    const [email, setEmail] =
        useState("");

    const [password, setPassword] =
        useState("");

    const [error, setError] =
        useState("");

    const [busy, setBusy] =
        useState(false);

    const [showPassword, setShowPassword] =
        useState(false);

    const [focusedField, setFocusedField] =
        useState("");


    const submit = async (event) => {

        event.preventDefault();

        setBusy(true);
        setError("");


        try {

            await login(
                email,
                password
            );

        } catch (err) {

            setError(
                err.response?.data?.message ||
                err.message ||
                "Unable to sign in"
            );

        } finally {

            setBusy(false);
        }
    };


    return (
        <main className="login-page">

            <div className="login-art">

                <span className="eyebrow">
                    MEDITWIN / HOSPITAL INTELLIGENCE
                </span>

                <h1>
                    One intelligent workspace for your hospital.
                </h1>

                <p>
                    Coordinate clinical capacity,
                    patients, staff, beds and inventory
                    using real-time hospital data and
                    predictive intelligence.
                </p>

                <div className="login-orbit">
                    <span>Secure</span>
                    <span>Multi-hospital</span>
                    <span>AI powered</span>
                </div>

            </div>


            <form
                className="login-card"
                onSubmit={submit}
            >

                <span className="panel-kicker">
                    SECURE ACCESS
                </span>

                <h2>
                    Welcome back
                </h2>

                <p>
                    Sign in to your hospital workspace.
                </p>


                <label>

                    Email

                    <input
                        type="email"
                        className={focusedField === "email" ? "is-focused" : ""}
                        value={email}
                        onFocus={() => setFocusedField("email")}
                        onBlur={() => setFocusedField("")}
                        onChange={(event) =>
                            setEmail(
                                event.target.value
                            )
                        }
                        autoComplete="email"
                        required
                    />

                </label>


                <label>

                    Password

                    <div className="password-field">
                    <input
                        type={showPassword ? "text" : "password"}
                        className={focusedField === "password" ? "is-focused" : ""}
                        value={password}
                        onFocus={() => setFocusedField("password")}
                        onBlur={() => setFocusedField("")}
                        onChange={(event) =>
                            setPassword(
                                event.target.value
                            )
                        }
                        autoComplete="current-password"
                        required
                    />
                    <button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button>
                    </div>

                </label>


                {error && (
                    <div className="error-message">
                        {error}
                    </div>
                )}


                <button
                    className="primary-button"
                    type="submit"
                    disabled={busy}
                >
                    {busy
                        ? "Authenticating..."
                        : "Enter workspace"}
                </button>

                <p className="auth-switch">
                    New to MediTwin? <Link to="/signup">Create a workspace</Link>
                </p>

            </form>

        </main>
    );
}


export default Login;