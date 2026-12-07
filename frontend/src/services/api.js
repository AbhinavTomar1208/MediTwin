import axios from "axios";
import { getToken, clearSession } from "./auth";

const api = axios.create({
    baseURL:
        import.meta.env.VITE_API_URL ||
        "http://localhost:5000/api",

    headers: {
        "Content-Type": "application/json"
    }
});


// =====================================================
// ATTACH JWT TO EVERY AUTHENTICATED REQUEST
// =====================================================

api.interceptors.request.use(
    (config) => {

        const token = getToken();

        if (token) {
            config.headers.Authorization =
                `Bearer ${token}`;
        }

        // IMPORTANT:
        // Do NOT send HospitalID.
        //
        // Backend obtains HospitalID from the verified JWT:
        //
        // req.user.hospitalId

        return config;
    },

    (error) => Promise.reject(error)
);


// =====================================================
// HANDLE EXPIRED / INVALID SESSION
// =====================================================

api.interceptors.response.use(
    (response) => response,

    (error) => {

        if (error.response?.status === 401) {

            clearSession();

            // Don't redirect when the failed request
            // is the login request itself.
            if (
                !error.config?.url?.includes("/auth/login") &&
                window.location.pathname !== "/login"
            ) {
                window.location.href = "/login";
            }
        }

        return Promise.reject(error);
    }
);


export default api;