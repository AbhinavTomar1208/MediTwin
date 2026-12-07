import json
import joblib
import pandas as pd
import numpy as np

from functools import lru_cache

from medicine_features import (
    build_daily_medicine_history,
    FEATURE_COLUMNS,
    get_medicines
)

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
        "medicine"
    )

    return joblib.load(
        model_path
    )


# ============================================================
# LOAD METADATA
# ============================================================

@lru_cache(maxsize=32)
def load_metadata(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    metadata_path = resolve_metadata_path(
        hospital_id,
        "medicine"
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

def create_prediction_features(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )

    history = build_daily_medicine_history(
        hospital_id
    )

    medicines = get_medicines(
        hospital_id
    )

    if history.empty:

        raise ValueError(
            f"No medicine demand history available "
            f"for HospitalID {hospital_id}."
        )

    if medicines.empty:

        raise ValueError(
            f"No medicines available "
            f"for HospitalID {hospital_id}."
        )

    history = (
        history
        .sort_values(
            [
                "MedicineID",
                "Date"
            ]
        )
        .reset_index(drop=True)
    )

    history["Date"] = pd.to_datetime(
        history["Date"]
    )

    latest_date = history[
        "Date"
    ].max()

    prediction_date = (
        latest_date
        + pd.Timedelta(days=1)
    )

    rows = []

    # ========================================================
    # ONE ROW PER MEDICINE
    # ========================================================

    for _, medicine in medicines.iterrows():

        medicine_id = int(
            medicine[
                "MedicineID"
            ]
        )

        medicine_history = history[
            history[
                "MedicineID"
            ] == medicine_id
        ].sort_values(
            "Date"
        )

        # 28-day features require at least 28 completed days.
        if len(medicine_history) < 28:
            continue

        demand = (
            medicine_history[
                "DemandQuantity"
            ]
            .astype(float)
            .reset_index(drop=True)
        )

        # ----------------------------------------------------
        # LAGS
        # ----------------------------------------------------

        lag1 = float(
            demand.iloc[-1]
        )

        lag2 = float(
            demand.iloc[-2]
        )

        lag3 = float(
            demand.iloc[-3]
        )

        lag7 = float(
            demand.iloc[-7]
        )

        lag14 = float(
            demand.iloc[-14]
        )

        lag21 = float(
            demand.iloc[-21]
        )

        lag28 = float(
            demand.iloc[-28]
        )

        # ----------------------------------------------------
        # ROLLING AVERAGES
        # ----------------------------------------------------

        rolling3 = float(
            demand.iloc[-3:].mean()
        )

        rolling7 = float(
            demand.iloc[-7:].mean()
        )

        rolling14 = float(
            demand.iloc[-14:].mean()
        )

        rolling28 = float(
            demand.iloc[-28:].mean()
        )

        # ----------------------------------------------------
        # ROLLING STANDARD DEVIATION
        #
        # pandas rolling std uses ddof=1 by default, matching
        # training feature engineering.
        # ----------------------------------------------------

        rolling7_std = float(
            demand.iloc[-7:].std()
        )

        rolling14_std = float(
            demand.iloc[-14:].std()
        )

        # ----------------------------------------------------
        # TRENDS
        # ----------------------------------------------------

        change1 = (
            lag1 - lag2
        )

        change7 = (
            lag1 - lag7
        )

        # ----------------------------------------------------
        # HISTORICAL BEHAVIOUR
        #
        # For tomorrow, every completed observation is prior
        # history, so the full history is valid here.
        # ----------------------------------------------------

        historical_mean = float(
            demand.mean()
        )

        historical_median = float(
            demand.median()
        )

        historical_zero_rate = float(
            (
                demand == 0
            ).mean()
        )

        # ----------------------------------------------------
        # CALENDAR
        # ----------------------------------------------------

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

        # ----------------------------------------------------
        # FEATURE ROW
        # ----------------------------------------------------

        rows.append({

            "MedicineID":
                medicine_id,

            "MedicineName":
                medicine[
                    "MedicineName"
                ],

            "Category":
                medicine[
                    "Category"
                ],

            "CurrentStock":
                int(
                    medicine[
                        "CurrentStock"
                    ]
                ),

            "ReorderLevel":
                int(
                    medicine[
                        "ReorderLevel"
                    ]
                ),

            "DayOfWeek":
                day_of_week,

            "DayOfMonth":
                day_of_month,

            "Month":
                month,

            "IsWeekend":
                is_weekend,

            "Lag1Demand":
                lag1,

            "Lag2Demand":
                lag2,

            "Lag3Demand":
                lag3,

            "Lag7Demand":
                lag7,

            "Lag14Demand":
                lag14,

            "Lag21Demand":
                lag21,

            "Lag28Demand":
                lag28,

            "Rolling3DemandAvg":
                rolling3,

            "Rolling7DemandAvg":
                rolling7,

            "Rolling14DemandAvg":
                rolling14,

            "Rolling28DemandAvg":
                rolling28,

            "Rolling7Std":
                rolling7_std,

            "Rolling14Std":
                rolling14_std,

            "DemandChange1Day":
                change1,

            "DemandChange7Day":
                change7,

            "HistoricalMean":
                historical_mean,

            "HistoricalMedian":
                historical_median,

            "HistoricalZeroRate":
                historical_zero_rate
        })

    prediction_df = pd.DataFrame(
        rows
    )

    if prediction_df.empty:

        raise ValueError(
            f"Unable to create medicine prediction "
            f"features for HospitalID {hospital_id}. "
            f"At least 28 days of history are required."
        )

    missing_features = [
        feature
        for feature in FEATURE_COLUMNS
        if feature not in prediction_df.columns
    ]

    if missing_features:

        raise ValueError(
            "Prediction dataset is missing features: "
            + ", ".join(
                missing_features
            )
        )

    return (
        prediction_df,
        latest_date,
        prediction_date
    )


# ============================================================
# STOCK STATUS
# ============================================================

def get_stock_status(
    current_stock,
    reorder_level,
    predicted_demand
):

    stock_after_demand = max(
        current_stock
        - predicted_demand,
        0
    )

    if current_stock <= 0:

        return (
            "OUT OF STOCK",
            stock_after_demand
        )

    if predicted_demand >= current_stock:

        return (
            "CRITICAL",
            stock_after_demand
        )

    if stock_after_demand <= reorder_level:

        return (
            "REORDER",
            stock_after_demand
        )

    if stock_after_demand <= (
        reorder_level * 1.5
    ):

        return (
            "LOW STOCK",
            stock_after_demand
        )

    return (
        "SAFE",
        stock_after_demand
    )


# ============================================================
# PREDICT
# ============================================================

from medicine_features import (
    build_medicine_features,
    FEATURE_COLUMNS,
    get_medicines
)

def predict_medicine_demand(hospital_id):
    hospital_id = validate_hospital_id(hospital_id)
    metadata = load_metadata(hospital_id)

    try:
        dataset = build_medicine_features(hospital_id)
        if dataset.empty:
            raise ValueError(f"No medicine history found for HospitalID {hospital_id}")

        df = dataset.groupby("MedicineID", as_index=False).last().reset_index(drop=True)

        latest_date = pd.to_datetime(df["Date"].max())
        prediction_date = latest_date + pd.Timedelta(days=1)

        feature_df = df[FEATURE_COLUMNS].copy()

        is_fallback = False
        try:
            model = load_model(hospital_id)
            raw_predictions = model.predict(feature_df)
        except Exception as model_err:
            print(f"[WARN] Medicine model inference failed: {model_err}. Using Rolling3DemandAvg fallback.")
            raw_predictions = df.get("Rolling3DemandAvg", df.get("Lag1Demand", 0)).fillna(0).to_numpy()
            is_fallback = True

        raw_predictions = np.maximum(raw_predictions, 0.0)
        df["PredictedDemand"] = np.rint(raw_predictions).astype(int)

        statuses = []
        stock_remaining = []

        for _, row in df.iterrows():
            status, remaining = get_stock_status(
                int(row["CurrentStock"]),
                int(row["ReorderLevel"]),
                int(row["PredictedDemand"])
            )
            statuses.append(status)
            stock_remaining.append(remaining)

        df["StockAfterDemand"] = stock_remaining
        df["StockStatus"] = statuses

        df["EstimatedDaysRemaining"] = df.apply(
            lambda row: round(row["CurrentStock"] / row["PredictedDemand"], 1)
            if row["PredictedDemand"] > 0 else None,
            axis=1
        )

        priority = {
            "OUT OF STOCK": 0,
            "CRITICAL": 1,
            "REORDER": 2,
            "LOW STOCK": 3,
            "SAFE": 4
        }
        df["Priority"] = df["StockStatus"].map(priority)
        df = df.sort_values(["Priority", "PredictedDemand"], ascending=[True, False]).reset_index(drop=True)

        medicines_result = []
        for _, row in df.iterrows():
            days_remaining = None if pd.isna(row["EstimatedDaysRemaining"]) else float(row["EstimatedDaysRemaining"])
            medicines_result.append({
                "medicine_id": int(row["MedicineID"]),
                "medicine_name": str(row["MedicineName"]),
                "category": None if pd.isna(row["Category"]) else str(row["Category"]),
                "predicted_demand": int(row["PredictedDemand"]),
                "current_stock": int(row["CurrentStock"]),
                "reorder_level": int(row["ReorderLevel"]),
                "stock_after_demand": int(row["StockAfterDemand"]),
                "stock_status": str(row["StockStatus"]),
                "estimated_days_remaining": days_remaining
            })

        model_name = metadata.get("model_name", "Extra Trees Regressor") if metadata else "Extra Trees Regressor"
        if is_fallback:
            model_name = "Rolling 3-Day Average (Fallback)"

        return {
            "hospital_id": hospital_id,
            "prediction_date": prediction_date.strftime("%Y-%m-%d"),
            "latest_completed_date": latest_date.strftime("%Y-%m-%d"),
            "model": model_name,
            "is_fallback": is_fallback,
            "mae": metadata.get("test_mae", metadata.get("cv_mae", None)) if metadata else None,
            "rmse": metadata.get("test_rmse", metadata.get("cv_rmse", None)) if metadata else None,
            "r2": metadata.get("test_r2", metadata.get("cv_r2", None)) if metadata else None,
            "quality_warning": metadata.get("quality_warning", None) if metadata else None,
            "medicine_count": len(medicines_result),
            "metrics": {
                "mae": metadata.get("test_mae", metadata.get("cv_mae", None)) if metadata else None,
                "rmse": metadata.get("test_rmse", metadata.get("cv_rmse", None)) if metadata else None,
                "r2": metadata.get("test_r2", metadata.get("cv_r2", None)) if metadata else None
            },
            "medicines": medicines_result
        }

    except Exception as error:
        print(f"[ERROR] predict_medicine_demand failed for HospitalID {hospital_id}: {error}")
        raise error


# ============================================================
# MAIN
# ============================================================

if __name__ == "__main__":

    TEST_HOSPITAL_ID = 1

    try:

        result = predict_medicine_demand(
            TEST_HOSPITAL_ID
        )

        print()
        print(
            "Prediction complete for HospitalID:",
            TEST_HOSPITAL_ID
        )

    except Exception as error:

        print()
        print(
            "Medicine prediction failed:"
        )

        print(
            error
        )

        print()