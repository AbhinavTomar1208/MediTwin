import json
import joblib
import pandas as pd
import numpy as np

from functools import lru_cache

from emergency_features import (
    build_daily_emergency_history,
    FEATURE_COLUMNS
)

from model_paths import (
    resolve_model_path,
    resolve_metadata_path,
    validate_hospital_id
)


# ============================================================
# LOAD HOSPITAL-SPECIFIC EMERGENCY MODEL
# ============================================================

@lru_cache(maxsize=32)
def load_model(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    model_path = resolve_model_path(
        hospital_id,
        "emergency"
    )

    return joblib.load(
        model_path
    )


# ============================================================
# LOAD HOSPITAL-SPECIFIC EMERGENCY METADATA
# ============================================================

@lru_cache(maxsize=32)
def load_metadata(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    metadata_path = resolve_metadata_path(
        hospital_id,
        "emergency"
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

    # ========================================================
    # HOSPITAL-SPECIFIC HISTORY
    # ========================================================

    df = build_daily_emergency_history(
        hospital_id
    )

    if df.empty:

        raise ValueError(
            f"No emergency history available "
            f"for HospitalID {hospital_id}."
        )

    df = (
        df.sort_values("Date")
        .reset_index(drop=True)
    )

    df["Date"] = pd.to_datetime(
        df["Date"]
    )


    # Longest engineered lag is Lag28.
    if len(df) < 28:

        raise ValueError(
            f"At least 28 days of emergency history "
            f"are required for HospitalID {hospital_id}."
        )


    latest_date = df[
        "Date"
    ].max()


    prediction_date = (
        latest_date
        + pd.Timedelta(
            days=1
        )
    )


    # ========================================================
    # EMERGENCY HISTORY
    # ========================================================

    emergency = (
        df["EmergencyCount"]
        .astype(float)
        .reset_index(drop=True)
    )


    lag1_emergency = emergency.iloc[-1]

    lag2_emergency = emergency.iloc[-2]

    lag3_emergency = emergency.iloc[-3]

    lag7_emergency = emergency.iloc[-7]

    lag14_emergency = emergency.iloc[-14]

    lag21_emergency = emergency.iloc[-21]

    lag28_emergency = emergency.iloc[-28]


    # ========================================================
    # EMERGENCY ROLLING AVERAGES
    # ========================================================

    rolling3_emergency = (
        emergency
        .iloc[-3:]
        .mean()
    )

    rolling7_emergency = (
        emergency
        .iloc[-7:]
        .mean()
    )

    rolling14_emergency = (
        emergency
        .iloc[-14:]
        .mean()
    )

    rolling28_emergency = (
        emergency
        .iloc[-28:]
        .mean()
    )


    # ========================================================
    # EMERGENCY VOLATILITY
    # ========================================================

    rolling7_emergency_std = (
        emergency
        .iloc[-7:]
        .std()
    )

    rolling14_emergency_std = (
        emergency
        .iloc[-14:]
        .std()
    )


    # ========================================================
    # EMERGENCY CHANGE / TREND
    # ========================================================

    emergency_change1 = (
        lag1_emergency
        - lag2_emergency
    )

    emergency_change7 = (
        lag1_emergency
        - lag7_emergency
    )

    emergency_trend3 = (
        rolling3_emergency
        - rolling7_emergency
    )

    emergency_trend7vs14 = (
        rolling7_emergency
        - rolling14_emergency
    )


    # ========================================================
    # TRIAGE HISTORY
    # ========================================================

    triage1 = (
        df["Triage1Count"]
        .astype(float)
        .reset_index(drop=True)
    )


    lag1_triage1 = (
        triage1.iloc[-1]
    )

    lag7_triage1 = (
        triage1.iloc[-7]
    )

    rolling3_triage1 = (
        triage1
        .iloc[-3:]
        .mean()
    )


    # ========================================================
    # CRITICAL CASE HISTORY
    # ========================================================

    critical = (
        df["CriticalCount"]
        .astype(float)
        .reset_index(drop=True)
    )


    lag1_critical = (
        critical.iloc[-1]
    )

    lag7_critical = (
        critical.iloc[-7]
    )

    rolling3_critical = (
        critical
        .iloc[-3:]
        .mean()
    )


    # ========================================================
    # HIGH-SEVERITY HISTORY
    # ========================================================

    high_severity = (
        df["HighSeverityCount"]
        .astype(float)
        .reset_index(drop=True)
    )


    lag1_high_severity = (
        high_severity.iloc[-1]
    )


    # ========================================================
    # ADMISSION HISTORY
    # ========================================================

    admissions = (
        df["AdmissionCount"]
        .astype(float)
        .reset_index(drop=True)
    )


    lag1_admissions = (
        admissions.iloc[-1]
    )

    lag2_admissions = (
        admissions.iloc[-2]
    )

    lag7_admissions = (
        admissions.iloc[-7]
    )

    lag14_admissions = (
        admissions.iloc[-14]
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

    rolling14_admissions = (
        admissions
        .iloc[-14:]
        .mean()
    )


    # ========================================================
    # APPOINTMENT HISTORY
    # ========================================================

    appointments = (
        df["AppointmentCount"]
        .astype(float)
        .reset_index(drop=True)
    )


    lag1_appointments = (
        appointments.iloc[-1]
    )

    lag7_appointments = (
        appointments.iloc[-7]
    )

    lag14_appointments = (
        appointments.iloc[-14]
    )


    rolling3_appointments = (
        appointments
        .iloc[-3:]
        .mean()
    )

    rolling7_appointments = (
        appointments
        .iloc[-7:]
        .mean()
    )


    # ========================================================
    # CALENDAR FEATURES
    # ========================================================

    day_of_week = int(
        prediction_date.dayofweek
    )

    day_of_month = int(
        prediction_date.day
    )

    month = int(
        prediction_date.month
    )

    is_weekend = int(
        day_of_week >= 5
    )

    week_of_year = int(
        prediction_date
        .isocalendar()
        .week
    )

    quarter = int(
        prediction_date.quarter
    )


    # ========================================================
    # COMPLETE 42-FEATURE ROW
    # ========================================================

    row = {

        # ----------------------------------------------------
        # Calendar
        # ----------------------------------------------------

        "DayOfWeek":
            day_of_week,

        "DayOfMonth":
            day_of_month,

        "Month":
            month,

        "IsWeekend":
            is_weekend,

        "WeekOfYear":
            week_of_year,

        "Quarter":
            quarter,


        # ----------------------------------------------------
        # Emergency history
        # ----------------------------------------------------

        "Lag1Emergency":
            lag1_emergency,

        "Lag2Emergency":
            lag2_emergency,

        "Lag3Emergency":
            lag3_emergency,

        "Lag7Emergency":
            lag7_emergency,

        "Lag14Emergency":
            lag14_emergency,

        "Lag21Emergency":
            lag21_emergency,

        "Lag28Emergency":
            lag28_emergency,


        "Rolling3EmergencyAvg":
            rolling3_emergency,

        "Rolling7EmergencyAvg":
            rolling7_emergency,

        "Rolling14EmergencyAvg":
            rolling14_emergency,

        "Rolling28EmergencyAvg":
            rolling28_emergency,


        "Rolling7EmergencyStd":
            rolling7_emergency_std,

        "Rolling14EmergencyStd":
            rolling14_emergency_std,


        "EmergencyChange1Day":
            emergency_change1,

        "EmergencyChange7Day":
            emergency_change7,

        "EmergencyTrend3":
            emergency_trend3,

        "EmergencyTrend7vs14":
            emergency_trend7vs14,


        # ----------------------------------------------------
        # Triage / severity
        # ----------------------------------------------------

        "Lag1Triage1":
            lag1_triage1,

        "Lag7Triage1":
            lag7_triage1,

        "Rolling3Triage1Avg":
            rolling3_triage1,


        "Lag1Critical":
            lag1_critical,

        "Lag7Critical":
            lag7_critical,

        "Rolling3CriticalAvg":
            rolling3_critical,


        "Lag1HighSeverity":
            lag1_high_severity,


        # ----------------------------------------------------
        # Admissions
        # ----------------------------------------------------

        "Lag1Admissions":
            lag1_admissions,

        "Lag2Admissions":
            lag2_admissions,

        "Lag7Admissions":
            lag7_admissions,

        "Lag14Admissions":
            lag14_admissions,

        "Rolling3AdmissionsAvg":
            rolling3_admissions,

        "Rolling7AdmissionsAvg":
            rolling7_admissions,

        "Rolling14AdmissionsAvg":
            rolling14_admissions,


        # ----------------------------------------------------
        # Appointments
        # ----------------------------------------------------

        "Lag1Appointments":
            lag1_appointments,

        "Lag7Appointments":
            lag7_appointments,

        "Lag14Appointments":
            lag14_appointments,

        "Rolling3AppointmentsAvg":
            rolling3_appointments,

        "Rolling7AppointmentsAvg":
            rolling7_appointments
    }


    # ========================================================
    # CREATE DATAFRAME
    # ========================================================

    X = pd.DataFrame(
        [row]
    )


    # ========================================================
    # VERIFY CURRENT ENGINEERED FEATURES
    # ========================================================

    missing_features = [

        feature

        for feature in FEATURE_COLUMNS

        if feature not in X.columns
    ]


    if missing_features:

        raise ValueError(
            "Missing emergency prediction features: "
            + ", ".join(
                missing_features
            )
        )


    # Keep exact current 42-feature engineering order.
    X = X[
        FEATURE_COLUMNS
    ]


    # ========================================================
    # CONTEXT
    # ========================================================

    context = {

        "hospital_id":
            hospital_id,

        "latest_date":
            latest_date,

        "prediction_date":
            prediction_date,

        "yesterday_emergencies":
            int(
                lag1_emergency
            ),

        "rolling3_emergencies":
            float(
                rolling3_emergency
            ),

        "rolling7_emergencies":
            float(
                rolling7_emergency
            ),

        "rolling14_emergencies":
            float(
                rolling14_emergency
            ),

        "rolling28_emergencies":
            float(
                rolling28_emergency
            ),

        "yesterday_triage1":
            int(
                lag1_triage1
            ),

        "yesterday_critical":
            int(
                lag1_critical
            ),

        "yesterday_high_severity":
            int(
                lag1_high_severity
            ),

        "yesterday_admissions":
            int(
                lag1_admissions
            ),

        "yesterday_appointments":
            int(
                lag1_appointments
            )
    }


    return (
        X,
        context
    )


# ============================================================
# ALIGN FEATURES WITH TRAINED MODEL
# ============================================================

def align_features_with_model(
    model,
    X
):

    # ========================================================
    # PREFERRED METHOD
    #
    # sklearn estimators trained using a DataFrame normally
    # remember the original feature names and their order.
    # ========================================================

    if hasattr(
        model,
        "feature_names_in_"
    ):

        model_features = list(
            model.feature_names_in_
        )


        missing_features = [

            feature

            for feature in model_features

            if feature not in X.columns
        ]


        if missing_features:

            raise ValueError(
                "Features required by the trained "
                "Emergency model are missing: "
                + ", ".join(
                    missing_features
                )
            )


        # IMPORTANT:
        #
        # Hospital 1 legacy production model currently expects
        # its original feature set (27 features).
        #
        # New hospital-specific models may later be trained
        # using the complete current 42-feature schema.
        #
        # This automatically supports BOTH cases.
        X_model = X[
            model_features
        ].copy()


        return (
            X_model,
            model_features
        )


    # ========================================================
    # FALLBACK FOR MODELS WITHOUT feature_names_in_
    # ========================================================

    if hasattr(
        model,
        "n_features_in_"
    ):

        expected_count = int(
            model.n_features_in_
        )


        if expected_count != X.shape[1]:

            raise ValueError(
                "The Emergency model does not contain "
                "stored feature names and expects "
                f"{expected_count} features, while the "
                f"current feature engineering creates "
                f"{X.shape[1]} features. "
                "Cannot safely determine the original "
                "feature order."
            )


    return (
        X.copy(),
        list(
            X.columns
        )
    )


# ============================================================
# LOAD LEVEL
# ============================================================

def get_load_level(
    predicted_emergencies
):

    if predicted_emergencies >= 35:

        return "CRITICAL"

    elif predicted_emergencies >= 28:

        return "HIGH"

    elif predicted_emergencies >= 20:

        return "MODERATE"

    else:

        return "LOW"


# ============================================================
# PREDICT
# ============================================================

from emergency_features import (
    build_emergency_features,
    FEATURE_COLUMNS
)

def predict_emergency_load(hospital_id):
    hospital_id = validate_hospital_id(hospital_id)
    metadata = load_metadata(hospital_id)

    try:
        dataset = build_emergency_features(hospital_id)
        if dataset.empty:
            raise ValueError(f"No emergency history found for HospitalID {hospital_id}")

        latest_row = dataset.iloc[-1]
        latest_completed_date = pd.to_datetime(latest_row["Date"])
        target_date = latest_completed_date + pd.Timedelta(days=1)

        # 7-day historical emergencies trend for sparkline
        history = dataset.tail(30)
        history_trend = history["EmergencyCount"].astype(int).tolist()
        history_dates = history["Date"].dt.strftime("%Y-%m-%d").tolist()

        feature_df = dataset.tail(1)[FEATURE_COLUMNS]

        is_fallback = False
        try:
            model = load_model(hospital_id)
            prediction = float(model.predict(feature_df)[0])
        except Exception as model_err:
            print(f"[WARN] Emergency model inference failed: {model_err}. Using 3-day average fallback.")
            prediction = float(latest_row.get("Rolling3EmergencyAvg", latest_row.get("Lag1Emergency", 15)))
            is_fallback = True

        prediction = max(0.0, prediction)
        predicted_count = int(round(prediction))
        load_level = get_load_level(predicted_count)

        rmse_val = float(metadata.get("test_rmse", metadata.get("cv_rmse", 4.0)) or 4.0)
        ci_lower = max(0, int(round(prediction - 1.96 * rmse_val)))
        ci_upper = int(round(prediction + 1.96 * rmse_val))

        model_name = metadata.get("model_name", "Extra Trees Regressor") if metadata else "Extra Trees Regressor"
        if is_fallback:
            model_name = "Rolling 3-Day Average (Fallback)"

        result = {
            "hospital_id": hospital_id,
            "prediction_date": target_date.strftime("%Y-%m-%d"),
            "latest_completed_date": latest_completed_date.strftime("%Y-%m-%d"),
            "predicted_emergencies": predicted_count,
            "raw_prediction": round(prediction, 2),
            "emergency_load_level": load_level,
            "confidence_interval": [ci_lower, ci_upper],
            "historical_trend": history_trend,
            "historical_dates": history_dates,
            "is_fallback": is_fallback,
            "model": model_name,
            "mae": metadata.get("test_mae", metadata.get("cv_mae", None)) if metadata else None,
            "rmse": metadata.get("test_rmse", metadata.get("cv_rmse", None)) if metadata else None,
            "r2": metadata.get("test_r2", metadata.get("cv_r2", None)) if metadata else None,
            "cv_r2": metadata.get("cv_r2", None) if metadata else None,
            "quality_warning": metadata.get("quality_warning", None) if metadata else None,
            "context": {
                "yesterday_emergencies": int(latest_row.get("Lag1Emergency", 0)),
                "three_day_average": round(float(latest_row.get("Rolling3EmergencyAvg", 0)), 2),
                "seven_day_average": round(float(latest_row.get("Rolling7EmergencyAvg", 0)), 2),
                "fourteen_day_average": round(float(latest_row.get("Rolling14EmergencyAvg", 0)), 2),
                "twenty_eight_day_average": round(float(latest_row.get("Rolling28EmergencyAvg", 0)), 2),
                "yesterday_triage1": int(latest_row.get("Lag1Triage1", 0)),
                "yesterday_critical": int(latest_row.get("Lag1Critical", 0)),
                "yesterday_high_severity": int(latest_row.get("Lag1HighSeverity", 0)),
                "yesterday_admissions": int(latest_row.get("Lag1Admissions", 0)),
                "yesterday_appointments": int(latest_row.get("Lag1Appointments", 0))
            }
        }

        return result

    except Exception as error:
        print(f"[ERROR] predict_emergency_load failed for HospitalID {hospital_id}: {error}")
        raise error


# ============================================================
# MAIN
# ============================================================

if __name__ == "__main__":

    TEST_HOSPITAL_ID = 1

    try:

        result = predict_emergency_load(
            TEST_HOSPITAL_ID
        )

        print()

        print(
            "Prediction completed successfully "
            f"for HospitalID {TEST_HOSPITAL_ID}."
        )

        print()

        print(
            result
        )

    except Exception as error:

        print()

        print(
            "Emergency prediction failed:"
        )

        print(
            error
        )

        print()