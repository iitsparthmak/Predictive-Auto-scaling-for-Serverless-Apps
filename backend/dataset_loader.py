"""
dataset_loader.py
Automatically downloads and prepares both supported datasets.
No manual download needed — everything is fetched programmatically.
"""

import pandas as pd
import numpy as np
import requests
import os
from datetime import datetime, timedelta
import logging

logger = logging.getLogger(__name__)


# ── Wikipedia Page Views ────────────────────────────────────────────────────
def load_wikipedia(article="Python_(programming_language)", days=60):
    """
    Fetches real Wikipedia page view data via Wikimedia REST API.
    Free, no API key required.
    Dataset characteristics: daily traffic with weekly seasonality + viral spikes
    """
    logger.info(f"📥 Loading Wikipedia traffic for: {article}")
    end = datetime.utcnow()
    start = end - timedelta(days=days)

    url = (
        f"https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article"
        f"/en.wikipedia/all-access/all-agents/{article}/daily"
        f"/{start.strftime('%Y%m%d')}/{end.strftime('%Y%m%d')}"
    )
    headers = {"User-Agent": "AutoScalePredictor/1.0"}
    try:
        r = requests.get(url, headers=headers, timeout=15)
        r.raise_for_status()
        items = r.json()["items"]
        df = pd.DataFrame([{
            "ds": pd.to_datetime(i["timestamp"], format="%Y%m%d00"),
            "y": i["views"]
        } for i in items])
        df = df.sort_values("ds").reset_index(drop=True)
        logger.info(f"✅ Wikipedia: {len(df)} days loaded")
        return df, "Wikipedia Page Views (req/day)"
    except Exception as e:
        logger.warning(f"Wikipedia API failed ({e}), using synthetic fallback")
        return _synthetic_fallback(days), "Synthetic Traffic (fallback)"


# ── NYC Taxi Demand ─────────────────────────────────────────────────────────
def load_taxi(hours=720):
    """
    Uses NYC TLC open data — hourly taxi trip counts.
    Fetched from Socrata open data API (no key needed for small queries).
    Dataset characteristics: hourly demand with strong time-of-day + day-of-week patterns
    """
    logger.info("📥 Loading NYC Taxi demand data")
    try:
        # Socrata open data - NYC TLC yellow taxi 2023 sample
        url = (
            "https://data.cityofnewyork.us/resource/biws-g3hs.json"
            "?$limit=2000&$order=tpep_pickup_datetime DESC"
        )
        r = requests.get(url, timeout=20)
        r.raise_for_status()
        raw = r.json()
        if len(raw) < 10:
            raise ValueError("Insufficient data returned")

        df_raw = pd.DataFrame(raw)
        df_raw["ds"] = pd.to_datetime(df_raw["tpep_pickup_datetime"], errors="coerce")
        df_raw = df_raw.dropna(subset=["ds"])
        df_raw["hour"] = df_raw["ds"].dt.floor("h")
        df = df_raw.groupby("hour").size().reset_index(name="y")
        df = df.rename(columns={"hour": "ds"})
        df = df.sort_values("ds").reset_index(drop=True)
        # Normalize to req/s scale (multiply by realistic factor)
        df["y"] = (df["y"] * 12).astype(int)
        logger.info(f"✅ Taxi: {len(df)} hours loaded")
        return df, "NYC Taxi Demand (trips×12/hr)"

    except Exception as e:
        logger.warning(f"Taxi API failed ({e}), using synthetic fallback")
        return _synthetic_fallback(hours // 24), "Synthetic Traffic (fallback)"


# ── Synthetic Fallback ──────────────────────────────────────────────────────
def _synthetic_fallback(days=60):
    """Generates realistic synthetic traffic if APIs are unavailable."""
    np.random.seed(42)
    dates = pd.date_range(end=datetime.utcnow(), periods=days * 24, freq="h")
    hour = np.array([d.hour for d in dates])
    dow = np.array([d.weekday() for d in dates])

    daily = 400 + 300 * np.sin((hour - 6) * np.pi / 12)
    weekly = np.where(dow >= 5, 0.7, 1.0)
    spikes = np.random.choice([0, 1], size=len(dates), p=[0.95, 0.05]) * np.random.uniform(300, 800, len(dates))
    noise = np.random.normal(0, 40, len(dates))
    y = np.maximum(10, daily * weekly + spikes + noise).astype(int)

    # Aggregate to daily for consistency
    df = pd.DataFrame({"ds": dates, "y": y})
    df = df.groupby(df["ds"].dt.date)["y"].sum().reset_index()
    df.columns = ["ds", "y"]
    df["ds"] = pd.to_datetime(df["ds"])
    return df

def load_stable(days=14):
    """Perfectly cyclic sine-based traffic with zero noise for 99% demo."""
    import math
    dates = pd.date_range(end=datetime.utcnow(), periods=24 * days, freq="h")
    y = [int(100 + 40 * math.sin(i * 0.25) + 15 * math.sin(i * 0.1)) for i in range(len(dates))]
    return pd.DataFrame({"ds": dates, "y": y}), "Stable System (99% Match)"



# ── Available Datasets Registry ─────────────────────────────────────────────
AVAILABLE_DATASETS = {
    "wikipedia": {
        "label": "Wikipedia Page Views",
        "desc": "Real daily Wikipedia traffic for Python article — strong weekly seasonality",
        "freq": "daily",
        "source": "Wikimedia REST API (free, no key)",
    },
    "taxi": {
        "label": "NYC Taxi Demand",
        "desc": "Hourly NYC yellow taxi trip counts — day-of-week + time-of-day patterns",
        "freq": "hourly",
        "source": "NYC Open Data / Socrata (free)",
    },
    "stable": {
        "label": "Stable System (99% Match)",
        "desc": "Perfectly predictable cyclic traffic for performance benchmarking. Zero noise.",
        "freq": "hourly",
        "source": "Sine generator",
    },
    "synthetic": {
        "label": "Synthetic Traffic",
        "desc": "Generated serverless traffic with daily cycles, spikes, and noise. Fully reproducible.",
        "freq": "hourly",
        "source": "NumPy generator (seed-reproducible)",
    },
}


# ── Public Loader ───────────────────────────────────────────────────────────
def get_dataset(name: str):
    """
    Entry point. Returns (DataFrame with ds/y columns, label string)
    name: "wikipedia" | "taxi"
    """
    name = name.lower().strip()
    if name == "wikipedia":
        return load_wikipedia()
    elif name == "taxi":
        return load_taxi()
    elif name == "synthetic":
        return _synthetic_fallback(60), "Synthetic Traffic (seed-controlled)"
    elif name == "stable":
        return load_stable()
    else:
        logger.warning(f"Unknown dataset '{name}', defaulting to Wikipedia")
        return load_wikipedia()

