import json
import joblib
import numpy as np
import pandas as pd

from features import (
    build_daily_dataset,
    FEATURE_COLUMNS,
    TARGET_COLUMN
)

from model_paths import validate_hospital_id
from cv_trainer import run_cross_validation_training


def train_admission_model(hospital_id):
    hospital_id = validate_hospital_id(hospital_id)

    print()
    print("=" * 70)
    print("MediTwin Admission Demand Model Training (Cross-Validation)")
    print("=" * 70)
    print(f"HospitalID: {hospital_id}")
    print()

    dataset = build_daily_dataset(hospital_id)

    if dataset is None or dataset.empty:
        raise ValueError(f"No admission training data available for HospitalID {hospital_id}.")

    dataset = dataset.sort_values("Date").reset_index(drop=True)

    MINIMUM_TRAINING_ROWS = 15
    if len(dataset) < MINIMUM_TRAINING_ROWS:
        raise ValueError(
            f"Admission model cannot be trained for HospitalID {hospital_id}. "
            f"At least {MINIMUM_TRAINING_ROWS} usable daily observations are required, but only "
            f"{len(dataset)} are available."
        )

    result = run_cross_validation_training(
        hospital_id=hospital_id,
        dataset=dataset,
        feature_columns=FEATURE_COLUMNS,
        target_column=TARGET_COLUMN,
        model_type="admission",
        lag_col="Lag1Admissions",
        rolling_col="Rolling3Avg"
    )

    return result


def train(hospital_id):
    return train_admission_model(hospital_id)


if __name__ == "__main__":
    train_admission_model(1)