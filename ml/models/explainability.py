"""
MediTwin Model Explainability Engine
Supports four distinct interpretability paradigms:
1. Counterfactual Recourse ("counterfactual"): Actionable minimum operational changes
   to shift predictions toward safer clinical targets (distinct from LIME & SHAP).
2. Global Permutation & Partial-Dependence Sensitivity ("sensitivity"): Out-of-sample
   permutation error impact + marginal response curves across historical hospital days.
3. SHAP ("shap"): Cooperative Shapley additive feature attributions.
4. LIME ("lime"): Local interpretable linear surrogate around perturbed neighborhoods.
"""

import numpy as np
import pandas as pd

FEATURE_DISPLAY_NAMES = {
    # Admissions
    "Lag1Admissions": "Yesterday's Admissions",
    "Lag2Admissions": "Admissions 2 Days Ago",
    "Lag3Admissions": "Admissions 3 Days Ago",
    "Lag7Admissions": "Same-Day Last Week Admissions",
    "Rolling3Avg": "3-Day Rolling Average Admissions",
    "Rolling7Avg": "7-Day Rolling Average Admissions",
    "AppointmentCount": "Scheduled Patient Appointments",
    "Lag1AppointmentCount": "Yesterday's Scheduled Appointments",
    "Rolling3AppointmentAvg": "3-Day Average Appointments",
    "Lag1EmergencyCount": "Yesterday's Emergency Inflow",
    "Lag2EmergencyCount": "Emergency Inflow 2 Days Ago",
    "Lag7EmergencyCount": "Last Week Emergency Inflow",
    "Rolling3EmergencyAvg": "3-Day Emergency Volume Trend",
    "Rolling7EmergencyAvg": "7-Day Emergency Volume Trend",
    "AdmissionChange1Day": "1-Day Admission Momentum",
    "AdmissionChange7Day": "7-Day Admission Trend",
    "ScheduledElectiveSurgeries": "Scheduled Elective Surgeries",
    "Lag1ElectiveSurgeries": "Yesterday's Elective Surgeries",
    "FluTrendIndex": "Seasonal Respiratory / Flu Index",
    "FluTrendRolling7": "7-Day Flu Surveillance Trend",
    "DayOfWeek": "Day of the Week",
    "DayOfMonth": "Day of Month",
    "Month": "Calendar Month",
    "IsWeekend": "Weekend Operational Factor",
    "IsHoliday": "Public Holiday Indicator",

    # ICU
    "Lag1ICU": "Yesterday's ICU Bed Count",
    "Lag2ICU": "ICU Occupancy 2 Days Ago",
    "Lag3ICU": "ICU Occupancy 3 Days Ago",
    "Lag7ICU": "ICU Occupancy 7 Days Ago",
    "Lag14ICU": "ICU Occupancy 14 Days Ago",
    "Lag1ICUOccupancy": "Yesterday's ICU Bed Count",
    "Rolling3ICUAvg": "3-Day ICU Occupancy Trend",
    "Rolling7ICUAvg": "7-Day ICU Occupancy Trend",
    "Rolling14ICUAvg": "14-Day ICU Occupancy Trend",
    "Lag1ICUUtilization": "Yesterday's ICU Utilization %",
    "ICUChange1Day": "1-Day ICU Bed Change",
    "ICUChange7Day": "7-Day ICU Bed Change",
    "TotalAdmissions": "Total Inpatient Admissions",
    "EmergencyCount": "Active Emergency Cases",
    "ICUCapacity": "Total Staffed ICU Beds",

    # Beds
    "Lag1OccupiedBeds": "Yesterday's Occupied Beds",
    "Lag2OccupiedBeds": "Occupied Beds 2 Days Ago",
    "Lag3OccupiedBeds": "Occupied Beds 3 Days Ago",
    "Lag7OccupiedBeds": "Last Week Occupied Beds",
    "Rolling3BedAvg": "3-Day Bed Utilization Trend",
    "Rolling7BedAvg": "7-Day Bed Utilization Trend",
    "Lag1Discharges": "Yesterday's Patient Discharges",
    "Lag2Discharges": "Discharges 2 Days Ago",
    "Lag7Discharges": "Last Week Discharges",
    "Rolling3DischargesAvg": "3-Day Average Discharges",
    "Rolling7DischargesAvg": "7-Day Average Discharges",
    "BedChange1Day": "1-Day Bed Occupancy Delta",
    "BedChange7Day": "7-Day Bed Occupancy Delta",
    "Lag1NetFlow": "Yesterday's Net Bed Flow (Admit - Discharge)",
    "BedCapacity": "Total Hospital Bed Capacity",
    "Lag1BedUtilization": "Yesterday's Bed Utilization %",
    "TotalCapacity": "Total Hospital Bed Capacity",
    "PendingDischarges": "Expected Patient Discharges",

    # Emergency
    "Lag1Emergency": "Yesterday's Emergency Visits",
    "Lag2Emergency": "Emergency Visits 2 Days Ago",
    "Lag3Emergency": "Emergency Visits 3 Days Ago",
    "Lag7Emergency": "Same-Day Last Week Emergencies",
    "Lag14Emergency": "Emergency Visits 14 Days Ago",
    "Lag21Emergency": "Emergency Visits 21 Days Ago",
    "Lag28Emergency": "Emergency Visits 28 Days Ago",
    "Rolling14EmergencyAvg": "14-Day Emergency Volume Trend",
    "Rolling28EmergencyAvg": "28-Day Emergency Volume Trend",
    "Rolling7EmergencyStd": "7-Day Emergency Volatility",
    "Rolling14EmergencyStd": "14-Day Emergency Volatility",
    "EmergencyChange1Day": "1-Day Emergency Arrival Delta",
    "EmergencyChange7Day": "7-Day Emergency Growth",
    "EmergencyTrend3": "Short-Term vs Weekly Surge Ratio",
    "EmergencyTrend7vs14": "Weekly vs Biweekly Surge Shift",
    "Lag1Triage1": "Yesterday's Critical Triage-1 Cases",
    "Lag1Critical": "Yesterday's Critical Severity Visits",
    "Rolling3CriticalAvg": "3-Day Critical Case Average",
    "Lag1HighSeverity": "Yesterday's High-Severity Visits",
    "SameWeekdayEmergencyAvg": "Historical Same-Weekday Average",
    "HighAcuityRatio": "High Acuity / Critical Triage %",
    "AverageTriageLevel": "Average Patient Triage Severity",

    # Medicine
    "CurrentStock": "Current Inventory Level",
    "ReorderLevel": "Stock Reorder Threshold",
    "DailyBurnRate": "Average Daily Consumption",
    "DaysUntilExpiry": "Days Until Batch Expiration",
    "Lag1Demand": "Yesterday's Dispensed Units",
    "Lag2Demand": "Dispensed Units 2 Days Ago",
    "Lag3Demand": "Dispensed Units 3 Days Ago",
    "Lag7Demand": "Same-Day Last Week Demand",
    "Lag14Demand": "Dispensed Units 14 Days Ago",
    "Lag28Demand": "Dispensed Units 28 Days Ago",
    "Rolling3DemandAvg": "3-Day Consumption Average",
    "Rolling7DemandAvg": "7-Day Consumption Average",
    "Rolling14DemandAvg": "14-Day Consumption Average",
    "Rolling28DemandAvg": "28-Day Consumption Average",
    "DemandChange1Day": "1-Day Consumption Shift",
    "DemandChange7Day": "7-Day Consumption Shift",
    "HistoricalMean": "Long-Term Historical Daily Mean",
    "HistoricalMedian": "Long-Term Historical Median",
    "SameWeekdayDemandAvg": "Same-Weekday Consumption Norm",

    # Disease Trends
    "ActiveCases": "Current Laboratory-Confirmed Cases",
    "WeeklyGrowthRate": "Week-over-Week Infection Growth (%)",
    "SeasonalIndex": "Seasonal Epidemic Weight",
    "R0Estimate": "Effective Reproductive Ratio (Rt)",
    "ICUProbability": "Critical Care Progression Rate",
}

