import pandas as pd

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
# MEDICINE ISSUE HISTORY
# ============================================================

def get_medicine_issue_history(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    SELECT
        CAST(MT.TransactionTime AS DATE) AS [Date],

        MT.MedicineID,
        M.MedicineName,
        M.Category,
        M.CurrentStock,
        M.ReorderLevel,

        SUM(MT.Quantity) AS DemandQuantity

    FROM dbo.MedicineTransactions MT

    INNER JOIN dbo.Medicines M
        ON MT.MedicineID = M.MedicineID
        AND MT.HospitalID = M.HospitalID

    WHERE
        MT.HospitalID = {hospital_id}
        AND M.HospitalID = {hospital_id}
        AND MT.TransactionType = 'Issued'

        AND CAST(
            MT.TransactionTime AS DATE
        ) < CAST(
            GETDATE() AS DATE
        )

    GROUP BY
        CAST(MT.TransactionTime AS DATE),
        MT.MedicineID,
        M.MedicineName,
        M.Category,
        M.CurrentStock,
        M.ReorderLevel

    ORDER BY
        [Date],
        MT.MedicineID;
    """

    df = read_query(query)

    if df.empty:
        raise ValueError(
            f"No medicine issue history found "
            f"for HospitalID {hospital_id}."
        )

    df["Date"] = pd.to_datetime(
        df["Date"]
    )

    df["DemandQuantity"] = (
        df["DemandQuantity"]
        .astype(int)
    )

    return df


# ============================================================
# MEDICINE MASTER
# ============================================================

def get_medicines(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    query = f"""
    SELECT
        MedicineID,
        MedicineName,
        Category,
        CurrentStock,
        ReorderLevel,
        ExpiryDate

    FROM dbo.Medicines

    WHERE
        HospitalID = {hospital_id}

    ORDER BY
        MedicineID;
    """

    df = read_query(query)

    if df.empty:
        raise ValueError(
            f"No medicines found for "
            f"HospitalID {hospital_id}."
        )

    return df


# ============================================================
# BUILD COMPLETE DAILY MEDICINE HISTORY
# ============================================================

def build_daily_medicine_history(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    issues = get_medicine_issue_history(
        hospital_id
    )

    medicines = get_medicines(
        hospital_id
    )

    start_date = issues["Date"].min()

    # --------------------------------------------------------
    # SQL Server is the source of truth for completed date.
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
            date_df.iloc[0]["LastCompletedDate"]
        ),
        issues["Date"].max()
    )

    if start_date > end_date:
        raise ValueError(
            f"No completed medicine history available "
            f"for HospitalID {hospital_id}."
        )

    # --------------------------------------------------------
    # Complete date range
    # --------------------------------------------------------

    dates = pd.DataFrame({
        "Date": pd.date_range(
            start=start_date,
            end=end_date,
            freq="D"
        )
    })

    # --------------------------------------------------------
    # Medicine x Date grid
    # --------------------------------------------------------

    dates["key"] = 1

    medicine_base = medicines[
        [
            "MedicineID",
            "MedicineName",
            "Category",
            "CurrentStock",
            "ReorderLevel"
        ]
    ].copy()

    medicine_base["key"] = 1

    df = dates.merge(
        medicine_base,
        on="key"
    )

    df = df.drop(
        columns=["key"]
    )

    # --------------------------------------------------------
    # Merge actual issued quantities
    # --------------------------------------------------------

    issue_values = issues[
        [
            "Date",
            "MedicineID",
            "DemandQuantity"
        ]
    ]

    df = df.merge(
        issue_values,
        on=[
            "Date",
            "MedicineID"
        ],
        how="left"
    )

    # No issued transaction for a medicine on a completed day
    # is represented as zero demand.
    df["DemandQuantity"] = (
        df["DemandQuantity"]
        .fillna(0)
        .astype(int)
    )

    return df


# ============================================================
# MODEL FEATURES
# ============================================================

FEATURE_COLUMNS = [

    "DayOfWeek",
    "DayOfMonth",
    "Month",
    "IsWeekend",

    "Lag1Demand",
    "MedicineIDCode",
    "Lag2Demand",
    "Lag3Demand",
    "Lag7Demand",
    "Lag14Demand",
    "Lag21Demand",
    "Lag28Demand",

    "Rolling3DemandAvg",
    "Rolling7DemandAvg",
    "Rolling14DemandAvg",
    "Rolling28DemandAvg",

    "Rolling7Std",
    "Rolling14Std",

    "DemandChange1Day",
    "DemandChange7Day",

    "HistoricalMean",
    "HistoricalMedian",
    "HistoricalZeroRate",
    "SameWeekdayDemandAvg"
]


TARGET_COLUMN = "DemandQuantity"


# ============================================================
# FEATURE ENGINEERING
# ============================================================

def build_medicine_features(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    df = build_daily_medicine_history(
        hospital_id
    )

    df = (
        df
        .sort_values(
            [
                "MedicineID",
                "Date"
            ]
        )
        .reset_index(drop=True)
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

    df["MedicineIDCode"] = df["MedicineID"].astype(int)

    # --------------------------------------------------------
    # Group by medicine
    # --------------------------------------------------------

    grouped = df.groupby(
        "MedicineID"
    )["DemandQuantity"]

    df["SameWeekdayDemandAvg"] = (
        df.groupby(["MedicineID", "DayOfWeek"])["DemandQuantity"]
        .transform(lambda x: x.shift(1).expanding().mean())
    )

    # --------------------------------------------------------
    # Demand lags
    # --------------------------------------------------------

    for lag in [
        1,
        2,
        3,
        7,
        14,
        21,
        28
    ]:

        df[f"Lag{lag}Demand"] = (
            grouped.shift(lag)
        )

    # --------------------------------------------------------
    # Rolling averages
    #
    # shift(1) is important:
    # today's target must never enter today's feature values.
    # --------------------------------------------------------

    for window in [
        3,
        7,
        14,
        28
    ]:

        df[f"Rolling{window}DemandAvg"] = (
            grouped.transform(
                lambda x, w=window:
                x.shift(1)
                .rolling(w)
                .mean()
            )
        )

    # --------------------------------------------------------
    # Rolling variation
    # --------------------------------------------------------

    df["Rolling7Std"] = (
        grouped.transform(
            lambda x:
            x.shift(1)
            .rolling(7)
            .std()
        )
    )

    df["Rolling14Std"] = (
        grouped.transform(
            lambda x:
            x.shift(1)
            .rolling(14)
            .std()
        )
    )

    # --------------------------------------------------------
    # Demand changes
    # --------------------------------------------------------

    df["DemandChange1Day"] = (
        df["Lag1Demand"]
        - df["Lag2Demand"]
    )

    df["DemandChange7Day"] = (
        df["Lag1Demand"]
        - df["Lag7Demand"]
    )

    # --------------------------------------------------------
    # Historical behaviour of each medicine
    #
    # All expanding features use shift(1), therefore they use
    # only information available BEFORE the target day.
    # --------------------------------------------------------

    df["HistoricalMean"] = (
        grouped.transform(
            lambda x:
            x.shift(1)
            .expanding()
            .mean()
        )
    )

    df["HistoricalMedian"] = (
        grouped.transform(
            lambda x:
            x.shift(1)
            .expanding()
            .median()
        )
    )

    df["HistoricalZeroRate"] = (
        grouped.transform(
            lambda x:
            (x.shift(1) == 0)
            .expanding()
            .mean()
        )
    )

    # --------------------------------------------------------
    # Remove rows without sufficient historical context
    # --------------------------------------------------------

    df = (
        df
        .dropna(
            subset=FEATURE_COLUMNS
        )
        .reset_index(drop=True)
    )

    return df


# ============================================================
# TRAINING DATA
# ============================================================

def get_training_data(hospital_id):

    df = build_medicine_features(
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

    print("=" * 70)
    print("MediTwin Medicine Demand Feature Engineering")
    print("=" * 70)

    df = build_medicine_features(
        TEST_HOSPITAL_ID
    )

    print()
    print(
        "HospitalID:",
        TEST_HOSPITAL_ID
    )

    print(
        "Usable observations:",
        len(df)
    )

    print(
        "Usable days:",
        df["Date"].nunique()
    )

    print(
        "Medicines:",
        df["MedicineID"].nunique()
    )

    print(
        "Features:",
        len(FEATURE_COLUMNS)
    )

    print(
        "Date range:",
        df["Date"].min().date(),
        "to",
        df["Date"].max().date()
    )

    print()

    print(
        "Average demand:",
        round(
            df[TARGET_COLUMN].mean(),
            3
        )
    )

    print(
        "Zero demand %:",
        round(
            (
                df[TARGET_COLUMN] == 0
            ).mean() * 100,
            2
        )
    )

    print()

    print(
        df[
            [
                "Date",
                "MedicineID",
                "MedicineName",
                TARGET_COLUMN,
                "Lag1Demand",
                "Lag7Demand",
                "Lag14Demand",
                "Lag28Demand",
                "Rolling7DemandAvg",
                "Rolling28DemandAvg",
                "HistoricalMean"
            ]
        ]
        .tail(20)
        .to_string(index=False)
    )