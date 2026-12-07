import pandas as pd

from db import read_query


# ============================================================
# CONFIGURATION
# ============================================================

# Historical data shows that completed admissions have:
# Median stay ≈ 2.33 days
# P95 stay ≈ 4.38 days
# Maximum stay ≈ 4.71 days
#
# Therefore, for historical reconstruction only, a NULL
# DischargeTime is allowed to contribute to occupancy for
# at most 5 calendar days.
MAX_OPEN_STAY_DAYS = 5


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
# DAILY BED OCCUPANCY
# ============================================================

def get_daily_bed_occupancy(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    WITH DateRange AS (
        SELECT
            CAST(
                MIN(AdmissionTime) AS DATE
            ) AS StartDate,

            DATEADD(
                DAY,
                1,
                CAST(MAX(AdmissionTime) AS DATE)
            ) AS EndDate

        FROM dbo.Admissions

        WHERE
            HospitalID = {hospital_id}
    ),

    Dates AS (
        SELECT
            StartDate AS [Date]

        FROM DateRange

        WHERE
            StartDate IS NOT NULL

        UNION ALL

        SELECT
            DATEADD(
                DAY,
                1,
                D.[Date]
            )

        FROM Dates D

        CROSS JOIN DateRange R

        WHERE
            DATEADD(
                DAY,
                1,
                D.[Date]
            ) < R.EndDate
    )

    SELECT
        D.[Date],

        COUNT(
            DISTINCT A.PatientID
        ) AS OccupiedBeds

    FROM Dates D

    LEFT JOIN dbo.Admissions A
        ON A.HospitalID = {hospital_id}

        -- Admission must have started before the end of
        -- the historical day.
        AND A.AdmissionTime <
            DATEADD(
                DAY,
                1,
                CAST(
                    D.[Date]
                    AS DATETIME2
                )
            )

        AND (

            -- ------------------------------------------------
            -- Completed admission
            -- ------------------------------------------------
            -- Use the real discharge time.
            (
                A.DischargeTime IS NOT NULL

                AND A.DischargeTime >=
                    CAST(
                        D.[Date]
                        AS DATETIME2
                    )
            )

            OR

            -- ------------------------------------------------
            -- Open / NULL-discharge admission
            -- ------------------------------------------------
            -- Prevent stale NULL discharge records from
            -- contributing to occupancy indefinitely.
            (
                A.DischargeTime IS NULL

                AND D.[Date] <
                    DATEADD(
                        DAY,
                        {MAX_OPEN_STAY_DAYS},
                        CAST(
                            A.AdmissionTime
                            AS DATE
                        )
                    )
            )
        )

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
            f"No bed occupancy history found "
            f"for HospitalID {hospital_id}."
        )

    df["Date"] = pd.to_datetime(
        df["Date"]
    )

    df["OccupiedBeds"] = (
        df["OccupiedBeds"]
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
# DAILY DISCHARGES
# ============================================================

def get_daily_discharges(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    SELECT
        CAST(
            DischargeTime AS DATE
        ) AS [Date],

        COUNT(*) AS DischargeCount

    FROM dbo.Admissions

    WHERE
        HospitalID = {hospital_id}

        AND DischargeTime IS NOT NULL

        AND CAST(
            DischargeTime AS DATE
        ) < CAST(
            GETDATE() AS DATE
        )

    GROUP BY
        CAST(
            DischargeTime AS DATE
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
# BED CAPACITY
# ============================================================

def get_bed_capacity(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    SELECT
        COUNT(*) AS TotalBeds

    FROM dbo.Beds

    WHERE
        HospitalID = {hospital_id};
    """

    df = read_query(
        query
    )

    if df.empty:
        raise ValueError(
            f"Unable to determine bed capacity "
            f"for HospitalID {hospital_id}."
        )

    return int(
        df.iloc[0][
            "TotalBeds"
        ]
    )


# ============================================================
# BUILD FEATURES
# ============================================================

def build_bed_features(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    beds = get_daily_bed_occupancy(
        hospital_id
    )

    admissions = get_daily_admissions(
        hospital_id
    )

    discharges = get_daily_discharges(
        hospital_id
    )

    emergencies = get_daily_emergencies(
        hospital_id
    )


    # --------------------------------------------------------
    # Merge
    # --------------------------------------------------------

    df = beds.merge(
        admissions,
        on="Date",
        how="left"
    )

    df = df.merge(
        discharges,
        on="Date",
        how="left"
    )

    df = df.merge(
        emergencies,
        on="Date",
        how="left"
    )


    for column in [
        "AdmissionCount",
        "DischargeCount",
        "EmergencyCount"
    ]:

        df[column] = (
            df[column]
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
    # Occupancy lags
    # --------------------------------------------------------

    df["Lag1OccupiedBeds"] = (
        df["OccupiedBeds"]
        .shift(1)
    )

    df["Lag2OccupiedBeds"] = (
        df["OccupiedBeds"]
        .shift(2)
    )

    df["Lag3OccupiedBeds"] = (
        df["OccupiedBeds"]
        .shift(3)
    )

    df["Lag7OccupiedBeds"] = (
        df["OccupiedBeds"]
        .shift(7)
    )


    # --------------------------------------------------------
    # Occupancy rolling averages
    # --------------------------------------------------------

    df["Rolling3BedAvg"] = (
        df["OccupiedBeds"]
        .shift(1)
        .rolling(3)
        .mean()
    )

    df["Rolling7BedAvg"] = (
        df["OccupiedBeds"]
        .shift(1)
        .rolling(7)
        .mean()
    )


    # --------------------------------------------------------
    # Admissions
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
    # Discharges
    # --------------------------------------------------------

    df["Lag1Discharges"] = (
        df["DischargeCount"]
        .shift(1)
    )

    df["Lag2Discharges"] = (
        df["DischargeCount"]
        .shift(2)
    )

    df["Lag7Discharges"] = (
        df["DischargeCount"]
        .shift(7)
    )

    df["Rolling3DischargesAvg"] = (
        df["DischargeCount"]
        .shift(1)
        .rolling(3)
        .mean()
    )

    df["Rolling7DischargesAvg"] = (
        df["DischargeCount"]
        .shift(1)
        .rolling(7)
        .mean()
    )


    # --------------------------------------------------------
    # Emergency load
    # --------------------------------------------------------

    df["Lag1Emergency"] = (
        df["EmergencyCount"]
        .shift(1)
    )

    df["Lag7Emergency"] = (
        df["EmergencyCount"]
        .shift(7)
    )


    # --------------------------------------------------------
    # Bed trend
    # --------------------------------------------------------

    df["BedChange1Day"] = (
        df["Lag1OccupiedBeds"]
        -
        df["Lag2OccupiedBeds"]
    )

    df["BedChange7Day"] = (
        df["Lag1OccupiedBeds"]
        -
        df["Lag7OccupiedBeds"]
    )


    # --------------------------------------------------------
    # Net patient flow
    # --------------------------------------------------------

    df["Lag1NetFlow"] = (
        df["Lag1Admissions"]
        -
        df["Lag1Discharges"]
    )


    # --------------------------------------------------------
    # Hospital-specific bed capacity
    # --------------------------------------------------------

    capacity = get_bed_capacity(
        hospital_id
    )

    df["BedCapacity"] = capacity


    if capacity > 0:

        df["Lag1BedUtilization"] = (
            df["Lag1OccupiedBeds"]
            / capacity
        ) * 100

    else:

        df["Lag1BedUtilization"] = 0


    # --------------------------------------------------------
    # Remove initial incomplete lag rows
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
# FEATURES
# ============================================================

FEATURE_COLUMNS = [

    "DayOfWeek",
    "DayOfMonth",
    "Month",
    "IsWeekend",

    "Lag1OccupiedBeds",
    "Lag2OccupiedBeds",
    "Lag3OccupiedBeds",
    "Lag7OccupiedBeds",

    "Rolling3BedAvg",
    "Rolling7BedAvg",

    "Lag1Admissions",
    "Lag2Admissions",
    "Lag7Admissions",

    "Rolling3AdmissionsAvg",
    "Rolling7AdmissionsAvg",

    "Lag1Discharges",
    "Lag2Discharges",
    "Lag7Discharges",

    "Rolling3DischargesAvg",
    "Rolling7DischargesAvg",

    "Lag1Emergency",
    "Lag7Emergency",

    "BedChange1Day",
    "BedChange7Day",

    "Lag1NetFlow",

    "BedCapacity",
    "Lag1BedUtilization"
]


TARGET_COLUMN = "OccupiedBeds"


# ============================================================
# TRAINING DATA
# ============================================================

def get_training_data(hospital_id):

    df = build_bed_features(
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

    print(
        "=" * 60
    )

    print(
        "MediTwin Bed Utilization "
        "Feature Engineering"
    )

    print(
        "=" * 60
    )


    df = build_bed_features(
        TEST_HOSPITAL_ID
    )

    capacity = get_bed_capacity(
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


    print()

    print(
        "Total Bed Capacity:",
        capacity
    )


    print(
        "Average Occupied Beds:",
        round(
            df[
                "OccupiedBeds"
            ].mean(),
            2
        )
    )


    print(
        "Minimum Occupied Beds:",
        df[
            "OccupiedBeds"
        ].min()
    )


    print(
        "Maximum Occupied Beds:",
        df[
            "OccupiedBeds"
        ].max()
    )


    if capacity > 0:

        utilization = (
            df[
                "OccupiedBeds"
            ].mean()
            / capacity
        ) * 100

        print(
            "Average Bed Utilization:",
            round(
                utilization,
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
        "OccupiedBeds",
        "Lag1OccupiedBeds",
        "Rolling3BedAvg",
        "AdmissionCount",
        "DischargeCount",
        "EmergencyCount",
        "Lag1NetFlow",
        "Lag1BedUtilization"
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