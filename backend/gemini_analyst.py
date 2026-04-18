"""
gemini_analyst.py
Gemini Flash integration for:
  1. Auto anomaly / scaling event analysis
  2. Project-level auto-analysis (description + purpose)
  3. AI-powered suggestions for models and UI improvements (via web-search grounding)
  4. Applying suggestions programmatically
"""

import os
import logging
import json
from typing import Optional, List

logger = logging.getLogger(__name__)


def _get_client(api_key: str):
    """Return a configured Gemini GenerativeModel."""
    import google.generativeai as genai
    genai.configure(api_key=api_key)
    return genai


def _call_gemini(prompt: str, api_key: str, model_name: str = "gemini-1.5-flash-latest",
                 use_search: bool = False) -> str:
    """Call Gemini and return text response."""
    import google.generativeai as genai
    genai.configure(api_key=api_key)

    # Simplified call to avoid 404 issues with v1beta search retrieval
    model = genai.GenerativeModel(model_name)
    response = model.generate_content(prompt)
    return response.text.strip()


def _rule_based_analysis(pct: int, scale_direction: str) -> dict:
    """Fallback when no LLM key is set."""
    return {
        "severity": "high" if abs(pct) > 40 else "medium" if abs(pct) > 20 else "low",
        "icon": "🔴" if abs(pct) > 40 else "🟡" if abs(pct) > 20 else "🟢",
        "summary": (
            f"Traffic {'spike' if pct > 0 else 'drop'} of {abs(pct)}% detected. "
            f"System {'scaling up' if scale_direction == 'up' else 'scaling down'}."
        ),
        "recommendation": "Monitor for sustained change before adjusting thresholds.",
        "traffic_trend": "spike" if pct > 30 else "rising" if pct > 0 else "falling",
        "source": "rule-based",
    }


# ──────────────────────────────────────────────────────────────────────────────
# 1. Tick-level anomaly analysis (called every N ticks)
# ──────────────────────────────────────────────────────────────────────────────
def analyze_anomaly(
    current_traffic: int,
    predicted_traffic: int,
    current_instances: int,
    scale_direction: str,
    total_cost: float,
    dataset_label: str,
    api_key: Optional[str] = None,
) -> dict:
    """
    Sends metrics to Gemini and returns structured analysis.
    Returns dict with: summary, severity, recommendation, icon, traffic_trend, source
    """
    key = api_key or os.getenv("GEMINI_API_KEY", "")
    pct = round(((predicted_traffic - current_traffic) / max(current_traffic, 1)) * 100)

    if not key or key == "YOUR_GEMINI_API_KEY_HERE":
        return _rule_based_analysis(pct, scale_direction)

    prompt = f"""You are a cloud infrastructure AI analyst. Analyze this auto-scaling event and respond in JSON only.

Dataset: {dataset_label}
Current traffic: {current_traffic} req/s
Predicted (next period): {predicted_traffic} req/s
Active instances: {current_instances}
Scale action: {scale_direction}
Accumulated cost: ${total_cost:.4f}

Respond ONLY with valid JSON, no markdown, no explanation outside JSON:
{{
  "severity": "low|medium|high|critical",
  "icon": "single emoji representing severity",
  "summary": "one sentence max, plain English explanation of what is happening",
  "recommendation": "one actionable suggestion for the ops team",
  "traffic_trend": "rising|falling|stable|spike"
}}"""

    try:
        raw = _call_gemini(prompt, key)
        raw = raw.strip().strip("```json").strip("```").strip()
        result = json.loads(raw)
        result["source"] = "gemini"
        return result
    except Exception as e:
        logger.warning(f"Gemini anomaly analysis failed: {e}")
        return _rule_based_analysis(pct, scale_direction)


