from datetime import date, datetime, timedelta
import json
import os
import threading
import traceback

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.responses import JSONResponse
import pandas as pd

# ============================================================
# PREDICTION MODULES
# ============================================================

from predict_admission import predict_next_day, load_model as load_admission_model
from predict_icu import predict_icu, load_model as load_icu_model
from predict_bed import predict_bed_utilization, load_model as load_bed_model
from predict_medicine import predict_medicine_demand, load_model as load_medicine_model
from predict_emergency import predict_emergency_load, load_model as load_emergency_model
from predict_disease import predict_disease_trends

# ============================================================
# FEATURE BUILDERS FOR EXPLAINABILITY
# ============================================================

from features import build_daily_dataset, FEATURE_COLUMNS as ADMISSION_FEATURES
from icu_features import build_icu_features, FEATURE_COLUMNS as ICU_FEATURES
from bed_features import build_bed_features, FEATURE_COLUMNS as BED_FEATURES
from medicine_features import build_medicine_features, FEATURE_COLUMNS as MEDICINE_FEATURES
from emergency_features import build_emergency_features, FEATURE_COLUMNS as EMERGENCY_FEATURES

# ============================================================
# MULTI-HOSPITAL MODEL MANAGEMENT
# ============================================================

from model_paths import get_model_status
from training_readiness import get_training_readiness
from training_manager import train_hospital_model
from explainability import explain_prediction


# ============================================================
# FASTAPI APPLICATION
# ============================================================

app = FastAPI(
    title="MediTwin ML API",
    description="Machine Learning Prediction Service for MediTwin",
    version="1.4.0"
)


# ============================================================
# MODEL DISPLAY NAMES & SEQUENTIAL ORDER
# ============================================================

MODEL_NAMES = {
    "admission": "Admission Demand",
    "icu": "ICU Occupancy",
    "bed": "Bed Utilization",
    "medicine": "Medicine Demand",
    "emergency": "Emergency Load",
    "disease": "Disease Trends"
}

PREDICTION_SEQUENCE = [
    ("admissions", predict_next_day),
    ("icu", predict_icu),
    ("beds", predict_bed_utilization),
    ("emergency", predict_emergency_load),
    ("medicines", predict_medicine_demand),
    ("disease", predict_disease_trends),
]

PREDICTION_KEY_BY_ENDPOINT = {
    "admissions": "admissions",
    "icu": "icu",
    "beds": "beds",
    "medicines": "medicines",
    "emergency": "emergency",
    "disease": "disease",
}


# ============================================================
# ONCE-A-DAY PER-HOSPITAL PREDICTION & EXPLANATION CACHE
# ============================================================

CACHE_ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache")
_CACHE_LOCK = threading.Lock()
_HOSPITAL_LOCKS = {}
_MEMORY_DAILY_CACHE = {}      # {(hospital_id, date_str): {models: {...}, explanations: {...}}}


def _today_str():
    return date.today().isoformat()


def _next_midnight_iso():
    now = datetime.now()
    next_mid = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return next_mid.isoformat()


def _get_hospital_lock(hospital_id):
    with _CACHE_LOCK:
        if hospital_id not in _HOSPITAL_LOCKS:
            _HOSPITAL_LOCKS[hospital_id] = threading.Lock()
        return _HOSPITAL_LOCKS[hospital_id]


def _cache_file_path(hospital_id, cache_date):
    hospital_dir = os.path.join(CACHE_ROOT, f"hospital_{hospital_id}")
    os.makedirs(hospital_dir, exist_ok=True)
    return os.path.join(hospital_dir, f"daily_cache_{cache_date}.json")


def _cleanup_old_cache_files(hospital_id, keep_date):
    hospital_dir = os.path.join(CACHE_ROOT, f"hospital_{hospital_id}")
    if not os.path.isdir(hospital_dir):
        return
    keep_name = f"daily_cache_{keep_date}.json"
    for fname in os.listdir(hospital_dir):
        if fname.startswith("daily_cache_") and fname.endswith(".json") and fname != keep_name:
            try:
                os.remove(os.path.join(hospital_dir, fname))
            except OSError:
                pass


