const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const { sql, poolPromise } = require("../config/db");

const router = express.Router();


/* ============================================================
   SIGN UP
   POST /api/auth/signup
   ============================================================ */

router.post("/signup", async (req, res) => {
    let transaction;
    let transactionStarted = false;

    try {
        const {
            hospitalName,
            fullName,
            email,
            password
        } = req.body;

        if (!hospitalName || !fullName || !email || !password) {
            return res.status(400).json({
                success: false,
                message: "Hospital name, full name, email and password are required"
            });
        }

        if (String(password).length < 8) {
            return res.status(400).json({
                success: false,
                message: "Password must be at least 8 characters"
            });
        }

        const normalizedEmail = String(email).trim().toLowerCase();
        const pool = await poolPromise;
        const existing = await pool.request()
            .input("Email", sql.NVarChar(150), normalizedEmail)
            .query("SELECT TOP 1 UserID FROM dbo.Users WHERE LOWER(Email) = @Email");

        if (existing.recordset.length > 0) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists"
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);
        transaction = new sql.Transaction(pool);
        await transaction.begin();
        transactionStarted = true;

        const hospitalResult = await transaction.request()
            .input("HospitalName", sql.NVarChar(200), String(hospitalName).trim())
            .query(`
                INSERT INTO dbo.Hospitals (HospitalName, Status)
                OUTPUT INSERTED.HospitalID
                VALUES (@HospitalName, 'Active')
            `);

        const hospitalId = hospitalResult.recordset[0].HospitalID;
        await transaction.request()
            .input("HospitalID", sql.Int, hospitalId)
            .input("FullName", sql.NVarChar(150), String(fullName).trim())
            .input("Email", sql.NVarChar(150), normalizedEmail)
            .input("PasswordHash", sql.NVarChar(255), passwordHash)
            .query(`
                INSERT INTO dbo.Users
                    (HospitalID, FullName, Email, PasswordHash, Role, Status)
                VALUES
                    (@HospitalID, @FullName, @Email, @PasswordHash, 'Admin', 'Active')
            `);

        await transaction.commit();

        return res.status(201).json({
            success: true,
            message: "Workspace created. You can now sign in."
        });
    } catch (error) {
        if (transactionStarted && transaction?._aborted !== true) {
            try {
                await transaction.rollback();
            } catch (rollbackError) {
                console.error("Signup rollback error:", rollbackError);
            }
        }

        console.error("Signup error:", error.code || error.message);
        return res.status(500).json({
            success: false,
            message: "Unable to create workspace. Verify the Azure SQL schema and connection settings."
        });
    }
});


/* ============================================================
   LOGIN
   POST /api/auth/login
   ============================================================ */

router.post("/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required"
            });
        }

        const normalizedEmail =
            String(email).trim().toLowerCase();

        const pool = await poolPromise;

        const result = await pool
            .request()
            .input(
                "Email",
                sql.NVarChar(150),
                normalizedEmail
            )
            .query(`
                SELECT
                    u.UserID,
                    u.HospitalID,
                    u.FullName,
                    u.Email,
                    u.PasswordHash,
                    u.Role,
                    u.Status AS UserStatus,

                    h.HospitalName,
                    h.Status AS HospitalStatus

                FROM dbo.Users u

                INNER JOIN dbo.Hospitals h
                    ON h.HospitalID = u.HospitalID

                WHERE LOWER(u.Email) = @Email
            `);

        if (result.recordset.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        const user = result.recordset[0];

        if (user.UserStatus !== "Active") {
            return res.status(403).json({
                success: false,
                message: "User account is inactive"
            });
        }

        if (user.HospitalStatus !== "Active") {
            return res.status(403).json({
                success: false,
                message: "Hospital account is inactive"
            });
        }

        const passwordMatches =
            await bcrypt.compare(
                password,
                user.PasswordHash
            );

        if (!passwordMatches) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        const payload = {
            userId: user.UserID,
            hospitalId: user.HospitalID,
            role: user.Role,
            name: user.FullName,
            email: user.Email
        };

        const token = jwt.sign(
            payload,
            process.env.JWT_SECRET,
            {
                expiresIn:
                    process.env.JWT_EXPIRES_IN || "8h"
            }
        );

        return res.json({
            success: true,

            token,

            user: {
                userId: user.UserID,
                name: user.FullName,
                email: user.Email,
                role: user.Role,

                hospitalId: user.HospitalID,
                hospitalName: user.HospitalName
            }
        });

    } catch (error) {
        console.error("Login error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to login"
        });
    }
});


module.exports = router;