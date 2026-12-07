import numpy as np
import pandas as pd

from sklearn.ensemble import (
    RandomForestRegressor,
    ExtraTreesRegressor,
    GradientBoostingRegressor
)

from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score
)

from emergency_features import (
    build_emergency_features,
    FEATURE_COLUMNS,
    TARGET_COLUMN
)


# ============================================================
# FEATURE SETS
# ============================================================

BASELINE_FEATURES = [

    # Calendar
    "DayOfWeek",
    "DayOfMonth",
    "Month",
    "IsWeekend",

    # Emergency
    "Lag1Emergency",
    "Lag2Emergency",
    "Lag3Emergency",
    "Lag7Emergency",
    "Rolling3EmergencyAvg",
    "Rolling7EmergencyAvg",
    "EmergencyChange1Day",
    "EmergencyChange7Day",

    # Triage / Severity
    "Lag1Triage1",
    "Lag7Triage1",
    "Rolling3Triage1Avg",

    "Lag1Critical",
    "Lag7Critical",
    "Rolling3CriticalAvg",

    "Lag1HighSeverity",

    # Admissions
    "Lag1Admissions",
    "Lag2Admissions",
    "Lag7Admissions",
    "Rolling3AdmissionsAvg",
    "Rolling7AdmissionsAvg",

    # Appointments
    "Lag1Appointments",
    "Lag7Appointments",
    "Rolling3AppointmentsAvg"
]


MEDIUM_FEATURES = BASELINE_FEATURES + [

    "WeekOfYear",

    "Lag14Emergency",
    "Rolling14EmergencyAvg",

    "Rolling7EmergencyStd",
    "Rolling14EmergencyStd",

    "EmergencyTrend3",
    "EmergencyTrend7vs14",

    "Lag14Admissions",
    "Rolling14AdmissionsAvg",

    "Lag14Appointments",
    "Rolling7AppointmentsAvg"
]


FULL_FEATURES = FEATURE_COLUMNS


FEATURE_SETS = {

    "Baseline":
        BASELINE_FEATURES,

    "Medium":
        MEDIUM_FEATURES,

    "Full":
        FULL_FEATURES
}


# ============================================================
# MODELS
# ============================================================

def create_models():

    return [

        # ----------------------------------------------------
        # Current-style Gradient Boosting
        # ----------------------------------------------------

        (
            "Production-style Gradient Boosting",

            GradientBoostingRegressor(
                n_estimators=200,
                learning_rate=0.05,
                max_depth=3,
                random_state=42
            )
        ),

        # ----------------------------------------------------
        # Extra Trees
        # ----------------------------------------------------

        (
            "Extra Trees",

            ExtraTreesRegressor(
                n_estimators=500,
                max_depth=6,
                min_samples_leaf=2,
                max_features=0.8,
                random_state=42,
                n_jobs=-1
            )
        ),

        # ----------------------------------------------------
        # Extra Trees Deep
        # ----------------------------------------------------

        (
            "Extra Trees Deep",

            ExtraTreesRegressor(
                n_estimators=700,
                max_depth=10,
                min_samples_leaf=2,
                max_features=0.7,
                random_state=42,
                n_jobs=-1
            )
        ),

        # ----------------------------------------------------
        # Random Forest Deep
        # ----------------------------------------------------

        (
            "Random Forest Deep",

            RandomForestRegressor(
                n_estimators=700,
                max_depth=10,
                min_samples_leaf=2,
                max_features=0.7,
                random_state=42,
                n_jobs=-1
            )
        )
    ]


# ============================================================
# WALK-FORWARD CONFIGURATION
# ============================================================

INITIAL_TRAIN_SIZE = 30

TEST_SIZE = 7


# ============================================================
# WALK-FORWARD VALIDATION
# ============================================================

