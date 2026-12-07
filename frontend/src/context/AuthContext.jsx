import {
    createContext,
    useContext,
    useState
} from "react";

import api from "../services/api";

import {
    clearSession,
    getSession,
    setSession
} from "../services/auth";


const AuthContext =
    createContext(null);


export function AuthProvider({ children }) {

    const [session, setSessionState] =
        useState(() => getSession());


    // =================================================
    // LOGIN
    // =================================================

    const login = async (email, password) => {

        const response =
            await api.post(
                "/auth/login",
                {
                    email: email.trim(),
                    password
                }
            );


        const data =
            response.data;


        if (
            !data?.success ||
            !data?.token ||
            !data?.user
        ) {
            throw new Error(
                "Invalid login response"
            );
        }


        const newSession = {
            token: data.token,
            user: data.user
        };


        setSession(newSession);

        setSessionState(newSession);


        return newSession;
    };

    const signup = async (details) => {
        const response = await api.post("/auth/signup", details);
        return response.data;
    };


    // =================================================
    // LOGOUT
    // =================================================

    const logout = () => {

        clearSession();

        setSessionState(null);
    };


    return (
        <AuthContext.Provider
            value={{
                user:
                    session?.user || null,

                token:
                    session?.token || null,

                isAuthenticated:
                    Boolean(
                        session?.token &&
                        session?.user
                    ),

                login,
                signup,
                logout
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}


// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {

    return useContext(
        AuthContext
    );
}