import json
import joblib
import pandas as pd

from functools import lru_cache

from db import read_query
from features import FEATURE_COLUMNS, build_daily_dataset

def predict_next_day(hospital_id):
    hospital_id = validate_hospital_id(hospital_id)
    metadata = load_metadata(hospital_id)

    try:
        dataset = build_daily_dataset(hospital_id)
        if dataset.empty:
            raise ValueError(f"No admission history found for HospitalID {hospital_id}")

        latest_row = dataset.iloc[-1]
        latest_completed_date = pd.to_datetime(latest_row["Date"])
        target_date = latest_completed_date + pd.Timedelta(days=1)

        history = dataset.tail(30)
        history_trend = history["AdmissionCount"].astype(int).tolist()
        history_dates = history["Date"].dt.strftime("%Y-%m-%d").tolist()

        feature_df = dataset.tail(1)[FEATURE_COLUMNS]

        is_fallback = False
        try:
            model = load_model(hospital_id)
            prediction = float(model.predict(feature_df)[0])
        except Exception as model_err:
            print(f"[WARN] Admission model inference failed: {model_err}. Using rolling average fallback.")
            prediction = float(latest_row.get("Rolling3Avg", latest_row.get("Lag1Admissions", 15)))
            is_fallback = True

        prediction = max(0.0, prediction)
        predicted_admissions = int(round(prediction))

        rolling7 = float(latest_row.get("Rolling7Avg", 14.0))
        demand_level = get_demand_level(predicted_admissions, rolling7)

        rmse_val = float(metadata.get("test_rmse", metadata.get("cv_rmse", 5.0)) or 5.0)
        ci_lower = max(0, int(round(prediction - 1.96 * rmse_val)))
        ci_upper = int(round(prediction + 1.96 * rmse_val))

        model_name = metadata.get("model_name", "Gradient Boosting Regressor") if metadata else "Gradient Boosting Regressor"
        if is_fallback:
            model_name = "Rolling 3-Day Baseline (Fallback)"

        result = {
            "hospital_id": hospital_id,
            "prediction_date": target_date.strftime("%Y-%m-%d"),
            "latest_completed_date": latest_completed_date.strftime("%Y-%m-%d"),
            "predicted_admissions": predicted_admissions,
            "raw_prediction": round(prediction, 2),
            "demand_level": demand_level,
            "yesterday_admissions": int(latest_row.get("Lag1Admissions", 0)),
            "rolling_3_day_average": round(float(latest_row.get("Rolling3Avg", 0)), 2),
            "rolling_7_day_average": round(rolling7, 2),
            "yesterday_emergencies": int(latest_row.get("Lag1EmergencyCount", 0)),
            "scheduled_appointments": int(latest_row.get("AppointmentCount", 0)),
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
        print(f"[ERROR] predict_next_day failed for HospitalID {hospital_id}: {error}")
        raise error

from model_paths import (
    resolve_model_path,
    resolve_metadata_path,
    validate_hospital_id
)


# ============================================================
# LOAD HOSPITAL-SPECIFIC MODEL
# ============================================================

@lru_cache(maxsize=32)
def load_model(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    model_path = resolve_model_path(
        hospital_id,
        "admission"
    )

    return joblib.load(
        model_path
    )


# ============================================================
# LOAD HOSPITAL-SPECIFIC METADATA
# ============================================================

@lru_cache(maxsize=32)
def load_metadata(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    metadata_path = resolve_metadata_path(
        hospital_id,
        "admission"
    )

    if metadata_path is None:
        return {}

    with open(
        metadata_path,
        "r",
        encoding="utf-8"
    ) as file:

        return json.load(file)


# ============================================================
# LOAD COMPLETED DAILY ADMISSIONS
# ============================================================

def get_admission_history(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    SELECT
        CAST(AdmissionTime AS DATE) AS Date,
        COUNT(*) AS AdmissionCount
    FROM dbo.Admissions
    WHERE
        HospitalID = {hospital_id}
        AND CAST(AdmissionTime AS DATE)
            < CAST(GETDATE() AS DATE)
    GROUP BY
        CAST(AdmissionTime AS DATE)
    ORDER BY
        Date
    """

    data = read_query(query)

    if data.empty:
        raise ValueError(
            f"No completed admission history found "
            f"for HospitalID {hospital_id}."
        )

    data["Date"] = pd.to_datetime(
        data["Date"]
    )

    return data


# ============================================================
# LOAD COMPLETED DAILY EMERGENCY HISTORY
# ============================================================

def get_emergency_history(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    SELECT
        CAST(ArrivalTime AS DATE) AS Date,
        COUNT(*) AS EmergencyCount
    FROM dbo.EmergencyVisits
    WHERE
        HospitalID = {hospital_id}
        AND CAST(ArrivalTime AS DATE)
            < CAST(GETDATE() AS DATE)
    GROUP BY
        CAST(ArrivalTime AS DATE)
    ORDER BY
        Date
    """

    data = read_query(query)

    if not data.empty:

        data["Date"] = pd.to_datetime(
            data["Date"]
        )

    return data


# ============================================================
# APPOINTMENTS FOR TARGET DATE
# ============================================================

def get_target_appointments(
    hospital_id,
    target_date
):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    date_string = target_date.strftime(
        "%Y-%m-%d"
    )

    query = f"""
    SELECT
        COUNT(*) AS AppointmentCount
    FROM dbo.Appointments
    WHERE
        HospitalID = {hospital_id}
        AND CAST(AppointmentTime AS DATE)
            = '{date_string}'
        AND (
            Status IS NULL
            OR Status NOT IN (
                'Cancelled',
                'Canceled'
            )
        )
    """

    data = read_query(query)

    if data.empty:
        return 0

    value = data.iloc[0][
        "AppointmentCount"
    ]

    if pd.isna(value):
        return 0

    return int(value)


# ============================================================
# HISTORICAL APPOINTMENTS
# ============================================================

def get_appointment_history(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    SELECT
        CAST(AppointmentTime AS DATE) AS Date,
        COUNT(*) AS AppointmentCount
    FROM dbo.Appointments
    WHERE
        HospitalID = {hospital_id}
        AND CAST(AppointmentTime AS DATE)
            < CAST(GETDATE() AS DATE)
    GROUP BY
        CAST(AppointmentTime AS DATE)
    ORDER BY
        Date
    """

    data = read_query(query)

    if not data.empty:

        data["Date"] = pd.to_datetime(
            data["Date"]
        )

    return data


# ============================================================
# CREATE CONTINUOUS HOSPITAL HISTORY
# ============================================================

def create_history(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    admissions = get_admission_history(
        hospital_id
    )

    emergencies = get_emergency_history(
        hospital_id
    )

    appointments = get_appointment_history(
        hospital_id
    )

    start_date = admissions[
        "Date"
    ].min()

    # Last completed calendar day = yesterday
    end_date = (
        pd.Timestamp.today().normalize()
        - pd.Timedelta(days=1)
    )

    calendar = pd.DataFrame({
        "Date": pd.date_range(
            start=start_date,
            end=end_date,
            freq="D"
        )
    })

    history = calendar.merge(
        admissions,
        on="Date",
        how="left"
    )

    if emergencies.empty:

        history[
            "EmergencyCount"
        ] = 0

    else:

        history = history.merge(
            emergencies,
            on="Date",
            how="left"
        )

    if appointments.empty:

        history[
            "AppointmentCount"
        ] = 0

    else:

        history = history.merge(
            appointments,
            on="Date",
            how="left"
        )

    columns = [
        "AdmissionCount",
        "EmergencyCount",
        "AppointmentCount"
    ]

    history[columns] = (
        history[columns]
        .fillna(0)
        .astype(int)
    )

    return history


# ============================================================
# CREATE FEATURES FOR NEXT DAY
# ============================================================

def create_prediction_features(
    hospital_id,
    history,
    target_date
):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    if len(history) < 7:

        raise ValueError(
            f"At least 7 completed days are required "
            f"to predict admissions for "
            f"HospitalID {hospital_id}."
        )

    admissions = (
        history["AdmissionCount"]
        .astype(float)
        .tolist()
    )

    emergencies = (
        history["EmergencyCount"]
        .astype(float)
        .tolist()
    )

    appointments = (
        history["AppointmentCount"]
        .astype(float)
        .tolist()
    )

    target_appointment_count = (
        get_target_appointments(
            hospital_id,
            target_date
        )
    )


    # ========================================================
    # CALENDAR FEATURES
    # ========================================================

    day_of_week = (
        target_date.dayofweek
    )

    day_of_month = (
        target_date.day
    )

    month = (
        target_date.month
    )

    is_weekend = int(
        day_of_week >= 5
    )


    # ========================================================
    # ADMISSION FEATURES
    # ========================================================

    lag1_admissions = admissions[-1]
    lag2_admissions = admissions[-2]
    lag3_admissions = admissions[-3]
    lag7_admissions = admissions[-7]

    rolling3_avg = (
        sum(admissions[-3:])
        / 3
    )

    rolling7_avg = (
        sum(admissions[-7:])
        / 7
    )


    # ========================================================
    # EMERGENCY FEATURES
    # ========================================================

    lag1_emergency = emergencies[-1]
    lag2_emergency = emergencies[-2]
    lag7_emergency = emergencies[-7]

    rolling3_emergency = (
        sum(emergencies[-3:])
        / 3
    )

    rolling7_emergency = (
        sum(emergencies[-7:])
        / 7
    )


    # ========================================================
    # APPOINTMENT FEATURES
    # ========================================================

    lag1_appointment = (
        appointments[-1]
    )

    rolling3_appointment = (
        sum(appointments[-3:])
        / 3
    )


    # ========================================================
    # TREND FEATURES
    # ========================================================

    admission_change_1day = (
        lag1_admissions
        - lag2_admissions
    )

    admission_change_7day = (
        lag1_admissions
        - lag7_admissions
    )


    # ========================================================
    # FEATURE DICTIONARY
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

        "Lag1Admissions":
            lag1_admissions,

        "Lag2Admissions":
            lag2_admissions,

        "Lag3Admissions":
            lag3_admissions,

        "Lag7Admissions":
            lag7_admissions,

        "Rolling3Avg":
            rolling3_avg,

        "Rolling7Avg":
            rolling7_avg,

        "Lag1EmergencyCount":
            lag1_emergency,

        "Lag2EmergencyCount":
            lag2_emergency,

        "Lag7EmergencyCount":
            lag7_emergency,

        "Rolling3EmergencyAvg":
            rolling3_emergency,

        "Rolling7EmergencyAvg":
            rolling7_emergency,

        "AppointmentCount":
            target_appointment_count,

        "Lag1AppointmentCount":
            lag1_appointment,

        "Rolling3AppointmentAvg":
            rolling3_appointment,

        "AdmissionChange1Day":
            admission_change_1day,

        "AdmissionChange7Day":
            admission_change_7day
    }

    feature_df = pd.DataFrame(
        [features]
    )

    # IMPORTANT:
    # Exact training column order.
    feature_df = feature_df[
        FEATURE_COLUMNS
    ]

    return (
        feature_df,
        features
    )


# ============================================================
# DEMAND LEVEL
# ============================================================

def get_demand_level(
    prediction,
    rolling7
):

    if rolling7 <= 0:
        return "NORMAL"

    ratio = (
        prediction
        / rolling7
    )

    if ratio >= 1.25:
        return "VERY HIGH"

    elif ratio >= 1.10:
        return "HIGH"

    elif ratio <= 0.75:
        return "LOW"

    return "NORMAL"


# ============================================================
# ============================================================
# DISPLAY
# ============================================================

def print_prediction(result):

    print()

    print("=" * 60)

    print(
        "MediTwin Admission Demand Prediction"
    )

    print("=" * 60)

    print(
        f"HospitalID           : "
        f"{result['hospital_id']}"
    )

    print(
        f"Latest Completed Day : "
        f"{result['latest_completed_date']}"
    )

    print(
        f"Prediction Date      : "
        f"{result['prediction_date']}"
    )

    print(
        f"Model                : "
        f"{result['model']}"
    )

    print("-" * 60)

    print(
        f"Yesterday Admissions : "
        f"{result['yesterday_admissions']}"
    )

    print(
        f"3-Day Average        : "
        f"{result['rolling_3_day_average']}"
    )

    print(
        f"7-Day Average        : "
        f"{result['rolling_7_day_average']}"
    )

    print(
        f"Yesterday Emergencies: "
        f"{result['yesterday_emergencies']}"
    )

    print(
        f"Scheduled Appointments: "
        f"{result['scheduled_appointments']}"
    )

    print("-" * 60)

    print(
        f"PREDICTED ADMISSIONS : "
        f"{result['predicted_admissions']}"
    )

    print(
        f"DEMAND LEVEL         : "
        f"{result['demand_level']}"
    )

    print("=" * 60)

    print()


# ============================================================
# MAIN
# ============================================================

if __name__ == "__main__":

    TEST_HOSPITAL_ID = 1

    try:

        result = predict_next_day(
            TEST_HOSPITAL_ID
        )

        print_prediction(
            result
        )

    except Exception as error:

        print()

        print(
            "Admission prediction failed:"
        )

        print(error)

        print()