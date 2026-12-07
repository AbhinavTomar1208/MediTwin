import json
import joblib
import numpy as np

from sklearn.linear_model import LinearRegression
from sklearn.ensemble import (
    RandomForestRegressor,
    GradientBoostingRegressor
)
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score
)

from medicine_features import (
    build_medicine_features,
    FEATURE_COLUMNS,
    TARGET_COLUMN
)

from model_paths import (
    validate_hospital_id,
    get_hospital_model_dir,
    get_hospital_model_path,
    get_hospital_metadata_path
)


# ============================================================
# EVALUATION
# ============================================================

def evaluate_model(
    name,
    model,
    X_train,
    y_train,
    X_test,
    y_test
):

    model.fit(
        X_train,
        y_train
    )

    predictions = model.predict(
        X_test
    )

    # Medicine demand cannot be negative.
    predictions = np.maximum(
        predictions,
        0
    )

    mae = mean_absolute_error(
        y_test,
        predictions
    )

    rmse = np.sqrt(
        mean_squared_error(
            y_test,
            predictions
        )
    )

    r2 = r2_score(
        y_test,
        predictions
    )

    print()
    print(name)

    print(
        "MAE  :",
        f"{mae:.3f}"
    )

    print(
        "RMSE :",
        f"{rmse:.3f}"
    )

    print(
        "R²   :",
        f"{r2:.3f}"
    )

    return {
        "name": name,
        "model": model,
        "mae": float(mae),
        "rmse": float(rmse),
        "r2": float(r2),
        "predictions": predictions
    }


# ============================================================
# TRAIN MEDICINE MODEL FOR ONE HOSPITAL
# ============================================================

