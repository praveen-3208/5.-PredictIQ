"""Machine monitoring endpoints."""

from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query

from ..config import MACHINE_PROFILES
from ..database import get_connection

router = APIRouter(prefix="/api/machines", tags=["Machines"])


def _format_reading(row: Any) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    return {
        "id": row["id"],
        "machine_id": row["machine_id"],
        "timestamp": row["timestamp"],
        "temp_c": row["temp_c"],
        "vibration_mms": row["vibration_mms"],
        "rpm": row["rpm"],
        "torque_nm": row["torque_nm"],
        "health_score": row["health_score"],
        "status": row["status"],
        "fault_mode": row["fault_mode"],
        "is_simulated": bool(row["is_simulated"]),
    }


def _format_prediction(row: Any) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    try:
        explanations = json.loads(row["explanations_json"])
    except Exception:
        explanations = []
    return {
        "id": row["id"],
        "reading_id": row["reading_id"],
        "machine_id": row["machine_id"],
        "timestamp": row["timestamp"],
        "failure_probability": row["failure_probability"],
        "confidence": row["confidence"],
        "risk_level": row["risk_level"],
        "is_anomaly": bool(row["is_anomaly"]),
        "anomaly_score": row["anomaly_score"],
        "model_version": row["model_version"],
        "explanations": explanations,
        "disclaimer": row["disclaimer"],
    }


@router.get("")
def list_machines() -> List[Dict[str, Any]]:
    """Return all simulated machines with latest sensor reading and AI prediction."""
    with get_connection() as conn:
        machine_rows = conn.execute("SELECT * FROM machines ORDER BY code ASC").fetchall()
        result: List[Dict[str, Any]] = []
        for m in machine_rows:
            mid = m["id"]
            latest_reading = conn.execute(
                "SELECT * FROM sensor_readings WHERE machine_id = ? ORDER BY id DESC LIMIT 1",
                (mid,),
            ).fetchone()
            latest_pred = conn.execute(
                "SELECT * FROM predictions WHERE machine_id = ? ORDER BY id DESC LIMIT 1",
                (mid,),
            ).fetchone()
            profile = MACHINE_PROFILES.get(mid, {})
            result.append(
                {
                    "id": mid,
                    "name": m["name"],
                    "code": m["code"],
                    "type": m["type"],
                    "location": m["location"],
                    "description": m["description"],
                    "status": m["status"],
                    "health_score": m["health_score"],
                    "active_fault": m["active_fault"],
                    "is_simulating": bool(m["is_simulating"]),
                    "updated_at": m["updated_at"],
                    "nominal": profile.get("nominal", {}),
                    "limits": profile.get("limits", {}),
                    "latest_reading": _format_reading(latest_reading),
                    "latest_prediction": _format_prediction(latest_pred),
                }
            )
    return result


@router.get("/{machine_id}")
def get_machine_detail(
    machine_id: str,
    limit: int = Query(default=30, ge=5, le=200),
) -> Dict[str, Any]:
    """Return full telemetry, recent readings, latest prediction, and recent alerts for one machine."""
    with get_connection() as conn:
        m = conn.execute("SELECT * FROM machines WHERE id = ?", (machine_id,)).fetchone()
        if m is None:
            raise HTTPException(status_code=404, detail=f"Machine '{machine_id}' not found.")

        readings = conn.execute(
            """
            SELECT * FROM sensor_readings
            WHERE machine_id = ?
            ORDER BY id DESC LIMIT ?
            """,
            (machine_id, limit),
        ).fetchall()

        preds = conn.execute(
            """
            SELECT * FROM predictions
            WHERE machine_id = ?
            ORDER BY id DESC LIMIT ?
            """,
            (machine_id, limit),
        ).fetchall()

        alerts = conn.execute(
            """
            SELECT * FROM alerts
            WHERE machine_id = ?
            ORDER BY id DESC LIMIT 15
            """,
            (machine_id,),
        ).fetchall()

    profile = MACHINE_PROFILES.get(machine_id, {})
    formatted_readings = [_format_reading(r) for r in reversed(readings)]
    formatted_preds = [_format_prediction(p) for p in reversed(preds)]
    pred_by_reading = {p["reading_id"]: p for p in formatted_preds if p}

    timeline = []
    for r in formatted_readings:
        if r is None:
            continue
        p = pred_by_reading.get(r["id"])
        timeline.append(
            {
                **r,
                "failure_probability": p["failure_probability"] if p else 0.0,
                "is_anomaly": p["is_anomaly"] if p else False,
            }
        )

    return {
        "machine": {
            "id": m["id"],
            "name": m["name"],
            "code": m["code"],
            "type": m["type"],
            "location": m["location"],
            "description": m["description"],
            "status": m["status"],
            "health_score": m["health_score"],
            "active_fault": m["active_fault"],
            "is_simulating": bool(m["is_simulating"]),
            "updated_at": m["updated_at"],
            "nominal": profile.get("nominal", {}),
            "limits": profile.get("limits", {}),
            "latest_reading": formatted_readings[-1] if formatted_readings else None,
            "latest_prediction": formatted_preds[-1] if formatted_preds else None,
        },
        "timeline": timeline,
        "alerts": [
            {
                "id": a["id"],
                "machine_id": a["machine_id"],
                "machine_name": a["machine_name"],
                "reading_id": a["reading_id"],
                "timestamp": a["timestamp"],
                "severity": a["severity"],
                "title": a["title"],
                "abnormal_reading": a["abnormal_reading"],
                "recommended_inspection": a["recommended_inspection"],
                "failure_probability": a["failure_probability"],
                "acknowledged": bool(a["acknowledged"]),
                "feedback_status": a["feedback_status"],
            }
            for a in alerts
        ],
    }


@router.get("/{machine_id}/readings")
def get_machine_readings(
    machine_id: str,
    limit: int = Query(default=50, ge=1, le=500),
) -> List[Dict[str, Any]]:
    """Return historical sensor readings for a specific machine."""
    with get_connection() as conn:
        exists = conn.execute("SELECT 1 FROM machines WHERE id = ?", (machine_id,)).fetchone()
        if exists is None:
            raise HTTPException(status_code=404, detail=f"Machine '{machine_id}' not found.")

        rows = conn.execute(
            """
            SELECT sr.*, p.failure_probability, p.confidence, p.is_anomaly, p.anomaly_score
            FROM sensor_readings sr
            LEFT JOIN predictions p ON p.reading_id = sr.id
            WHERE sr.machine_id = ?
            ORDER BY sr.id DESC LIMIT ?
            """,
            (machine_id, limit),
        ).fetchall()

    return [
        {
            "id": r["id"],
            "machine_id": r["machine_id"],
            "timestamp": r["timestamp"],
            "temp_c": r["temp_c"],
            "vibration_mms": r["vibration_mms"],
            "rpm": r["rpm"],
            "torque_nm": r["torque_nm"],
            "health_score": r["health_score"],
            "status": r["status"],
            "fault_mode": r["fault_mode"],
            "is_simulated": bool(r["is_simulated"]),
            "failure_probability": r["failure_probability"],
            "confidence": r["confidence"],
            "is_anomaly": bool(r["is_anomaly"]) if r["is_anomaly"] is not None else False,
            "anomaly_score": r["anomaly_score"],
        }
        for r in reversed(rows)
    ]
