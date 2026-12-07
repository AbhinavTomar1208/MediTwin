import { NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useAlerts } from "../context/AlertContext";


// ======================================================
// SIDEBAR MENU
// ======================================================

const menuSections = [

    // ==================================================
    // OVERVIEW
    // ==================================================

    {
        title: "OVERVIEW",

        items: [
            {
                name: "Dashboard",
                path: "/"
            },
            {
                name: "Hospitals",
                path: "/hospitals"
            }
        ]
    },


    // ==================================================
    // HOSPITAL
    // ==================================================

    {
        title: "HOSPITAL",

        items: [

            {
                name: "Patients",
                path: "/patients"
            },

            {
                name: "Doctors",
                path: "/doctors"
            },

            {
                name: "Departments",
                path: "/departments"
            },

            {
                name: "Appointments",
                path: "/appointments"
            },

            {
                name: "Admissions",
                path: "/admissions"
            }

        ]
    },


    // ==================================================
    // CLINICAL
    // ==================================================

    {
        title: "CLINICAL",

        items: [

            {
                name: "Emergency",
                path: "/emergency"
            },

            {
                name: "ICU",
                path: "/icu"
            },

            {
                name: "Lab Tests",
                path: "/lab-tests"
            }

        ]
    },


    // ==================================================
    // RESOURCES
    // ==================================================

    {
        title: "RESOURCES",

        items: [

            {
                name: "Beds",
                path: "/beds"
            },

            {
                name: "Staff",
                path: "/staff"
            },

            {
                name: "Medicines",
                path: "/medicines"
            }

        ]
    },


    // ==================================================
    // FINANCE
    // ==================================================

    {
        title: "FINANCE",

        items: [

            {
                name: "Billing & Payments",
                path: "/billing"
            }

        ]
    },


    // ==================================================
    // INTELLIGENCE
    // ==================================================

    {
        title: "INTELLIGENCE",

        items: [

            {
                name: "Predictions",
                path: "/predictions"
            },

            {
                name: "Analytics",
                path: "/analytics"
            },

            {
                name: "Alerts",
                path: "/alerts"
            },

            {
                name: "Digital Twin",
                path: "/digital-twin"
            }

        ]
    }

];


// ======================================================
// SIDEBAR
// ======================================================

function Sidebar() {
    const { user, logout } = useAuth();
    const { unreadCount, criticalCount, openAlertCenter } = useAlerts();

    return (

        <aside className="sidebar">


            {/* =========================================
                BRAND
            ========================================== */}

            <div className="brand">

                <h2>
                    MediTwin
                </h2>

                <span>
                    Hospital Intelligence
                </span>

                <div className="hospital-chip" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                        <strong>{user?.hospitalName}</strong>
                        <small>{user?.role?.replaceAll("_", " ")}</small>
                    </div>
                    <button
                        type="button"
                        onClick={openAlertCenter}
                        style={{
                            background: criticalCount > 0 ? "rgba(239, 68, 68, 0.2)" : "rgba(255, 255, 255, 0.1)",
                            border: `1px solid ${criticalCount > 0 ? "rgba(239, 68, 68, 0.4)" : "rgba(255, 255, 255, 0.15)"}`,
                            borderRadius: "8px",
                            padding: "4px 8px",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "4px",
                            color: "#ffffff"
                        }}
                        title="Open Live Alert Center"
                    >
                        <span>🔔</span>
                        {unreadCount > 0 && (
                            <span style={{
                                background: criticalCount > 0 ? "#ef4444" : "#f59e0b",
                                color: "#ffffff",
                                fontSize: "10px",
                                fontWeight: "700",
                                padding: "1px 5px",
                                borderRadius: "10px"
                            }}>
                                {unreadCount}
                            </span>
                        )}
                    </button>
                </div>

            </div>


            {/* =========================================
                NAVIGATION
            ========================================== */}

            <nav className="sidebar-nav">


                {menuSections.map(
                    (section) => (

                        <div
                            className="nav-section"
                            key={section.title}
                        >


                            {/* SECTION TITLE */}

                            <p className="nav-section-title">

                                {section.title}

                            </p>


                            {/* ITEMS */}

                            {section.items.map(
                                (item) => (

                                    <NavLink

                                        key={item.name}

                                        to={item.path}

                                        end={
                                            item.path === "/"
                                        }

                                        className={({
                                            isActive
                                        }) =>

                                            isActive

                                                ? "nav-item active"

                                                : "nav-item"
                                        }
                                        style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                                    >

                                        <span>{item.name}</span>
                                        {item.name === "Alerts" && unreadCount > 0 && (
                                            <span style={{
                                                background: criticalCount > 0 ? "#ef4444" : "#f59e0b",
                                                color: "#ffffff",
                                                fontSize: "10px",
                                                fontWeight: "700",
                                                padding: "2px 6px",
                                                borderRadius: "10px"
                                            }}>
                                                {unreadCount}
                                            </span>
                                        )}

                                    </NavLink>

                                )
                            )}


                        </div>

                    )
                )}


            </nav>

            <button className="sidebar-logout" type="button" onClick={logout}>Sign out</button>


        </aside>
    );
}


// ======================================================
// EXPORT
// ======================================================

export default Sidebar;