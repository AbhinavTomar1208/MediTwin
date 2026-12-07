import json
import joblib
import numpy as np

from bed_features import (
    build_bed_features,
    FEATURE_COLUMNS,
    TARGET_COLUMN
)

from model_paths import validate_hospital_id
from cv_trainer import run_cross_validation_training


def train_bed_model(hospital_id):
    hospital_id = validate_hospital_id(hospital_id)

    print()
    print("=" * 70)
    print("MediTwin Bed Utilization Model Training (Cross-Validation)")
    print("=" * 70)
    print(f"HospitalID: {hospital_id}")
    print()

    df = build_bed_features(hospital_id)

    if df is None or df.empty:
        raise ValueError(f"No bed utilization training data available for HospitalID {hospital_id}.")

    df = df.sort_values("Date").reset_index(drop=True)

    MINIMUM_TRAINING_ROWS = 15
    if len(df) < MINIMUM_TRAINING_ROWS:
        raise ValueError(
            f"Bed model cannot be trained for HospitalID {hospital_id}. "
            f"At least {MINIMUM_TRAINING_ROWS} usable daily observations are required, but only "
            f"{len(df)} are available."
        )

    lag_col = "Lag1OccupiedBeds" if "Lag1OccupiedBeds" in df.columns else (
        "Lag1Occupancy" if "Lag1Occupancy" in df.columns else FEATURE_COLUMNS[0]
    )

    result = run_cross_validation_training(
        hospital_id=hospital_id,
        dataset=df,
        feature_columns=FEATURE_COLUMNS,
        target_column=TARGET_COLUMN,
        model_type="bed",
        lag_col=lag_col,
        rolling_col="Rolling3BedAvg"
    )

    return result


def train(hospital_id):
    return train_bed_model(hospital_id)


if __name__ == "__main__":
    train_bed_model(1)