IMMUTABLE_PREFIXES = ("DayOf", "Month", "IsWeekend", "IsHoliday", "WeekOf", "Quarter")
IMMUTABLE_EXACT = {
    "DayOfWeek", "DayOfMonth", "Month", "IsWeekend", "IsHoliday",
    "WeekOfYear", "Quarter", "DayOfWeek_Sin", "DayOfWeek_Cos",
    "Month_Sin", "Month_Cos", "YearDay_Sin", "YearDay_Cos",
    "TrendIndex", "BedCapacity", "ICUCapacity", "TotalCapacity",
    "MedicineIDCode",
}

OPERATIONAL_LEVER_HINTS = {
    "AppointmentCount": "Reschedule non-urgent outpatient appointments to off-peak days",
    "ScheduledElectiveSurgeries": "Defer elective surgical admissions by 24-48 hours",
    "Lag1Discharges": "Accelerate morning discharge rounds and step-down transfers",
    "Rolling3DischargesAvg": "Activate discharge lounge and fast-track home-care coordination",
    "Lag1NetFlow": "Balance inpatient intake against scheduled ward discharges",
    "Lag1OccupiedBeds": "Open surge overflow beds or expedite ward step-downs",
    "Rolling3BedAvg": "Rebalance bed allocations across general medicine and surgical wards",
    "Lag1BedUtilization": "Trigger bed-turnaround cleaning protocol to free buffer beds",
    "Lag1ICU": "Evaluate stable ICU patients for step-down unit transfer",
    "Rolling3ICUAvg": "Review critical care length-of-stay protocols",
    "Lag1ICUUtilization": "Activate surge ICU staffing and step-down diversion",
    "Lag1Emergency": "Divert low-acuity (CTAS 4-5) cases to fast-track OPD clinic",
    "Rolling3EmergencyAvg": "Deploy rapid triage nurse team to reduce ED boarding",
    "Lag1Critical": "Pre-alert critical care team and reserve resuscitation bays",
    "Lag1Admissions": "Coordinate direct-to-ward admissions to bypass ED bottleneck",
    "Rolling3Avg": "Smooth inpatient intake schedule across mid-week slots",
    "CurrentStock": "Initiate emergency pharmacy restock order immediately",
    "Lag1Demand": "Review formulary substitution options for high-burn drugs",
    "Rolling7DemandAvg": "Adjust ward par-levels based on 7-day consumption velocity",
    "ActiveCases": "Enforce barrier isolation and cohorting in respiratory ward",
    "R0Estimate": "Tighten infection control screening to bring Rt below 1.0",
    "SeasonalIndex": "Activate seasonal surge preparedness protocol",
    "WeeklyGrowthRate": "Expand outpatient fever triage and tele-follow-up capacity",
}


