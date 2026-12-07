import json
import joblib
import pandas as pd

from functools import lru_cache

from icu_features import (
    build_icu_features,
    FEATURE_COLUMNS,
    get_icu_capacity
)

def predict_icu(hospital_id):
    hospital_id = validate_hospital_id(hospital_id)
    metadata = load_metadata(hospital_id)

    try:
        dataset = build_icu_features(hospital_id)
        if dataset.empty:
            raise ValueError(f"No ICU feature history found for HospitalID {hospital_id}")

        latest_row = dataset.iloc[-1]
        latest_completed_date = pd.to_datetime(latest_row["Date"])
        target_date = latest_completed_date + pd.Timedelta(days=1)

        capacity = int(get_icu_capacity(hospital_id))

        # 7-day historical ICU occupancy trend for sparkline
        history_trend = dataset["ICUOccupancy"].tail(7).astype(int).tolist()

        feature_df = dataset.tail(1)[FEATURE_COLUMNS]

        is_fallback = False
        try:
            model = load_model(hospital_id)
            prediction = float(model.predict(feature_df)[0])
        except Exception as model_err:
            print(f"[WARN] ICU model inference failed: {model_err}. Using Lag1 ICU fallback.")
            prediction = float(latest_row.get("Lag1ICU", 5))
            is_fallback = True

        prediction = max(0.0, min(float(capacity), prediction))
        predicted_beds = int(round(prediction))

        utilization = (predicted_beds / capacity * 100) if capacity > 0 else 0.0
        available_beds = max(0, capacity - predicted_beds)
        utilization_level = get_utilization_level(utilization)

        rmse_val = float(metadata.get("test_rmse", metadata.get("cv_rmse", 2.0)) or 2.0)
        ci_lower = max(0, int(round(prediction - 1.96 * rmse_val)))
        ci_upper = min(capacity, int(round(prediction + 1.96 * rmse_val)))

        model_name = metadata.get("model_name", "Gradient Boosting Regressor") if metadata else "Gradient Boosting Regressor"
        if is_fallback:
            model_name = "Lag 1 Persistence (Fallback)"

        return {
            "hospital_id": hospital_id,
            "prediction_date": target_date.strftime("%Y-%m-%d"),
            "latest_completed_date": latest_completed_date.strftime("%Y-%m-%d"),
            "predicted_icu_occupancy": predicted_beds,
            "raw_prediction": round(prediction, 2),
            "icu_capacity": capacity,
            "available_icu_beds": available_beds,
            "predicted_utilization_percent": round(utilization, 2),
            "utilization_level": utilization_level,
            "yesterday_icu_occupancy": int(latest_row.get("Lag1ICU", 0)),
            "rolling_3_day_icu_average": round(float(latest_row.get("Rolling3ICUAvg", 0)), 2),
            "rolling_7_day_icu_average": round(float(latest_row.get("Rolling7ICUAvg", 0)), 2),
            "yesterday_admissions": int(latest_row.get("Lag1Admissions", 0)),
            "yesterday_emergencies": int(latest_row.get("Lag1Emergency", 0)),
            "confidence_interval": [ci_lower, ci_upper],
            "historical_trend": history_trend,
            "is_fallback": is_fallback,
            "model": model_name,
            "mae": metadata.get("test_mae", metadata.get("cv_mae", None)) if metadata else None,
            "rmse": metadata.get("test_rmse", metadata.get("cv_rmse", None)) if metadata else None,
            "r2": metadata.get("test_r2", metadata.get("cv_r2", None)) if metadata else None,
            "quality_warning": metadata.get("quality_warning", None) if metadata else None
        }

    except Exception as error:
        print(f"[ERROR] predict_icu failed for HospitalID {hospital_id}: {error}")
        raise error

from model_paths import (
    resolve_model_path,
    resolve_metadata_path,
    validate_hospital_id
)


# ============================================================
# LOAD HOSPITAL-SPECIFIC ICU MODEL
# ============================================================