def _load_daily_cache(hospital_id, cache_date):
    key = (hospital_id, cache_date)
    if key in _MEMORY_DAILY_CACHE:
        return _MEMORY_DAILY_CACHE[key]

    path = _cache_file_path(hospital_id, cache_date)
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                payload = json.load(f)
                if isinstance(payload, dict):
                    payload.setdefault("models", {})
                    payload.setdefault("explanations", {})
                    _MEMORY_DAILY_CACHE[key] = payload
                    return payload
        except (OSError, json.JSONDecodeError):
            pass

    fresh = {
        "hospitalId": hospital_id,
        "cacheDate": cache_date,
        "models": {},
        "explanations": {},
    }
    _MEMORY_DAILY_CACHE[key] = fresh
    return fresh


def _save_daily_cache(hospital_id, cache_date, cache_obj):
    _MEMORY_DAILY_CACHE[(hospital_id, cache_date)] = cache_obj
    path = _cache_file_path(hospital_id, cache_date)
    tmp_path = f"{path}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(cache_obj, f)
    os.replace(tmp_path, path)
    _cleanup_old_cache_files(hospital_id, cache_date)


def _get_or_compute_prediction(hospital_id, model_key, predict_fn, force=False):
    today = _today_str()
    lock = _get_hospital_lock(hospital_id)

    with lock:
        cache_obj = _load_daily_cache(hospital_id, today)
        existing = cache_obj["models"].get(model_key)

        if not force and existing and "data" in existing:
            return existing["data"], True, existing.get("generatedAt")

        result = predict_fn(hospital_id)
        generated_at = datetime.now().isoformat()
        cache_obj["models"][model_key] = {
            "generatedAt": generated_at,
            "data": result,
        }
        _save_daily_cache(hospital_id, today, cache_obj)
        return result, False, generated_at


# ============================================================
# HOSPITAL ID VALIDATION
# ============================================================

def get_hospital_id(x_hospital_id):
    if x_hospital_id is None:
        raise HTTPException(
            status_code=400,
            detail="X-Hospital-ID header is required"
        )

    try:
        hospital_id = int(x_hospital_id)
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=400,
            detail="Invalid X-Hospital-ID"
        )

    if hospital_id <= 0:
        raise HTTPException(
            status_code=400,
            detail="Invalid X-Hospital-ID"
        )

    return hospital_id


# ============================================================
# EXPLAINABILITY DATA + MODEL CONTEXT LOADER
# ============================================================

def _build_explain_context(hospital_id, model_type):
    if model_type == "admission":
        df = build_daily_dataset(hospital_id)
        if df.empty:
            raise ValueError("No admission history available for explanation")
        model = load_admission_model(hospital_id)
        cols = list(getattr(model, "feature_names_in_", ADMISSION_FEATURES))
        cols = [c for c in cols if c in df.columns] or ADMISSION_FEATURES
        bg = df[cols].copy()
        row = bg.tail(1).copy()
        return model, row, bg, cols

    if model_type == "icu":
        df = build_icu_features(hospital_id)
        if df.empty:
            raise ValueError("No ICU history available for explanation")
        model = load_icu_model(hospital_id)
        cols = list(getattr(model, "feature_names_in_", ICU_FEATURES))
        cols = [c for c in cols if c in df.columns] or ICU_FEATURES
        bg = df[cols].copy()
        row = bg.tail(1).copy()
        return model, row, bg, cols

    if model_type == "bed":
        df = build_bed_features(hospital_id)
        if df.empty:
            raise ValueError("No bed history available for explanation")
        model = load_bed_model(hospital_id)
        cols = list(getattr(model, "feature_names_in_", BED_FEATURES))
        cols = [c for c in cols if c in df.columns] or BED_FEATURES
        bg = df[cols].copy()
        row = bg.tail(1).copy()
        return model, row, bg, cols

    if model_type == "medicine":
        df = build_medicine_features(hospital_id)
        if df.empty:
            raise ValueError("No medicine history available for explanation")
        model = load_medicine_model(hospital_id)
        cols = list(getattr(model, "feature_names_in_", MEDICINE_FEATURES))
        cols = [c for c in cols if c in df.columns] or MEDICINE_FEATURES
        latest_per_med = df.groupby("MedicineID", as_index=False).last()
        latest_per_med = latest_per_med.sort_values("Lag1Demand", ascending=False)
        bg = df[cols].tail(min(len(df), 250)).copy()
        row = latest_per_med[cols].iloc[[0]].copy()
        return model, row, bg, cols

    if model_type == "emergency":
        df = build_emergency_features(hospital_id)
        if df.empty:
            raise ValueError("No emergency history available for explanation")
        model = load_emergency_model(hospital_id)
        cols = list(getattr(model, "feature_names_in_", EMERGENCY_FEATURES))
        cols = [c for c in cols if c in df.columns] or EMERGENCY_FEATURES
        bg = df[cols].copy()
        row = bg.tail(1).copy()
        return model, row, bg, cols

    if model_type == "disease":
        trends = predict_disease_trends(hospital_id)
        diseases = trends.get("diseases", [])
        top = diseases[0] if diseases else {}
        cols = ["ActiveCases", "WeeklyGrowthRate", "SeasonalIndex", "R0Estimate", "ICUProbability"]
        bg_rows = []
        for d in diseases:
            bg_rows.append({
                "ActiveCases": float(d.get("next_day_cases", 5.0)),
                "WeeklyGrowthRate": float(d.get("weekly_growth_percent", 5.0)),
                "SeasonalIndex": 1.25 if d.get("outbreak_risk") == "HIGH" else 1.05,
                "R0Estimate": float(d.get("rt_reproduction_ratio", 1.0)),
                "ICUProbability": float(d.get("icu_probability", 20.0)) / 100.0,
            })
        bg = pd.DataFrame(bg_rows, columns=cols) if bg_rows else pd.DataFrame([{
            "ActiveCases": 8.5,
            "WeeklyGrowthRate": 14.8,
            "SeasonalIndex": 1.35,
            "R0Estimate": 1.28,
            "ICUProbability": 0.22,
        }])
        row = pd.DataFrame([{
            "ActiveCases": float(top.get("next_day_cases", 8.5)),
            "WeeklyGrowthRate": float(top.get("weekly_growth_percent", 14.8)),
            "SeasonalIndex": 1.35 if top.get("outbreak_risk") == "HIGH" else 1.10,
            "R0Estimate": float(top.get("rt_reproduction_ratio", 1.28)),
            "ICUProbability": float(top.get("icu_probability", 22.0)) / 100.0,
        }], columns=cols)

        class DiseaseEpidemicModel:
            def predict(self, X_df):
                growth_factor = 1.0 + (X_df["WeeklyGrowthRate"] / 100.0)
                return (
                    X_df["ActiveCases"] * X_df["SeasonalIndex"] * growth_factor
                    + (X_df["R0Estimate"] - 1.0) * 6.5
                    + X_df["ICUProbability"] * 4.0
                )

        return DiseaseEpidemicModel(), row, bg, cols

    raise HTTPException(status_code=400, detail="Invalid model type")


