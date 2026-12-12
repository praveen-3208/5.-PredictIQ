"""Self-learning feedback & ML model retraining endpoints."""

from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, HTTPException

from ..config import RETRAIN_FEEDBACK_THRESHOLD
from ..database import get_connection, utc_now_iso
from ..ml_engine import ml_engine
from ..schemas import FeedbackSubmitRequest, RetrainRequest

router = APIRouter(prefix="/api", tags=["Self-Learning"])


@router.get("/feedback")
def list_feedback() -> Dict[str, Any]:
    """Return confirmed operator feedback history and retraining readiness status."""
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT f.*, m.name AS machine_name, a.title AS alert_title,
                   a.severity AS alert_severity, a.abnormal_reading
            FROM feedback f
            JOIN machines m ON m.id = f.machine_id
            LEFT JOIN alerts a ON a.id = f.alert_id
            ORDER BY f.id DESC LIMIT 100
            """
        ).fetchall()
        pending_count = conn.execute(
            "SELECT COUNT(*) AS c FROM feedback WHERE used_in_retrain = 0"
        ).fetchone()["c"]
        total_count = conn.execute("SELECT COUNT(*) AS c FROM feedback").fetchone()["c"]

    return {
        "pending_for_retrain": pending_count,
        "retrain_threshold": RETRAIN_FEEDBACK_THRESHOLD,
        "total_feedback": total_count,
        "feedback": [
            {
                "id": r["id"],
                "alert_id": r["alert_id"],
                "machine_id": r["machine_id"],
                "machine_name": r["machine_name"],
                "reading_id": r["reading_id"],
                "label": r["label"],
                "notes": r["notes"],
                "created_at": r["created_at"],
                "used_in_retrain": bool(r["used_in_retrain"]),
                "alert_title": r["alert_title"],
                "alert_severity": r["alert_severity"],
                "abnormal_reading": r["abnormal_reading"],
            }
            for r in rows
        ],
    }


@router.post("/feedback")
def submit_feedback(payload: FeedbackSubmitRequest) -> Dict[str, Any]:
    """Save operator confirmation (real_failure or false_alarm) for an alert into SQLite.

    Automatically triggers model retraining once pending labelled feedback reaches the threshold.
    """
    now = utc_now_iso()
    with get_connection() as conn:
        alert = conn.execute("SELECT * FROM alerts WHERE id = ?", (payload.alert_id,)).fetchone()
        if alert is None:
            raise HTTPException(status_code=404, detail=f"Alert {payload.alert_id} not found.")

        if alert["feedback_status"] != "pending":
            raise HTTPException(
                status_code=409,
                detail=f"Feedback has already been recorded for alert {payload.alert_id}.",
            )

        cur = conn.execute(
            """
            INSERT INTO feedback (alert_id, machine_id, reading_id, label, notes, created_at, used_in_retrain)
            VALUES (?, ?, ?, ?, ?, ?, 0)
            """,
            (
                payload.alert_id,
                alert["machine_id"],
                alert["reading_id"],
                payload.label,
                payload.notes.strip(),
                now,
            ),
        )
        feedback_id = int(cur.lastrowid)
        conn.execute(
            "UPDATE alerts SET feedback_status = ?, acknowledged = 1 WHERE id = ?",
            (payload.label, payload.alert_id),
        )
        pending_count = conn.execute(
            "SELECT COUNT(*) AS c FROM feedback WHERE used_in_retrain = 0"
        ).fetchone()["c"]

    auto_retrain_result = None
    if pending_count >= RETRAIN_FEEDBACK_THRESHOLD:
        auto_retrain_result = ml_engine.retrain_with_feedback(force=False)
        with get_connection() as conn:
            pending_count = conn.execute(
                "SELECT COUNT(*) AS c FROM feedback WHERE used_in_retrain = 0"
            ).fetchone()["c"]

    return {
        "id": feedback_id,
        "alert_id": payload.alert_id,
        "label": payload.label,
        "pending_for_retrain": pending_count,
        "retrain_threshold": RETRAIN_FEEDBACK_THRESHOLD,
        "auto_retrain": auto_retrain_result,
    }


@router.get("/models")
def list_models() -> Dict[str, Any]:
    """Return active ML model metadata and full retraining version history."""
    with get_connection() as conn:
        rows = conn.execute("SELECT * FROM model_versions ORDER BY id DESC").fetchall()
        pending_count = conn.execute(
            "SELECT COUNT(*) AS c FROM feedback WHERE used_in_retrain = 0"
        ).fetchone()["c"]

    versions = [
        {
            "id": r["id"],
            "version": r["version"],
            "created_at": r["created_at"],
            "trigger_reason": r["trigger_reason"],
            "training_samples": r["training_samples"],
            "feedback_samples": r["feedback_samples"],
            "accuracy": r["accuracy"],
            "precision_score": r["precision_score"],
            "recall_score": r["recall_score"],
            "f1_score": r["f1_score"],
            "roc_auc": r["roc_auc"],
            "improved": bool(r["improved"]),
            "evaluation_summary": r["evaluation_summary"],
            "is_active": bool(r["is_active"]),
        }
        for r in rows
    ]
    active = next((v for v in versions if v["is_active"]), versions[0] if versions else None)

    return {
        "active_model": active,
        "pending_for_retrain": pending_count,
        "retrain_threshold": RETRAIN_FEEDBACK_THRESHOLD,
        "versions": versions,
    }


@router.post("/models/retrain")
def retrain_model(payload: Optional[RetrainRequest] = Body(default=None)) -> Dict[str, Any]:
    """Retrain the Scikit-learn classifier with confirmed feedback and report measured evaluation."""
    force = payload.force if payload else False
    return ml_engine.retrain_with_feedback(force=force)
