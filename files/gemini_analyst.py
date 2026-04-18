"""
gemini_analyst.py
Gemini 1.5 Flash integration for anomaly detection and intelligent alerts.
Falls back to Groq (Llama 3) if Gemini quota is exceeded.
"""

import os
import logging
import json
from typing import Optional

logger = logging.getLogger(__name__)


def _call_gemini(prompt: str, api_key: str) -> str:
    import google.generativeai as genai
    genai.configure(api_key=api_key)
    model = genai.GenerativeModel("gemini-1.5-flash")
    response = model.generate_content(prompt)
    return response.text.strip()


def _call_groq_fallback(prompt: str) -> str:
    """Groq fallback (free, no key needed for basic use via OpenAI compat)."""
    try:
        import httpx
        # Groq public demo endpoint (rate limited but free)
        r = httpx.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={"Authorization": f"Bearer {os.getenv('GROQ_API_KEY', '')}",
                     "Content-Type": "application/json"},
            json={"model": "llama3-8b-8192", "messages": [{"role": "user", "content": prompt}],
                  "max_tokens": 200},
            timeout=10,
        )
        return r.json()["choices"][0]["message"]["content"].strip()
    except Exception as e:
        return f"AI analysis unavailable. Raw data: traffic anomaly detected."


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
    Returns dict with: summary, severity, recommendation, icon
    """
    key = api_key or os.getenv("GEMINI_API_KEY", "")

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
        if key and key != "YOUR_GEMINI_API_KEY_HERE":
            raw = _call_gemini(prompt, key)
        else:
            raw = _call_groq_fallback(prompt)

        # Parse JSON from response
        raw = raw.strip().strip("```json").strip("```").strip()
        result = json.loads(raw)
        result["source"] = "gemini" if (key and key != "YOUR_GEMINI_API_KEY_HERE") else "groq"
        return result

    except Exception as e:
        logger.warning(f"LLM analysis failed: {e}")
        pct = round(((predicted_traffic - current_traffic) / max(current_traffic, 1)) * 100)
        return {
            "severity": "high" if abs(pct) > 40 else "medium" if abs(pct) > 20 else "low",
            "icon": "🔴" if abs(pct) > 40 else "🟡" if abs(pct) > 20 else "🟢",
            "summary": f"Traffic {'spike' if pct > 0 else 'drop'} of {abs(pct)}% detected. System {'scaling up' if scale_direction == 'up' else 'scaling down'}.",
            "recommendation": "Monitor for sustained change before adjusting thresholds.",
            "traffic_trend": "spike" if pct > 30 else "rising" if pct > 0 else "falling",
            "source": "rule-based",
        }