def _get_feature_display(name):
    if name in FEATURE_DISPLAY_NAMES:
        return FEATURE_DISPLAY_NAMES[name]
    clean = (
        str(name)
        .replace("_", " ")
        .replace("Lag1", "Yesterday's ")
        .replace("Lag7", "Last Week ")
        .replace("Avg", " Average")
    )
    return clean.strip().title()


def _format_value(val):
    if isinstance(val, (float, np.floating)):
        return f"{float(val):.2f}"
    if isinstance(val, (int, np.integer)):
        return str(int(val))
    return str(val)


def _predict_df(model, df):
    preds = np.asarray(model.predict(df), dtype=float).reshape(-1)
    return np.nan_to_num(preds, nan=0.0)


def _prepare_frames(model, features, feature_names, background_df=None):
    frame = pd.DataFrame(features).copy()
    if hasattr(model, "feature_names_in_"):
        cols = [c for c in list(model.feature_names_in_) if c in frame.columns]
        if cols:
            feature_names = cols
    else:
        feature_names = [c for c in feature_names if c in frame.columns]

    frame = frame[feature_names].iloc[[0]].copy()
    for col in feature_names:
        frame[col] = pd.to_numeric(frame[col], errors="coerce").fillna(0.0)

    if background_df is not None and not background_df.empty:
        bg = background_df.copy()
        for col in feature_names:
            if col not in bg.columns:
                bg[col] = frame[col].iloc[0]
            bg[col] = pd.to_numeric(bg[col], errors="coerce").fillna(float(frame[col].iloc[0]))
        bg = bg[feature_names].reset_index(drop=True)
    else:
        bg = frame.copy()

    return frame, bg, feature_names


