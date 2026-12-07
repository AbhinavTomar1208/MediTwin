import json
import joblib
import numpy as np

from emergency_features import (
    build_emergency_features,
    FEATURE_COLUMNS,
    TARGET_COLUMN
)

from model_paths import validate_hospital_id
from cv_trainer import run_cross_validation_training


def train_emergency_model(hospital_id):
    hospital_id = validate_hospital_id(hospital_id)

    print()
    print("=" * 70)
    print("MediTwin Emergency Load Model Training (Cross-Validation)")
    print("=" * 70)
    print(f"HospitalID: {hospital_id}")
    print()

    df = build_emergency_features(hospital_id)

    if df is None or df.empty:
        raise ValueError(f"No emergency training data available for HospitalID {hospital_id}.")

    df = df.sort_values("Date").reset_index(drop=True)

    MINIMUM_TRAINING_ROWS = 15
    if len(df) < MINIMUM_TRAINING_ROWS:
        raise ValueError(
            f"Emergency model cannot be trained for HospitalID {hospital_id}. "
            f"At least {MINIMUM_TRAINING_ROWS} usable daily observations are required, but only "
            f"{len(df)} are available."
        )

    result = run_cross_validation_training(
        hospital_id=hospital_id,
        dataset=df,
        feature_columns=FEATURE_COLUMNS,
        target_column=TARGET_COLUMN,
        model_type="emergency",
        lag_col="Lag1Emergency",
        rolling_col="Rolling3EmergencyAvg"
    )

    return result


def train(hospital_id):
    return train_emergency_model(hospital_id)


if __name__ == "__main__":
    train_emergency_model(1)