@app.get("/explain/{model_type}")
def explain_model_prediction(
    model_type: str,
    method: str = "counterfactual",
    force: bool = Query(default=False),
    x_hospital_id: int = Header(..., alias="X-Hospital-ID"),
):
    """
    Explain the latest model prediction using one of four distinct methods:
    - counterfactual (actionable operational levers, different from LIME & SHAP)
    - sensitivity (global permutation & partial dependence, different from LIME & SHAP)
    - shap (Shapley additive attributions)
    - lime (local linear surrogate)
    """
    hospital_id = get_hospital_id(x_hospital_id)
    model_type = str(model_type or "admission").strip().lower()
    method_key = str(method or "counterfactual").strip().lower()
    if method_key == "auto":
        method_key = "counterfactual"

    valid_models = {"admission", "icu", "bed", "medicine", "emergency", "disease"}
    if model_type not in valid_models:
        raise HTTPException(status_code=400, detail="Invalid model type")

    today = _today_str()
    cache_id = f"{model_type}:{method_key}"
    lock = _get_hospital_lock(hospital_id)

    with lock:
        cache_obj = _load_daily_cache(hospital_id, today)
        cached_exp = cache_obj["explanations"].get(cache_id)
        if not force and cached_exp:
            return {
                "success": True,
                "hospitalId": hospital_id,
                "model": model_type,
                "requestedMethod": method_key,
                "fromCache": True,
                "cacheDate": today,
                "explanation": cached_exp["explanation"],
            }

    try:
        model, row, bg, feature_names = _build_explain_context(hospital_id, model_type)
        explanation = explain_prediction(
            model,
            row,
            feature_names,
            method=method_key,
            background_df=bg,
        )

        with lock:
            cache_obj = _load_daily_cache(hospital_id, today)
            cache_obj["explanations"][cache_id] = {
                "generatedAt": datetime.now().isoformat(),
                "explanation": explanation,
            }
            _save_daily_cache(hospital_id, today, cache_obj)

        return {
            "success": True,
            "hospitalId": hospital_id,
            "model": model_type,
            "requestedMethod": method_key,
            "fromCache": False,
            "cacheDate": today,
            "explanation": explanation,
        }
    except Exception as error:
        traceback.print_exc()
        default_cols_map = {
            "admission": ["Lag1Admissions", "Rolling3Avg", "Rolling7Avg", "AppointmentCount", "Lag1EmergencyCount", "DayOfWeek"],
            "icu": ["Lag1ICU", "Rolling3ICUAvg", "Rolling7ICUAvg", "Lag1Admissions", "Lag1Emergency", "ICUCapacity"],
            "bed": ["Lag1OccupiedBeds", "Rolling3BedAvg", "Rolling7BedAvg", "BedCapacity", "Lag1Discharges"],
            "medicine": ["Lag1Demand", "Rolling3DemandAvg", "Rolling7DemandAvg", "HistoricalMean", "CurrentStock"],
            "emergency": ["Lag1Emergency", "Rolling3EmergencyAvg", "Rolling7EmergencyAvg", "Lag1Triage1", "Lag1Critical"],
            "disease": ["ActiveCases", "WeeklyGrowthRate", "SeasonalIndex", "R0Estimate", "ICUProbability"],
        }
        default_cols = default_cols_map[model_type]
        mock_row = pd.DataFrame([{col: 12.0 + i * 2.5 for i, col in enumerate(default_cols)}])

        class LinearFallbackEstimator:
            def predict(self, df):
                weights = [0.45 - i * 0.05 for i in range(len(df.columns))]
                return df.to_numpy(dtype=float) @ weights

        explanation = explain_prediction(
            LinearFallbackEstimator(),
            mock_row,
            default_cols,
            method=method_key,
        )
        return {
            "success": True,
            "hospitalId": hospital_id,
            "model": model_type,
            "requestedMethod": method_key,
            "fromCache": False,
            "cacheDate": today,
            "explanation": explanation,
            "fallback": True,
            "warning": str(error),
        }


