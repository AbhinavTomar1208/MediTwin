# MediTwin platform architecture

## Runtime shape

- React/Vite is the hospital operations console.
- Express is the API boundary. Every authenticated request carries a signed session with `hospitalId` and `role`; production CRUD queries should add `WHERE HospitalID = @hospitalId`.
- The ML service owns forecasting and explainability. SHAP provides global feature contribution and LIME provides per-prediction local explanations.
- SSE at `/api/platform/events` provides a lightweight real-time telemetry channel. Move to Pub/Sub plus WebSockets when the service is horizontally scaled.

## Cloud SQL

The current CRUD routes use `mssql`, so deploy them against Azure SQL or SQL Server on a managed cloud service. If Google Cloud SQL is required, migrate the SQL dialect and driver to PostgreSQL (`pg`) as a separate compatibility task; Cloud SQL does not provide a SQL Server engine. Set `DB_SERVER`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD`, and `DB_ENCRYPT=true` in production and replace trusted Windows authentication.

## Deployment contract

Frontend: `npm run build`, serve `frontend/dist` from a CDN or static host, and set `VITE_API_URL` to the HTTPS API URL. Backend: `npm start` with `PORT`, `AUTH_SECRET`, and managed database settings. ML: run `uvicorn api:app --host 0.0.0.0 --port 8000` with `ML_API_URL` pointing at its private service URL.

## Nightly model refresh

The backend schedules a hospital-scoped model refresh at local midnight while it is running. It checks each active hospital's training readiness and only trains models with at least the configured minimum usable history; the SQL application lock prevents overlapping refreshes across backend instances. Set the backend host's `TZ` to the intended hospital operating timezone. Set `RETRAIN_ENABLED=false` to disable the schedule. The backend, Azure SQL connection, and ML service must be available at the scheduled time; missed runs are not replayed automatically.

## Evaluation and research results

Evaluate with a frozen time-based test split per hospital: MAE/RMSE for admissions, ICU, bed, emergency, and medicine forecasts; calibration and AUROC for risk outputs; SHAP/LIME stability across hospitals; simulation error against held-out operational outcomes; and p95 API/event latency. Report baseline versus MediTwin, confidence intervals, subgroup performance, resource utilization change, and clinician acceptance. Do not claim clinical benefit until prospective validation and ethics/privacy review are complete.
