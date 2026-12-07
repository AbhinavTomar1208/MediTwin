import { Routes, Route } from "react-router-dom";

import Sidebar from "./components/Sidebar";
import AlertNotificationCenter from "./components/AlertNotificationCenter";

import Dashboard from "./pages/Dashboard";
import Hospitals from "./pages/Hospitals";
import Patients from "./pages/Patients";
import Doctors from "./pages/Doctors";
import Departments from "./pages/Departments";
import Beds from "./pages/Beds";
import Appointments from "./pages/Appointments";
import Admissions from "./pages/Admissions";
import Emergency from "./pages/Emergency";
import ICU from "./pages/ICU";
import Staff from "./pages/Staff";
import Medicines from "./pages/Medicines";
import Billing from "./pages/Billing";
import LabTests from "./pages/LabTests";

import Predictions from "./pages/Predictions";
import Analytics from "./pages/Analytics";
import Alerts from "./pages/Alerts";
import DigitalTwin from "./pages/DigitalTwin";
import Login from "./pages/Login";
import Home from "./pages/Home";
import Signup from "./pages/Signup";
import { useAuth } from "./context/AuthContext";


import ComingSoon from "./pages/ComingSoon";


function App() {
    const { user } = useAuth();

    if (!user) {
        return (
            <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/signup" element={<Signup />} />
                <Route path="/login" element={<Login />} />
                <Route path="*" element={<Login />} />
            </Routes>
        );
    }

    return (

        <div className="app-layout">

            <Sidebar />
            <AlertNotificationCenter />

            <main className="main-content">

                <Routes>

                    <Route
                        path="/login"
                        element={<Dashboard />}
                    />

                    <Route
                        path="/"
                        element={<Dashboard />}
                    />

                    <Route
                        path="/hospitals"
                        element={<Hospitals />}
                    />

                    <Route
                        path="/patients"
                        element={<Patients />}
                    />

                    <Route
                        path="/doctors"
                        element={<Doctors />}
                    />

                    <Route
                        path="/departments"
                        element={<Departments />}
                    />

                    <Route
                        path="/appointments"
                        element={<Appointments />}
                    />

                    <Route
                        path="/admissions"
                        element={<Admissions />}
                    />

                    <Route
                        path="/emergency"
                        element={<Emergency />}
                    />

                    <Route
                        path="/icu"
                        element={<ICU />}
                    />

                    <Route
                        path="/lab-tests"
                        element={<LabTests />}
                    />

                    <Route
                        path="/beds"
                        element={<Beds />}
                    />

                    <Route
                        path="/staff"
                        element={<Staff />}
                    />

                    <Route
                        path="/medicines"
                        element={<Medicines />}
                    />

                    <Route
                        path="/billing"
                        element={<Billing />}
                    />


                    {/* ===============================
                        INTELLIGENCE
                    ================================ */}

                    <Route
                        path="/predictions"
                        element={<Predictions />}
                    />

                    <Route
                        path="/analytics"
                        element={<Analytics />}
                    />


                    <Route
    path="/alerts"
    element={<Alerts />}
/>

                    <Route
                        path="/digital-twin"
                        element={<DigitalTwin />}
                    />


                    <Route
                        path="*"
                        element={
                            <ComingSoon title="Page Not Found" />
                        }
                    />

                </Routes>

            </main>

        </div>
    );
}


export default App;