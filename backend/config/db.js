const sql = require("mssql");
require("dotenv").config();

const config = {
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,

    server: process.env.DB_SERVER,
    database: process.env.DB_DATABASE,

    connectionTimeout: 60000,
    requestTimeout: 60000,

    options: {
        encrypt: true,
        trustServerCertificate: false
    },

    pool: {
        max: 20,
        min: 0,
        idleTimeoutMillis: 30000
    }
};


// ============================================================
// RETRY SETTINGS
// ============================================================

const MAX_RETRIES = 5;
const RETRY_DELAY = 5000;


// ============================================================
// CONNECT TO AZURE SQL
// ============================================================

async function connectWithRetry() {

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {

        try {

            console.log(
                `Connecting to Azure SQL... attempt ${attempt}/${MAX_RETRIES}`
            );

            const pool = new sql.ConnectionPool(config);

            await pool.connect();

            console.log("Connected to Azure SQL Server");
            console.log("Database:", process.env.DB_DATABASE);

            return pool;

        } catch (error) {

            console.error(
                `Azure SQL connection attempt ${attempt} failed:`,
                error.code || error.message
            );

            if (attempt === MAX_RETRIES) {

                console.error(
                    "Unable to connect to Azure SQL after all retries."
                );

                throw error;
            }

            console.log(
                `Retrying in ${RETRY_DELAY / 1000} seconds...`
            );

            await new Promise(
                resolve => setTimeout(resolve, RETRY_DELAY)
            );
        }
    }
}


const poolPromise = connectWithRetry();


module.exports = {
    sql,
    poolPromise
};