"""PredictIQ FastAPI Application Entrypoint."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from typing import Dict

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import init_db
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

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(machines.router)
app.include_router(simulator.router)
app.include_router(predictions.router)
app.include_router(alerts.router)
app.include_router(self_learning.router)
app.include_router(analytics.router)


@app.get("/api/health", tags=["Health"])
def health_check() -> Dict[str, str]:
    """Liveness probe for PredictIQ backend."""
    return {
        "status": "ok",
        "service": "PredictIQ API",
        "model_version": ml_engine.active_version,
    }
