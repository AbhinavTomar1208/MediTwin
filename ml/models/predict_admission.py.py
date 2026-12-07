import os
import json
import joblib
import pandas as pd

from db import read_query
from features import FEATURE_COLUMNS
from functools import lru_cache

# ============================================================
# PATHS
# ============================================================

BASE_DIR = os.path.dirname(
    os.path.abspath(__file__)
)

MODEL_DIR = os.path.join(
    BASE_DIR,
    "models"
)

MODEL_PATH = os.path.join(
    MODEL_DIR,
    "admission_demand_model.joblib"
)

METADATA_PATH = os.path.join(
    MODEL_DIR,
    "admission_demand_metadata.json"
)


# ============================================================
# LOAD MODEL
# ============================================================

@lru_cache(maxsize=1)
def load_model():
    if not os.path.exists(MODEL_PATH):
        raise FileNotFoundError(
            f"Model not found:\n{MODEL_PATH}"
        )

    model = joblib.load(MODEL_PATH)

    return model


# ============================================================
# LOAD METADATA
# ============================================================

def load_metadata():
    if not os.path.exists(METADATA_PATH):
        return None

    with open(
        METADATA_PATH,
        "r",
        encoding="utf-8"
    ) as file:
        return json.load(file)


# ============================================================
# LOAD COMPLETED DAILY ADMISSIONS
# ============================================================

ddef get_admission_history(
    hospital_id
):

    hospital_id = int(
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

    data = read_query(
        query
    )

    if data.empty:

        raise ValueError(
            f"No completed admission history "
            f"found for HospitalID "
            f"{hospital_id}."
        )

    data["Date"] = pd.to_datetime(
        data["Date"]
    )

    return data
# ============================================================
# LOAD COMPLETED DAILY EMERGENCY HISTORY
# ============================================================

def get_emergency_history(
    hospital_id
):

    hospital_id = int(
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

    data = read_query(
        query
    )

    if not data.empty:

        data["Date"] = pd.to_datetime(
            data["Date"]
        )

    return data

# ============================================================
# APPOINTMENTS FOR TARGET DATE
# ============================================================

def get_target_appointments(
    target_date,
    hospital_id
):

    hospital_id = int(
        hospital_id
    )

    date_string = (
        target_date.strftime(
            "%Y-%m-%d"
        )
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

    data = read_query(
        query
    )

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

def get_appointment_history(
    hospital_id
):

    hospital_id = int(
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

    data = read_query(
        query
    )

    if not data.empty:

        data["Date"] = pd.to_datetime(
            data["Date"]
        )

    return data

# ============================================================
# CREATE CONTINUOUS HISTORY
# ============================================================

def create_history(
    hospital_id
):

    admissions = (
        get_admission_history(
            hospital_id
        )
    )

    emergencies = (
        get_emergency_history(
            hospital_id
        )
    )

    appointments = (
        get_appointment_history(
            hospital_id
        )
    )

    start_date = (
        admissions["Date"].min()
    )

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
    history,
    target_date,
    hospital_id
):

    if len(history) < 7:
        raise ValueError(
            "At least 7 completed days are required "
            "to create prediction features."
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
            target_date
        )
    )

    # --------------------------------------------------------
    # Calendar features
    # --------------------------------------------------------

    day_of_week = target_date.dayofweek
    day_of_month = target_date.day
    month = target_date.month

    is_weekend = int(
        day_of_week >= 5
    )

    # --------------------------------------------------------
    # Admission features
    # --------------------------------------------------------

    lag1_admissions = admissions[-1]
    lag2_admissions = admissions[-2]
    lag3_admissions = admissions[-3]
    lag7_admissions = admissions[-7]

    rolling3_avg = sum(
        admissions[-3:]
    ) / 3

    rolling7_avg = sum(
        admissions[-7:]
    ) / 7

    # --------------------------------------------------------
    # Emergency features
    # --------------------------------------------------------

    lag1_emergency = emergencies[-1]
    lag2_emergency = emergencies[-2]
    lag7_emergency = emergencies[-7]

    rolling3_emergency = sum(
        emergencies[-3:]
    ) / 3

    rolling7_emergency = sum(
        emergencies[-7:]
    ) / 7

    # --------------------------------------------------------
    # Appointment history features
    # --------------------------------------------------------

    lag1_appointment = appointments[-1]

    rolling3_appointment = sum(
        appointments[-3:]
    ) / 3

    # --------------------------------------------------------
    # Trend features
    # --------------------------------------------------------

    admission_change_1day = (
        lag1_admissions
        - lag2_admissions
    )

    admission_change_7day = (
        lag1_admissions
        - lag7_admissions
    )

    # --------------------------------------------------------
    # Construct feature dictionary
    # --------------------------------------------------------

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

    # Critical:
    # prediction column order must exactly match training.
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
# PREDICT NEXT DAY
# ============================================================

def predict_next_day():

    model = load_model()

    history = create_history()

    latest_completed_date = (
        history["Date"].max()
    )

    # We predict the day immediately after the
    # latest COMPLETED day.
    target_date = (
        latest_completed_date
        + pd.Timedelta(days=1)
    )

    feature_df, features = (
        create_prediction_features(
            history,
            target_date
        )
    )

    prediction = model.predict(
        feature_df
    )[0]

    # Admission count cannot be negative.
    prediction = max(
        0,
        float(prediction)
    )

    predicted_admissions = int(
        round(prediction)
    )

    demand_level = get_demand_level(
        predicted_admissions,
        features["Rolling7Avg"]
    )

    result = {
        "prediction_date":
            target_date.strftime(
                "%Y-%m-%d"
            ),

        "latest_completed_date":
            latest_completed_date.strftime(
                "%Y-%m-%d"
            ),

        "predicted_admissions":
            predicted_admissions,

        "raw_prediction":
            round(
                prediction,
                2
            ),

        "demand_level":
            demand_level,

        "yesterday_admissions":
            int(
                features[
                    "Lag1Admissions"
                ]
            ),

        "rolling_3_day_average":
            round(
                features[
                    "Rolling3Avg"
                ],
                2
            ),

        "rolling_7_day_average":
            round(
                features[
                    "Rolling7Avg"
                ],
                2
            ),

        "yesterday_emergencies":
            int(
                features[
                    "Lag1EmergencyCount"
                ]
            ),

        "scheduled_appointments":
            int(
                features[
                    "AppointmentCount"
                ]
            )
    }

    return result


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
        f"Latest Completed Day : "
        f"{result['latest_completed_date']}"
    )

    print(
        f"Prediction Date      : "
        f"{result['prediction_date']}"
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

    try:

        result = predict_next_day()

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
