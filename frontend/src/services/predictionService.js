import api from "./api";

export const getAllPredictions = async (force = false) => {
    const response = await api.get(`/ml-predictions${force ? "?force=true" : ""}`);
    return response.data;
};

export const getDailyPredictionStatus = async () => {
    const response = await api.get("/ml-predictions/daily-status");
    return response.data;
};

export const refreshDailyPredictions = async () => {
    const response = await api.post("/ml-predictions/daily-refresh");
    return response.data;
};

export const getModelStatus = async () => {
    const response = await api.get("/ml-predictions/models/status");
    return response.data;
};

export const getAdmissionPrediction = async (force = false) => {
    const response = await api.get(`/ml-predictions/admissions${force ? "?force=true" : ""}`);
    return response.data;
};

export const getICUPrediction = async (force = false) => {
    const response = await api.get(`/ml-predictions/icu${force ? "?force=true" : ""}`);
    return response.data;
};

export const getBedPrediction = async (force = false) => {
    const response = await api.get(`/ml-predictions/beds${force ? "?force=true" : ""}`);
    return response.data;
};

export const getMedicinePrediction = async (force = false) => {
    const response = await api.get(`/ml-predictions/medicines${force ? "?force=true" : ""}`);
    return response.data;
};

export const getEmergencyPrediction = async (force = false) => {
    const response = await api.get(`/ml-predictions/emergency${force ? "?force=true" : ""}`);
    return response.data;
};

export const getDiseasePrediction = async (force = false) => {
    const response = await api.get(`/ml-predictions/disease${force ? "?force=true" : ""}`);
    return response.data;
};

export const getExplanation = async (modelType = "admission", method = "counterfactual") => {
    const response = await api.get(
        `/ml-predictions/explain/${modelType}?method=${encodeURIComponent(method)}`
    );
    return response.data;
};

export const getDoctorSchedule = async () => {
    const response = await api.get("/operations/doctor-schedule");
    return response.data;
};

export const autoBalanceDoctorSchedule = async () => {
    const response = await api.post("/operations/doctor-schedule/auto-balance");
    return response.data;
};

export const updateDoctorScheduleSlot = async (slotKey, doctorId, action) => {
    const response = await api.put("/operations/doctor-schedule/slot", {
        slotKey,
        doctorId,
        action
    });
    return response.data;
};

export const sendStaffingAlert = async (payload) => {
    const response = await api.post("/operations/staffing-alert", payload);
    return response.data;
};
