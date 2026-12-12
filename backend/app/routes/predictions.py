"""AI Prediction & Anomaly Detection endpoints."""

from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Query

from ..database import get_connection
from ..ml_engine import ml_engine
from ..schemas import SensorEvaluationRequest

router = APIRouter(prefix="/api/predictions", tags=["Predictions"])


@router.get("")
def list_predictions(
    machine_id: Optional[str] = Query(default=None),
    limit: int = Query(default=30, ge=1, le=200),
) -> List[Dict[str, Any]]:
    """Return recent persisted AI predictions with anomaly flags and explanations."""
    with get_connection() as conn:
        if machine_id:
            rows = conn.execute(
                """
                SELECT p.*, m.name AS machine_name
                FROM predictions p
                JOIN machines m ON m.id = p.machine_id
                WHERE p.machine_id = ?
                ORDER BY p.id DESC LIMIT ?
                """,
                (machine_id, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT p.*, m.name AS machine_name
                FROM predictions p
                JOIN machines m ON m.id = p.machine_id
                ORDER BY p.id DESC LIMIT ?
                """,
                (limit,),
            ).fetchall()

    results = []
    for r in rows:
        try:
            explanations = json.loads(r["explanations_json"])
        except Exception:
            explanations = []
        results.append(
            {
                "id": r["id"],
                "reading_id": r["reading_id"],
                "machine_id": r["machine_id"],
                "machine_name": r["machine_name"],
                "timestamp": r["timestamp"],
                "failure_probability": r["failure_probability"],
                "confidence": r["confidence"],
                "risk_level": r["risk_level"],
                "is_anomaly": bool(r["is_anomaly"]),
                "anomaly_score": r["anomaly_score"],
                "model_version": r["model_version"],
                "explanations": explanations,
                "disclaimer": r["disclaimer"],
            }
        )
    return results


@router.post("/evaluate")
def evaluate_sensor_payload(payload: SensorEvaluationRequest) -> Dict[str, Any]:
    """Run on-demand ML failure risk classification & anomaly detection without saving to history."""
    return ml_engine.predict(
        machine_id=payload.machine_id,
        temp_c=payload.temp_c,
        vibration_mms=payload.vibration_mms,
        rpm=payload.rpm,
        torque_nm=payload.torque_nm,
    )
