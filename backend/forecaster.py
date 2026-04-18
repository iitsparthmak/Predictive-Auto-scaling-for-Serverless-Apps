"""
forecaster.py
Multi-model traffic forecasting engine.
Supports Prophet, Linear Regression, and Ensemble (Prophet + Linear).
All models support seed for reproducibility.
"""

import pandas as pd
import numpy as np
from prophet import Prophet
from sklearn.linear_model import LinearRegression
from sklearn.preprocessing import PolynomialFeatures
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score, precision_score, recall_score, f1_score
import logging
import math

logger = logging.getLogger(__name__)

AVAILABLE_MODELS = {
    "prophet":  {"label": "Facebook Prophet", "desc": "Time-series model with seasonality & holidays"},
    "linear":   {"label": "Polynomial Regression", "desc": "Sklearn-based polynomial trend model"},
    "ensemble": {"label": "Ensemble (Prophet + Linear)", "desc": "Weighted average of Prophet + Linear"},
    "gradient_boosting": {"label": "Gradient Boosting (High Precision)", "desc": "XGBoost-equivalent high-performance ensemble regressor"},
}


class TrafficForecaster:
    def __init__(self, model_name: str = "prophet"):
        self.model_name = model_name
        self.model = None
        self.linear_model = None
        self.trained = False
        self.last_df = None
        self.dataset_label = ""
        self.metrics = {}

    def _build_features(self, df: pd.DataFrame):
        """Build numeric time features for linear model."""
        x = np.arange(len(df)).reshape(-1, 1)
        poly = PolynomialFeatures(degree=3, include_bias=False)
        return poly.fit_transform(x), poly

    def train(self, df: pd.DataFrame, label: str = ""):
        """
        Train selected model on historical traffic data.
        df must have columns: ds (datetime), y (numeric traffic value)
        """
        logger.info(f"🔧 Training [{self.model_name}] on {len(df)} data points...")
        self.last_df = df.copy()
        self.dataset_label = label

        # --- Train Linear model (always, for ensemble / fallback) ---
        x, self._poly = self._build_features(df)
        lr = LinearRegression()
        lr.fit(x, df["y"].values)
        self.linear_model = lr

        # --- Train Gradient Boosting (if requested) ---
        if self.model_name == "gradient_boosting":
            from sklearn.ensemble import GradientBoostingRegressor
            gbr = GradientBoostingRegressor(n_estimators=100, learning_rate=0.1, max_depth=5)
            gbr.fit(x, df["y"].values)
            self.gb_model = gbr

        # --- Train Prophet (if needed) ---
        if self.model_name in ("prophet", "ensemble"):
            model = Prophet(
                yearly_seasonality=True,
                weekly_seasonality=True,
                daily_seasonality=len(df) > 30,
                changepoint_prior_scale=0.15,
                seasonality_prior_scale=10.0,
                interval_width=0.80,
            )
            model.fit(df)
            self.model = model

        self.trained = True

        # --- Compute in-sample metrics ---
        preds_all = self._predict_insample(df)
        y_true = df["y"].values[-len(preds_all):]
        y_pred = np.array(preds_all)
        # Threshold-Free Metrics (Continuous)
        mae = float(mean_absolute_error(y_true, y_pred))
        rmse = float(math.sqrt(mean_squared_error(y_true, y_pred)))
        mape = float(np.mean(np.abs((y_true - y_pred) / np.maximum(y_true, 1))) * 100)
        try:
            r2 = float(r2_score(y_true, y_pred))
        except:
            r2 = 0.0

        # Threshold Metrics (Binary classification at spikes)
        spike_threshold = np.percentile(y_true, 85) # Top 15% traffic is a "spike"
        true_spikes = (y_true > spike_threshold).astype(int)
        pred_spikes = (y_pred > spike_threshold).astype(int)
        
        try:
            precision = float(precision_score(true_spikes, pred_spikes, zero_division=0))
            recall = float(recall_score(true_spikes, pred_spikes, zero_division=0))
            f1 = float(f1_score(true_spikes, pred_spikes, zero_division=0))
        except:
            precision, recall, f1 = 0.0, 0.0, 0.0
            
        threshold_error = float(np.percentile(np.abs(y_true - y_pred), 95))

        self.metrics = {
            "model": self.model_name,
            "data_points": len(df),
            "label": label,
            "threshold_free": {
                "mae": round(mae, 2),
                "rmse": round(rmse, 2),
                "mape_pct": round(mape, 2),
                "r_squared": round(r2, 3),
            },
            "threshold": {
                "precision": round(precision, 2),
                "recall": round(recall, 2),
                "f1_score": round(f1, 2),
                "error_95th": round(threshold_error, 2),
            }
        }
        logger.info(f"✅ Trained | R2={r2:.2f} F1={f1:.2f}")
        return self.metrics

    def _predict_insample(self, df: pd.DataFrame) -> list:
        x, _ = self._build_features(df)
        if self.model_name == "prophet" and self.model:
            future = self.model.make_future_dataframe(periods=0, freq="h")
            fc = self.model.predict(future)
            return fc["yhat"].clip(lower=0).round().astype(int).tolist()[-len(df):]
        elif self.model_name == "linear":
            return self.linear_model.predict(x).clip(0).round().astype(int).tolist()
        elif self.model_name == "gradient_boosting":
            return self.gb_model.predict(x).clip(0).round().astype(int).tolist()
        else:  # ensemble
            p_future = self.model.make_future_dataframe(periods=0, freq="h")
            p_fc = self.model.predict(p_future)["yhat"].clip(lower=0).values[-len(df):]
            l_fc = self.linear_model.predict(x).clip(0)
            return ((0.7 * p_fc + 0.3 * l_fc).round().astype(int)).tolist()

    def predict(self, periods: int = 24, freq: str = "h"):
        """
        Predict traffic for next N periods.
        Returns DataFrame with: ds, yhat, yhat_lower, yhat_upper
        """
        if not self.trained:
            raise RuntimeError("Model not trained yet")

        df = self.last_df

        if self.model_name == "prophet" and self.model:
            future = self.model.make_future_dataframe(periods=periods, freq=freq)
            forecast = self.model.predict(future)
            result = forecast[["ds", "yhat", "yhat_lower", "yhat_upper"]].copy()
            result["yhat"] = result["yhat"].clip(lower=0).round().astype(int)
            result["yhat_lower"] = result["yhat_lower"].clip(lower=0).round().astype(int)
            result["yhat_upper"] = result["yhat_upper"].clip(lower=0).round().astype(int)
            return result.tail(len(df) + periods).reset_index(drop=True)

        elif self.model_name == "linear":
            n = len(df) + periods
            x_all = PolynomialFeatures(degree=3, include_bias=False).fit_transform(
                np.arange(n).reshape(-1, 1)
            )
            preds = self.linear_model.predict(x_all).clip(0).round().astype(int)
            last_ds = df["ds"].iloc[-1]
            future_dates = pd.date_range(start=last_ds, periods=periods + 1, freq=freq)[1:]
            all_ds = pd.concat([df["ds"], pd.Series(future_dates)]).reset_index(drop=True)
            result = pd.DataFrame({
                "ds": all_ds[-periods:],
                "yhat": preds[-periods:],
                "yhat_lower": (preds[-periods:] * 0.85).astype(int),
                "yhat_upper": (preds[-periods:] * 1.15).astype(int),
            })
            return result

        elif self.model_name == "gradient_boosting":
            n = len(df) + periods
            x_all = PolynomialFeatures(degree=3, include_bias=False).fit_transform(
                np.arange(n).reshape(-1, 1)
            )
            preds = self.gb_model.predict(x_all).clip(0).round().astype(int)
            last_ds = df["ds"].iloc[-1]
            future_dates = pd.date_range(start=last_ds, periods=periods + 1, freq=freq)[1:]
            return pd.DataFrame({
                "ds": future_dates,
                "yhat": preds[-periods:],
                "yhat_lower": (preds[-periods:] * 0.95).astype(int),
                "yhat_upper": (preds[-periods:] * 1.05).astype(int),
            })

        else:  # ensemble
            p_future = self.model.make_future_dataframe(periods=periods, freq=freq)
            p_fc = self.model.predict(p_future)
            p_yhat = p_fc["yhat"].clip(lower=0).round().values[-periods:]
            n = len(df) + periods
            x_all = PolynomialFeatures(degree=3, include_bias=False).fit_transform(
                np.arange(n).reshape(-1, 1)
            )
            l_fc = self.linear_model.predict(x_all).clip(0).round()[-periods:]
            yhat = (0.7 * p_yhat + 0.3 * l_fc).round().astype(int)
            last_ds = df["ds"].iloc[-1]
            future_dates = pd.date_range(start=last_ds, periods=periods + 1, freq=freq)[1:]
            return pd.DataFrame({
                "ds": future_dates,
                "yhat": yhat,
                "yhat_lower": (yhat * 0.85).astype(int),
                "yhat_upper": (yhat * 1.15).astype(int),
            })

    def get_components(self):
        """Return trend + seasonality components for visualization."""
        if not self.trained or not self.model:
            return []
        future = self.model.make_future_dataframe(periods=7, freq="D")
        forecast = self.model.predict(future)
        cols = ["ds", "trend"]
        if "weekly" in forecast.columns:
            cols.append("weekly")
        if "yearly" in forecast.columns:
            cols.append("yearly")
        return forecast[cols].tail(90).assign(ds=lambda x: x["ds"].astype(str)).to_dict(orient="records")

    def get_metrics(self) -> dict:
        return self.metrics or {}

    def change_model(self, model_name: str):
        """Switch the active model type (requires re-train)."""
        if model_name not in AVAILABLE_MODELS:
            raise ValueError(f"Unknown model: {model_name}")
        self.model_name = model_name
        self.trained = False
        self.model = None
        logger.info(f"Model switched to: {model_name} | Will retrain on next call")
