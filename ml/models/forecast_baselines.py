import numpy as np


class Lag1Regressor:
    """Persistence baseline that predicts the latest observed target."""

    def __init__(self, feature_name):
        self.feature_name = feature_name

    def fit(self, X, y=None):
        return self

    def predict(self, X):
        if hasattr(X, "columns"):
            values = X[self.feature_name].to_numpy(dtype=float)
        else:
            values = np.asarray(X, dtype=float)[:, 0]

        return np.nan_to_num(values, nan=0.0)


class FeatureRegressor:
    """Uses a precomputed time-series feature as the forecast."""

    def __init__(self, feature_name):
        self.feature_name = feature_name

    def fit(self, X, y=None):
        return self

    def predict(self, X):
        if hasattr(X, "columns"):
            values = X[self.feature_name].to_numpy(dtype=float)
        else:
            values = np.asarray(X, dtype=float)[:, 0]

        return np.nan_to_num(values, nan=0.0)
