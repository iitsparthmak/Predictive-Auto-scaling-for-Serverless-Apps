"""
main.py — FastAPI Backend Server
Serves all data to the React dashboard via REST + SSE (real-time stream).
"""

import os
import asyncio
import logging
from typing import Optional
from contextlib import asynccontextmanager
from dotenv import load_dotenv
import numpy as np

# Load config.env from project root
load_dotenv(os.path.join(os.path.dirname(__file__), "..", "config.env"))

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
import json

from dataset_loader import get_dataset
from forecaster import TrafficForecaster
from scaler import AutoScaler, BUFFER_MODES
from gemini_analyst import analyze_anomaly

logging.basicConfig(level=logging.INFO, format="%(levelname)s | %(message)s")
logger = logging.getLogger(__name__)

# ── Global State ─────────────────────────────────────────────────────────────
forecaster = TrafficForecaster()
scaler = AutoScaler(
    requests_per_instance=int(os.getenv("REQUESTS_PER_INSTANCE", 100)),
    cost_per_instance_hr=float(os.getenv("COST_PER_INSTANCE_HR", 0.018)),
    mode=os.getenv("SCALING_MODE", "balanced"),
)
app_state = {
    "ready": False,
    "dataset_label": "",
    "latest_analysis": None,
    "tick_data": [],
    "forecast_data": [],
    "history_data": [],
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: load dataset + train model
    dataset_name = os.getenv("DATASET", "wikipedia")
    logger.info(f"🚀 Starting with dataset: {dataset_name}")
    df, label = get_dataset(dataset_name)
    app_state["dataset_label"] = label
    app_state["history_data"] = df.tail(60).assign(
        ds=lambda x: x["ds"].astype(str)
    ).to_dict(orient="records")
    forecaster.train(df, label)
    forecast = forecaster.predict(periods=24, freq="h")
    app_state["forecast_data"] = forecast.assign(
        ds=lambda x: x["ds"].astype(str)
    ).to_dict(orient="records")
    app_state["ready"] = True
    logger.info("✅ System ready")
    yield
    logger.info("Server shutting down")


app = FastAPI(title="AutoScale Predictor API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Routes ────────────────────────────────────────────────────────────────────

@app.get("/api/status")
def status():
    return {
        "ready": app_state["ready"],
        "dataset": app_state["dataset_label"],
        "mode": scaler.mode,
        "instances": scaler.state.current_instances,
        "gemini_configured": (
            os.getenv("GEMINI_API_KEY", "") not in ["", "YOUR_GEMINI_API_KEY_HERE"]
        ),
    }


@app.get("/api/history")
def history():
    """Historical traffic data for chart."""
    return {"data": app_state["history_data"], "label": app_state["dataset_label"]}


@app.get("/api/forecast")
def forecast():
    """Prophet forecast for next 24 periods."""
    return {"data": app_state["forecast_data"]}


@app.get("/api/tick")
def tick():
    """
    Simulate one tick: generate traffic reading, run scaler, return state.
    Called every second by dashboard.
    """
    if not app_state["ready"]:
        return {"ready": False}

    # Simulate real traffic using last forecast + noise
    fc = app_state["forecast_data"]
    tick_idx = scaler.state.tick % max(len(fc), 1)
    base = fc[tick_idx]["yhat"] if fc else 300
    noise = int(np.random.normal(0, base * 0.08))
    spike = int(np.random.choice([0, 1], p=[0.93, 0.07]) * np.random.uniform(base * 0.5, base * 1.5))
    traffic = max(10, base + noise + spike)

    predicted = fc[min(tick_idx + 1, len(fc) - 1)]["yhat"] if fc else traffic

    # Scaling decision
    decision = scaler.decide(predicted)
    savings = scaler.get_cost_savings(traffic)

    # Build tick point for live chart
    point = {
        "tick": scaler.state.tick - 1,
        "traffic": traffic,
        "predicted": predicted,
        "instances": decision["instances"],
        "cost_hr": decision["cost_per_hr"],
        "total_cost": decision["total_cost"],
        "direction": decision["direction"],
    }
    app_state["tick_data"] = app_state["tick_data"][-59:] + [point]

    # Trigger LLM analysis on scale events or every 20 ticks
    if decision["direction"] != "stable" or scaler.state.tick % 20 == 0:
        try:
            analysis = analyze_anomaly(
                current_traffic=traffic,
                predicted_traffic=predicted,
                current_instances=decision["instances"],
                scale_direction=decision["direction"],
                total_cost=decision["total_cost"],
                dataset_label=app_state["dataset_label"],
                api_key=os.getenv("GEMINI_API_KEY"),
            )
            app_state["latest_analysis"] = analysis
        except Exception:
            pass

    return {
        "ready": True,
        "point": point,
        "savings": savings,
        "events": scaler.get_events(8),
        "analysis": app_state["latest_analysis"],
        "dataset": app_state["dataset_label"],
    }


@app.get("/api/live-stream")
async def live_stream():
    """SSE endpoint for real-time data push (alternative to polling)."""
    async def generator():
        while True:
            if app_state["ready"]:
                yield f"data: {json.dumps({'tick': scaler.state.tick})}\n\n"
            await asyncio.sleep(1)
    return StreamingResponse(generator(), media_type="text/event-stream")


@app.post("/api/mode/{mode}")
def change_mode(mode: str):
    """Switch scaling mode: economy | balanced | performance"""
    if mode in BUFFER_MODES:
        scaler.change_mode(mode)
        return {"success": True, "mode": mode}
    return {"success": False, "error": f"Unknown mode: {mode}"}


@app.post("/api/dataset/{name}")
def switch_dataset(name: str):
    """Switch dataset at runtime."""
    from dataset_loader import get_dataset
    df, label = get_dataset(name)
    app_state["dataset_label"] = label
    app_state["history_data"] = df.tail(60).assign(
        ds=lambda x: x["ds"].astype(str)
    ).to_dict(orient="records")
    forecaster.train(df, label)
    forecast = forecaster.predict(periods=24, freq="h")
    app_state["forecast_data"] = forecast.assign(
        ds=lambda x: x["ds"].astype(str)
    ).to_dict(orient="records")
    app_state["tick_data"] = []
    return {"success": True, "dataset": label}


@app.get("/api/components")
def components():
    """Prophet decomposition components."""
    try:
        return {"data": forecaster.get_components()}
    except Exception:
        return {"data": []}


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("BACKEND_PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
