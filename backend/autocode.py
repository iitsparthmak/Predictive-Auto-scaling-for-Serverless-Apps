"""
autocode.py
Gemini-powered dynamic self-modification engine.
Allows the backend to fundamentally rewrite its own scripts and the React UI scripts on the fly
when the user accepts a suggestion to add new Models or Components.
"""

import os
import logging
import importlib
import sys

logger = logging.getLogger(__name__)

# Paths
ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BACKEND_DIR = os.path.join(ROOT_DIR, "backend")
FRONTEND_DIR = os.path.join(ROOT_DIR, "frontend", "src")

FORECASTER_PATH = os.path.join(BACKEND_DIR, "forecaster.py")
TRAININGPANEL_PATH = os.path.join(FRONTEND_DIR, "TrainingPanel.jsx")

def _call_gemini(prompt: str, api_key: str) -> str:
    import google.generativeai as genai
    genai.configure(api_key=api_key)
    # Using specific model target that supports v1 stable routes to avoid 404
    model = genai.GenerativeModel("gemini-1.5-flash-latest")
    response = model.generate_content(prompt, generation_config={"temperature": 0.1})
    return response.text.strip()

def inject_auto_code(goal_description: str, api_key: str) -> dict:
    """
    Reads forecaster.py and TrainingPanel.jsx.
    Asks Gemini to rewrite them incorporating the goal (e.g. adding an XGBoost model).
    Writes them back to disk and triggers importlib.reload.
    """
    try:
        with open(FORECASTER_PATH, "r", encoding="utf-8") as f:
            forecaster_code = f.read()
        
        with open(TRAININGPANEL_PATH, "r", encoding="utf-8") as f:
            trainingpanel_code = f.read()
            
    except Exception as e:
        return {"success": False, "error": f"Failed to read source files: {e}"}

    prompt = f"""You are an elite, autonomous Senior Full-Stack Engineer Agent with write access to the filesystem.
Your Goal: {goal_description}

You must modify the following two files to seamlessly implement this goal.
File 1: `forecaster.py` (FastAPI/Python Backend)
File 2: `TrainingPanel.jsx` (React/Vite Frontend)

REQUIREMENTS:
1. Ensure `AVAILABLE_MODELS` in `forecaster.py` is updated with a proper label and description if adding a new model.
2. Ensure `modelIcons` in `TrainingPanel.jsx` is updated with a relevant emoji if adding a new model.
3. Remove/Avoid any 'seed' parameters in newly generated training logic; the system now uses natural randomness.
4. Ensure no syntax errors (Python or JSX).
5. KEEP all existing functionality, just ADD the new model mapping or logical code.

Return ONLY the complete, fully-written contents of both files using these exact proprietary delimiters so my script can parse them. DO NOT USE MARKDOWN BLOCKS (no ```python). Start directly with the delimiter.

// ===FRONTIER_FORECASTER_START===
[Full Python Code Here]
// ===FRONTIER_FORECASTER_END===
// ===FRONTIER_TRAININGPANEL_START===
[Full React JSX Code Here]
// ===FRONTIER_TRAININGPANEL_END===

CURRENT FORECASTER.PY:
{forecaster_code}

CURRENT TRAININGPANEL.JSX:
{trainingpanel_code}
"""

    logger.info("🤖 Requesting Gemini API to Auto-Code system modification...")
    
    try:
        generated_text = _call_gemini(prompt, api_key)
    except Exception as e:
        return {"success": False, "error": f"Gemini API Error: {e}"}

    # Parse bounded outputs
    try:
        f_start_token = "// ===FRONTIER_FORECASTER_START==="
        f_end_token = "// ===FRONTIER_FORECASTER_END==="
        t_start_token = "// ===FRONTIER_TRAININGPANEL_START==="
        t_end_token = "// ===FRONTIER_TRAININGPANEL_END==="

        if f_start_token not in generated_text or t_start_token not in generated_text:
            raise ValueError("LLM failed to output the strict parsing frontiers.")

        f_start = generated_text.find(f_start_token) + len(f_start_token)
        f_end = generated_text.find(f_end_token)
        new_forecaster = generated_text[f_start:f_end].strip()

        t_start = generated_text.find(t_start_token) + len(t_start_token)
        t_end = generated_text.find(t_end_token)
        new_trainingpanel = generated_text[t_start:t_end].strip()

        # Sanity check
        if len(new_forecaster) < 500 or len(new_trainingpanel) < 500:
            raise ValueError("Generated code appears unnaturally truncated.")

        # Write to disk
        with open(FORECASTER_PATH, "w", encoding="utf-8") as f:
            f.write(new_forecaster)
        with open(TRAININGPANEL_PATH, "w", encoding="utf-8") as f:
            f.write(new_trainingpanel)

        logger.info("💾 Overwritten forecaster.py and TrainingPanel.jsx successfully.")

    except Exception as e:
        return {"success": False, "error": f"Parse/Write Error: {e}"}

    # Execute Python Hot-Swap natively in memory without rebooting Uvicorn!
    try:
        import forecaster
        importlib.reload(forecaster)
        logger.info("🔄 Native importlib.reload(forecaster) executed successfully!")
    except Exception as e:
        return {"success": False, "error": f"Python Hot-Swap Failed: {e}"}

    return {"success": True, "message": "Auto-Coder sequence ran perfectly. Files injected. React HMR should natively reload the UI instantly!"}
