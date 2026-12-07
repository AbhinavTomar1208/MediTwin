const axios = require("axios");
const { sql, poolPromise } = require("../config/db");

const ML_API_URL = process.env.ML_API_URL || "http://127.0.0.1:8000";
const MODEL_TYPES = ["admission", "icu", "bed", "medicine", "emergency"];
const ENABLED = String(process.env.RETRAIN_ENABLED || "true").toLowerCase() !== "false";
const REQUEST_TIMEOUT = 10 * 60 * 1000;

let scheduledTimer = null;
let running = false;

function delayToLocalMidnight(now = new Date()) {
    const nextMidnight = new Date(now);
    nextMidnight.setHours(24, 0, 0, 0);
    return nextMidnight.getTime() - now.getTime();
}

function getScheduleStatus(now = new Date()) {
    const nextMidnight = new Date(now);
    nextMidnight.setHours(24, 0, 0, 0);

    return {
        enabled: ENABLED,
        cadence: "daily",
        localTime: "00:00",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        nextRunAt: nextMidnight.toISOString()
    };
}

async function retrainEligibleModels() {
    if (running) {
        console.warn("Scheduled model refresh skipped because the previous run is still active.");
        return;
    }

    running = true;
    let lockTransaction = null;
    let lockAcquired = false;

    try {
        const pool = await poolPromise;
        lockTransaction = new sql.Transaction(pool);
        await lockTransaction.begin();
        const lockResult = await lockTransaction.request().query(`
            DECLARE @LockResult INT;
            EXEC @LockResult = sys.sp_getapplock
                @Resource = N'MediTwinDailyModelRetraining',
                @LockMode = N'Exclusive',
                @LockOwner = N'Transaction',
                @LockTimeout = 0;
            SELECT @LockResult AS LockResult;
        `);

        if (Number(lockResult.recordset?.[0]?.LockResult) < 0) {
            console.warn("Midnight model refresh skipped because another backend instance owns the scheduler lock.");
            return;
        }
        lockAcquired = true;

        const hospitalResult = await pool.request().query(`
            SELECT HospitalID
            FROM dbo.Hospitals
            WHERE LOWER(LTRIM(RTRIM(ISNULL(Status, '')))) = 'active'
            ORDER BY HospitalID
        `);
        const hospitals = hospitalResult.recordset || [];
        let trainedCount = 0;
        let skippedCount = 0;
        let failedCount = 0;

        console.log(`Midnight model refresh started for ${hospitals.length} active hospital(s).`);

        for (const hospital of hospitals) {
            const hospitalId = Number(hospital.HospitalID);
            const requestConfig = {
                headers: { "X-Hospital-ID": String(hospitalId) },
                timeout: REQUEST_TIMEOUT
            };

            try {
                const readinessResponse = await axios.get(
                    `${ML_API_URL}/training/readiness`,
                    requestConfig
                );
                const readiness = readinessResponse.data;

                if (!readiness?.success || !readiness.models) {
                    failedCount += 1;
                    console.error(`Readiness unavailable for HospitalID ${hospitalId}; skipping refresh.`);
                    continue;
                }

                for (const modelType of MODEL_TYPES) {
                    const model = readiness.models[modelType];
                    const availableDays = Number(model?.availableDays || 0);
                    const requiredDays = Number(model?.requiredDays || 0);

                    if (!model || requiredDays <= 0 || availableDays < requiredDays) {
                        skippedCount += 1;
                        continue;
                    }

                    try {
                        const result = await axios.post(
                            `${ML_API_URL}/training/${modelType}`,
                            {},
                            requestConfig
                        );

                        if (result.data?.success) {
                            trainedCount += 1;
                            console.log(`Refreshed ${modelType} model for HospitalID ${hospitalId}.`);
                        } else {
                            failedCount += 1;
                            console.error(`Refresh failed for HospitalID ${hospitalId}, model ${modelType}.`);
                        }
                    } catch (error) {
                        if (error.response?.status === 409) {
                            skippedCount += 1;
                            continue;
                        }
                        failedCount += 1;
                        console.error(`Refresh request failed for HospitalID ${hospitalId}, model ${modelType}: ${error.code || "request error"}.`);
                    }
                }

                // After daily training refresh, pre-warm today's once-a-day forecast sequentially
                try {
                    await axios.get(`${ML_API_URL}/predict/all?force=true`, requestConfig);
                    console.log(`Generated daily once-a-day predictions for HospitalID ${hospitalId}.`);
                } catch (predErr) {
                    console.warn(`Daily forecast pre-warm skipped for HospitalID ${hospitalId}: ${predErr.message}`);
                }
            } catch (error) {
                failedCount += 1;
                console.error(`Readiness request failed for HospitalID ${hospitalId}: ${error.code || "request error"}.`);
            }
        }

        console.log(`Midnight model refresh finished. Trained: ${trainedCount}; skipped: ${skippedCount}; failed: ${failedCount}.`);
    } catch (error) {
        console.error(`Midnight model refresh could not run: ${error.code || "database or scheduler error"}.`);
    } finally {
        if (lockTransaction) {
            try {
                if (lockAcquired) {
                    await lockTransaction.commit();
                } else {
                    await lockTransaction.rollback();
                }
            } catch (error) {
                console.error(`Unable to release midnight scheduler lock: ${error.code || "database error"}.`);
            }
        }
        running = false;
    }
}

function scheduleNextMidnight() {
    if (!ENABLED) return;

    const delay = delayToLocalMidnight();
    scheduledTimer = setTimeout(() => {
        scheduleNextMidnight();
        retrainEligibleModels();
    }, delay);

    if (typeof scheduledTimer.unref === "function") {
        scheduledTimer.unref();
    }

    console.log(`Automatic model refresh scheduled for local midnight (TZ=${Intl.DateTimeFormat().resolvedOptions().timeZone}).`);
}

function startDailyRetrainingScheduler() {
    if (!ENABLED) {
        console.log("Automatic model refresh is disabled by RETRAIN_ENABLED.");
        return;
    }

    if (scheduledTimer) return;
    scheduleNextMidnight();
}

module.exports = { startDailyRetrainingScheduler, retrainEligibleModels, delayToLocalMidnight, getScheduleStatus };