def train_medicine_model(hospital_id):

    hospital_id = validate_hospital_id(
        hospital_id
    )


    # ========================================================
    # HOSPITAL-SPECIFIC PATHS
    # ========================================================

    model_dir = get_hospital_model_dir(
        hospital_id,
        create=True
    )

    model_path = get_hospital_model_path(
        hospital_id,
        "medicine"
    )

    metadata_path = get_hospital_metadata_path(
        hospital_id,
        "medicine"
    )


    # ========================================================
    # HEADER
    # ========================================================

    print()
    print("=" * 70)
    print("MediTwin Medicine Demand Forecasting Model")
    print("=" * 70)

    print(
        f"HospitalID: {hospital_id}"
    )

    print()

    print(
        "Loading hospital-specific medicine demand "
        "data from MediTwinDB..."
    )


    # ========================================================
    # LOAD ONLY THIS HOSPITAL'S DATA
    # ========================================================

    df = build_medicine_features(
        hospital_id
    )


    if df is None or df.empty:

        raise ValueError(
            f"No medicine demand training data available "
            f"for HospitalID {hospital_id}."
        )


    # Ensure chronological ordering.
    df = (
        df
        .sort_values(
            [
                "Date",
                "MedicineID"
            ]
        )
        .reset_index(
            drop=True
        )
    )


    print(
        "Usable observations:",
        len(df)
    )

    print(
        "Medicines:",
        df["MedicineID"].nunique()
    )


    # ========================================================
    # FEATURE VALIDATION
    # ========================================================

    missing_features = [
        feature
        for feature in FEATURE_COLUMNS
        if feature not in df.columns
    ]


    if missing_features:

        raise ValueError(
            "Medicine training dataset is missing "
            "required features: "
            + ", ".join(
                missing_features
            )
        )


    if TARGET_COLUMN not in df.columns:

        raise ValueError(
            f"Medicine training target "
            f"'{TARGET_COLUMN}' is missing."
        )


    if "Date" not in df.columns:

        raise ValueError(
            "Medicine training dataset is missing "
            "the Date column."
        )


    if "MedicineID" not in df.columns:

        raise ValueError(
            "Medicine training dataset is missing "
            "the MedicineID column."
        )


    # ========================================================
    # MINIMUM HISTORY REQUIREMENT
    #
    # Medicine dataset has many rows per date, so minimum
    # history must be checked using UNIQUE DAYS rather than
    # total row count.
    # ========================================================

    dates = sorted(
        df["Date"].unique()
    )

    MINIMUM_TRAINING_DAYS = 30


    if len(dates) < MINIMUM_TRAINING_DAYS:

        raise ValueError(
            f"Medicine model cannot be trained for "
            f"HospitalID {hospital_id}. "
            f"At least {MINIMUM_TRAINING_DAYS} usable "
            f"historical days are required, but only "
            f"{len(dates)} are available."
        )


    # ========================================================
    # CHRONOLOGICAL SPLIT BY DATE
    #
    # Do NOT split individual medicine rows randomly.
    # All medicines from a future date remain in test data.
    # ========================================================

    test_days = max(
        10,
        int(
            len(dates) * 0.20
        )
    )


    if test_days >= len(dates):

        raise ValueError(
            f"Not enough medicine history to create "
            f"a chronological training/test split for "
            f"HospitalID {hospital_id}."
        )


    test_dates = dates[
        -test_days:
    ]


    train_df = df[
        ~df["Date"].isin(
            test_dates
        )
    ].copy()


    test_df = df[
        df["Date"].isin(
            test_dates
        )
    ].copy()


    if train_df.empty or test_df.empty:

        raise ValueError(
            f"Unable to create medicine training/test "
            f"datasets for HospitalID {hospital_id}."
        )


    print()

    print(
        "Training observations:",
        len(train_df)
    )

    print(
        "Testing observations: ",
        len(test_df)
    )

    print(
        "Training days:",
        train_df["Date"].nunique()
    )

    print(
        "Testing days:",
        test_df["Date"].nunique()
    )


    print()

    print(
        "Training period:",
        train_df["Date"].min().date(),
        "to",
        train_df["Date"].max().date()
    )

    print(
        "Testing period:",
        test_df["Date"].min().date(),
        "to",
        test_df["Date"].max().date()
    )


    # ========================================================
    # X / y
    # ========================================================

    X_train = train_df[
        FEATURE_COLUMNS
    ]

    y_train = train_df[
        TARGET_COLUMN
    ]


    X_test = test_df[
        FEATURE_COLUMNS
    ]

    y_test = test_df[
        TARGET_COLUMN
    ]


    # ========================================================
    # CANDIDATE MODELS
    # ========================================================

    models = [

        (
            "Linear Regression",

            LinearRegression()
        ),

        (
            "Random Forest",

            RandomForestRegressor(
                n_estimators=300,
                max_depth=10,
                min_samples_leaf=2,
                random_state=42,
                n_jobs=-1
            )
        ),

        (
            "Gradient Boosting",

            GradientBoostingRegressor(
                n_estimators=200,
                learning_rate=0.05,
                max_depth=3,
                random_state=42
            )
        )
    ]


    # ========================================================
    # TRAIN + EVALUATE
    # ========================================================

    print()

    print("=" * 70)
    print("MODEL RESULTS")
    print("=" * 70)


    results = []


    for name, model in models:

        result = evaluate_model(
            name,
            model,
            X_train,
            y_train,
            X_test,
            y_test
        )

        results.append(
            result
        )


    if not results:

        raise RuntimeError(
            "No medicine demand model was "
            "successfully trained."
        )


    # ========================================================
    # BEST MODEL BY MAE
    # ========================================================

    best = min(
        results,
        key=lambda x: x["mae"]
    )


    print()

    print("=" * 70)
    print("BEST MODEL")
    print("=" * 70)


    print(
        "HospitalID:",
        hospital_id
    )

    print(
        "Selected:",
        best["name"]
    )

    print(
        "MAE:",
        f'{best["mae"]:.3f}'
    )

    print(
        "RMSE:",
        f'{best["rmse"]:.3f}'
    )

    print(
        "R²:",
        f'{best["r2"]:.3f}'
    )


    # ========================================================
    # SAMPLE PREDICTIONS
    # ========================================================

    comparison_columns = [
        "Date",
        "MedicineID"
    ]


    if "MedicineName" in test_df.columns:

        comparison_columns.append(
            "MedicineName"
        )


    comparison_columns.append(
        TARGET_COLUMN
    )


    comparison = test_df[
        comparison_columns
    ].copy()


    comparison[
        "PredictedDemand"
    ] = best[
        "predictions"
    ]


    print()

    print(
        "Sample Actual vs Predicted:"
    )

    print()


    print(
        comparison
        .tail(25)
        .to_string(
            index=False,
            formatters={
                "PredictedDemand":
                    lambda x: f"{x:.2f}"
            }
        )
    )


    # ========================================================
    # RETRAIN ON ALL DATA
    # ========================================================

    print()

    print(
        "Retraining selected model on all "
        f"available observations for "
        f"HospitalID {hospital_id}..."
    )


    final_model = best[
        "model"
    ]


    final_model.fit(
        df[
            FEATURE_COLUMNS
        ],
        df[
            TARGET_COLUMN
        ]
    )


    # ========================================================
    # SAVE HOSPITAL-SPECIFIC MODEL
    # ========================================================

    joblib.dump(
        final_model,
        model_path
    )


    # ========================================================
    # METADATA
    # ========================================================

    metadata = {

        "hospital_id":
            hospital_id,

        "model_type":
            "medicine",

        "model_name":
            best["name"],

        "target":
            TARGET_COLUMN,

        "features":
            list(
                FEATURE_COLUMNS
            ),

        "feature_count":
            len(
                FEATURE_COLUMNS
            ),

        "medicine_count":
            int(
                df[
                    "MedicineID"
                ].nunique()
            ),

        "training_rows":
            int(
                len(df)
            ),

        "training_days":
            int(
                df[
                    "Date"
                ].nunique()
            ),

        "training_start_date":
            str(
                df[
                    "Date"
                ]
                .min()
                .date()
            ),

        "training_end_date":
            str(
                df[
                    "Date"
                ]
                .max()
                .date()
            ),

        "test_rows":
            int(
                len(test_df)
            ),

        "test_days":
            int(
                test_df[
                    "Date"
                ].nunique()
            ),

        "test_start_date":
            str(
                test_df[
                    "Date"
                ]
                .min()
                .date()
            ),

        "test_end_date":
            str(
                test_df[
                    "Date"
                ]
                .max()
                .date()
            ),

        "test_mae":
            float(
                best["mae"]
            ),

        "test_rmse":
            float(
                best["rmse"]
            ),

        "test_r2":
            float(
                best["r2"]
            ),

        "average_daily_demand":
            float(
                df[
                    TARGET_COLUMN
                ].mean()
            ),

        "maximum_daily_demand":
            int(
                df[
                    TARGET_COLUMN
                ].max()
            ),

        "zero_demand_rows":
            int(
                (
                    df[
                        TARGET_COLUMN
                    ] == 0
                ).sum()
            )
    }


    with open(
        metadata_path,
        "w",
        encoding="utf-8"
    ) as file:

        json.dump(
            metadata,
            file,
            indent=4
        )


    # ========================================================
    # COMPLETE
    # ========================================================

    print()

    print("=" * 70)
    print("TRAINING COMPLETE")
    print("=" * 70)


    print(
        "HospitalID :",
        hospital_id
    )

    print(
        "Model      :",
        best["name"]
    )

    print(
        "MAE        :",
        f'{best["mae"]:.3f}'
    )

    print(
        "RMSE       :",
        f'{best["rmse"]:.3f}'
    )

    print(
        "R²         :",
        f'{best["r2"]:.3f}'
    )

    print(
        "Medicines  :",
        df["MedicineID"].nunique()
    )


    print()

    print(
        "Model saved:"
    )

    print(
        model_path
    )


    print()

    print(
        "Metadata saved:"
    )

    print(
        metadata_path
    )


    print()

    print(
        "Model directory:"
    )

    print(
        model_dir
    )


    print("=" * 70)


    return {

        "success":
            True,

        "hospital_id":
            hospital_id,

        "model_type":
            "medicine",

        "model_name":
            best["name"],

        "medicine_count":
            int(
                df[
                    "MedicineID"
                ].nunique()
            ),

        "training_rows":
            int(
                len(df)
            ),

        "training_days":
            int(
                df[
                    "Date"
                ].nunique()
            ),

        "test_mae":
            float(
                best["mae"]
            ),

        "test_rmse":
            float(
                best["rmse"]
            ),

        "test_r2":
            float(
                best["r2"]
            ),

        "model_path":
            model_path,

        "metadata_path":
            metadata_path
    }


# ============================================================
# BACKWARD-COMPATIBLE ALIAS
# ============================================================

def train(hospital_id):

    return train_medicine_model(
        hospital_id
    )


# ============================================================
# MAIN
# ============================================================

if __name__ == "__main__":

    TEST_HOSPITAL_ID = 1

    train_medicine_model(
        TEST_HOSPITAL_ID
    )