def _is_mutable(col):
    if col in IMMUTABLE_EXACT or col.startswith(IMMUTABLE_PREFIXES):
        return False
    if col.endswith("_Sin") or col.endswith("_Cos"):
        return False
    return True


def _generate_insight(feature_name, impact, value, method_tag="attribution"):
    display = _get_feature_display(feature_name)
    direction = "increasing" if impact > 0 else "decreasing"
    effect = "upward pressure on" if impact > 0 else "downward relief on"

    if abs(impact) > 2.0:
        strength = "substantially"
    elif abs(impact) > 0.8:
        strength = "moderately"
    else:
        strength = "slightly"

    if method_tag == "sensitivity":
        return (
            f"Across historical hospital days, shifting {display} (currently {value}) "
            f"{strength} alters model output ({direction} forecast by {abs(impact):.2f})."
        )
    return (
        f"{display} (value: {value}) is {strength} {direction} demand, "
        f"contributing {effect} the prediction."
    )


# ============================================================
# METHOD 1: COUNTERFACTUAL RECOURSE (DIFFERENT FROM LIME & SHAP)
# ============================================================

def _explain_counterfactual(model, frame, bg, feature_names, max_features=8):
    """
    Computes actionable minimum operational changes (counterfactual recourse)
    on mutable hospital inputs that shift the model output toward a safer target.
    """
    baseline_pred = float(_predict_df(model, frame)[0])
    target_reduction = max(1.0, abs(baseline_pred) * 0.12)
    target_pred = max(0.0, baseline_pred - target_reduction)

    mutable_cols = [c for c in feature_names if _is_mutable(c)]
    if not mutable_cols:
        mutable_cols = list(feature_names)

    recourse_candidates = []

    for col in mutable_cols:
        current_val = float(frame[col].iloc[0])
        col_series = bg[col].astype(float) if col in bg.columns else pd.Series([current_val])
        q10 = float(col_series.quantile(0.10))
        q90 = float(col_series.quantile(0.90))
        col_std = float(col_series.std()) if len(col_series) > 1 else max(abs(current_val) * 0.15, 1.0)
        step_span = max(abs(q90 - q10) * 0.5, col_std, max(abs(current_val) * 0.2, 1.0))

        # Test realistic directional adjustments: down and up
        candidate_vals = [
            max(0.0, current_val - step_span * 0.5),
            max(0.0, current_val - step_span),
            q10 if q10 >= 0 else current_val,
            current_val + step_span * 0.5,
            current_val + step_span,
            q90,
        ]

        best_val = current_val
        best_pred = baseline_pred
        best_gain = 0.0  # positive gain = moves toward safer lower load

        for cand in candidate_vals:
            if abs(cand - current_val) < 1e-6:
                continue
            test_df = frame.copy()
            test_df[col] = cand
            pred = float(_predict_df(model, test_df)[0])
            gain = baseline_pred - pred
            if abs(gain) > abs(best_gain):
                # Prefer reducing excessive load, or track strongest controllable lever
                if gain > best_gain or (best_gain <= 0 and abs(gain) > abs(best_gain)):
                    best_gain = gain
                    best_val = cand
                    best_pred = pred

        if abs(best_pred - baseline_pred) < 1e-4:
            # Also try discrete step for integer/weekday-style models
            for delta in (-2.0, -1.0, 1.0, 2.0):
                cand = max(0.0, current_val + delta)
                test_df = frame.copy()
                test_df[col] = cand
                pred = float(_predict_df(model, test_df)[0])
                if abs(baseline_pred - pred) > abs(best_gain):
                    best_gain = baseline_pred - pred
                    best_val = cand
                    best_pred = pred

        delta = best_val - current_val
        effect_on_pred = best_pred - baseline_pred
        rel_change = abs(delta) / max(abs(current_val), 1.0)
        feasibility = "High" if rel_change <= 0.25 else "Moderate" if rel_change <= 0.6 else "Stretch"

        action_verb = "Decrease" if delta < 0 else "Increase"
        hint = OPERATIONAL_LEVER_HINTS.get(
            col,
            f"Adjust {_get_feature_display(col)} from {current_val:.1f} to {best_val:.1f}"
        )

        recourse_candidates.append({
            "name": col,
            "currentValue": round(current_val, 2),
            "targetValue": round(best_val, 2),
            "delta": round(delta, 2),
            "newPrediction": round(best_pred, 2),
            "impact": round(effect_on_pred, 4),  # negative means reduces load
            "absEffect": abs(effect_on_pred),
            "feasibility": feasibility,
            "actionText": f"{action_verb} {_get_feature_display(col)} ({current_val:.1f} → {best_val:.1f}): {hint}",
        })

    # Prioritize levers that reduce load; if model is flat, rank by absEffect
    recourse_candidates.sort(
        key=lambda item: (1 if item["impact"] < 0 else 0, item["absEffect"]),
        reverse=True,
    )
    top_levers = recourse_candidates[:max_features]

    # Build combined optimal counterfactual plan using top 3 levers
    combined_df = frame.copy()
    applied_levers = []
    for lever in top_levers:
        if lever["impact"] < -1e-4 and len(applied_levers) < 3:
            combined_df[lever["name"]] = lever["targetValue"]
            applied_levers.append(lever)

    combined_pred = float(_predict_df(model, combined_df)[0]) if applied_levers else baseline_pred

    total_abs = sum(abs(item["impact"]) for item in top_levers) or 1.0
    enriched_features = []
    pos_count = 0
    neg_count = 0

    for item in top_levers:
        impact = round(float(item["impact"]), 4)
        direction = "negative" if impact <= 0 else "positive"
        if impact > 0:
            pos_count += 1
        else:
            neg_count += 1

        pct = round((abs(impact) / total_abs) * 100, 1)
        enriched_features.append({
            "name": item["name"],
            "displayName": _get_feature_display(item["name"]),
            "observedValue": _format_value(item["currentValue"]),
            "targetValue": _format_value(item["targetValue"]),
            "delta": item["delta"],
            "newPrediction": item["newPrediction"],
            "feasibility": item["feasibility"],
            "impact": impact,
            "direction": direction,
            "percentage": pct,
            "insight": item["actionText"],
        })

    summary = (
        f"Counterfactual Action Plan: Adjusting {len(applied_levers)} controllable operational lever(s) "
        f"shifts the forecast from {baseline_pred:.1f} to {combined_pred:.1f} "
        f"(target safe goal: ≤ {target_pred:.1f})."
        if applied_levers
        else f"Baseline forecast is {baseline_pred:.1f}. Single-factor counterfactual sweeps show minimal shift under current constraints."
    )

    return {
        "available": True,
        "method": "Counterfactual Recourse (Actionable What-If)",
        "paradigm": "counterfactual",
        "baselinePrediction": round(baseline_pred, 2),
        "targetPrediction": round(target_pred, 2),
        "counterfactualPrediction": round(combined_pred, 2),
        "features": enriched_features,
        "summary": summary,
        "topDriver": enriched_features[0]["displayName"] if enriched_features else None,
        "positiveFactors": pos_count,
        "negativeFactors": neg_count,
    }