# ──────────────────────────────────────────────────────────────────────────────
# 2. Project auto-analysis (purpose, model quality, insights)
# ──────────────────────────────────────────────────────────────────────────────
def analyze_project(
    dataset_label: str,
    model_name: str,
    metrics: dict,
    scaling_mode: str,
    api_key: Optional[str] = None,
) -> dict:
    """
    Holistic AI analysis of the current project state.
    Returns: purpose, model_assessment, strengths, weaknesses, overall_score
    """
    key = api_key or os.getenv("GEMINI_API_KEY", "")
    if not key or key == "YOUR_GEMINI_API_KEY_HERE":
        return {
            "purpose": "Predictive auto-scaling for serverless cloud applications using time-series forecasting.",
            "model_assessment": "Prophet is well-suited for traffic with seasonality patterns.",
            "strengths": ["Handles seasonality", "Cost-aware scaling", "Real-time adaptation"],
            "weaknesses": ["May lag on sudden spikes", "Limited to trained patterns"],
            "overall_score": 78,
            "source": "rule-based",
        }

    prompt = f"""You are an expert AI/ML systems architect. Analyse this production ML deployment:

Project: Predictive Auto-Scaling for Serverless Apps
Dataset: {dataset_label}
Forecasting model: {model_name}
Scaling mode: {scaling_mode}
Model metrics: MAE={metrics.get('mae','N/A')}, RMSE={metrics.get('rmse','N/A')}, MAPE={metrics.get('mape_pct','N/A')}%, Threshold(95th)={metrics.get('threshold_95th','N/A')}

Respond ONLY with valid JSON:
{{
  "purpose": "2-3 sentence description of this system's purpose and value",
  "model_assessment": "concise assessment of the forecasting model quality given the metrics",
  "strengths": ["strength1", "strength2", "strength3"],
  "weaknesses": ["weakness1", "weakness2"],
  "overall_score": <integer 0-100>,
  "insight": "one surprising or non-obvious insight about this system"
}}"""

    try:
        raw = _call_gemini(prompt, key)
        raw = raw.strip().strip("```json").strip("```").strip()
        result = json.loads(raw)
        result["source"] = "gemini"
        return result
    except Exception as e:
        logger.warning(f"Gemini project analysis failed: {e}")
        return {
            "purpose": "Predictive auto-scaling for serverless cloud applications using time-series forecasting.",
            "model_assessment": f"Model: {model_name}. Metrics suggest adequate fit.",
            "strengths": ["Handles seasonality", "Cost-aware scaling", "Real-time adaptation"],
            "weaknesses": ["May lag on sudden spikes", "Requires retraining for new patterns"],
            "overall_score": 75,
            "source": "rule-based",
        }


# ──────────────────────────────────────────────────────────────────────────────
# 3. AI suggestions (models, datasets, UI/UX improvements)
# ──────────────────────────────────────────────────────────────────────────────
def get_suggestions(
    dataset_label: str,
    model_name: str,
    metrics: dict,
    api_key: Optional[str] = None,
) -> List[dict]:
    """
    Uses Gemini (with Google Search grounding) to suggest improvements.
    Returns list of suggestions: {id, category, title, description, difficulty, impact}
    """
    key = api_key or os.getenv("GEMINI_API_KEY", "")
    if not key or key == "YOUR_GEMINI_API_KEY_HERE":
        return _default_suggestions()

    prompt = f"""You are a senior ML engineer advising on a serverless auto-scaling system.
Current state:
- Dataset: {dataset_label}
- Model: {model_name}
- MAE: {metrics.get('mae','N/A')}, MAPE: {metrics.get('mape_pct','N/A')}%

Search for the best practices and suggest exactly 6 improvements covering: 
1) alternative/better ML models for traffic forecasting
2) dataset sources
3) algorithm improvements
4) UI/UX dashboard features
5) cost optimization strategies
6) anomaly detection methods

Respond ONLY with valid JSON array:
[
  {{
    "id": "suggestion_slug",
    "category": "Model|Dataset|Algorithm|UI/UX|Cost|Anomaly",
    "title": "short title",
    "description": "2-3 sentence detailed description of the model or feature. Say 'I will auto-code this for you'.",
    "difficulty": "Easy|Medium|Hard",
    "impact": "Low|Medium|High",
    "action": "auto_code_apply|add_dataset|tune_algo|cost_opt"
  }}
]"""

    try:
        raw = _call_gemini(prompt, key, use_search=True)
        raw = raw.strip()
        # Extract JSON array
        start = raw.find("[")
        end = raw.rfind("]") + 1
        if start >= 0 and end > 0:
            raw = raw[start:end]
        result = json.loads(raw)
        for i, s in enumerate(result):
            s.setdefault("id", f"suggestion_{i}")
        return result
    except Exception as e:
        logger.warning(f"Gemini suggestions failed: {e}")
        return _default_suggestions()


