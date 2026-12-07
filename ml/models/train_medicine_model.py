import json
import joblib
import numpy as np

from medicine_features import (
    build_medicine_features,
    FEATURE_COLUMNS,
    TARGET_COLUMN
)

from model_paths import validate_hospital_id
from cv_trainer import run_cross_validation_training


def train_medicine_model(hospital_id):
    hospital_id = validate_hospital_id(hospital_id)

    print()
    print("=" * 70)
    print("MediTwin Medicine Demand Model Training (Cross-Validation)")
    print("=" * 70)
    print(f"HospitalID: {hospital_id}")
    print()

    df = build_medicine_features(hospital_id)

    if df is None or df.empty:
        raise ValueError(f"No medicine demand training data available for HospitalID {hospital_id}.")

    df = df.sort_values("Date").reset_index(drop=True)

    MINIMUM_TRAINING_ROWS = 15
    if len(df) < MINIMUM_TRAINING_ROWS:
        raise ValueError(
            f"Medicine model cannot be trained for HospitalID {hospital_id}. "
            f"At least {MINIMUM_TRAINING_ROWS} usable daily observations are required, but only "
            f"{len(df)} are available."
        )

    numeric_features = [f for f in FEATURE_COLUMNS if f != "MedicineID" and f in df.columns]

    lag_col = "Lag1Demand" if "Lag1Demand" in df.columns else (
        numeric_features[0] if numeric_features else FEATURE_COLUMNS[0]
    )

    result = run_cross_validation_training(
        hospital_id=hospital_id,
        dataset=df,
        feature_columns=numeric_features,
        target_column=TARGET_COLUMN,
        model_type="medicine",
        lag_col=lag_col,
        rolling_col="Rolling3Avg"
    )

    return result


def train(hospital_id):
    return train_medicine_model(hospital_id)


if __name__ == "__main__":
    train_medicine_model(1)