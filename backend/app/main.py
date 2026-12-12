"""PredictIQ FastAPI Application Entrypoint."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from typing import Any, Dict

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import get_cors_origin_regex, get_cors_origins
from .database import get_connection, init_db
from .ml_engine import ml_engine
from .routes import alerts, analytics, machines, predictions, self_learning, simulator
from .simulator import run_background_simulator, seed_initial_history


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize SQLite, train/load ML models, seed sample history, and start simulator loop."""
    init_db()
    ml_engine.ensure_initialized()
    seed_initial_history()

    stop_event = asyncio.Event()
    sim_task = asyncio.create_task(run_background_simulator(stop_event))
    try:
        yield
    finally:
        stop_event.set()
        try:
            await asyncio.wait_for(sim_task, timeout=3.0)
        except asyncio.TimeoutError:
            sim_task.cancel()


app = FastAPI(
    title="PredictIQ API",
    description="AI-Powered Predictive Maintenance Platform (Simulated Industrial Telemetry)",
    version="1.0.0",
    lifespan=lifespan,
)

_cors_origins = get_cors_origins()
_cors_regex = get_cors_origin_regex()
_allow_credentials = "*" not in _cors_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_origin_regex=_cors_regex,
    allow_credentials=_allow_credentials,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(machines.router)
app.include_router(simulator.router)
app.include_router(predictions.router)
app.include_router(alerts.router)
app.include_router(self_learning.router)
app.include_router(analytics.router)


@app.get("/", tags=["Health"])
def root_info() -> Dict[str, str]:
    """Service discovery metadata for PredictIQ backend."""
    return {
        "service": "PredictIQ API",
        "status": "ok",
        "health": "/api/health",
        "docs": "/docs",
    }


@app.get("/api/health", tags=["Health"])
@app.get("/health", include_in_schema=False)
def health_check():
    """Readiness & liveness probe checking SQLite connectivity and ML model readiness."""
    db_ok = False
    try:
        with get_connection() as conn:
            conn.execute("SELECT 1").fetchone()
            db_ok = True
    except Exception:
        db_ok = False

    model_ready = ml_engine.classifier is not None and ml_engine.anomaly_detector is not None
    payload: Dict[str, Any] = {
        "status": "ok" if (db_ok and model_ready) else "degraded",
        "service": "PredictIQ API",
        "database": "ok" if db_ok else "error",
        "model_ready": model_ready,
        "model_version": ml_engine.active_version,
    }
    if not (db_ok and model_ready):
        return JSONResponse(status_code=503, content=payload)
    return payload