def _default_suggestions() -> List[dict]:
    return [
        {
            "id": "add_lstm",
            "category": "Model",
            "title": "Auto-Code: Add LSTM Neural Network",
            "description": "LSTM (Long Short-Term Memory) networks excel at capturing long-range temporal dependencies. If you click apply, our Auto-Coder will rewrite the backend and UI to add this model natively without rebooting!",
            "difficulty": "Hard",
            "impact": "High",
            "action": "auto_code_apply",
        },
        {
            "id": "add_xgboost",
            "category": "Model",
            "title": "Auto-Code: Add XGBoost Regression",
            "description": "XGBoost with lag features often outperforms linear models on tabular time-series. If you click apply, the Auto-Coder will literally inject it into the source code and hot-reload the app immediately.",
            "difficulty": "Medium",
            "impact": "High",
            "action": "auto_code_apply",
        },
        {
            "id": "add_cloudwatch",
            "category": "Dataset",
            "title": "AWS CloudWatch Metrics Dataset",
            "description": "Integrate AWS CloudWatch Lambda invocation metrics for real serverless traffic data. Provides ground-truth scaling triggers directly from cloud infrastructure.",
            "difficulty": "Medium",
            "impact": "High",
            "action": "add_dataset",
        },
        {
            "id": "rolling_retrain",
            "category": "Algorithm",
            "title": "Rolling Window Retraining",
            "description": "Automatically retrain the model every N ticks using a sliding window of recent data. This ensures the model adapts to concept drift in traffic patterns.",
            "difficulty": "Medium",
            "impact": "High",
            "action": "tune_algo",
        },
        {
            "id": "heatmap_ui",
            "category": "UI/UX",
            "title": "Traffic Heatmap Calendar",
            "description": "Add a calendar heatmap showing historical traffic intensity by hour and day-of-week. This helps operators identify recurring peak patterns visually.",
            "difficulty": "Easy",
            "impact": "Medium",
            "action": "ui_feature",
        },
        {
            "id": "spot_savings",
            "category": "Cost",
            "title": "Spot/Preemptible Instance Mix",
            "description": "Model a mixed fleet of on-demand + spot instances. Spot instances can save 60-90% on compute costs when traffic is predictable enough.",
            "difficulty": "Medium",
            "impact": "High",
            "action": "cost_opt",
        },
    ]


# ──────────────────────────────────────────────────────────────────────────────
# 4. Interactive Chatbot Driver
# ──────────────────────────────────────────────────────────────────────────────
def chat_with_agent(
    message: str,
    history: List[dict],
    dataset_label: str,
    model_name: str,
    metrics: dict,
    api_key: Optional[str] = None
) -> str:
    """
    Stateful conversational interaction about Predictive Auto-Scaling architecture.
    """
    key = api_key or os.getenv("GEMINI_API_KEY", "")
    if not key or key == "YOUR_GEMINI_API_KEY_HERE":
        return "⚠️ You must configure a valid Gemini API Key in the Gemini AI tab to chat!"

    # Format history
    history_text = "\n".join([f"{m['role'].upper()}: {m['text']}" for m in history])

    prompt = f"""You are 'Architecture GPT', an elite ML Systems Engineer.
The user is asking you questions about their Serverless Predictive Auto-Scaling deployment.

Current System State:
- Dataset: {dataset_label}
- Active ML Engine: {model_name}
- Current Error Metrics: MAE {metrics.get('mae','N/A')}, MAPE {metrics.get('mape_pct','N/A')}%

Constraints for you:
1. Be extremely technical but concise.
2. If asked about models (like LSTM, XGBoost, ARIMA), explicitly detail if it works for SERVERLESS Auto-Scaling domains. (e.g., LSTM is great for sequence anomalies but hard to cold-start. XGBoost is ultra-fast tabular).
3. If they ask what models CAN be used for this project, list viable options. 
4. DO NOT use markdown code-blocks containing generic code unless explicitly asked to write code. Stick to architectural discussion.

Conversation History:
{history_text}

USER: {message}
BOT:"""
    try:
        raw = _call_gemini(prompt, key)
        return raw.strip()
    except Exception as e:
        logger.error(f"Chat failed: {e}")
        return "⚠️ I encountered an error reflecting on that. Please check server logs."
