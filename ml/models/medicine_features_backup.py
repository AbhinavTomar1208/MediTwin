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
        CAST(
            MT.TransactionTime AS DATE
        ) AS [Date],

        MT.MedicineID,
        M.MedicineName,
        M.Category,
        M.CurrentStock,
        M.ReorderLevel,

        SUM(
            MT.Quantity
        ) AS DemandQuantity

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
        CAST(
            MT.TransactionTime AS DATE
        ),

        MT.MedicineID,
        M.MedicineName,
        M.Category,
        M.CurrentStock,
        M.ReorderLevel

    ORDER BY
        [Date],
        MT.MedicineID;
    """

    df = read_query(
        query
    )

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

    df = read_query(
        query
    )

    if df.empty:
        raise ValueError(
            f"No medicines found for "
            f"HospitalID {hospital_id}."
        )

    return df


# ============================================================
# BUILD COMPLETE DAILY HISTORY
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

    start_date = issues[
        "Date"
    ].min()


    # --------------------------------------------------------
    # Last completed date from SQL Server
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

    end_date = pd.to_datetime(
        date_df.iloc[0][
            "LastCompletedDate"
        ]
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
        columns=[
            "key"
        ]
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


    # No issue transaction means zero demand
    df["DemandQuantity"] = (
        df["DemandQuantity"]
        .fillna(0)
        .astype(int)
    )

    return df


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


    df = df.sort_values(
        [
            "MedicineID",
            "Date"
        ]
    ).reset_index(
        drop=True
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
    # Group by medicine
    # --------------------------------------------------------

    grouped = df.groupby(
        "MedicineID"
    )["DemandQuantity"]


    # --------------------------------------------------------
    # Demand lags
    # --------------------------------------------------------

    df["Lag1Demand"] = (
        grouped.shift(1)
    )

    df["Lag2Demand"] = (
        grouped.shift(2)
    )

    df["Lag3Demand"] = (
        grouped.shift(3)
    )

    df["Lag7Demand"] = (
        grouped.shift(7)
    )


    # --------------------------------------------------------
    # Rolling averages
    # --------------------------------------------------------

    df["Rolling3DemandAvg"] = (
        grouped.transform(
            lambda x:
            x.shift(1)
            .rolling(3)
            .mean()
        )
    )

    df["Rolling7DemandAvg"] = (
        grouped.transform(
            lambda x:
            x.shift(1)
            .rolling(7)
            .mean()
        )
    )


    # --------------------------------------------------------
    # Demand trends
    # --------------------------------------------------------

    df["DemandChange1Day"] = (
        df["Lag1Demand"]
        -
        df["Lag2Demand"]
    )

    df["DemandChange7Day"] = (
        df["Lag1Demand"]
        -
        df["Lag7Demand"]
    )


    # --------------------------------------------------------
    # Remove initial rows without 7-day history
    # --------------------------------------------------------

    df = (
        df.dropna(
            subset=[
                "Lag1Demand",
                "Lag2Demand",
                "Lag3Demand",
                "Lag7Demand",
                "Rolling3DemandAvg",
                "Rolling7DemandAvg"
            ]
        )
        .reset_index(
            drop=True
        )
    )

    return df


# ============================================================
# MODEL FEATURES
# ============================================================

FEATURE_COLUMNS = [

    "MedicineID",

    "DayOfWeek",
    "DayOfMonth",
    "Month",
    "IsWeekend",

    "Lag1Demand",
    "Lag2Demand",
    "Lag3Demand",
    "Lag7Demand",

    "Rolling3DemandAvg",
    "Rolling7DemandAvg",

    "DemandChange1Day",
    "DemandChange7Day"
]


TARGET_COLUMN = "DemandQuantity"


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

    print("=" * 65)

    print(
        "MediTwin Medicine Demand "
        "Feature Engineering"
    )

    print("=" * 65)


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
        "Number of medicines:",
        df["MedicineID"].nunique()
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
        "Average daily demand per medicine:",
        round(
            df["DemandQuantity"].mean(),
            2
        )
    )

    print(
        "Maximum daily demand:",
        df["DemandQuantity"].max()
    )

    print(
        "Zero-demand observations:",
        int(
            (
                df["DemandQuantity"] == 0
            ).sum()
        )
    )


    print()

    print(
        "Top 10 medicines by total demand:"
    )


    top = (
        df.groupby(
            [
                "MedicineID",
                "MedicineName"
            ]
        )["DemandQuantity"]
        .sum()
        .reset_index()
        .sort_values(
            "DemandQuantity",
            ascending=False
        )
        .head(10)
    )


    print(
        top.to_string(
            index=False
        )
    )


    print()

    print(
        "Last 15 demand observations:"
    )


    display_columns = [

        "Date",
        "MedicineID",
        "MedicineName",
        "DemandQuantity",

        "Lag1Demand",
        "Lag7Demand",

        "Rolling3DemandAvg",
        "Rolling7DemandAvg",

        "CurrentStock",
        "ReorderLevel"
    ]


    print(
        df[
            display_columns
        ]
        .tail(15)
        .to_string(
            index=False
        )
    )