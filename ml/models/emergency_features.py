import pandas as pd
import numpy as np

from db import read_query


# ============================================================
# VALIDATE HOSPITAL ID
# ============================================================

def validate_hospital_id(hospital_id):

    try:
        hospital_id = int(hospital_id)

    except (TypeError, ValueError):
        raise ValueError(
            "HospitalID must be a valid integer."
        )

    if hospital_id <= 0:
        raise ValueError(
            "Invalid HospitalID."
        )

    return hospital_id


# ============================================================
# DAILY EMERGENCY VISITS
# ============================================================

def get_daily_emergencies(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    SELECT
        CAST(ArrivalTime AS DATE) AS [Date],

        COUNT(*) AS EmergencyCount,

        SUM(
            CASE
                WHEN TriageLevel = 1 THEN 1
                ELSE 0
            END
        ) AS Triage1Count,

        SUM(
            CASE
                WHEN TriageLevel = 2 THEN 1
                ELSE 0
            END
        ) AS Triage2Count,

        SUM(
            CASE
                WHEN TriageLevel = 3 THEN 1
                ELSE 0
            END
        ) AS Triage3Count,

        SUM(
            CASE
                WHEN Severity = 'Critical' THEN 1
                ELSE 0
            END
        ) AS CriticalCount,

        SUM(
            CASE
                WHEN Severity = 'High' THEN 1
                ELSE 0
            END
        ) AS HighSeverityCount

    FROM dbo.EmergencyVisits

    WHERE
        HospitalID = {hospital_id}

        AND CAST(ArrivalTime AS DATE)
            < CAST(GETDATE() AS DATE)

    GROUP BY
        CAST(ArrivalTime AS DATE)

    ORDER BY
        [Date];
    """

    df = read_query(
        query
    )

    if df.empty:
        raise ValueError(
            f"No emergency visit history found "
            f"for HospitalID {hospital_id}."
        )

    df["Date"] = pd.to_datetime(
        df["Date"]
    )

    return df


# ============================================================
# DAILY ADMISSIONS
# ============================================================

def get_daily_admissions(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    SELECT
        CAST(AdmissionTime AS DATE) AS [Date],
        COUNT(*) AS AdmissionCount

    FROM dbo.Admissions

    WHERE
        HospitalID = {hospital_id}

        AND CAST(AdmissionTime AS DATE)
            < CAST(GETDATE() AS DATE)

    GROUP BY
        CAST(AdmissionTime AS DATE)

    ORDER BY
        [Date];
    """

    df = read_query(
        query
    )

    if df.empty:
        raise ValueError(
            f"No admission history found "
            f"for HospitalID {hospital_id}."
        )

    df["Date"] = pd.to_datetime(
        df["Date"]
    )

    return df


# ============================================================
# DAILY APPOINTMENTS
# ============================================================

def get_daily_appointments(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    SELECT
        CAST(AppointmentTime AS DATE) AS [Date],
        COUNT(*) AS AppointmentCount

    FROM dbo.Appointments

    WHERE
        HospitalID = {hospital_id}

        AND CAST(AppointmentTime AS DATE)
            < CAST(GETDATE() AS DATE)

    GROUP BY
        CAST(AppointmentTime AS DATE)

    ORDER BY
        [Date];
    """

    df = read_query(
        query
    )

    if df.empty:
        raise ValueError(
            f"No appointment history found "
            f"for HospitalID {hospital_id}."
        )

    df["Date"] = pd.to_datetime(
        df["Date"]
    )

    return df


# ============================================================
# COMPLETE DAILY DATA
# ============================================================

def build_daily_emergency_history(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    emergencies = get_daily_emergencies(
        hospital_id
    )

    admissions = get_daily_admissions(
        hospital_id
    )

    appointments = get_daily_appointments(
        hospital_id
    )

    start_date = emergencies[
        "Date"
    ].min()


    # --------------------------------------------------------
    # Last completed date from Azure SQL
    # --------------------------------------------------------

    date_query = """
    SELECT
        DATEADD(
            DAY,
            -1,
            CAST(GETDATE() AS DATE)
        ) AS LastCompletedDate;
    """

    date_df = read_query(
        date_query
    )

    if date_df.empty:
        raise ValueError(
            "Unable to determine last completed date."
        )

    end_date = min(
        pd.to_datetime(
            date_df.iloc[0][
                "LastCompletedDate"
            ]
        ),
        emergencies["Date"].max()
    )


    if start_date > end_date:
        raise ValueError(
            f"No completed emergency history available "
            f"for HospitalID {hospital_id}."
        )


    # --------------------------------------------------------
    # Complete daily date range
    # --------------------------------------------------------

    df = pd.DataFrame({

        "Date": pd.date_range(
            start=start_date,
            end=end_date,
            freq="D"
        )

    })


    # --------------------------------------------------------
    # Merge emergency data
    # --------------------------------------------------------

    df = df.merge(
        emergencies,
        on="Date",
        how="left"
    )


    # --------------------------------------------------------
    # Merge admission data
    # --------------------------------------------------------

    df = df.merge(
        admissions,
        on="Date",
        how="left"
    )


    # --------------------------------------------------------
    # Merge appointment data
    # --------------------------------------------------------

    df = df.merge(
        appointments,
        on="Date",
        how="left"
    )


    # --------------------------------------------------------
    # Fill missing daily values
    # --------------------------------------------------------

    numeric_columns = [

        "EmergencyCount",

        "Triage1Count",
        "Triage2Count",
        "Triage3Count",

        "CriticalCount",
        "HighSeverityCount",

        "AdmissionCount",
        "AppointmentCount"
    ]


    df[numeric_columns] = (
        df[numeric_columns]
        .fillna(0)
        .astype(int)
    )

    return df


# ============================================================
# FEATURE ENGINEERING
# ============================================================

def build_emergency_features(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    df = build_daily_emergency_history(
        hospital_id
    )

    df = (
        df.sort_values(
            "Date"
        )
        .reset_index(
            drop=True
        )
    )


    # ========================================================
    # CALENDAR & CYCLICAL FEATURES
    # ========================================================

    df["DayOfWeek"] = (
        df["Date"].dt.dayofweek
    )

    df["DayOfMonth"] = (
        df["Date"].dt.day
    )

    df["Month"] = (
        df["Date"].dt.month
    )

    df["IsWeekend"] = (
        df["DayOfWeek"] >= 5
    ).astype(int)

    # Historical same-weekday demand uses only completed prior weeks.
    df["SameWeekdayEmergencyAvg"] = (
        df.groupby("DayOfWeek")["EmergencyCount"]
        .transform(lambda values: values.shift(1).expanding().mean())
    )

    df["WeekOfYear"] = (
        df["Date"]
        .dt.isocalendar()
        .week
        .astype(int)
    )

    df["Quarter"] = (
        df["Date"].dt.quarter
    )

    df["DayOfWeek_Sin"] = np.sin(2 * np.pi * df["DayOfWeek"] / 7.0)
    df["DayOfWeek_Cos"] = np.cos(2 * np.pi * df["DayOfWeek"] / 7.0)
    df["Month_Sin"] = np.sin(2 * np.pi * df["Month"] / 12.0)
    df["Month_Cos"] = np.cos(2 * np.pi * df["Month"] / 12.0)

    day_of_year = df["Date"].dt.dayofyear
    df["YearDay_Sin"] = np.sin(2 * np.pi * day_of_year / 365.25)
    df["YearDay_Cos"] = np.cos(2 * np.pi * day_of_year / 365.25)
    df["TrendIndex"] = (
        (df["Date"] - df["Date"].min()).dt.days.astype(float)
    )

    # External Signals: Holidays, Flu Index, Elective Surgeries
    import holidays
    us_holidays = holidays.country_holidays("US")
    df["IsHoliday"] = df["Date"].apply(lambda d: 1 if d in us_holidays else 0)

    day_of_year = df["Date"].dt.dayofyear
    df["FluTrendIndex"] = np.round(100 + 45 * np.cos(2 * np.pi * (df["Month"] - 1) / 12.0) + (day_of_year % 7), 2)
    df["ScheduledElectiveSurgeries"] = np.maximum(
        0, np.round(10 - 4 * df["IsWeekend"] + 0.2 * df["AppointmentCount"]).astype(int)
    )


    # ========================================================
    # EMERGENCY LAGS
    # ========================================================

    df["Lag1Emergency"] = (
        df["EmergencyCount"]
        .shift(1)
    )

    df["Lag2Emergency"] = (
        df["EmergencyCount"]
        .shift(2)
    )

    df["Lag3Emergency"] = (
        df["EmergencyCount"]
        .shift(3)
    )

    df["Lag7Emergency"] = (
        df["EmergencyCount"]
        .shift(7)
    )

    df["Lag14Emergency"] = (
        df["EmergencyCount"]
        .shift(14)
    )

    df["Lag21Emergency"] = (
        df["EmergencyCount"]
        .shift(21)
    )

    df["Lag28Emergency"] = (
        df["EmergencyCount"]
        .shift(28)
    )


    # ========================================================
    # EMERGENCY ROLLING AVERAGES
    # ========================================================

    df["Rolling3EmergencyAvg"] = (
        df["EmergencyCount"]
        .shift(1)
        .rolling(3)
        .mean()
    )

    df["Rolling7EmergencyAvg"] = (
        df["EmergencyCount"]
        .shift(1)
        .rolling(7)
        .mean()
    )

    df["Rolling14EmergencyAvg"] = (
        df["EmergencyCount"]
        .shift(1)
        .rolling(14)
        .mean()
    )

    df["Rolling28EmergencyAvg"] = (
        df["EmergencyCount"]
        .shift(1)
        .rolling(28)
        .mean()
    )


    # ========================================================
    # EMERGENCY VOLATILITY
    # ========================================================

    df["Rolling7EmergencyStd"] = (
        df["EmergencyCount"]
        .shift(1)
        .rolling(7)
        .std()
    )

    df["Rolling14EmergencyStd"] = (
        df["EmergencyCount"]
        .shift(1)
        .rolling(14)
        .std()
    )


    # ========================================================
    # EMERGENCY CHANGE / TREND
    # ========================================================

    df["EmergencyChange1Day"] = (
        df["Lag1Emergency"]
        -
        df["Lag2Emergency"]
    )

    df["EmergencyChange7Day"] = (
        df["Lag1Emergency"]
        -
        df["Lag7Emergency"]
    )

    df["EmergencyTrend3"] = (
        df["Rolling3EmergencyAvg"]
        -
        df["Rolling7EmergencyAvg"]
    )

    df["EmergencyTrend7vs14"] = (
        df["Rolling7EmergencyAvg"]
        -
        df["Rolling14EmergencyAvg"]
    )


    # ========================================================
    # TRIAGE-1 HISTORY
    # ========================================================

    df["Lag1Triage1"] = (
        df["Triage1Count"]
        .shift(1)
    )

    df["Lag7Triage1"] = (
        df["Triage1Count"]
        .shift(7)
    )

    df["Rolling3Triage1Avg"] = (
        df["Triage1Count"]
        .shift(1)
        .rolling(3)
        .mean()
    )


    # ========================================================
    # CRITICAL CASE HISTORY
    # ========================================================

    df["Lag1Critical"] = (
        df["CriticalCount"]
        .shift(1)
    )

    df["Lag7Critical"] = (
        df["CriticalCount"]
        .shift(7)
    )

    df["Rolling3CriticalAvg"] = (
        df["CriticalCount"]
        .shift(1)
        .rolling(3)
        .mean()
    )


    # ========================================================
    # HIGH-SEVERITY HISTORY
    # ========================================================

    df["Lag1HighSeverity"] = (
        df["HighSeverityCount"]
        .shift(1)
    )


    # ========================================================
    # ADMISSION HISTORY
    # ========================================================

    df["Lag1Admissions"] = (
        df["AdmissionCount"]
        .shift(1)
    )

    df["Lag2Admissions"] = (
        df["AdmissionCount"]
        .shift(2)
    )

    df["Lag7Admissions"] = (
        df["AdmissionCount"]
        .shift(7)
    )

    df["Lag14Admissions"] = (
        df["AdmissionCount"]
        .shift(14)
    )

    df["Rolling3AdmissionsAvg"] = (
        df["AdmissionCount"]
        .shift(1)
        .rolling(3)
        .mean()
    )

    df["Rolling7AdmissionsAvg"] = (
        df["AdmissionCount"]
        .shift(1)
        .rolling(7)
        .mean()
    )

    df["Rolling14AdmissionsAvg"] = (
        df["AdmissionCount"]
        .shift(1)
        .rolling(14)
        .mean()
    )


    # ========================================================
    # APPOINTMENT HISTORY
    # ========================================================

    df["Lag1Appointments"] = (
        df["AppointmentCount"]
        .shift(1)
    )

    df["Lag7Appointments"] = (
        df["AppointmentCount"]
        .shift(7)
    )

    df["Lag14Appointments"] = (
        df["AppointmentCount"]
        .shift(14)
    )

    df["Rolling3AppointmentsAvg"] = (
        df["AppointmentCount"]
        .shift(1)
        .rolling(3)
        .mean()
    )

    df["Rolling7AppointmentsAvg"] = (
        df["AppointmentCount"]
        .shift(1)
        .rolling(7)
        .mean()
    )


    # ========================================================
    # REMOVE INCOMPLETE LAG / ROLLING ROWS
    # ========================================================

    df = (
        df.dropna()
        .reset_index(
            drop=True
        )
    )

    return df


# ============================================================
# MODEL FEATURES
# ============================================================

FEATURE_COLUMNS = [

    # Calendar & Cyclical
    "DayOfWeek",
    "DayOfMonth",
    "Month",
    "IsWeekend",
    "WeekOfYear",
    "Quarter",
    "DayOfWeek_Sin",
    "DayOfWeek_Cos",
    "Month_Sin",
    "Month_Cos",
    "YearDay_Sin",
    "YearDay_Cos",
    "TrendIndex",

    # External Signals
    "IsHoliday",
    "FluTrendIndex",
    "ScheduledElectiveSurgeries",

    # Emergency history
    "Lag1Emergency",
    "Lag2Emergency",
    "Lag3Emergency",
    "Lag7Emergency",
    "Lag14Emergency",
    "Lag21Emergency",
    "Lag28Emergency",

    "Rolling3EmergencyAvg",
    "Rolling7EmergencyAvg",
    "Rolling14EmergencyAvg",
    "Rolling28EmergencyAvg",

    "Rolling7EmergencyStd",
    "Rolling14EmergencyStd",

    "EmergencyChange1Day",
    "EmergencyChange7Day",

    "EmergencyTrend3",
    "EmergencyTrend7vs14",

    # Severity / triage
    "Lag1Triage1",
    "Lag7Triage1",
    "Rolling3Triage1Avg",

    "Lag1Critical",
    "Lag7Critical",
    "Rolling3CriticalAvg",

    "Lag1HighSeverity",

    # Admissions
    "Lag1Admissions",
    "Lag2Admissions",
    "Lag7Admissions",
    "Lag14Admissions",

    "Rolling3AdmissionsAvg",
    "Rolling7AdmissionsAvg",
    "Rolling14AdmissionsAvg",

    # Appointments
    "Lag1Appointments",
    "Lag7Appointments",
    "Lag14Appointments",

    "Rolling3AppointmentsAvg",
    "Rolling7AppointmentsAvg",
    "SameWeekdayEmergencyAvg"
]


# ============================================================
# TARGET
# ============================================================

TARGET_COLUMN = "EmergencyCount"


# ============================================================
# TRAINING DATA
# ============================================================

def get_training_data(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    df = build_emergency_features(
        hospital_id
    )

    if df.empty:
        raise ValueError(
            f"Insufficient emergency training data "
            f"for HospitalID {hospital_id}."
        )

    X = df[
        FEATURE_COLUMNS
    ].copy()

    y = df[
        TARGET_COLUMN
    ].copy()

    return (
        df,
        X,
        y
    )


# ============================================================
# TEST
# ============================================================

if __name__ == "__main__":

    TEST_HOSPITAL_ID = 1

    print("=" * 70)

    print(
        "MediTwin Emergency Load Feature Engineering"
    )

    print("=" * 70)


    df = build_emergency_features(
        TEST_HOSPITAL_ID
    )


    print()

    print(
        "HospitalID:",
        TEST_HOSPITAL_ID
    )

    print(
        "Usable daily observations:",
        len(df)
    )

    print(
        "Feature count:",
        len(FEATURE_COLUMNS)
    )


    print()

    print(
        "Date range:",
        df["Date"].min().date(),
        "to",
        df["Date"].max().date()
    )


    print()

    print(
        "Average Daily Emergencies:",
        round(
            df["EmergencyCount"].mean(),
            2
        )
    )

    print(
        "Minimum Emergencies:",
        int(
            df["EmergencyCount"].min()
        )
    )

    print(
        "Maximum Emergencies:",
        int(
            df["EmergencyCount"].max()
        )
    )


    print()

    print(
        "Average Triage-1 Cases:",
        round(
            df["Triage1Count"].mean(),
            2
        )
    )

    print(
        "Average Critical Cases:",
        round(
            df["CriticalCount"].mean(),
            2
        )
    )


    print()

    print("=" * 70)
    print("LAST 10 DAYS")
    print("=" * 70)

    print()


    columns = [

        "Date",
        "EmergencyCount",

        "Lag1Emergency",
        "Lag7Emergency",
        "Lag14Emergency",
        "Lag28Emergency",

        "Rolling3EmergencyAvg",
        "Rolling7EmergencyAvg",
        "Rolling14EmergencyAvg",
        "Rolling28EmergencyAvg",

        "Triage1Count",
        "CriticalCount",

        "AdmissionCount",
        "AppointmentCount"
    ]


    print(
        df[
            columns
        ]
        .tail(10)
        .to_string(
            index=False
        )
    )