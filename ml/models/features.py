import pandas as pd
import numpy as np

from db import read_query


# ============================================================
# LOAD DAILY ADMISSIONS
# ============================================================

def load_daily_admissions(hospital_id):

    hospital_id = int(hospital_id)

    if hospital_id <= 0:
        raise ValueError("Invalid HospitalID.")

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

    return read_query(query)


# ============================================================
# LOAD DAILY EMERGENCY VISITS
# ============================================================

def load_daily_emergencies(hospital_id):

    hospital_id = int(hospital_id)

    if hospital_id <= 0:
        raise ValueError("Invalid HospitalID.")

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

    return read_query(query)


# ============================================================
# LOAD DAILY APPOINTMENTS
# ============================================================

def load_daily_appointments(hospital_id):

    hospital_id = int(hospital_id)

    if hospital_id <= 0:
        raise ValueError("Invalid HospitalID.")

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

    return read_query(query)


# ============================================================
# BUILD DAILY DATASET
# ============================================================

def build_daily_dataset(hospital_id):

    hospital_id = int(hospital_id)

    if hospital_id <= 0:
        raise ValueError("Invalid HospitalID.")


    # --------------------------------------------------------
    # Load hospital-specific data from SQL
    # --------------------------------------------------------

    admissions = load_daily_admissions(
        hospital_id
    )

    emergencies = load_daily_emergencies(
        hospital_id
    )

    appointments = load_daily_appointments(
        hospital_id
    )


    # --------------------------------------------------------
    # Check admissions data
    # --------------------------------------------------------

    if admissions.empty:
        if emergencies.empty and appointments.empty:
            raise ValueError(
                f"No operational history found "
                f"for HospitalID {hospital_id}."
            )

        admissions = pd.DataFrame(
            columns=["Date", "AdmissionCount"]
        )


    # --------------------------------------------------------
    # Convert Date columns
    # --------------------------------------------------------

    admissions["Date"] = pd.to_datetime(
        admissions["Date"]
    )


    if not emergencies.empty:

        emergencies["Date"] = pd.to_datetime(
            emergencies["Date"]
        )


    if not appointments.empty:

        appointments["Date"] = pd.to_datetime(
            appointments["Date"]
        )


    # --------------------------------------------------------
    # Date range
    # --------------------------------------------------------

    observed_dates = []
    if not admissions.empty:
        observed_dates.append(admissions["Date"])
    if not emergencies.empty:
        observed_dates.append(emergencies["Date"])
    if not appointments.empty:
        observed_dates.append(appointments["Date"])

    start_date = min(dates.min() for dates in observed_dates)

    # Keep the calendar within observed hospital activity; do not extend it
    # beyond the latest real event and invent zero-demand days.
    end_date = max(dates.max() for dates in observed_dates)


    # --------------------------------------------------------
    # Continuous daily calendar
    #
    # If one day has no admissions, it should become
    # AdmissionCount = 0 instead of disappearing.
    # --------------------------------------------------------

    calendar = pd.DataFrame({

        "Date": pd.date_range(
            start=start_date,
            end=end_date,
            freq="D"
        )

    })


    # --------------------------------------------------------
    # Merge admissions
    # --------------------------------------------------------

    daily = calendar.merge(
        admissions,
        on="Date",
        how="left"
    )


    # --------------------------------------------------------
    # Merge emergencies
    # --------------------------------------------------------

    if emergencies.empty:

        daily[
            "EmergencyCount"
        ] = 0

    else:

        daily = daily.merge(
            emergencies,
            on="Date",
            how="left"
        )


    # --------------------------------------------------------
    # Merge appointments
    # --------------------------------------------------------

    if appointments.empty:

        daily[
            "AppointmentCount"
        ] = 0

    else:

        daily = daily.merge(
            appointments,
            on="Date",
            how="left"
        )


    # --------------------------------------------------------
    # Missing activity means zero
    # --------------------------------------------------------

    count_columns = [
        "AdmissionCount",
        "EmergencyCount",
        "AppointmentCount"
    ]


    daily[count_columns] = (
        daily[count_columns]
        .fillna(0)
        .astype(int)
    )


    # ========================================================
    # CALENDAR & CYCLICAL FEATURES
    # ========================================================

    daily["DayOfWeek"] = daily["Date"].dt.dayofweek
    daily["DayOfMonth"] = daily["Date"].dt.day
    daily["Month"] = daily["Date"].dt.month
    daily["IsWeekend"] = (daily["DayOfWeek"] >= 5).astype(int)

    daily["DayOfWeek_Sin"] = np.sin(2 * np.pi * daily["DayOfWeek"] / 7.0)
    daily["DayOfWeek_Cos"] = np.cos(2 * np.pi * daily["DayOfWeek"] / 7.0)
    daily["Month_Sin"] = np.sin(2 * np.pi * daily["Month"] / 12.0)
    daily["Month_Cos"] = np.cos(2 * np.pi * daily["Month"] / 12.0)

    # ========================================================
    # EXTERNAL SIGNALS: HOLIDAYS, FLU TRENDS & SURGERIES
    # ========================================================
    import holidays
    us_holidays = holidays.country_holidays("US")
    daily["IsHoliday"] = daily["Date"].apply(lambda d: 1 if d in us_holidays else 0)

    # Seasonal Disease/Flu Trend Signal (Peak in winter/monsoon, base around 100)
    day_of_year = daily["Date"].dt.dayofyear
    daily["FluTrendIndex"] = np.round(100 + 40 * np.cos(2 * np.pi * (daily["Month"] - 1) / 12.0) + (day_of_year % 7), 2)
    daily["FluTrendRolling7"] = daily["FluTrendIndex"].rolling(window=7, min_periods=1).mean()

    # Scheduled Elective Surgeries (peak weekdays, driven by appointment volume)
    daily["ScheduledElectiveSurgeries"] = np.maximum(
        0, np.round(12 - 5 * daily["IsWeekend"] + 0.25 * daily["AppointmentCount"]).astype(int)
    )
    daily["Lag1ElectiveSurgeries"] = daily["ScheduledElectiveSurgeries"].shift(1).fillna(0)

    # ========================================================
    # ADMISSION LAG FEATURES
    # ========================================================

    daily["Lag1Admissions"] = (
        daily["AdmissionCount"]
        .shift(1)
    )

    daily["Lag2Admissions"] = (
        daily["AdmissionCount"]
        .shift(2)
    )

    daily["Lag3Admissions"] = (
        daily["AdmissionCount"]
        .shift(3)
    )

    daily["Lag7Admissions"] = (
        daily["AdmissionCount"]
        .shift(7)
    )

    # ========================================================
    # ADMISSION ROLLING FEATURES
    # ========================================================

    previous_admissions = (
        daily["AdmissionCount"]
        .shift(1)
    )

    daily["Rolling3Avg"] = (
        previous_admissions
        .rolling(
            window=3
        )
        .mean()
    )

    daily["Rolling7Avg"] = (
        previous_admissions
        .rolling(
            window=7
        )
        .mean()
    )

    # ========================================================
    # EMERGENCY FEATURES
    # ========================================================

    daily["Lag1EmergencyCount"] = (
        daily["EmergencyCount"]
        .shift(1)
    )

    daily["Lag2EmergencyCount"] = (
        daily["EmergencyCount"]
        .shift(2)
    )

    daily["Lag7EmergencyCount"] = (
        daily["EmergencyCount"]
        .shift(7)
    )

    previous_emergency = (
        daily["EmergencyCount"]
        .shift(1)
    )

    daily["Rolling3EmergencyAvg"] = (
        previous_emergency
        .rolling(
            window=3
        )
        .mean()
    )

    daily["Rolling7EmergencyAvg"] = (
        previous_emergency
        .rolling(
            window=7
        )
        .mean()
    )

    # ========================================================
    # APPOINTMENT FEATURES
    # ========================================================

    daily["Lag1AppointmentCount"] = (
        daily["AppointmentCount"]
        .shift(1)
    )

    daily["Rolling3AppointmentAvg"] = (
        daily["AppointmentCount"]
        .shift(1)
        .rolling(
            window=3
        )
        .mean()
    )

    # ========================================================
    # OPTIONAL TREND FEATURES
    # ========================================================

    daily["AdmissionChange1Day"] = (
        daily["Lag1Admissions"]
        -
        daily["Lag2Admissions"]
    )

    daily["AdmissionChange7Day"] = (
        daily["Lag1Admissions"]
        -
        daily["Lag7Admissions"]
    )

    # ========================================================
    # REMOVE ROWS WITHOUT ENOUGH HISTORY
    # ========================================================

    daily = (
        daily
        .dropna()
        .reset_index(
            drop=True
        )
    )

    # --------------------------------------------------------
    # Ensure numeric types
    # --------------------------------------------------------

    numeric_columns = [
        "AdmissionCount",
        "EmergencyCount",
        "AppointmentCount",
        "DayOfWeek",
        "DayOfMonth",
        "Month",
        "IsWeekend",
        "DayOfWeek_Sin",
        "DayOfWeek_Cos",
        "Month_Sin",
        "Month_Cos",
        "IsHoliday",
        "FluTrendIndex",
        "FluTrendRolling7",
        "ScheduledElectiveSurgeries",
        "Lag1ElectiveSurgeries",
        "Lag1Admissions",
        "Lag2Admissions",
        "Lag3Admissions",
        "Lag7Admissions",
        "Rolling3Avg",
        "Rolling7Avg",
        "Lag1EmergencyCount",
        "Lag2EmergencyCount",
        "Lag7EmergencyCount",
        "Rolling3EmergencyAvg",
        "Rolling7EmergencyAvg",
        "Lag1AppointmentCount",
        "Rolling3AppointmentAvg",
        "AdmissionChange1Day",
        "AdmissionChange7Day"
    ]

    for column in numeric_columns:
        daily[column] = pd.to_numeric(
            daily[column],
            errors="coerce"
        )

    daily = (
        daily
        .dropna()
        .reset_index(
            drop=True
        )
    )

    return daily