def walk_forward_validate(
    df,
    feature_set_name,
    features,
    model_name,
    model
):

    fold_results = []

    all_actual = []
    all_predicted = []

    train_end = INITIAL_TRAIN_SIZE

    fold_number = 1

    while train_end < len(df):

        test_end = min(
            train_end + TEST_SIZE,
            len(df)
        )

        train_df = (
            df.iloc[:train_end]
            .copy()
        )

        test_df = (
            df.iloc[train_end:test_end]
            .copy()
        )

        if test_df.empty:
            break

        X_train = train_df[
            features
        ]

        y_train = train_df[
            TARGET_COLUMN
        ]

        X_test = test_df[
            features
        ]

        y_test = test_df[
            TARGET_COLUMN
        ]

        # ----------------------------------------------------
        # Train
        # ----------------------------------------------------

        model.fit(
            X_train,
            y_train
        )

        # ----------------------------------------------------
        # Predict
        # ----------------------------------------------------

        predictions = model.predict(
            X_test
        )

        predictions = np.maximum(
            predictions,
            0
        )

        # ----------------------------------------------------
        # Metrics
        # ----------------------------------------------------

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

        # R² is unreliable/undefined for a one-row final fold.
        if len(y_test) >= 2:

            r2 = r2_score(
                y_test,
                predictions
            )

        else:

            r2 = np.nan

        fold_results.append({

            "fold":
                fold_number,

            "train_start":
                train_df["Date"]
                .min()
                .date(),

            "train_end":
                train_df["Date"]
                .max()
                .date(),

            "test_start":
                test_df["Date"]
                .min()
                .date(),

            "test_end":
                test_df["Date"]
                .max()
                .date(),

            "train_rows":
                len(train_df),

            "test_rows":
                len(test_df),

            "mae":
                mae,

            "rmse":
                rmse,

            "r2":
                r2
        })

        all_actual.extend(
            y_test.tolist()
        )

        all_predicted.extend(
            predictions.tolist()
        )

        train_end = test_end

        fold_number += 1

    # ========================================================
    # OVERALL OUT-OF-SAMPLE METRICS
    # ========================================================

    overall_mae = mean_absolute_error(
        all_actual,
        all_predicted
    )

    overall_rmse = np.sqrt(
        mean_squared_error(
            all_actual,
            all_predicted
        )
    )

    overall_r2 = r2_score(
        all_actual,
        all_predicted
    )

    return {

        "feature_set":
            feature_set_name,

        "model_name":
            model_name,

        "features":
            features,

        "folds":
            fold_results,

        "mae":
            overall_mae,

        "rmse":
            overall_rmse,

        "r2":
            overall_r2,

        "actual":
            all_actual,

        "predicted":
            all_predicted
    }


# ============================================================
# MAIN VALIDATION
# ============================================================