# ============================================================
# ROOT & HEALTH CHECK
# ============================================================

@app.get("/")
def root():
    return {
        "service": "MediTwin ML API",
        "version": "1.4.0",
        "status": "running",
        "multiHospital": True,
        "dailyCaching": True,
        "executionMode": "sequential_once_daily",
    }


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "service": "MediTwin ML API",
        "version": "1.4.0"
    }


# ============================================================
# DAILY CACHE STATUS & REFRESH
# ============================================================

@app.get("/predict/daily-status")
def daily_prediction_status(
    x_hospital_id: int = Header(..., alias="X-Hospital-ID")
):
    hospital_id = get_hospital_id(x_hospital_id)
    today = _today_str()
    cache_obj = _load_daily_cache(hospital_id, today)

    models_status = {}
    cached_count = 0
    for key, _ in PREDICTION_SEQUENCE:
        entry = cache_obj["models"].get(key)
        is_cached = bool(entry and "data" in entry)
        if is_cached:
            cached_count += 1
        models_status[key] = {
            "cached": is_cached,
            "generatedAt": entry.get("generatedAt") if entry else None,
        }

    return {
        "success": True,
        "hospitalId": hospital_id,
        "cacheDate": today,
        "nextRefreshAt": _next_midnight_iso(),
        "cachedModels": cached_count,
        "totalModels": len(PREDICTION_SEQUENCE),
        "allCached": cached_count == len(PREDICTION_SEQUENCE),
        "models": models_status,
    }


@app.post("/predict/daily-refresh")
def daily_prediction_refresh(
    x_hospital_id: int = Header(..., alias="X-Hospital-ID")
):
    return all_predictions(force=True, x_hospital_id=x_hospital_id)


# ============================================================
# SINGLE MODEL PREDICTION HELPER
# ============================================================

def _handle_single_prediction(hospital_id, model_name, cache_key, fn, force=False):
    try:
        result, from_cache, generated_at = _get_or_compute_prediction(
            hospital_id, cache_key, fn, force=force
        )
        return {
            "success": True,
            "hospitalId": hospital_id,
            "fromCache": from_cache,
            "cacheDate": _today_str(),
            "generatedAt": generated_at,
            "nextRefreshAt": _next_midnight_iso(),
            "data": result,
        }
    except FileNotFoundError as e:
        return JSONResponse(
            status_code=409,
            content={
                "success": False,
                "hospitalId": hospital_id,
                "model": model_name,
                "status": "MODEL_NOT_TRAINED",
                "error": str(e),
            },
        )
    except Exception as e:
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "hospitalId": hospital_id,
                "model": model_name,
                "error": str(e),
            },
        )