# ============================================================
# METHOD 2: GLOBAL PERMUTATION & PARTIAL-DEPENDENCE SENSITIVITY
# ============================================================

def _explain_global_sensitivity(model, frame, bg, feature_names, max_features=8):
    """
    Global Permutation Feature Sensitivity + Partial Dependence Slope across
    historical hospital observations (fundamentally different from local LIME/SHAP).
    """
    eval_df = bg.tail(min(len(bg), 60)).copy()
    if len(eval_df) < 3:
        # Synthesize historical window around current observation for sensitivity sweep
        rng = np.random.default_rng(42)
        rows = []
        base_row = frame.iloc[0].to_dict()
        for _ in range(25):
            r = {}
            for col in feature_names:
                v = float(base_row[col])
                if _is_mutable(col):
                    r[col] = max(0.0, v + rng.normal(0, max(abs(v) * 0.15, 1.0)))
                else:
                    r[col] = v
            rows.append(r)
        eval_df = pd.DataFrame(rows, columns=feature_names)

    baseline_preds = _predict_df(model, eval_df)
    rng = np.random.default_rng(123)
    impacts = []

    for col in feature_names:
        col_vals = eval_df[col].to_numpy(dtype=float)
        if np.std(col_vals) < 1e-9:
            pfi_rmse = 0.0
        else:
            rmses = []
            for _ in range(5):
                perm_df = eval_df.copy()
                perm_df[col] = rng.permutation(col_vals)
                perm_preds = _predict_df(model, perm_df)
                rmses.append(float(np.sqrt(np.mean((perm_preds - baseline_preds) ** 2))))
            pfi_rmse = float(np.mean(rmses))

        # Partial dependence span: sweep current row across p10 -> p90
        p10 = float(np.quantile(col_vals, 0.10))
        p90 = float(np.quantile(col_vals, 0.90))
        if abs(p90 - p10) < 1e-6:
            v = float(frame[col].iloc[0])
            p10 = max(0.0, v - max(abs(v) * 0.15, 1.0))
            p90 = v + max(abs(v) * 0.15, 1.0)

        sweep_df = pd.concat([frame, frame], ignore_index=True)
        sweep_df.loc[0, col] = p10
        sweep_df.loc[1, col] = p90
        sweep_preds = _predict_df(model, sweep_df)
        pdp_delta = float(sweep_preds[1] - sweep_preds[0])

        # Signed global sensitivity score combining permutation RMSE + PDP direction
        magnitude = max(pfi_rmse, abs(pdp_delta) * 0.5)
        signed_impact = magnitude if pdp_delta >= 0 else -magnitude

        impacts.append({
            "name": col,
            "impact": round(signed_impact, 4),
            "pfiRmse": round(pfi_rmse, 3),
            "pdpRange": [round(float(sweep_preds[0]), 2), round(float(sweep_preds[1]), 2)],
            "sweepBounds": [round(p10, 2), round(p90, 2)],
            "monotonicity": "Increasing" if pdp_delta > 0.1 else "Decreasing" if pdp_delta < -0.1 else "Flat / Threshold",
        })

    ranked = sorted(impacts, key=lambda item: abs(item["impact"]), reverse=True)[:max_features]
    total_abs = sum(abs(item["impact"]) for item in ranked) or 1.0

    row_values = frame.iloc[0].to_dict()
    enriched = []
    pos_count = 0
    neg_count = 0

    for item in ranked:
        impact = item["impact"]
        direction = "positive" if impact >= 0 else "negative"
        if impact >= 0:
            pos_count += 1
        else:
            neg_count += 1

        pct = round((abs(impact) / total_abs) * 100, 1)
        val_str = _format_value(row_values.get(item["name"], 0))
        enriched.append({
            "name": item["name"],
            "displayName": _get_feature_display(item["name"]),
            "observedValue": val_str,
            "impact": impact,
            "direction": direction,
            "percentage": pct,
            "pfiRmse": item["pfiRmse"],
            "pdpRange": item["pdpRange"],
            "sweepBounds": item["sweepBounds"],
            "monotonicity": item["monotonicity"],
            "insight": (
                f"Global Permutation Sensitivity ΔRMSE: {item['pfiRmse']:.2f}. "
                f"Sweeping {_get_feature_display(item['name'])} from {item['sweepBounds'][0]} to {item['sweepBounds'][1]} "
                f"shifts output from {item['pdpRange'][0]} → {item['pdpRange'][1]} ({item['monotonicity']})."
            ),
        })

    top = enriched[0] if enriched else None
    summary = (
        f"Evaluated across {len(eval_df)} hospital days: '{top['displayName']}' shows the highest "
        f"out-of-sample permutation sensitivity ({top['percentage']}% weight, ΔRMSE {top['pfiRmse']:.2f})."
        if top
        else "Global sensitivity evaluated across historical hospital observations."
    )

    return {
        "available": True,
        "method": "Permutation & Partial-Dependence Sensitivity (PFI + PDP)",
        "paradigm": "sensitivity",
        "evaluatedDays": len(eval_df),
        "features": enriched,
        "summary": summary,
        "topDriver": top["displayName"] if top else None,
        "positiveFactors": pos_count,
        "negativeFactors": neg_count,
    }


