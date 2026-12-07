const SESSION_KEY = "meditwin-session";


export function getSession() {

    try {

        const value =
            localStorage.getItem(SESSION_KEY);

        if (!value) {
            return null;
        }

        return JSON.parse(value);

    } catch (error) {

        console.error(
            "Unable to read MediTwin session:",
            error
        );

        return null;
    }
}


export function setSession(session) {

    localStorage.setItem(
        SESSION_KEY,
        JSON.stringify(session)
    );
}


export function clearSession() {

    localStorage.removeItem(
        SESSION_KEY
    );
}


export function getToken() {

    return getSession()?.token || "";
}