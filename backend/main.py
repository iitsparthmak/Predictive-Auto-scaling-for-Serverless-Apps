"""
main.py — FastAPI Backend Server
Serves all data to the React dashboard via REST endpoints.
New endpoints: /api/train, /api/models, /api/gemini/*, /api/metrics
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

from fastapi import FastAPI, Query, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
import json

from dataset_loader import get_dataset, AVAILABLE_DATASETS
from forecaster import TrafficForecaster, AVAILABLE_MODELS
from scaler import AutoScaler, BUFFER_MODES
from gemini_analyst import analyze_anomaly, analyze_project, get_suggestions

logging.basicConfig(level=logging.INFO, format="%(levelname)s | %(message)s")
logger = logging.getLogger(__name__)

# ── Global State ─────────────────────────────────────────────────────────────
forecaster = TrafficForecaster(
    model_name=os.getenv("FORECAST_MODEL", "prophet"),
)
scaler = AutoScaler(
    requests_per_instance=int(os.getenv("REQUESTS_PER_INSTANCE", 100)),
    cost_per_instance_hr=float(os.getenv("COST_PER_INSTANCE_HR", 0.018)),
    mode=os.getenv("SCALING_MODE", "balanced"),
)
app_state = {
    "ready": False,
    "dataset_label": "",
    "latest_analysis": None,
    "project_analysis": None,
    "suggestions": None,
    "tick_data": [],
    "forecast_data": [],
    "history_data": [],
    "gemini_key": os.getenv("GEMINI_API_KEY", ""),
}


def _gemini_ok(key=None) -> bool:
    k = key or app_state["gemini_key"] or os.getenv("GEMINI_API_KEY", "")
    return bool(k) and k != "YOUR_GEMINI_API_KEY_HERE"


@asynccontextmanager
async def lifespan(app: FastAPI):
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
        "model": forecaster.model_name,
        "gemini_configured": _gemini_ok(),
    }


@app.get("/api/history")
def history():
    return {"data": app_state["history_data"], "label": app_state["dataset_label"]}


@app.get("/api/forecast")
def forecast():
    return {"data": app_state["forecast_data"]}


@app.get("/api/tick")
def tick():
    if not app_state["ready"]:
        return {"ready": False}

    fc = app_state["forecast_data"]
    tick_idx = scaler.state.tick % max(len(fc), 1)
    base = fc[tick_idx]["yhat"] if fc else 300
    noise = int(np.random.normal(0, base * 0.08))
    spike = int(np.random.choice([0, 1], p=[0.93, 0.07]) * np.random.uniform(base * 0.5, base * 1.5))
    traffic = max(10, base + noise + spike)
    predicted = fc[min(tick_idx + 1, len(fc) - 1)]["yhat"] if fc else traffic

    decision = scaler.decide(predicted)
    savings = scaler.get_cost_savings(traffic)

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

    if decision["direction"] != "stable" or scaler.state.tick % 20 == 0:
        try:
            analysis = analyze_anomaly(
                current_traffic=traffic,
                predicted_traffic=predicted,
                current_instances=decision["instances"],
                scale_direction=decision["direction"],
                total_cost=decision["total_cost"],
                dataset_label=app_state["dataset_label"],
                api_key=app_state["gemini_key"] or os.getenv("GEMINI_API_KEY"),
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
    """SSE endpoint for real-time data push."""
    async def generator():
        while True:
            if app_state["ready"]:
                yield f"data: {json.dumps({'tick': scaler.state.tick})}\n\n"
            await asyncio.sleep(1)
    return StreamingResponse(generator(), media_type="text/event-stream")


@app.post("/api/mode/{mode}")
def change_mode(mode: str):
    if mode in BUFFER_MODES:
        scaler.change_mode(mode)
        return {"success": True, "mode": mode}
    return {"success": False, "error": f"Unknown mode: {mode}"}


@app.post("/api/dataset/{name}")
def switch_dataset(name: str):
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
    return {"success": True, "dataset": label, "metrics": forecaster.get_metrics()}


@app.get("/api/datasets")
def list_datasets():
    """List all available datasets."""
    return {"datasets": AVAILABLE_DATASETS}


@app.get("/api/components")
def components():
    try:
        return {"data": forecaster.get_components()}
    except Exception:
        return {"data": []}


# ── NEW: Training endpoint ─────────────────────────────────────────────────────

@app.post("/api/train")
def train_model(payload: dict = Body(...)):
    """
    Train / retrain the forecasting model.
    Body: { model: "prophet"|"linear"|"ensemble", dataset: str? }
    Returns training metrics.
    """
    model_name = payload.get("model", forecaster.model_name)
    dataset_name = payload.get("dataset", None)

    if model_name not in AVAILABLE_MODELS:
        return {"success": False, "error": f"Unknown model: {model_name}"}

    app_state["ready"] = False
    try:
        # Optionally switch dataset
        if dataset_name:
            df, label = get_dataset(dataset_name)
            app_state["dataset_label"] = label
            app_state["history_data"] = df.tail(60).assign(
                ds=lambda x: x["ds"].astype(str)
            ).to_dict(orient="records")
        else:
            df = None
            label = app_state["dataset_label"]

        forecaster.change_model(model_name)
        if df is None and forecaster.last_df is not None:
            df = forecaster.last_df
            label = forecaster.dataset_label

        if df is None:
            df, label = get_dataset(os.getenv("DATASET", "wikipedia"))
            app_state["dataset_label"] = label

        metrics = forecaster.train(df, label)
        forecast = forecaster.predict(periods=24, freq="h")
        app_state["forecast_data"] = forecast.assign(
            ds=lambda x: x["ds"].astype(str)
        ).to_dict(orient="records")
        app_state["tick_data"] = []
        app_state["ready"] = True
        return {"success": True, "metrics": metrics}
    except Exception as e:
        app_state["ready"] = True
        logger.error(f"Training failed: {e}")
        return {"success": False, "error": str(e)}


# ── NEW: Models endpoint ───────────────────────────────────────────────────────

@app.get("/api/models")
def list_models():
    """List available forecasting models."""
    import forecaster as f_mod
    return {
        "models": f_mod.AVAILABLE_MODELS,
        "current": forecaster.model_name,
    }


# ── NEW: Metrics endpoint ──────────────────────────────────────────────────────

@app.get("/api/metrics")
def get_metrics():
    """Return model performance metrics + threshold-free statistics."""
    m = forecaster.get_metrics()
    # Add runtime statistics
    if app_state["tick_data"]:
        ticks = app_state["tick_data"]
        traffics = [t["traffic"] for t in ticks]
        instances = [t["instances"] for t in ticks]
        costs = [t["cost_hr"] for t in ticks]
        m["runtime"] = {
            "avg_traffic": round(float(np.mean(traffics)), 1),
            "peak_traffic": max(traffics),
            "avg_instances": round(float(np.mean(instances)), 2),
            "peak_instances": max(instances),
            "avg_cost_hr": round(float(np.mean(costs)), 4),
            "ticks_observed": len(ticks),
        }
    return {"metrics": m, "scaling_mode": scaler.mode}


# ── NEW: Gemini API key management ────────────────────────────────────────────

@app.post("/api/gemini/key")
def set_gemini_key(payload: dict = Body(...)):
    """Set / update Gemini API key at runtime (stored in memory, not saved to disk)."""
    key = payload.get("key", "").strip()
    if not key:
        return {"success": False, "error": "Empty key"}
    app_state["gemini_key"] = key
    return {"success": True, "configured": _gemini_ok(key)}


@app.get("/api/gemini/status")
def gemini_status():
    return {"configured": _gemini_ok(), "key_preview": (
        app_state["gemini_key"][:8] + "..." if _gemini_ok() else "not set"
    )}


# ── NEW: Gemini project auto-analysis ─────────────────────────────────────────

@app.post("/api/gemini/analyze")
def gemini_analyze():
    """Full Gemini analysis of the current project state."""
    result = analyze_project(
        dataset_label=app_state["dataset_label"],
        model_name=forecaster.model_name,
        metrics=forecaster.get_metrics(),
        scaling_mode=scaler.mode,
        api_key=app_state["gemini_key"] or os.getenv("GEMINI_API_KEY"),
    )
    app_state["project_analysis"] = result
    return result


@app.get("/api/gemini/analysis")
def get_project_analysis():
    return {"analysis": app_state["project_analysis"]}


# ── NEW: Gemini Conversational Chatbot ────────────────────────────────────────

@app.post("/api/gemini/chat")
def gemini_chat(payload: dict = Body(...)):
    from gemini_analyst import chat_with_agent
    msg = payload.get("message", "")
    history = payload.get("history", [])
    if not msg:
        return {"success": False, "error": "Empty message"}
        
    reply = chat_with_agent(
        message=msg,
        history=history,
        dataset_label=app_state["dataset_label"],
        model_name=forecaster.model_name,
        metrics=forecaster.get_metrics(),
        api_key=app_state["gemini_key"] or os.getenv("GEMINI_API_KEY")
    )
    return {"success": True, "reply": reply}


# ── NEW: Gemini suggestions ────────────────────────────────────────────────────

@app.post("/api/gemini/suggestions")
def gemini_suggestions():
    """Generate AI-powered improvement suggestions (uses Google Search grounding)."""
    result = get_suggestions(
        dataset_label=app_state["dataset_label"],
        model_name=forecaster.model_name,
        metrics=forecaster.get_metrics(),
        api_key=app_state["gemini_key"] or os.getenv("GEMINI_API_KEY"),
    )
    app_state["suggestions"] = result
    return {"suggestions": result}


@app.get("/api/gemini/suggestions")
def get_cached_suggestions():
    return {"suggestions": app_state.get("suggestions") or []}


@app.post("/api/gemini/apply")
def apply_suggestion(payload: dict = Body(...)):
    """
    Apply a Gemini suggestion server-side (model/dataset changes).
    Body: { id: str, action: str, params: dict? }
    """
    global forecaster
    
    action = payload.get("action", "")
    params = payload.get("params", {})

    if action == "add_model":
        # Switch to suggested model (closest match)
        target = params.get("model", "ensemble")
        if target in AVAILABLE_MODELS and target != forecaster.model_name:
            return train_model({"model": target})
        return {"success": True, "message": f"Model already set to {forecaster.model_name}"}

    elif action == "add_dataset":
        ds = params.get("dataset", "wikipedia")
        result = switch_dataset(ds)
        return {"success": result.get("success", False), "message": f"Switched to {ds}"}

    elif action == "tune_algo":
        # Re-train with current model as a tuning action
        return train_model({"model": forecaster.model_name})

    elif action == "auto_code_apply":
        # Execute the self-modifying Agent sequence!
        title = payload.get("title", "New Advanced Model")
        
        try:
            from autocode import inject_auto_code
            import importlib
            
            # Step 1: Run LLM code rewrite over disk files
            result = inject_auto_code(
                goal_description=f"Add a new algorithm model or UI feature related to: {title}",
                api_key=app_state["gemini_key"] or os.getenv("GEMINI_API_KEY", "")
            )
            
            if result.get("success"):
                # Step 2: Swap python dependencies dynamically without taking down the server
                import forecaster as dynamic_forecaster
                importlib.reload(dynamic_forecaster)
                
                # Re-bind the active memory scope back to FastAPI global singleton
                new_model_name = dynamic_forecaster.AVAILABLE_MODELS[-1] if hasattr(dynamic_forecaster, "AVAILABLE_MODELS") else "prophet"
                forecaster = dynamic_forecaster.TrafficForecaster(
                    model_name=new_model_name
                )
                return {
                    "success": True, 
                    "message": f"Successfully Auto-Coded '{title}'. The Python Backend reloaded natively and Vite HMR updated the UI!",
                    "action": "auto_code_apply"
                }
            else:
                return result
                
        except Exception as e:
            logger.error(f"Auto-Coder failed heavily: {e}")
            return {"success": False, "error": f"Auto-Coder crashed: {e}"}

    else:
        # Generic acknowledgement for UI/UX / cost suggestions
        return {
            "success": True,
            "message": f"Suggestion '{action}' noted. This improvement is UI/infrastructure-level.",
            "action": action,
        }


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("BACKEND_PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
