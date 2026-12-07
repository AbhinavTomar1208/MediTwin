const jwt = require("jsonwebtoken");

function authenticate(req, res, next) {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        const token = authHeader.substring(7);

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        if (!decoded.userId || !decoded.hospitalId) {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication token"
            });
        }

        /*
         * IMPORTANT:
         * HospitalID comes ONLY from the verified JWT.
         *
         * Never use:
         * req.headers["x-hospital-id"]
         */
        req.user = {
            userId: decoded.userId,
            hospitalId: decoded.hospitalId,
            role: decoded.role,
            name: decoded.name,
            email: decoded.email
        };

        // Keep this temporarily because your existing routes
        // may already expect req.hospitalId.
        req.hospitalId = decoded.hospitalId;

        next();

    } catch (error) {
        return res.status(401).json({
            success: false,
            message:
                error.name === "TokenExpiredError"
                    ? "Session expired"
                    : "Invalid authentication token"
        });
    }
}


function authorize(...roles) {
    return (req, res, next) => {

        if (!req.user) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "Your role cannot perform this action"
            });
        }

        next();
    };
}


module.exports = {
    authenticate,
    authorize
};