import pandas as pd
import numpy as np

from db import read_query

MAX_OPEN_ICU_STAY_DAYS = 6
# ============================================================
# VALIDATE HOSPITAL ID
# ============================================================

def validate_hospital_id(hospital_id):

    hospital_id = int(hospital_id)

    if hospital_id <= 0:
        raise ValueError("Invalid HospitalID.")

    return hospital_id


# ============================================================
# ICU DAILY OCCUPANCY
# ============================================================

def get_daily_icu_occupancy(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    WITH DateRange AS (
        SELECT
            CAST(MIN(AdmissionTime) AS DATE) AS StartDate,
            CAST(GETDATE() AS DATE) AS EndDate
        FROM dbo.ICURecords
        WHERE HospitalID = {hospital_id}
    ),

    Dates AS (
        SELECT
            StartDate AS [Date]
        FROM DateRange
        WHERE StartDate IS NOT NULL

        UNION ALL

        SELECT
            DATEADD(DAY, 1, D.[Date])
        FROM Dates D
        CROSS JOIN DateRange R
        WHERE
            DATEADD(DAY, 1, D.[Date]) < R.EndDate
    )

    SELECT
        D.[Date],

        COUNT(
            I.ICURecordID
        ) AS ICUOccupancy

    FROM Dates D

    LEFT JOIN dbo.ICURecords I
        ON I.HospitalID = {hospital_id}

       AND I.AdmissionTime <
            DATEADD(
                DAY,
                1,
                CAST(D.[Date] AS DATETIME2)
            )

       AND COALESCE(
            I.DischargeTime,
            DATEADD(
                DAY,
                {MAX_OPEN_ICU_STAY_DAYS},
                I.AdmissionTime
            )
       ) >= CAST(D.[Date] AS DATETIME2)

    GROUP BY
        D.[Date]

    ORDER BY
        D.[Date]

    OPTION (
        MAXRECURSION 0
    );
    """

    df = read_query(
        query
    )

    if df.empty:

        raise ValueError(
            f"No ICU occupancy history found "
            f"for HospitalID {hospital_id}."
        )

    df["Date"] = pd.to_datetime(
        df["Date"]
    )

    df["ICUOccupancy"] = (
        df["ICUOccupancy"]
        .astype(int)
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
        CAST(
            AdmissionTime AS DATE
        ) AS [Date],

        COUNT(*) AS AdmissionCount

    FROM dbo.Admissions

    WHERE
        HospitalID = {hospital_id}

        AND CAST(
            AdmissionTime AS DATE
        ) < CAST(
            GETDATE() AS DATE
        )

    GROUP BY
        CAST(
            AdmissionTime AS DATE
        )

    ORDER BY
        [Date];
    """

    df = read_query(
        query
    )

    if not df.empty:

        df["Date"] = pd.to_datetime(
            df["Date"]
        )

    return df


# ============================================================
# DAILY EMERGENCY VISITS
# ============================================================

def get_daily_emergencies(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    SELECT
        CAST(
            ArrivalTime AS DATE
        ) AS [Date],

        COUNT(*) AS EmergencyCount

    FROM dbo.EmergencyVisits

    WHERE
        HospitalID = {hospital_id}

        AND CAST(
            ArrivalTime AS DATE
        ) < CAST(
            GETDATE() AS DATE
        )

    GROUP BY
        CAST(
            ArrivalTime AS DATE
        )

    ORDER BY
        [Date];
    """

    df = read_query(
        query
    )

    if not df.empty:

        df["Date"] = pd.to_datetime(
            df["Date"]
        )

    return df


# ============================================================
# ICU CAPACITY
# ============================================================

def get_icu_capacity(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    SELECT
        COUNT(*) AS ICUCapacity

    FROM dbo.Beds

    WHERE
        HospitalID = {hospital_id}

        AND LOWER(
            LTRIM(
                RTRIM(
                    ISNULL(
                        BedType,
                        ''
                    )
                )
            )
        ) = 'icu';
    """

    df = read_query(
        query
    )

    if df.empty:

        raise ValueError(
            f"Unable to determine ICU capacity "
            f"for HospitalID {hospital_id}."
        )

    capacity = int(
        df.iloc[0][
            "ICUCapacity"
        ]
    )

    return capacity


# ============================================================
# BUILD ICU FEATURES
# ============================================================

def build_icu_features(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    icu = get_daily_icu_occupancy(
        hospital_id
    )

    admissions = get_daily_admissions(
        hospital_id
    )

    emergencies = get_daily_emergencies(
        hospital_id
    )


    # --------------------------------------------------------
    # Merge hospital activity
    # --------------------------------------------------------

    df = icu.merge(
        admissions,
        on="Date",
        how="left"
    )

    df = df.merge(
        emergencies,
        on="Date",
        how="left"
    )


    df["AdmissionCount"] = (
        df["AdmissionCount"]
        .fillna(0)
        .astype(int)
    )


    df["EmergencyCount"] = (
        df["EmergencyCount"]
        .fillna(0)
        .astype(int)
    )


    # --------------------------------------------------------
    # Calendar features
    # --------------------------------------------------------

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


    # --------------------------------------------------------
    # ICU lag features
    # --------------------------------------------------------

    df["Lag1ICU"] = (
        df["ICUOccupancy"]
        .shift(1)
    )

    df["Lag2ICU"] = (
        df["ICUOccupancy"]
        .shift(2)
    )

    df["Lag3ICU"] = (
        df["ICUOccupancy"]
        .shift(3)
    )

    df["Lag7ICU"] = (
        df["ICUOccupancy"]
        .shift(7)
    )

    df["Lag14ICU"] = (
        df["ICUOccupancy"]
        .shift(14)
    )


    # --------------------------------------------------------
    # ICU rolling averages
    # --------------------------------------------------------

    df["Rolling3ICUAvg"] = (
        df["ICUOccupancy"]
        .shift(1)
        .rolling(3)
        .mean()
    )

    df["Rolling7ICUAvg"] = (
        df["ICUOccupancy"]
        .shift(1)
        .rolling(7)
        .mean()
    )


    df["Rolling14ICUAvg"] = (
        df["ICUOccupancy"]
        .shift(1)
        .rolling(14)
        .mean()
    )

    # --------------------------------------------------------
    # Admission lag features
    # --------------------------------------------------------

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


    # --------------------------------------------------------
    # Emergency lag features
    # --------------------------------------------------------

    df["Lag1Emergency"] = (
        df["EmergencyCount"]
        .shift(1)
    )

    df["Lag2Emergency"] = (
        df["EmergencyCount"]
        .shift(2)
    )

    df["Lag7Emergency"] = (
        df["EmergencyCount"]
        .shift(7)
    )

    df["Lag14Emergency"] = (
        df["EmergencyCount"]
        .shift(14)
    )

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


    # --------------------------------------------------------
    # Change / trend features
    # --------------------------------------------------------

    df["ICUChange1Day"] = (
        df["Lag1ICU"]
        -
        df["Lag2ICU"]
    )

    df["ICUChange7Day"] = (
        df["Lag1ICU"]
        -
        df["Lag7ICU"]
    )


    # --------------------------------------------------------
    # ICU capacity
    # --------------------------------------------------------

    capacity = get_icu_capacity(
        hospital_id
    )

    df["ICUCapacity"] = capacity


    if capacity > 0:

        df["Lag1ICUUtilization"] = (
            df["Lag1ICU"]
            / capacity
        ) * 100

    else:

        df["Lag1ICUUtilization"] = 0


    # --------------------------------------------------------
    # Remove rows without sufficient lag history
    # --------------------------------------------------------

    df = (
        df
        .dropna()
        .reset_index(
            drop=True
        )
    )

    return df


# ============================================================
# MODEL FEATURE COLUMNS
# ============================================================

FEATURE_COLUMNS = [

    "DayOfWeek",
    "DayOfMonth",
    "Month",
    "IsWeekend",

    "Lag1ICU",
    "Lag2ICU",
    "Lag3ICU",
    "Lag7ICU",

    "Rolling3ICUAvg",
        "Lag14ICU",
    "Rolling7ICUAvg",

    "Lag1Admissions",
        "Rolling14ICUAvg",
    "Lag2Admissions",
    "Lag7Admissions",

    "Rolling3AdmissionsAvg",
        "Lag14Admissions",
    "Rolling7AdmissionsAvg",

    "Lag1Emergency",
    "Lag2Emergency",
        "Lag14Emergency",
    "Lag7Emergency",

    "Rolling3EmergencyAvg",
    "Rolling7EmergencyAvg",

    "ICUChange1Day",
    "ICUChange7Day",

    "ICUCapacity",
    "Lag1ICUUtilization"
]


TARGET_COLUMN = "ICUOccupancy"


# ============================================================
# TRAINING DATA
# ============================================================

def get_training_data(hospital_id):

    df = build_icu_features(
        hospital_id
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

    print("=" * 60)

    print(
        "MediTwin ICU Occupancy "
        "Feature Engineering"
    )

    print("=" * 60)


    df = build_icu_features(
        TEST_HOSPITAL_ID
    )


    print()

    print(
        "HospitalID:",
        TEST_HOSPITAL_ID
    )

    print(
        "Rows:",
        len(df)
    )

    print(
        "Columns:",
        len(df.columns)
    )


    print()

    print(
        "Date range:",
        df["Date"].min().date(),
        "to",
        df["Date"].max().date()
    )


    capacity = get_icu_capacity(
        TEST_HOSPITAL_ID
    )


    print()

    print(
        "ICU Capacity:",
        capacity
    )


    print(
        "Average ICU Occupancy:",
        round(
            df[
                "ICUOccupancy"
            ].mean(),
            2
        )
    )


    print(
        "Minimum ICU Occupancy:",
        df[
            "ICUOccupancy"
        ].min()
    )


    print(
        "Maximum ICU Occupancy:",
        df[
            "ICUOccupancy"
        ].max()
    )


    if capacity > 0:

        avg_utilization = (
            df[
                "ICUOccupancy"
            ].mean()
            / capacity
        ) * 100

        print(
            "Average ICU Utilization:",
            round(
                avg_utilization,
                2
            ),
            "%"
        )


    print()

    print(
        "Last 10 observations:"
    )


    display_columns = [

        "Date",
        "ICUOccupancy",
        "Lag1ICU",
        "Rolling3ICUAvg",
        "AdmissionCount",
        "EmergencyCount",
        "Lag1ICUUtilization"
    ]


    print(
        df[
            display_columns
        ]
        .tail(10)
        .to_string(
            index=False
        )
    )