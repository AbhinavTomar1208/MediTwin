const express = require("express");
const cors = require("cors");

require("dotenv").config();

const app = express();

// =====================================================
// ROUTES
// =====================================================

const authRoutes = require("./routes/auth");
const platformRoutes = require("./routes/platform");

const patientsRouter = require("./routes/patients");
const doctorsRouter = require("./routes/doctors");
const departmentsRouter = require("./routes/departments");
const bedsRouter = require("./routes/beds");
const appointmentsRouter = require("./routes/appointments");
const admissionsRouter = require("./routes/admissions");
const emergencyVisitsRouter = require("./routes/emergencyVisits");
const icuRecordsRouter = require("./routes/icuRecords");
const medicinesRouter = require("./routes/medicines");
const medicineTransactionsRouter =
    require("./routes/medicineTransactions");
const staffRouter = require("./routes/staff");
const dashboardRouter = require("./routes/dashboard");
const billingRoutes = require("./routes/billing");
const labTestRoutes = require("./routes/labTests");
const predictionsRouter = require("./routes/predictions");
const analyticsRouter = require("./routes/analytics");
const alertsRouter = require("./routes/alerts");
const mlRoutes = require("./routes/mlRoutes");
const operationsRouter = require("./routes/operations");
const { startDailyRetrainingScheduler } = require("./services/dailyRetrainingScheduler");


// =====================================================
// AUTHENTICATION MIDDLEWARE
// =====================================================

const {
    authenticate
} = require("./middleware/auth");


// =====================================================
// GLOBAL MIDDLEWARE
// =====================================================

app.use(cors());

app.use(express.json());


// =====================================================
// REQUEST LOGGER
// =====================================================

app.use((req, res, next) => {

    const start = Date.now();

    res.on("finish", () => {

        const duration =
            Date.now() - start;

        console.log(
            `${req.method} ${req.originalUrl} - ${res.statusCode} - ${duration} ms`
        );
    });

    next();
});


// =====================================================
// PUBLIC ROUTES
// =====================================================

// Real database-backed authentication.
//
// IMPORTANT:
// This must remain before:
// app.use("/api", authenticate);
//
// Otherwise users would need a JWT before they could log in.

app.use(
    "/api/auth",
    authRoutes
);


// =====================================================
// PLATFORM ROUTES
// =====================================================
//
// platform.js performs authentication on its protected
// endpoints itself.
//
// Keep this before the global /api authentication
// middleware.
// =====================================================

app.use(
    "/api/platform",
    platformRoutes
);


// =====================================================
// PROTECT ALL REMAINING /api ROUTES
// =====================================================
//
// From this point forward every /api request must have
// a valid JWT.
//
// HospitalID is derived from:
//
// req.user.hospitalId
//
// Never trust HospitalID supplied through:
// - req.body
// - req.query
// - request headers
// =====================================================

app.use(
    "/api",
    authenticate
);


// =====================================================
// PATIENTS
// =====================================================

app.use(
    "/api/patients",
    patientsRouter
);


// =====================================================
// DOCTORS
// =====================================================

app.use(
    "/api/doctors",
    doctorsRouter
);


// =====================================================
// DEPARTMENTS
// =====================================================

app.use(
    "/api/departments",
    departmentsRouter
);


// =====================================================
// BEDS
// =====================================================

app.use(
    "/api/beds",
    bedsRouter
);


// =====================================================
// APPOINTMENTS
// =====================================================

app.use(
    "/api/appointments",
    appointmentsRouter
);


// =====================================================
// ADMISSIONS
// =====================================================

app.use(
    "/api/admissions",
    admissionsRouter
);


// =====================================================
// EMERGENCY VISITS
// =====================================================

app.use(
    "/api/emergency-visits",
    emergencyVisitsRouter
);


// =====================================================
// ICU RECORDS
// =====================================================

app.use(
    "/api/icu-records",
    icuRecordsRouter
);


// =====================================================
// MEDICINES
// =====================================================

app.use(
    "/api/medicines",
    medicinesRouter
);


// =====================================================
// MEDICINE TRANSACTIONS
// =====================================================

app.use(
    "/api/medicine-transactions",
    medicineTransactionsRouter
);


// =====================================================
// STAFF
// =====================================================

app.use(
    "/api/staff",
    staffRouter
);


// =====================================================
// DASHBOARD
// =====================================================

app.use(
    "/api/dashboard",
    dashboardRouter
);


// =====================================================
// BILLING
// =====================================================

app.use(
    "/api/billing",
    billingRoutes
);


// =====================================================
// LAB TESTS
// =====================================================

app.use(
    "/api/lab-tests",
    labTestRoutes
);


// =====================================================
// RULE-BASED / HISTORICAL PREDICTIONS
// =====================================================

app.use(
    "/api/predictions",
    predictionsRouter
);


// =====================================================
// ANALYTICS
// =====================================================

app.use(
    "/api/analytics",
    analyticsRouter
);


// =====================================================
// ALERTS
// =====================================================

app.use(
    "/api/alerts",
    alertsRouter
);


// =====================================================
// MACHINE LEARNING
// =====================================================
//
// Node forwards requests to the FastAPI ML service.
//
// Hospital identity must always originate from the
// authenticated JWT.
// =====================================================

app.use(
    "/api/ml-predictions",
    mlRoutes
);

app.use(
    "/api/operations",
    operationsRouter
);


// =====================================================
// HOME / HEALTH ROUTE
// =====================================================
//
// Does not expose database/schema information.
// =====================================================

app.get("/", (req, res) => {

    return res.status(200).json({
        success: true,
        service: "MediTwin Backend",
        status: "running"
    });
});


// =====================================================
// API 404 HANDLER
// =====================================================

app.use("/api", (req, res) => {

    return res.status(404).json({
        success: false,
        message: "API endpoint not found"
    });
});


// =====================================================
// GLOBAL ERROR HANDLER
// =====================================================

app.use((err, req, res, next) => {

    console.error(
        "Unhandled server error:",
        err
    );

    if (res.headersSent) {
        return next(err);
    }

    return res.status(500).json({
        success: false,
        message: "Internal server error"
    });
});


// =====================================================
// START SERVER
// =====================================================

const PORT =
    process.env.PORT || 5000;

app.listen(PORT, () => {

    console.log(
        `MediTwin server running on port ${PORT}`
    );

    startDailyRetrainingScheduler();
});