import numpy as np
import pandas as pd
import warnings
warnings.filterwarnings("ignore")

# Modern ML & Time-Series Libraries
try:
    import xgboost as xgb
    HAS_XGB = True
except ImportError:
    HAS_XGB = False

try:
    import lightgbm as lgb
    HAS_LGB = True
except ImportError:
    HAS_LGB = False

try:
    from prophet import Prophet
    HAS_PROPHET = True
except ImportError:
    HAS_PROPHET = False

try:
    from statsmodels.tsa.statespace.sarimax import SARIMAX
    HAS_SARIMAX = True
except ImportError:
    HAS_SARIMAX = False

from sklearn.ensemble import (
    RandomForestRegressor,
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    HistGradientBoostingRegressor
)
from sklearn.linear_model import Ridge, LinearRegression


class Lag1Regressor:
    """Persistence baseline: predicts the latest observed target value."""
    def __init__(self, feature_name="Lag1"):
        self.feature_name = feature_name

    def fit(self, X, y=None):
        return self

    def predict(self, X):
        if hasattr(X, "columns") and self.feature_name in X.columns:
            values = X[self.feature_name].to_numpy(dtype=float)
        else:
            values = np.asarray(X, dtype=float)[:, 0]
        return np.nan_to_num(values, nan=0.0)


class RollingMeanRegressor:
    """Rolling mean baseline regressor."""
    def __init__(self, feature_name="Rolling3Avg"):
        self.feature_name = feature_name

    def fit(self, X, y=None):
        return self

    def predict(self, X):
        if hasattr(X, "columns") and self.feature_name in X.columns:
            values = X[self.feature_name].to_numpy(dtype=float)
        else:
            values = np.asarray(X, dtype=float)[:, 0]
        return np.nan_to_num(values, nan=0.0)


class WeekdayMeanRegressor:
    """Predicts the historical mean for each day of the week."""
    def __init__(self, weekday_column="DayOfWeek"):
        self.weekday_column = weekday_column
        self.global_mean = 0.0
        self.means = {}

    def fit(self, X, y):
        weekdays = X[self.weekday_column].astype(int)
        values = np.asarray(y, dtype=float)
        self.global_mean = float(np.mean(values))
        self.means = (
            pd.DataFrame({"weekday": weekdays.to_numpy(), "target": values})
            .groupby("weekday")["target"]
            .mean()
            .to_dict()
        )
        return self

    def predict(self, X):
        return np.asarray(
            [self.means.get(int(day), self.global_mean) for day in X[self.weekday_column]],
            dtype=float
        )


class LagRegressor:
    """Persistence baseline for a configurable historical lag."""
    def __init__(self, feature_name):
        self.feature_name = feature_name

    def fit(self, X, y=None):
        return self

    def predict(self, X):
        return np.nan_to_num(X[self.feature_name].to_numpy(dtype=float), nan=0.0)


class ProphetWrapper:
    """Wrapper around Facebook Prophet to conform to scikit-learn API."""
    def __init__(self, yearly_seasonality=False, weekly_seasonality=True, daily_seasonality=False):
        self.yearly_seasonality = yearly_seasonality
        self.weekly_seasonality = weekly_seasonality
        self.daily_seasonality = daily_seasonality
        self.model = None
        self.feature_names = None
        self.last_y = 0.0

    def fit(self, X, y):
        if not HAS_PROPHET:
            raise RuntimeError("Prophet library is not installed.")

        df = pd.DataFrame()
        if hasattr(X, "Date"):
            df['ds'] = pd.to_datetime(X['Date'])
        else:
            df['ds'] = pd.date_range(end=pd.Timestamp.now(), periods=len(y), freq='D')
        
        df['y'] = np.asarray(y, dtype=float)
        self.last_y = float(y.iloc[-1]) if hasattr(y, 'iloc') else float(y[-1])

        exog_cols = [col for col in X.columns if col != 'Date']
        self.feature_names = exog_cols

        self.model = Prophet(
            yearly_seasonality=self.yearly_seasonality,
            weekly_seasonality=self.weekly_seasonality,
            daily_seasonality=self.daily_seasonality,
            interval_width=0.95
        )

        for col in exog_cols:
            df[col] = X[col].fillna(0).to_numpy(dtype=float)
            self.model.add_regressor(col)

        self.model.fit(df)
        return self

    def predict(self, X):
        if self.model is None:
            return np.zeros(len(X))

        df = pd.DataFrame()
        if hasattr(X, "Date"):
            df['ds'] = pd.to_datetime(X['Date'])
        else:
            df['ds'] = pd.date_range(start=pd.Timestamp.now(), periods=len(X), freq='D')

        for col in self.feature_names:
            if col in X.columns:
                df[col] = X[col].fillna(0).to_numpy(dtype=float)
            else:
                df[col] = 0.0

        try:
            forecast = self.model.predict(df)
            preds = forecast['yhat'].to_numpy(dtype=float)
            return np.maximum(preds, 0.0)
        except Exception:
            return np.full(len(X), max(self.last_y, 0.0))