@lru_cache(maxsize=32)
def load_model(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    model_path = resolve_model_path(
        hospital_id,
        "icu"
    )

    return joblib.load(
        model_path
    )


# ============================================================
# LOAD HOSPITAL-SPECIFIC ICU METADATA
# ============================================================

@lru_cache(maxsize=32)
def load_metadata(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    metadata_path = resolve_metadata_path(
        hospital_id,
        "icu"
    )

    if metadata_path is None:
        return {}

    with open(
        metadata_path,
        "r",
        encoding="utf-8"
    ) as file:

        return json.load(
            file
        )


# ============================================================
# CREATE NEXT-DAY FEATURES
# ============================================================

def create_prediction_features(
    hospital_id
):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    # --------------------------------------------------------
    # Load ICU feature history for THIS hospital only
    # --------------------------------------------------------

    df = build_icu_features(
        hospital_id
    )

    if df.empty:

        raise ValueError(
            f"No ICU feature history available "
            f"for HospitalID {hospital_id}."
        )

    # --------------------------------------------------------
    # Lag7 is used, so at least seven usable observations
    # are required.
    # --------------------------------------------------------

    if len(df) < 7:

        raise ValueError(
            f"Insufficient ICU history for "
            f"HospitalID {hospital_id}. "
            f"At least 7 usable days are required."
        )

    # --------------------------------------------------------
    # Make sure observations are chronological
    # --------------------------------------------------------

    df = (
        df.sort_values("Date")
        .reset_index(drop=True)
    )

    # --------------------------------------------------------
    # Latest completed observation
    # --------------------------------------------------------

    latest = df.iloc[-1]

    latest_date = pd.to_datetime(
        latest["Date"]
    )

    prediction_date = (
        latest_date
        + pd.Timedelta(days=1)
    )

    # --------------------------------------------------------
    # Hospital-specific ICU capacity
    # --------------------------------------------------------

    capacity = get_icu_capacity(
        hospital_id
    )

    capacity = int(
        capacity
    )

    # --------------------------------------------------------
    # Historical series
    # --------------------------------------------------------

    occupancy = (
        df["ICUOccupancy"]
        .astype(float)
    )

    admissions = (
        df["AdmissionCount"]
        .astype(float)
    )

    emergencies = (
        df["EmergencyCount"]
        .astype(float)
    )


    # ========================================================
    # ICU LAG FEATURES
    # ========================================================

    lag1_icu = (
        occupancy.iloc[-1]
    )

    lag2_icu = (
        occupancy.iloc[-2]
    )

    lag3_icu = (
        occupancy.iloc[-3]
    )

    lag7_icu = (
        occupancy.iloc[-7]
    )


    # ========================================================
    # ICU ROLLING FEATURES
    # ========================================================

    rolling3_icu = (
        occupancy
        .iloc[-3:]
        .mean()
    )

    rolling7_icu = (
        occupancy
        .iloc[-7:]
        .mean()
    )


    # ========================================================
    # ADMISSION FEATURES
    # ========================================================

    lag1_admissions = (
        admissions.iloc[-1]
    )

    lag2_admissions = (
        admissions.iloc[-2]
    )

    lag7_admissions = (
        admissions.iloc[-7]
    )

    rolling3_admissions = (
        admissions
        .iloc[-3:]
        .mean()
    )

    rolling7_admissions = (
        admissions
        .iloc[-7:]
        .mean()
    )


    # ========================================================
    # EMERGENCY FEATURES
    # ========================================================

    lag1_emergency = (
        emergencies.iloc[-1]
    )

    lag2_emergency = (
        emergencies.iloc[-2]
    )

    lag7_emergency = (
        emergencies.iloc[-7]
    )

    rolling3_emergency = (
        emergencies
        .iloc[-3:]
        .mean()
    )

    rolling7_emergency = (
        emergencies
        .iloc[-7:]
        .mean()
    )


    # ========================================================
    # CALENDAR FEATURES
    # ========================================================

    day_of_week = (
        prediction_date.dayofweek
    )

    day_of_month = (
        prediction_date.day
    )

    month = (
        prediction_date.month
    )

    is_weekend = int(
        day_of_week >= 5
    )


    # ========================================================
    # TREND FEATURES
    # ========================================================

    icu_change_1_day = (
        lag1_icu
        - lag2_icu
    )

    icu_change_7_day = (
        lag1_icu
        - lag7_icu
    )


    # ========================================================
    # UTILIZATION FEATURE
    # ========================================================

    if capacity > 0:

        lag1_utilization = (
            lag1_icu
            / capacity
        ) * 100

    else:

        lag1_utilization = 0


    # ========================================================
    # FEATURE ROW
    # ========================================================

    feature_values = {

        "DayOfWeek":
            day_of_week,

        "DayOfMonth":
            day_of_month,

        "Month":
            month,

        "IsWeekend":
            is_weekend,


        "Lag1ICU":
            lag1_icu,

        "Lag2ICU":
            lag2_icu,

        "Lag3ICU":
            lag3_icu,

        "Lag7ICU":
            lag7_icu,


        "Rolling3ICUAvg":
            rolling3_icu,

        "Rolling7ICUAvg":
            rolling7_icu,


        "Lag1Admissions":
            lag1_admissions,

        "Lag2Admissions":
            lag2_admissions,

        "Lag7Admissions":
            lag7_admissions,


        "Rolling3AdmissionsAvg":
            rolling3_admissions,

        "Rolling7AdmissionsAvg":
            rolling7_admissions,


        "Lag1Emergency":
            lag1_emergency,

        "Lag2Emergency":
            lag2_emergency,

        "Lag7Emergency":
            lag7_emergency,


        "Rolling3EmergencyAvg":
            rolling3_emergency,

        "Rolling7EmergencyAvg":
            rolling7_emergency,


        "ICUChange1Day":
            icu_change_1_day,

        "ICUChange7Day":
            icu_change_7_day,


        "ICUCapacity":
            capacity,

        "Lag1ICUUtilization":
            lag1_utilization
    }


    # ========================================================
    # CREATE DATAFRAME
    # ========================================================

    X = pd.DataFrame(
        [feature_values]
    )

    # IMPORTANT:
    # Keep exactly the same column order used during training.
    X = X[
        FEATURE_COLUMNS
    ]

    return (
        X,
        latest_date,
        prediction_date,
        feature_values
    )


# ============================================================
# UTILIZATION LEVEL
# ============================================================

def get_utilization_level(
    percent
):

    if percent >= 90:

        return "CRITICAL"

    elif percent >= 75:

        return "HIGH"

    elif percent >= 50:

        return "MODERATE"

    else:

        return "LOW"


# ============================================================
# MAIN
# ============================================================


# ============================================================
# MAIN
# ============================================================

if __name__ == "__main__":

    TEST_HOSPITAL_ID = 1

    try:

        result = predict_icu(
            TEST_HOSPITAL_ID
        )

        print()

        print(
            "Prediction result:"
        )

        print(
            result
        )

    except Exception as error:

        print()

        print(
            "ICU prediction failed:"
        )

        print(
            error
        )

        print()