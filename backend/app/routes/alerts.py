"""Smart Alerts REST endpoints."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query

from ..database import get_connection

router = APIRouter(prefix="/api/alerts", tags=["Alerts"])


@router.get("")
def list_alerts(
    severity: Optional[str] = Query(default=None),
    machine_id: Optional[str] = Query(default=None),
    limit: int = Query(default=60, ge=1, le=300),
) -> Dict[str, Any]:
    """Return smart alert history with counts per severity."""
    clauses = []
    params: List[Any] = []
    if severity and severity in ("normal", "warning", "critical"):
        clauses.append("severity = ?")
        params.append(severity)
    if machine_id:
        clauses.append("machine_id = ?")
        params.append(machine_id)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with get_connection() as conn:
        rows = conn.execute(
            f"SELECT * FROM alerts {where_sql} ORDER BY id DESC LIMIT ?",
            (*params, limit),
        ).fetchall()

        counts_rows = conn.execute(
            "SELECT severity, COUNT(*) AS c FROM alerts GROUP BY severity"
        ).fetchall()
        unack_count = conn.execute(
            "SELECT COUNT(*) AS c FROM alerts WHERE acknowledged = 0 AND severity IN ('warning', 'critical')"
        ).fetchone()["c"]

    counts = {"normal": 0, "warning": 0, "critical": 0}
    for cr in counts_rows:
        counts[cr["severity"]] = cr["c"]

    return {
        "counts": counts,
        "unacknowledged_count": unack_count,
        "alerts": [
            {
                "id": r["id"],
                "machine_id": r["machine_id"],
                "machine_name": r["machine_name"],
                "reading_id": r["reading_id"],
                "timestamp": r["timestamp"],
                "severity": r["severity"],
                "title": r["title"],
                "abnormal_reading": r["abnormal_reading"],
                "recommended_inspection": r["recommended_inspection"],
                "failure_probability": r["failure_probability"],
                "acknowledged": bool(r["acknowledged"]),
                "feedback_status": r["feedback_status"],
            }
            for r in rows
        ],
    }


@router.post("/{alert_id}/acknowledge")
def acknowledge_alert(alert_id: int) -> Dict[str, Any]:
    """Mark a specific alert as acknowledged."""
    with get_connection() as conn:
        existing = conn.execute("SELECT id FROM alerts WHERE id = ?", (alert_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail=f"Alert {alert_id} not found.")
        conn.execute("UPDATE alerts SET acknowledged = 1 WHERE id = ?", (alert_id,))
    return {"id": alert_id, "acknowledged": True}
