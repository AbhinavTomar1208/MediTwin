const express = require("express");
const router = express.Router();

const {
    getModelStatus,
    getDailyPredictionStatus,
    refreshDailyPredictions,
    getTrainingReadiness,
    getTrainingSchedule,
    getAllPredictions,
    getAdmissionPrediction,
    getICUPrediction,
    getBedPrediction,
    getMedicinePrediction,
    getEmergencyPrediction,
    getDiseasePrediction,
    getPredictionExplanation,
    trainModel
} = require("../controllers/mlController");

// Model & daily cache status
router.get("/models/status", getModelStatus);
router.get("/daily-status", getDailyPredictionStatus);
router.post("/daily-refresh", refreshDailyPredictions);

router.get("/training/readiness", getTrainingReadiness);
router.get("/training/schedule", getTrainingSchedule);
router.post("/training/:modelType", trainModel);

// Explainability (Counterfactual, Sensitivity, SHAP, LIME)
router.get("/explain/:modelType", getPredictionExplanation);

// All predictions (sequential once-daily)
router.get("/", getAllPredictions);

// Individual predictions (once-daily cached)
router.get("/admissions", getAdmissionPrediction);
router.get("/icu", getICUPrediction);
router.get("/beds", getBedPrediction);
router.get("/medicines", getMedicinePrediction);
router.get("/emergency", getEmergencyPrediction);
router.get("/disease", getDiseasePrediction);

module.exports = router;