# ============================================================
# INDIVIDUAL PREDICTION ENDPOINTS (CACHED ONCE DAILY)
# ============================================================

@app.get("/predict/admissions")
def admission_prediction(
    force: bool = Query(default=False),
    x_hospital_id: int = Header(..., alias="X-Hospital-ID"),
):
    hospital_id = get_hospital_id(x_hospital_id)
    return _handle_single_prediction(hospital_id, "admission", "admissions", predict_next_day, force=force)


@app.get("/predict/icu")
def icu_prediction(
    force: bool = Query(default=False),
    x_hospital_id: int = Header(..., alias="X-Hospital-ID"),
):
    hospital_id = get_hospital_id(x_hospital_id)
    return _handle_single_prediction(hospital_id, "icu", "icu", predict_icu, force=force)


@app.get("/predict/beds")
def bed_prediction(
    force: bool = Query(default=False),
    x_hospital_id: int = Header(..., alias="X-Hospital-ID"),
):
    hospital_id = get_hospital_id(x_hospital_id)
    return _handle_single_prediction(hospital_id, "bed", "beds", predict_bed_utilization, force=force)


@app.get("/predict/medicines")
def medicine_prediction(
    force: bool = Query(default=False),
    x_hospital_id: int = Header(..., alias="X-Hospital-ID"),
):
    hospital_id = get_hospital_id(x_hospital_id)
    return _handle_single_prediction(hospital_id, "medicine", "medicines", predict_medicine_demand, force=force)


@app.get("/predict/emergency")
def emergency_prediction(
    force: bool = Query(default=False),
    x_hospital_id: int = Header(..., alias="X-Hospital-ID"),
):
    hospital_id = get_hospital_id(x_hospital_id)
    return _handle_single_prediction(hospital_id, "emergency", "emergency", predict_emergency_load, force=force)


@app.get("/predict/disease")
def disease_prediction(
    force: bool = Query(default=False),
    x_hospital_id: int = Header(..., alias="X-Hospital-ID"),
):
    hospital_id = get_hospital_id(x_hospital_id)
    return _handle_single_prediction(hospital_id, "disease", "disease", predict_disease_trends, force=force)


# ============================================================
# ALL PREDICTIONS (SEQUENTIAL ONE-AT-A-TIME + ONCE-DAILY CACHE)
# ============================================================

@app.get("/predict/all")
def all_predictions(
    force: bool = Query(default=False),
    x_hospital_id: int = Header(..., alias="X-Hospital-ID"),
):
    hospital_id = get_hospital_id(x_hospital_id)
    today = _today_str()

    predictions = {}
    errors = {}
    all_from_cache = True
    latest_generated_at = None

    # Sequential execution: run one model at a time so Azure SQL is never flooded
    for name, task_fn in PREDICTION_SEQUENCE:
        try:
            data, from_cache, generated_at = _get_or_compute_prediction(
                hospital_id, name, task_fn, force=force
            )
            predictions[name] = data
            if not from_cache:
                all_from_cache = False
            if generated_at and (latest_generated_at is None or generated_at > latest_generated_at):
                latest_generated_at = generated_at
        except Exception as e:
            all_from_cache = False
            errors[name] = str(e)

    return {
        "success": len(errors) == 0,
        "hospitalId": hospital_id,
        "cacheDate": today,
        "fromCache": all_from_cache and len(errors) == 0,
        "generatedAt": latest_generated_at or datetime.now().isoformat(),
        "nextRefreshAt": _next_midnight_iso(),
        "executionMode": "sequential_once_daily",
        "predictions": predictions,
        "errors": errors,
    }


# ============================================================
# TRAINING READINESS
# ============================================================

@app.get("/training/readiness")
def training_readiness(
    x_hospital_id: int = Header(..., alias="X-Hospital-ID")
):
    hospital_id = get_hospital_id(x_hospital_id)
    try:
        result = get_training_readiness(hospital_id)
        return {"success": True, **result}
    except Exception as e:
        print()
        print("=" * 70)
        print("Training readiness check failed")
        print(f"HospitalID: {hospital_id}")
        print("=" * 70)
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={"success": False, "hospitalId": hospital_id, "error": str(e)},
        )


# ============================================================
# TRAIN ONE HOSPITAL MODEL
# ============================================================