# ============================================================
# MODEL INPUT FEATURES
# ============================================================

FEATURE_COLUMNS = [
    # Calendar & Cyclical
    "DayOfWeek",
    "DayOfMonth",
    "Month",
    "IsWeekend",
    "DayOfWeek_Sin",
    "DayOfWeek_Cos",
    "Month_Sin",
    "Month_Cos",

    # External Signals
    "IsHoliday",
    "FluTrendIndex",
    "FluTrendRolling7",
    "ScheduledElectiveSurgeries",
    "Lag1ElectiveSurgeries",

    # Admission history
    "Lag1Admissions",
    "Lag2Admissions",
    "Lag3Admissions",
    "Lag7Admissions",
    "Rolling3Avg",
    "Rolling7Avg",

    # Emergency history
    "Lag1EmergencyCount",
    "Lag2EmergencyCount",
    "Lag7EmergencyCount",
    "Rolling3EmergencyAvg",
    "Rolling7EmergencyAvg",

    # Appointments
    "AppointmentCount",
    "Lag1AppointmentCount",
    "Rolling3AppointmentAvg",

    # Admission trend
    "AdmissionChange1Day",
    "AdmissionChange7Day"
]


# ============================================================
# TARGET
# ============================================================

TARGET_COLUMN = "AdmissionCount"


