# PredictIQ — AI-Powered Predictive Maintenance Platform

PredictIQ is a software-only, full-stack predictive maintenance platform that simulates industrial sensor telemetry, detects anomalies, estimates failure risk using Scikit-learn models, generates smart alerts, and supports human-in-the-loop self-learning backed by persistent SQLite storage.

> **Simulation Notice:** All sensor readings, fault injections, and failure probability estimates in PredictIQ are generated from simulated industrial profiles and synthetic/feedback-augmented datasets. They are intended for demonstration and prototyping and are **not** verified real-world equipment failure probabilities.

---

## Project Architecture

```text
predit/
├── README.md                          # Architecture, setup, and API guide
├── backend/
│   ├── requirements.txt               # Python dependencies (FastAPI, Scikit-learn, etc.)
│   ├── data/                          # Persistent SQLite database (auto-created at runtime)
│   ├── models/                        # Serialized Scikit-learn model pipelines (.joblib)
│   ├── app/
│   │   ├── __init__.py
│   │   ├── config.py                  # Paths, machine profiles, thresholds, fault definitions
│   │   ├── database.py                # SQLite schema, connection helper, initial seed data
│   │   ├── schemas.py                 # Pydantic request/response validation schemas
│   │   ├── ml_engine.py               # RandomForest classifier + IsolationForest anomaly detector + self-learning retraining
│   │   ├── simulator.py               # Async live sensor simulator & fault injection engine
│   │   ├── main.py                    # FastAPI app, CORS, lifespan startup & background task
│   │   └── routes/
│   │       ├── __init__.py
│   │       ├── machines.py            # Machine list, details, and historical readings
│   │       ├── simulator.py           # Start/pause, tick, fault injection, reset
│   │       ├── predictions.py         # Latest predictions & on-demand evaluation
│   │       ├── alerts.py              # Alert history & acknowledgment
│   │       ├── self_learning.py       # Feedback submission, model versions & retraining
│   │       └── analytics.py           # Overview KPIs, trend analytics & CSV export
│   └── tests/
│       └── test_api.py                # End-to-end pytest suite covering all REST endpoints
└── frontend/
    ├── package.json                   # React, Vite, Recharts, Lucide React, Tailwind CSS
    ├── index.html
    ├── vite.config.js                 # Vite dev server with /api proxy to FastAPI
    └── src/
        ├── main.jsx
        ├── index.css                  # Dark navy industrial SaaS theme & utilities
        ├── App.jsx                    # Navigation shell & active view routing
        ├── api/
        │   └── client.js              # Fetch client, error handling & CSV download helper
        ├── components/
        │   ├── Sidebar.jsx            # Responsive sidebar navigation
        │   ├── Header.jsx             # Top bar with live simulator status & quick controls
        │   ├── HealthGauge.jsx        # SVG radial gauge for machine health & risk
        │   ├── StatusBadge.jsx        # Normal / Warning / Critical badges
        │   └── LoadingEmptyError.jsx  # Loading skeletons, empty & error states
        └── pages/
            ├── OverviewPage.jsx       # Fleet KPIs, risk distribution, live charts, recent alerts
            ├── DigitalFactoryPage.jsx # Interactive SVG factory floor linking to machine monitoring
            ├── MachinesPage.jsx       # Per-machine telemetry, AI prediction & explainability
            ├── SimulatorPage.jsx      # Live simulation controls & fault injection deck
            ├── AlertsPage.jsx         # Smart alert history, inspection guides & quick feedback
            ├── SelfLearningPage.jsx   # Feedback confirmation, retraining trigger & measured metrics
            └── AnalyticsPage.jsx      # Historical trends, machine comparison & CSV report export
```

---

## Setup & Running Locally

### 1. Backend (FastAPI + Scikit-learn + SQLite)

```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

- API base URL: `http://127.0.0.1:8000`
- Interactive Swagger docs: `http://127.0.0.1:8000/docs`
- SQLite database is automatically initialized and seeded at `backend/data/predictiq.db` on first startup.

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

- Frontend URL: `http://127.0.0.1:5173`
- Vite automatically proxies `/api/*` requests to `http://127.0.0.1:8000`.

### 3. Running Backend Tests

```bash
cd backend
python -m pytest -v
```

---

## REST API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health check |
| `GET` | `/api/overview` | Fleet KPIs, risk distribution, recent alerts, live telemetry |
| `GET` | `/api/machines` | List all machines with latest reading & AI prediction |
| `GET` | `/api/machines/{machine_id}` | Single machine detail, baselines, latest prediction & alerts |
| `GET` | `/api/machines/{machine_id}/readings` | Historical sensor readings & predictions for a machine |
| `GET` | `/api/predictions` | Recent AI predictions & anomaly explanations |
| `POST` | `/api/predictions/evaluate` | Evaluate custom sensor inputs with active ML models |
| `GET` | `/api/simulator/status` | Global & per-machine simulation state & active fault mode |
| `POST` | `/api/simulator/start` | Start simulation (global or single machine) |
| `POST` | `/api/simulator/pause` | Pause simulation (global or single machine) |
| `POST` | `/api/simulator/tick` | Generate an immediate reading tick (selected or all machines) |
| `POST` | `/api/simulator/fault` | Inject or clear a simulated fault pattern on a machine |
| `POST` | `/api/simulator/reset` | Reset all machines to nominal operation |
| `GET` | `/api/alerts` | Filterable smart alert history |
| `POST` | `/api/alerts/{alert_id}/acknowledge` | Acknowledge an alert |
| `GET` | `/api/feedback` | List operator feedback records |
| `POST` | `/api/feedback` | Confirm alert as `real_failure` or `false_alarm` |
| `GET` | `/api/models` | Active ML model metadata & retraining history |
| `POST` | `/api/models/retrain` | Retrain classifier using synthetic + labeled feedback data |
| `GET` | `/api/analytics` | Health history, sensor trends, risk history, machine comparison |
| `GET` | `/api/analytics/export` | Downloadable CSV report of telemetry & predictions |