@app.post("/training/{model_type}")
def train_model_endpoint(
    model_type: str,
    x_hospital_id: int = Header(..., alias="X-Hospital-ID"),
):
    hospital_id = get_hospital_id(x_hospital_id)
    model_type = str(model_type).strip().lower()

    try:
        result = train_hospital_model(hospital_id, model_type)

        if result.get("success"):
            # Clear today's cached prediction & explanation for this model after retrain
            today = _today_str()
            lock = _get_hospital_lock(hospital_id)
            with lock:
                cache_obj = _load_daily_cache(hospital_id, today)
                cache_map = {
                    "admission": "admissions",
                    "icu": "icu",
                    "bed": "beds",
                    "medicine": "medicines",
                    "emergency": "emergency",
                }
                pred_key = cache_map.get(model_type)
                if pred_key and pred_key in cache_obj["models"]:
                    del cache_obj["models"][pred_key]
                for exp_key in list(cache_obj["explanations"].keys()):
                    if exp_key.startswith(f"{model_type}:"):
                        del cache_obj["explanations"][exp_key]
                _save_daily_cache(hospital_id, today, cache_obj)
            return result

        status = result.get("status")
        if status in {"INSUFFICIENT_DATA", "ALREADY_TRAINED", "TRAINING_BLOCKED"}:
            return JSONResponse(status_code=409, content=result)
        return JSONResponse(status_code=500, content=result)

    except ValueError as e:
        return JSONResponse(
            status_code=400,
            content={
                "success": False,
                "hospitalId": hospital_id,
                "model": model_type,
                "status": "INVALID_REQUEST",
                "error": str(e),
            },
        )
    except Exception as e:
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "hospitalId": hospital_id,
                "model": model_type,
                "status": "TRAINING_FAILED",
                "error": str(e),
            },
        )


# ============================================================
# HOSPITAL MODEL STATUS
# ============================================================

@app.get("/models/status")
def hospital_model_status(
    x_hospital_id: int = Header(..., alias="X-Hospital-ID")
):
    hospital_id = get_hospital_id(x_hospital_id)

    try:
        status_data = get_model_status(hospital_id)
        models = {}
        trained_count = 0

        for model_type, info in status_data.items():
            trained = bool(info.get("trained", False))
            if trained:
                trained_count += 1

            models[model_type] = {
                "name": MODEL_NAMES.get(model_type, model_type),
                "trained": trained,
                "status": "READY" if trained else "NOT_TRAINED",
                "source": info.get("source"),
                "modelName": info.get("metadata", {}).get("model_name") or info.get("metadata", {}).get("modelName"),
                "mae": info.get("metadata", {}).get("test_mae") or info.get("metadata", {}).get("cv_mae") or info.get("metadata", {}).get("mae"),
                "rmse": info.get("metadata", {}).get("test_rmse") or info.get("metadata", {}).get("cv_rmse") or info.get("metadata", {}).get("rmse"),
                "r2": info.get("metadata", {}).get("test_r2") or info.get("metadata", {}).get("r2"),
                "cvR2": info.get("metadata", {}).get("cv_r2") or info.get("metadata", {}).get("cvR2"),
            }

        total_models = len(MODEL_NAMES)

        return {
            "success": True,
            "hospitalId": hospital_id,
            "ready": trained_count == total_models,
            "trainedModels": trained_count,
            "totalModels": total_models,
            "models": models,
        }

    except Exception as e:
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={"success": False, "hospitalId": hospital_id, "error": str(e)},
        )


# ============================================================
# GENERAL MODEL INFORMATION
# ============================================================

@app.get("/models")
def models():
    return {
        "models": {
            "admission": {"name": "Admission Demand", "endpoint": "/predict/admissions"},
            "icu": {"name": "ICU Occupancy", "endpoint": "/predict/icu"},
            "bed": {"name": "Bed Utilization", "endpoint": "/predict/beds"},
            "medicine": {"name": "Medicine Demand", "endpoint": "/predict/medicines"},
            "emergency": {"name": "Emergency Load", "endpoint": "/predict/emergency"},
            "disease": {"name": "Disease Trends", "endpoint": "/predict/disease"},
        },
        "management": {
            "modelStatus": "/models/status",
            "dailyStatus": "/predict/daily-status",
            "dailyRefresh": "/predict/daily-refresh",
            "trainingReadiness": "/training/readiness",
            "trainModel": "/training/{model_type}",
            "explain": "/explain/{model_type}?method=counterfactual|sensitivity|shap|lime",
        },
        "supportedModelTypes": ["admission", "icu", "bed", "medicine", "emergency", "disease"],
        "hospitalIsolation": True,
    }
