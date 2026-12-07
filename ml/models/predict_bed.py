import json
import joblib
import pandas as pd

from functools import lru_cache

from bed_features import (
    build_bed_features,
    FEATURE_COLUMNS,
    get_bed_capacity
)

from model_paths import (
    resolve_model_path,
    resolve_metadata_path,
    validate_hospital_id
)


# ============================================================
# LOAD HOSPITAL-SPECIFIC BED MODEL
# ============================================================

@lru_cache(maxsize=32)
def load_model(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    model_path = resolve_model_path(
        hospital_id,
        "bed"
    )

    return joblib.load(
        model_path
    )


# ============================================================
# LOAD HOSPITAL-SPECIFIC BED METADATA
# ============================================================

@lru_cache(maxsize=32)
def load_metadata(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    metadata_path = resolve_metadata_path(
        hospital_id,
        "bed"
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
    # Hospital-specific historical data
    # --------------------------------------------------------

    df = build_bed_features(
        hospital_id
    )

    if df.empty:

        raise ValueError(
            f"No bed utilization history "
            f"available for HospitalID "
            f"{hospital_id}."
        )

    # Lag7 features require at least 7 usable observations.
    if len(df) < 7:

        raise ValueError(
            f"Insufficient bed history for "
            f"HospitalID {hospital_id}. "
            f"At least 7 usable days are required."
        )

    # Ensure chronological ordering.
    df = (
        df.sort_values("Date")
        .reset_index(drop=True)
    )

    latest = df.iloc[-1]

    latest_date = pd.to_datetime(
        latest["Date"]
    )

    prediction_date = (
        latest_date
        + pd.Timedelta(days=1)
    )


    # ========================================================
    # HOSPITAL-SPECIFIC BED CAPACITY
    # ========================================================

    capacity = get_bed_capacity(
        hospital_id
    )

    capacity = int(
        capacity
    )


    # ========================================================
    # HISTORICAL SERIES
    # ========================================================

    occupied = (
        df["OccupiedBeds"]
        .astype(float)
    )

    admissions = (
        df["AdmissionCount"]
        .astype(float)
    )

    discharges = (
        df["DischargeCount"]
        .astype(float)
    )

    emergencies = (
        df["EmergencyCount"]
        .astype(float)
    )


    # ========================================================
    # OCCUPANCY LAGS
    # ========================================================

    lag1_beds = (
        occupied.iloc[-1]
    )

    lag2_beds = (
        occupied.iloc[-2]
    )

    lag3_beds = (
        occupied.iloc[-3]
    )

    lag7_beds = (
        occupied.iloc[-7]
    )


    # ========================================================
    # OCCUPANCY ROLLING FEATURES
    # ========================================================

    rolling3_beds = (
        occupied
        .iloc[-3:]
        .mean()
    )

    rolling7_beds = (
        occupied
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
    # DISCHARGE FEATURES
    # ========================================================

    lag1_discharges = (
        discharges.iloc[-1]
    )

    lag2_discharges = (
        discharges.iloc[-2]
    )

    lag7_discharges = (
        discharges.iloc[-7]
    )

    rolling3_discharges = (
        discharges
        .iloc[-3:]
        .mean()
    )

    rolling7_discharges = (
        discharges
        .iloc[-7:]
        .mean()
    )


    # ========================================================
    # EMERGENCY FEATURES
    # ========================================================

    lag1_emergency = (
        emergencies.iloc[-1]
    )

    lag7_emergency = (
        emergencies.iloc[-7]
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

    bed_change_1_day = (
        lag1_beds
        - lag2_beds
    )

    bed_change_7_day = (
        lag1_beds
        - lag7_beds
    )

    lag1_net_flow = (
        lag1_admissions
        - lag1_discharges
    )


    # ========================================================
    # UTILIZATION FEATURE
    # ========================================================

    if capacity > 0:

        lag1_utilization = (
            lag1_beds
            / capacity
        ) * 100

    else:

        lag1_utilization = 0


    # ========================================================
    # FEATURE ROW
    # ========================================================

    features = {

        "DayOfWeek":
            day_of_week,

        "DayOfMonth":
            day_of_month,

        "Month":
            month,

        "IsWeekend":
            is_weekend,


        "Lag1OccupiedBeds":
            lag1_beds,

        "Lag2OccupiedBeds":
            lag2_beds,

        "Lag3OccupiedBeds":
            lag3_beds,

        "Lag7OccupiedBeds":
            lag7_beds,


        "Rolling3BedAvg":
            rolling3_beds,

        "Rolling7BedAvg":
            rolling7_beds,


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


        "Lag1Discharges":
            lag1_discharges,

        "Lag2Discharges":
            lag2_discharges,

        "Lag7Discharges":
            lag7_discharges,


        "Rolling3DischargesAvg":
            rolling3_discharges,

        "Rolling7DischargesAvg":
            rolling7_discharges,


        "Lag1Emergency":
            lag1_emergency,

        "Lag7Emergency":
            lag7_emergency,


        "BedChange1Day":
            bed_change_1_day,

        "BedChange7Day":
            bed_change_7_day,


        "Lag1NetFlow":
            lag1_net_flow,


        "BedCapacity":
            capacity,

        "Lag1BedUtilization":
            lag1_utilization
    }


    # ========================================================
    # CREATE DATAFRAME
    # ========================================================

    X = pd.DataFrame(
        [features]
    )

    # IMPORTANT:
    # Exact same feature order used during training.
    X = X[
        FEATURE_COLUMNS
    ]

    return (
        X,
        latest_date,
        prediction_date,
        features
    )


# ============================================================
# UTILIZATION LEVEL
# ============================================================

def get_utilization_level(
    percent
):

    if percent >= 90:

        return "CRITICAL"

    elif percent >= 80:

        return "HIGH"

    elif percent >= 60:

        return "MODERATE"

    else:

        return "LOW"


# ============================================================
# PREDICT BED UTILIZATION
# ============================================================

from bed_features import (
    build_bed_features,
    FEATURE_COLUMNS,
    get_bed_capacity
)

def predict_bed_utilization(hospital_id):
    hospital_id = validate_hospital_id(hospital_id)
    metadata = load_metadata(hospital_id)

    try:
        dataset = build_bed_features(hospital_id)
        if dataset.empty:
            raise ValueError(f"No bed feature history found for HospitalID {hospital_id}")

        latest_row = dataset.iloc[-1]
        latest_completed_date = pd.to_datetime(latest_row["Date"])
        target_date = latest_completed_date + pd.Timedelta(days=1)

        capacity = int(get_bed_capacity(hospital_id))

        # 7-day historical occupied beds trend for sparkline
        history = dataset.tail(30)
        history_trend = history["OccupiedBeds"].astype(int).tolist()
        history_dates = history["Date"].dt.strftime("%Y-%m-%d").tolist()

        feature_df = dataset.tail(1)[FEATURE_COLUMNS]

        is_fallback = False
        try:
            model = load_model(hospital_id)
            prediction = float(model.predict(feature_df)[0])
        except Exception as model_err:
            print(f"[WARN] Bed model inference failed: {model_err}. Using Lag1 occupied beds fallback.")
            prediction = float(latest_row.get("Lag1OccupiedBeds", 100))
            is_fallback = True

        prediction = max(0.0, min(float(capacity), prediction))
        predicted_occupied_beds = int(round(prediction))

        predicted_available_beds = max(0, capacity - predicted_occupied_beds)
        predicted_utilization_percent = (predicted_occupied_beds / capacity * 100) if capacity > 0 else 0.0
        utilization_level = get_utilization_level(predicted_utilization_percent)

        rmse_val = float(metadata.get("test_rmse", metadata.get("cv_rmse", 10.0)) or 10.0)
        ci_lower = max(0, int(round(prediction - 1.96 * rmse_val)))
        ci_upper = min(capacity, int(round(prediction + 1.96 * rmse_val)))

        model_name = metadata.get("model_name", "Gradient Boosting Regressor") if metadata else "Gradient Boosting Regressor"
        if is_fallback:
            model_name = "Lag 1 Persistence (Fallback)"

        result = {
            "hospital_id": hospital_id,
            "prediction_date": target_date.strftime("%Y-%m-%d"),
            "latest_completed_date": latest_completed_date.strftime("%Y-%m-%d"),
            "predicted_occupied_beds": predicted_occupied_beds,
            "total_bed_capacity": capacity,
            "predicted_available_beds": predicted_available_beds,
            "predicted_utilization_percent": round(predicted_utilization_percent, 2),
            "utilization_level": utilization_level,
            "yesterday_occupied_beds": int(latest_row.get("Lag1OccupiedBeds", 0)),
            "rolling_3_day_bed_average": round(float(latest_row.get("Rolling3BedAvg", 0)), 2),
            "rolling_7_day_bed_average": round(float(latest_row.get("Rolling7BedAvg", 0)), 2),
            "yesterday_admissions": int(latest_row.get("Lag1Admissions", 0)),
            "yesterday_discharges": int(latest_row.get("Lag1Discharges", 0)),
            "yesterday_emergencies": int(latest_row.get("Lag1Emergency", 0)),
            "confidence_interval": [ci_lower, ci_upper],
            "historical_trend": history_trend,
            "historical_dates": history_dates,
            "is_fallback": is_fallback,
            "model": model_name,
            "mae": metadata.get("test_mae", metadata.get("cv_mae", None)) if metadata else None,
            "rmse": metadata.get("test_rmse", metadata.get("cv_rmse", None)) if metadata else None,
            "r2": metadata.get("test_r2", metadata.get("cv_r2", None)) if metadata else None,
            "cv_r2": metadata.get("cv_r2", None) if metadata else None,
            "quality_warning": metadata.get("quality_warning", None) if metadata else None
        }

        return result

    except Exception as error:
        print(f"[ERROR] predict_bed_utilization failed for HospitalID {hospital_id}: {error}")
        raise error


# ============================================================
# MAIN
# ============================================================

if __name__ == "__main__":

    TEST_HOSPITAL_ID = 1

    try:

        result = predict_bed_utilization(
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
            "Bed prediction failed:"
        )

        print(
            error
        )

        print()