def validate():

    print("=" * 100)

    print(
        "MediTwin Emergency Load "
        "- Walk-Forward Validation"
    )

    print("=" * 100)

    print()

    print(
        "Loading emergency feature data..."
    )

    df = build_emergency_features()

    print()

    print(
        "Observations:",
        len(df)
    )

    print(
        "Date range:",
        df["Date"]
        .min()
        .date(),
        "to",
        df["Date"]
        .max()
        .date()
    )

    print(
        "Initial training size:",
        INITIAL_TRAIN_SIZE
    )

    print(
        "Fold test size:",
        TEST_SIZE
    )

    print()

    # ========================================================
    # SANITY CHECK
    # ========================================================

    if len(df) <= INITIAL_TRAIN_SIZE:

        raise ValueError(
            "Not enough observations for "
            "walk-forward validation."
        )

    # ========================================================
    # RUN EXPERIMENTS
    # ========================================================

    results = []

    for feature_set_name, features in FEATURE_SETS.items():

        print()
        print("=" * 100)

        print(
            f"FEATURE SET: {feature_set_name}"
        )

        print(
            f"FEATURE COUNT: {len(features)}"
        )

        print("=" * 100)

        for model_name, model in create_models():

            result = walk_forward_validate(
                df=df,
                feature_set_name=feature_set_name,
                features=features,
                model_name=model_name,
                model=model
            )

            results.append(
                result
            )

            print()

            print(
                f"{model_name}"
            )

            print("-" * 100)

            for fold in result["folds"]:

                r2_text = (
                    f"{fold['r2']:.3f}"
                    if not np.isnan(fold["r2"])
                    else "N/A"
                )

                print(
                    f"Fold {fold['fold']} | "
                    f"Train {fold['train_start']} "
                    f"to {fold['train_end']} "
                    f"({fold['train_rows']} rows) | "
                    f"Test {fold['test_start']} "
                    f"to {fold['test_end']} "
                    f"({fold['test_rows']} rows) | "
                    f"MAE {fold['mae']:.3f} | "
                    f"RMSE {fold['rmse']:.3f} | "
                    f"R² {r2_text}"
                )

            print()

            print(
                "Overall -> "
                f"MAE {result['mae']:.3f} | "
                f"RMSE {result['rmse']:.3f} | "
                f"R² {result['r2']:.3f}"
            )

    # ========================================================
    # SORT RESULTS
    # ========================================================

    results = sorted(
        results,
        key=lambda result: (
            result["mae"],
            result["rmse"]
        )
    )

    # ========================================================
    # LEADERBOARD
    # ========================================================

    print()
    print()
    print("=" * 100)
    print("WALK-FORWARD LEADERBOARD")
    print("=" * 100)
    print()

    for rank, result in enumerate(
        results,
        start=1
    ):

        print(
            f"{rank:2d}. "
            f"{result['feature_set']:<10} | "
            f"{result['model_name']:<36} | "
            f"MAE {result['mae']:6.3f} | "
            f"RMSE {result['rmse']:6.3f} | "
            f"R² {result['r2']:7.3f}"
        )

    # ========================================================
    # BEST RESULT
    # ========================================================

    best = results[0]

    print()
    print("=" * 100)
    print("BEST WALK-FORWARD CANDIDATE")
    print("=" * 100)

    print()

    print(
        "Feature set:",
        best["feature_set"]
    )

    print(
        "Feature count:",
        len(best["features"])
    )

    print(
        "Model:",
        best["model_name"]
    )

    print(
        "MAE:",
        round(
            best["mae"],
            3
        )
    )

    print(
        "RMSE:",
        round(
            best["rmse"],
            3
        )
    )

    print(
        "R²:",
        round(
            best["r2"],
            3
        )
    )

    # ========================================================
    # BEST MODEL ACTUAL VS PREDICTED
    # ========================================================

    print()
    print("=" * 100)
    print(
        "BEST MODEL - ALL WALK-FORWARD PREDICTIONS"
    )
    print("=" * 100)
    print()

    prediction_dates = (
        df.iloc[
            INITIAL_TRAIN_SIZE:
        ]["Date"]
        .reset_index(drop=True)
    )

    for i, (
        actual,
        predicted
    ) in enumerate(
        zip(
            best["actual"],
            best["predicted"]
        )
    ):

        date = prediction_dates.iloc[
            i
        ].date()

        error = abs(
            actual - predicted
        )

        print(
            f"{date} | "
            f"Actual: {int(actual):3d} | "
            f"Predicted: {predicted:6.2f} | "
            f"Error: {error:6.2f}"
        )

    # ========================================================
    # PRODUCTION BENCHMARK REFERENCE
    # ========================================================

    print()
    print("=" * 100)
    print("OLD PRODUCTION METRICS - REFERENCE ONLY")
    print("=" * 100)

    print()

    print(
        "MAE  : 3.198"
    )

    print(
        "RMSE : 4.781"
    )

    print(
        "R²   : 0.564"
    )

    print()

    print(
        "IMPORTANT: These old production metrics were "
        "calculated using a different validation period."
    )

    print(
        "Do not directly use them to select the winner."
    )

    print()

    print(
        "No model or metadata files were modified."
    )

    print("=" * 100)


# ============================================================
# RUN
# ============================================================

if __name__ == "__main__":

    validate()