# AutoScale Predictor
### Fusion Fest AI Challenge — Predictive Auto-Scaling for Serverless Apps

---

## What it does
- **Forecasts** traffic using Facebook Prophet (real ML)
- **Auto-scales** cloud instances proactively (before traffic hits)
- **Optimizes cost** vs naive overprovisioning
- **AI Analysis** via Gemini 1.5 Flash (free) for anomaly explanation

---

## Quick Start (3 steps)

### 1. Add your Gemini API Key (optional but recommended)
```
1. Visit: https://aistudio.google.com/app/apikey
2. Click "Create API Key" → Copy it
3. Open config.env → replace YOUR_GEMINI_API_KEY_HERE with your key
```

### 2. Run everything
```bash
bash run.sh
```

### 3. Open dashboard
```
http://localhost:3000
```

That's it. The script handles Python venv, all installs, model training, and both servers.

---

## Datasets

| Dataset | Source | Pattern |
|---|---|---|
| **Wikipedia** | Wikimedia REST API (free) | Daily page views, weekly seasonality, viral spikes |
| **NYC Taxi** | NYC Open Data Socrata API (free) | Hourly demand, rush hour peaks, weekend drop |

Switch between them live from the dashboard. No download needed — fetched automatically.

---

## Project Structure
```
autoscale/
├── config.env              ← EDIT THIS (API key + settings)
├── run.sh                  ← START THIS (runs everything)
├── backend/
│   ├── main.py             ← FastAPI server
│   ├── dataset_loader.py   ← Wikipedia + Taxi data fetchers
│   ├── forecaster.py       ← Prophet training + prediction
│   ├── scaler.py           ← Auto-scaling decision engine
│   ├── gemini_analyst.py   ← Gemini AI integration
│   └── requirements.txt
└── frontend/
    ├── src/App.jsx         ← React dashboard
    ├── package.json
    └── vite.config.js
```

---

## Tech Stack

| Layer | Technology | Why |
|---|---|---|
| Forecasting | Facebook Prophet | Best for time-series with seasonality |
| Scaling Logic | Python rule engine | Deterministic, fast, auditable |
| Cost Optimizer | Greedy algorithm | Minimal cost while meeting SLA |
| AI Alerts | Gemini 1.5 Flash | Free, 1M context, fast |
| API | FastAPI | Async, auto-docs at /docs |
| Dashboard | React + Recharts | Real-time charts, live updates |

---

## API Endpoints
```
GET  /api/status          → System status + model ready
GET  /api/history         → Historical training data
GET  /api/forecast        → Prophet 24h forecast
GET  /api/tick            → Live tick (traffic + scaling decision)
POST /api/mode/{mode}     → Switch: economy|balanced|performance
POST /api/dataset/{name}  → Switch: wikipedia|taxi
GET  /docs                → Interactive API docs (Swagger UI)
```
# Predictive-Autoscaling-for-Serverless-Apps
# Predictive-Autoscaling-for-Serverless-Apps