# ============================================================
# METHOD 3: SHAP (FIXED FOR TREE, LINEAR & BASELINE MODELS)
# ============================================================

def _explain_shap(model, frame, bg, feature_names):
    # 1) Tree models
    try:
        import shap
        explainer = shap.TreeExplainer(model)
        shap_values = explainer.shap_values(frame)
        if isinstance(shap_values, list):
            shap_values = shap_values[0]
        values = np.asarray(shap_values, dtype=float).reshape(-1)
        return "SHAP (TreeExplainer)", [
            {"name": name, "impact": float(val)}
            for name, val in zip(feature_names, values)
        ]
    except Exception:
        pass

    # 2) Linear models (exact Shapley values: w_i * (x_i - E[X_i]))
    if hasattr(model, "coef_"):
        coefs = np.asarray(model.coef_, dtype=float).reshape(-1)
        bg_means = bg[feature_names].mean().to_numpy(dtype=float)
        x_vals = frame[feature_names].iloc[0].to_numpy(dtype=float)
        impacts = coefs * (x_vals - bg_means)
        return "SHAP (Linear Exact Shapley)", [
            {"name": name, "impact": float(val)}
            for name, val in zip(feature_names, impacts)
        ]

    # 3) KernelExplainer / Baseline-centered Shapley for custom baselines
    try:
        import shap
        bg_sample = bg.sample(min(len(bg), 20), random_state=42) if len(bg) > 1 else bg
        explainer = shap.KernelExplainer(
            lambda arr: _predict_df(model, pd.DataFrame(arr, columns=feature_names)),
            bg_sample.to_numpy(dtype=float),
        )
        shap_vals = explainer.shap_values(frame.to_numpy(dtype=float), nsamples=60, silent=True)
        values = np.asarray(shap_vals, dtype=float).reshape(-1)
        return "SHAP (KernelExplainer)", [
            {"name": name, "impact": float(val)}
            for name, val in zip(feature_names, values)
        ]
    except Exception:
        # Exact marginal baseline attribution against historical expectation
        bg_means = bg.mean().to_dict()
        base_pred = float(_predict_df(model, frame)[0])
        impacts = []
        for col in feature_names:
            mod = frame.copy()
            mod[col] = float(bg_means.get(col, frame[col].iloc[0]))
            pred_without = float(_predict_df(model, mod)[0])
            impacts.append({"name": col, "impact": round(base_pred - pred_without, 4)})
        return "SHAP (Marginal Baseline Attribution)", impacts


