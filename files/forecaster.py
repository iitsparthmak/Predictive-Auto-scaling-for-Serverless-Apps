"""
forecaster.py
Prophet-based traffic forecasting engine.
Trains on historical data and predicts future traffic windows.
"""

import pandas as pd
import numpy as np
from prophet import Prophet
import logging

logger = logging.getLogger(__name__)


class TrafficForecaster:
    def __init__(self):
        self.model = None
        self.trained = False
        self.last_df = None
        self.dataset_label = ""

    def train(self, df: pd.DataFrame, label: str = ""):
        """
        Train Prophet on historical traffic data.
        df must have columns: ds (datetime), y (numeric traffic value)
        """
        logger.info(f"🔧 Training Prophet on {len(df)} data points...")
        self.last_df = df.copy()
        self.dataset_label = label

        model = Prophet(
            yearly_seasonality=True,
            weekly_seasonality=True,
            daily_seasonality=len(df) > 30,
            changepoint_prior_scale=0.15,   # sensitivity to trend changes
            seasonality_prior_scale=10.0,
            interval_width=0.80,
        )
        model.fit(df)
        self.model = model
        self.trained = True
        logger.info("✅ Prophet model trained")

    def predict(self, periods: int = 24, freq: str = "h"):
        """
        Predict traffic for next N periods.
        Returns DataFrame with: ds, yhat, yhat_lower, yhat_upper
        """
        if not self.trained:
            raise RuntimeError("Model not trained yet")

        future = self.model.make_future_dataframe(periods=periods, freq=freq)
        forecast = self.model.predict(future)

        result = forecast[["ds", "yhat", "yhat_lower", "yhat_upper"]].copy()
        result["yhat"] = result["yhat"].clip(lower=0).round().astype(int)
        result["yhat_lower"] = result["yhat_lower"].clip(lower=0).round().astype(int)
        result["yhat_upper"] = result["yhat_upper"].clip(lower=0).round().astype(int)
        return result

    def get_history_with_forecast(self, periods: int = 24):
        """Returns merged history + forecast for dashboard chart."""
        forecast = self.predict(periods=periods)
        hist = self.last_df.copy()
        hist["type"] = "actual"
        hist["value"] = hist["y"]

        future_only = forecast[forecast["ds"] > hist["ds"].max()].copy()
        future_only["type"] = "forecast"
        future_only["value"] = future_only["yhat"]

        return hist[["ds", "value", "type"]], future_only[["ds", "value", "yhat_lower", "yhat_upper", "type"]]

    def get_components(self):
        """Return trend + seasonality components for visualization."""
        if not self.trained:
            return {}
        future = self.model.make_future_dataframe(periods=7, freq="D")
        forecast = self.model.predict(future)
        cols = ["ds", "trend"]
        if "weekly" in forecast.columns:
            cols.append("weekly")
        if "yearly" in forecast.columns:
            cols.append("yearly")
        return forecast[cols].tail(90).to_dict(orient="records")