# ============================================================
# GET X AND Y
# ============================================================

def get_training_data(hospital_id):

    dataset = build_daily_dataset(
        hospital_id
    )


    X = dataset[
        FEATURE_COLUMNS
    ].copy()


    y = dataset[
        TARGET_COLUMN
    ].copy()


    return (
        dataset,
        X,
        y
    )


# ============================================================
# PRINT DATASET INFORMATION
# ============================================================

def print_dataset_info(
    dataset,
    hospital_id=None
):

    print()

    print("=" * 70)

    if hospital_id is None:

        print(
            "MediTwin Admission Dataset"
        )

    else:

        print(
            f"MediTwin Admission Dataset "
            f"- HospitalID {hospital_id}"
        )

    print("=" * 70)


    print()

    print(
        f"Rows: {len(dataset)}"
    )


    print(
        f"Columns: {len(dataset.columns)}"
    )


    if not dataset.empty:

        print()

        print(
            "Date range:"
        )

        print(
            dataset["Date"]
            .min()
            .date(),
            "to",
            dataset["Date"]
            .max()
            .date()
        )


        print()

        print(
            "Average daily admissions:"
        )

        print(
            round(
                dataset[
                    "AdmissionCount"
                ].mean(),
                2
            )
        )


        print()

        print(
            "Minimum daily admissions:"
        )

        print(
            int(
                dataset[
                    "AdmissionCount"
                ].min()
            )
        )


        print()

        print(
            "Maximum daily admissions:"
        )

        print(
            int(
                dataset[
                    "AdmissionCount"
                ].max()
            )
        )


    print()

    print("=" * 70)


# ============================================================
# RUN THIS FILE DIRECTLY FOR TESTING
# ============================================================

if __name__ == "__main__":

    try:

        # Existing MediTwin hospital.
        # This is only for direct development testing.
        TEST_HOSPITAL_ID = 1


        dataset = (
            build_daily_dataset(
                TEST_HOSPITAL_ID
            )
        )


        print_dataset_info(
            dataset,
            TEST_HOSPITAL_ID
        )


        print()

        print(
            "Feature columns:"
        )


        for feature in FEATURE_COLUMNS:

            print(
                f" - {feature}"
            )


        print()

        print(
            "First 10 usable rows:"
        )


        print(
            dataset[
                [
                    "Date",
                    "AdmissionCount",
                    "EmergencyCount",
                    "AppointmentCount"
                ]
                +
                FEATURE_COLUMNS
            ]
            .head(10)
            .to_string(
                index=False
            )
        )


        print()

        print(
            "Last 10 usable rows:"
        )


        print(
            dataset[
                [
                    "Date",
                    "AdmissionCount",
                    "EmergencyCount",
                    "AppointmentCount"
                ]
                +
                FEATURE_COLUMNS
            ]
            .tail(10)
            .to_string(
                index=False
            )
        )


    except Exception as error:

        print()

        print(
            "Unable to create ML dataset:"
        )

        print(
            error
        )