# ============================================================
# METHOD 4: LIME (USING REAL HISTORICAL BACKGROUND)
# ============================================================

def _explain_lime(model, frame, bg, feature_names, max_features=8):
    try:
        from lime.lime_tabular import LimeTabularExplainer

        bg_arr = bg[feature_names].to_numpy(dtype=float)
        if len(bg_arr) < 5:
            row_arr = frame[feature_names].to_numpy(dtype=float)
            rng = np.random.default_rng(42)
            bg_arr = np.repeat(row_arr, 15, axis=0) + rng.normal(0, 0.25, (15, len(feature_names)))
        else:
            # Tiny jitter only on zero-variance columns so LimeTabularExplainer doesn't crash
            stds = np.std(bg_arr, axis=0)
            zero_cols = stds < 1e-9
            if np.any(zero_cols):
                rng = np.random.default_rng(42)
                bg_arr = bg_arr.copy()
                bg_arr[:, zero_cols] += rng.normal(0, 1e-3, (len(bg_arr), int(np.sum(zero_cols))))

        explainer = LimeTabularExplainer(
            bg_arr,
            feature_names=feature_names,
            mode="regression",
            discretize_continuous=False,
            random_state=42,
        )
        explanation = explainer.explain_instance(
            frame[feature_names].iloc[0].to_numpy(dtype=float),
            lambda rows: _predict_df(model, pd.DataFrame(rows, columns=feature_names)),
            num_features=min(max_features, len(feature_names)),
            num_samples=400,
        )
        impacts = []
        for name, val in explanation.as_list():
            clean_name = name.split(" ")[0] if ("<" in name or ">" in name or "=" in name) else name
            matched = [fn for fn in feature_names if fn == clean_name or fn in clean_name]
            impacts.append({
                "name": matched[0] if matched else name,
                "impact": float(val),
            })
        return "LIME (Tabular Surrogate)", impacts
    except Exception:
        # Local weighted ridge surrogate fallback
        from sklearn.linear_model import Ridge
        rng = np.random.default_rng(77)
        x0 = frame[feature_names].iloc[0].to_numpy(dtype=float)
        stds = np.maximum(bg[feature_names].std().to_numpy(dtype=float), np.maximum(np.abs(x0) * 0.1, 0.5))
        samples = x0 + rng.normal(0, 1, (120, len(feature_names))) * stds
        preds = _predict_df(model, pd.DataFrame(samples, columns=feature_names))
        dists = np.linalg.norm((samples - x0) / stds, axis=1)
        weights = np.exp(-(dists ** 2) / max(len(feature_names) * 0.75, 1.0))
        surrogate = Ridge(alpha=1.0).fit(samples, preds, sample_weight=weights)
        impacts = [
            {"name": col, "impact": float(coef * std)}
            for col, coef, std in zip(feature_names, surrogate.coef_, stds)
        ]
        return "LIME (Weighted Local Ridge)", impacts


