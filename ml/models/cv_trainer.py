import json
import joblib
import numpy as np
import pandas as pd
from sklearn.model_selection import TimeSeriesSplit
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

from ts_models import get_model_candidates
from model_paths import (
    validate_hospital_id,
    get_hospital_model_dir,
    get_hospital_model_path,
    get_hospital_metadata_path,
    MINIMUM_R2,
    MAXIMUM_R2
)


def run_cross_validation_training(
    hospital_id,
    dataset,
    feature_columns,
    target_column,
    model_type,
    lag_col="Lag1Admissions",
    rolling_col="Rolling3Avg"
):
    """
    Evaluates candidate models across rolling time-series cross-validation folds,
    selects the champion algorithm (e.g. XGBoost, LightGBM, Prophet, SARIMAX, Random Forest),
    retrains on full dataset, and persists model & rich metadata.
    """
    hospital_id = validate_hospital_id(hospital_id)
    dataset = dataset.sort_values("Date").reset_index(drop=True)

    # Lag and rolling features are undefined at the beginning of a series.
    # Remove those warm-up rows before splitting so candidates are compared on
    # the same valid observations instead of failing inconsistently by model.
    required_columns = list(feature_columns) + [target_column]
    dataset = dataset.replace([np.inf, -np.inf], np.nan)
    dataset = dataset.dropna(subset=required_columns).reset_index(drop=True)

    if dataset.empty:
        raise ValueError(
            f"The {model_type} dataset has no complete daily observations "
            "after lag features are calculated."
        )

    if dataset[target_column].nunique() < 5:
        raise ValueError(
            f"The {model_type} target has fewer than 5 unique values; "
            "training would not produce a meaningful R2 score."
        )

    if float(dataset[target_column].std()) == 0.0:
        raise ValueError(
            f"The {model_type} target is constant; training is not meaningful."
        )

    X = dataset[feature_columns].copy()
    y = dataset[target_column].copy()

    # Keep a meaningful final holdout without making the readiness gate
    # contradictory for the minimum 15-day training window.
    holdout_size = max(7, int(len(dataset) * 0.2))
    if len(dataset) - holdout_size < 8:
        raise ValueError(
            f"The {model_type} dataset is too small for a final time-series holdout."
        )

    train_end = len(dataset) - holdout_size
    X_train, y_train = X.iloc[:train_end], y.iloc[:train_end]
    X_holdout, y_holdout = X.iloc[train_end:], y.iloc[train_end:]

    # Determine number of CV folds (min 3, max 5)
    n_samples = len(dataset)
    if n_samples < 25:
        n_splits = 2
    elif n_samples < 60:
        n_splits = 3
    else:
        n_splits = 4

    tscv = TimeSeriesSplit(n_splits=n_splits)
    candidates = get_model_candidates(lag_col=lag_col, rolling_col=rolling_col)

    results = []

    print(f"\n=======================================================")
    print(f"MEDITWIN ROLLING CROSS-VALIDATION ({n_splits} FOLDS)")
    print(f"HospitalID: {hospital_id} | Model Type: {model_type.upper()}")
    print(f"Dataset Size: {n_samples} daily records | Features: {len(feature_columns)}")
    print(f"=======================================================")

    for name, model_instance in candidates:
        fold_maes, fold_rmses, fold_r2s = [], [], []

        for fold, (train_idx, test_idx) in enumerate(tscv.split(X), start=1):
            X_tr, y_tr = X.iloc[train_idx], y.iloc[train_idx]
            X_te, y_te = X.iloc[test_idx], y.iloc[test_idx]

            if hasattr(X_tr, "Date") and "Date" not in feature_columns:
                X_tr = X_tr.copy()
                X_tr["Date"] = dataset["Date"].iloc[train_idx]
                X_te = X_te.copy()
                X_te["Date"] = dataset["Date"].iloc[test_idx]

            try:
                model_instance.fit(X_tr, y_tr)
                preds = model_instance.predict(X_te)
                preds = np.maximum(preds, 0.0)

                mae = mean_absolute_error(y_te, preds)
                rmse = np.sqrt(mean_squared_error(y_te, preds))
                r2 = r2_score(y_te, preds)

                fold_maes.append(mae)
                fold_rmses.append(rmse)
                fold_r2s.append(r2)
            except Exception as e:
                # Log fold skip
                pass

        if len(fold_maes) > 0:
            avg_mae = float(np.mean(fold_maes))
            avg_rmse = float(np.mean(fold_rmses))
            avg_r2 = float(np.mean(fold_r2s))

            results.append({
                "name": name,
                "model_instance": model_instance,
                "cv_mae": avg_mae,
                "cv_rmse": avg_rmse,
                "cv_r2": avg_r2,
                "folds_evaluated": len(fold_maes)
            })

            print(f"  [{name:<28}] -> CV MAE: {avg_mae:.3f} | CV RMSE: {avg_rmse:.3f} | CV R²: {avg_r2:.3f}")

    if not results:
        raise RuntimeError(f"No candidate model successfully completed cross-validation for {model_type}.")

    print("\nMODEL COMPARISON (rolling CV)")
    print(f"{'Model':<30} {'MAE':>10} {'RMSE':>10} {'R2':>10}")
    print("-" * 64)
    for result in sorted(results, key=lambda item: (-item["cv_r2"], item["cv_mae"])):
        print(
            f"{result['name']:<30} "
            f"{result['cv_mae']:>10.3f} "
            f"{result['cv_rmse']:>10.3f} "
            f"{result['cv_r2']:>10.3f}"
        )

    # Prefer generalization quality first. MAE breaks ties between models
    # with comparable R2 rather than allowing a low-R2 model to win.
    results.sort(key=lambda item: (-item["cv_r2"], item["cv_mae"]))
    winner = results[0]

    print(f"\n-------------------------------------------------------")
    print(f"CHAMPION MODEL SELECTED: {winner['name']}")
    print(f"  CV MAE  : {winner['cv_mae']:.3f}")
    print(f"  CV RMSE : {winner['cv_rmse']:.3f}")
    print(f"  CV R²   : {winner['cv_r2']:.3f}")
    print(f"-------------------------------------------------------")

    quality_passed = True
    quality_warning = None

    if winner["cv_r2"] < MINIMUM_R2:
        quality_passed = False
        quality_warning = f"Low predictive accuracy (CV R² {winner['cv_r2']:.3f} < {MINIMUM_R2:.2f})"
        print(f"  [WARNING] {quality_warning}")

    if winner["cv_r2"] > MAXIMUM_R2:
        quality_passed = False
        quality_warning = f"Possible Data Overfit (CV R² {winner['cv_r2']:.3f} > {MAXIMUM_R2:.2f})"
        print(f"  [WARNING] {quality_warning}")

    holdout_model = get_model_candidates(
        lag_col=lag_col,
        rolling_col=rolling_col
    )
    holdout_model = next(
        model for name, model in holdout_model
        if name == winner["name"]
    )
    holdout_model.fit(X_train, y_train)
    holdout_predictions = np.maximum(
        holdout_model.predict(X_holdout),
        0.0
    )
    holdout_mae = float(mean_absolute_error(y_holdout, holdout_predictions))
    holdout_rmse = float(
        np.sqrt(mean_squared_error(y_holdout, holdout_predictions))
    )
    holdout_r2 = float(r2_score(y_holdout, holdout_predictions))

    print(f"  Final holdout MAE: {holdout_mae:.3f}")
    print(f"  Final holdout RMSE: {holdout_rmse:.3f}")
    print(f"  Final holdout R2: {holdout_r2:.3f}")

    if holdout_r2 < MINIMUM_R2 and quality_passed:
        quality_passed = False
        quality_warning = f"Holdout R² low ({holdout_r2:.3f} < {MINIMUM_R2:.2f})"

    if holdout_r2 > MAXIMUM_R2 and quality_passed:
        quality_passed = False
        quality_warning = f"Holdout R² suspiciously high ({holdout_r2:.3f} > {MAXIMUM_R2:.2f})"

    # Retrain the validated winner on 100% of data.
    final_model = winner["model_instance"]
    final_model.fit(X, y)

    # Feature Importance extraction if supported
    feature_importances = {}
    if hasattr(final_model, "feature_importances_"):
        imps = final_model.feature_importances_
        for f, imp in zip(feature_columns, imps):
            feature_importances[f] = round(float(imp), 4)
        # Sort descending
        feature_importances = dict(sorted(feature_importances.items(), key=lambda x: x[1], reverse=True))

    # Save model binary
    model_dir = get_hospital_model_dir(hospital_id, create=True)
    model_path = get_hospital_model_path(hospital_id, model_type)
    metadata_path = get_hospital_metadata_path(hospital_id, model_type)

    joblib.dump(final_model, model_path)

    # Save Metadata
    metadata = {
        "status": "trained",
        "hospital_id": hospital_id,
        "model_type": model_type,
        "model_name": winner["name"],
        "feature_set": "Time-Series Enhanced",
        "target": target_column,
        "features": feature_columns,
        "feature_count": len(feature_columns),
        "cv_folds": winner["folds_evaluated"],
        "cv_mae": round(winner["cv_mae"], 3),
        "cv_rmse": round(winner["cv_rmse"], 3),
        "cv_r2": round(winner["cv_r2"], 3),
        "test_mae": round(holdout_mae, 3),
        "test_rmse": round(holdout_rmse, 3),
        "test_r2": round(holdout_r2, 3),
        "quality_threshold": MINIMUM_R2,
        "quality_upper_bound": MAXIMUM_R2,
        "quality_passed": quality_passed,
        "quality_warning": quality_warning,
        "training_rows": len(dataset),
        "start_date": str(dataset["Date"].min().date()),
        "end_date": str(dataset["Date"].max().date()),
        "feature_importance": feature_importances
    }

    with open(metadata_path, "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=4)

    return {
        "success": True,
        "hospital_id": hospital_id,
        "model_type": model_type,
        "model_name": winner["name"],
        "cv_mae": winner["cv_mae"],
        "cv_rmse": winner["cv_rmse"],
        "cv_r2": winner["cv_r2"],
        "candidate_metrics": [
            {
                "model": result["name"],
                "mae": result["cv_mae"],
                "rmse": result["cv_rmse"],
                "r2": result["cv_r2"]
            }
            for result in results
        ],
        "holdout_mae": holdout_mae,
        "holdout_rmse": holdout_rmse,
        "holdout_r2": holdout_r2,
        "model_path": model_path,
        "metadata_path": metadata_path
    }