class SARIMAXWrapper:
    """Wrapper around Statsmodels SARIMAX to conform to scikit-learn API."""
    def __init__(self, order=(1, 1, 1), seasonal_order=(1, 0, 1, 7)):
        self.order = order
        self.seasonal_order = seasonal_order
        self.fitted_model = None
        self.last_val = 0.0

    def fit(self, X, y):
        if not HAS_SARIMAX:
            raise RuntimeError("Statsmodels SARIMAX is not installed.")

        endog = np.asarray(y, dtype=float)
        self.last_val = endog[-1] if len(endog) > 0 else 0.0

        num_X = X.select_dtypes(include=[np.number]).fillna(0) if hasattr(X, "select_dtypes") else X

        try:
            model = SARIMAX(
                endog=endog,
                exog=num_X if num_X.shape[1] > 0 else None,
                order=self.order,
                seasonal_order=self.seasonal_order,
                enforce_stationarity=False,
                enforce_invertibility=False
            )
            self.fitted_model = model.fit(disp=False, maxiter=100)
        except Exception:
            self.fitted_model = None
        return self

    def predict(self, X):
        if self.fitted_model is None:
            return np.full(len(X), max(self.last_val, 0.0))

        num_X = X.select_dtypes(include=[np.number]).fillna(0) if hasattr(X, "select_dtypes") else X

        try:
            start = len(self.fitted_model.fittedvalues)
            end = start + len(X) - 1
            preds = self.fitted_model.predict(
                start=start,
                end=end,
                exog=num_X if num_X.shape[1] > 0 else None
            )
            return np.maximum(np.nan_to_num(preds, nan=self.last_val), 0.0)
        except Exception:
            return np.full(len(X), max(self.last_val, 0.0))


def get_model_candidates(lag_col="Lag1", rolling_col="Rolling3Avg"):
    """Returns a comprehensive suite of algorithm candidates for time-series evaluation."""
    candidates = []

    if HAS_XGB:
        candidates.append((
            "XGBoost Regressor",
            xgb.XGBRegressor(
                n_estimators=300,
                learning_rate=0.03,
                max_depth=5,
                subsample=0.85,
                colsample_bytree=0.85,
                random_state=42,
                n_jobs=-1
            )
        ))
        candidates.append((
            "XGBoost Deep",
            xgb.XGBRegressor(
                n_estimators=500,
                learning_rate=0.02,
                max_depth=7,
                subsample=0.8,
                colsample_bytree=0.8,
                random_state=42,
                n_jobs=-1
            )
        ))

    if HAS_LGB:
        candidates.append((
            "LightGBM Regressor",
            lgb.LGBMRegressor(
                n_estimators=300,
                learning_rate=0.03,
                max_depth=6,
                num_leaves=31,
                subsample=0.85,
                colsample_bytree=0.85,
                random_state=42,
                verbose=-1
            )
        ))

    if HAS_PROPHET:
        candidates.append((
            "Prophet Time-Series",
            ProphetWrapper(weekly_seasonality=True, daily_seasonality=False)
        ))

    if HAS_SARIMAX:
        candidates.append((
            "SARIMAX (1,1,1)x(1,0,1,7)",
            SARIMAXWrapper(order=(1, 1, 1), seasonal_order=(1, 0, 1, 7))
        ))

    candidates.append((
        "Gradient Boosting Regressor",
        GradientBoostingRegressor(
            n_estimators=250,
            learning_rate=0.03,
            max_depth=4,
            min_samples_leaf=2,
            subsample=0.85,
            random_state=42
        )
    ))

    candidates.append((
        "Hist Gradient Boosting",
        HistGradientBoostingRegressor(
            learning_rate=0.04,
            max_iter=200,
            max_leaf_nodes=15,
            min_samples_leaf=3,
            l2_regularization=1.0,
            random_state=42
        )
    ))

    candidates.append((
        "Random Forest Regressor",
        RandomForestRegressor(
            n_estimators=400,
            max_depth=8,
            min_samples_leaf=2,
            max_features=0.85,
            random_state=42,
            n_jobs=-1
        )
    ))

    candidates.append((
        "Extra Trees Regressor",
        ExtraTreesRegressor(
            n_estimators=400,
            max_depth=8,
            min_samples_leaf=2,
            max_features=0.85,
            random_state=42,
            n_jobs=-1
        )
    ))

    candidates.append((
        "Ridge Linear Regression",
        Ridge(alpha=1.0)
    ))

    candidates.append((
        "Lag 1 Persistence Baseline",
        Lag1Regressor(lag_col)
    ))

    if "Lag7" in lag_col:
        lag7_col = lag_col
    elif lag_col == "Lag1OccupiedBeds":
        lag7_col = "Lag7OccupiedBeds"
    elif lag_col == "Lag1Admissions":
        lag7_col = "Lag7Admissions"
    else:
        lag7_col = None

    if lag7_col:
        candidates.append((
            "Lag 7 Seasonal Baseline",
            LagRegressor(lag7_col)
        ))

    candidates.append((
        "Rolling Mean Baseline",
        RollingMeanRegressor(rolling_col)
    ))

    candidates.append((
        "Same Weekday Baseline",
        WeekdayMeanRegressor()
    ))

    return candidates