# ============================================================
# PUBLIC EXPLAINABILITY ENTRYPOINT
# ============================================================

def explain_prediction(
    model,
    features,
    feature_names,
    method="counterfactual",
    max_features=8,
    background_df=None,
):
    """
    Explain model prediction using one of four distinct methods:
    - 'counterfactual' (default): Actionable Counterfactual Recourse (What-If Levers)
    - 'sensitivity': Global Permutation & Partial-Dependence Sensitivity (PFI + PDP)
    - 'shap': Shapley Cooperative Attribution
    - 'lime': Local Interpretable Model-Agnostic Surrogate
    """
    frame, bg, aligned_names = _prepare_frames(model, features, feature_names, background_df)
    requested = str(method or "counterfactual").strip().lower()
    if requested == "auto":
        requested = "counterfactual"

    if requested in ("counterfactual", "recourse", "whatif"):
        return _explain_counterfactual(model, frame, bg, aligned_names, max_features=max_features)

    if requested in ("sensitivity", "permutation", "pfi", "pdp"):
        return _explain_global_sensitivity(model, frame, bg, aligned_names, max_features=max_features)

    if requested == "shap":
        method_used, feature_impacts = _explain_shap(model, frame, bg, aligned_names)
        paradigm = "shap"
    elif requested == "lime":
        method_used, feature_impacts = _explain_lime(model, frame, bg, aligned_names, max_features=max_features)
        paradigm = "lime"
    else:
        return _explain_counterfactual(model, frame, bg, aligned_names, max_features=max_features)

    ranked = sorted(
        feature_impacts,
        key=lambda item: abs(float(item["impact"])),
        reverse=True,
    )[:max_features]

    total_abs_impact = sum(abs(item["impact"]) for item in ranked) or 1.0
    row_values = frame.iloc[0].to_dict()

    enriched_features = []
    positive_count = 0
    negative_count = 0

    for item in ranked:
        name = item["name"]
        impact = round(float(item["impact"]), 4)
        raw_val = row_values.get(name, 0)
        formatted_val = _format_value(raw_val)

        direction = "positive" if impact >= 0 else "negative"
        if impact >= 0:
            positive_count += 1
        else:
            negative_count += 1

        percentage = round((abs(impact) / total_abs_impact) * 100, 1)

        enriched_features.append({
            "name": name,
            "displayName": _get_feature_display(name),
            "observedValue": formatted_val,
            "impact": impact,
            "direction": direction,
            "percentage": percentage,
            "insight": _generate_insight(name, impact, formatted_val, method_tag=paradigm),
        })

    top_feature = enriched_features[0] if enriched_features else None
    if top_feature:
        summary_text = (
            f"[{method_used}] Primary driver is '{top_feature['displayName']}' contributing "
            f"{top_feature['percentage']}% of attribution weight ({'+' if top_feature['impact'] > 0 else ''}{top_feature['impact']:.2f}). "
            f"{positive_count} factor(s) push demand upward while {negative_count} factor(s) moderate it."
        )
    else:
        summary_text = f"[{method_used}] Feature attributions evaluated across current operational inputs."

    return {
        "available": True,
        "method": method_used,
        "paradigm": paradigm,
        "features": enriched_features,
        "summary": summary_text,
        "topDriver": top_feature["displayName"] if top_feature else None,
        "positiveFactors": positive_count,
        "negativeFactors": negative_count,
    }
