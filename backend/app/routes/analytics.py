"""Overview KPIs, historical analytics, and CSV report export endpoints."""

from __future__ import annotations

import csv
import io
import json
from typing import Any, Dict, List

from fastapi import APIRouter, Query
from fastapi.responses import StreamingResponse

from ..config import SIMULATION_DISCLAIMER
from ..database import get_connection
from ..ml_engine import ml_engine

router = APIRouter(prefix="/api", tags=["Analytics"])


@router.get("/overview")
def get_overview() -> Dict[str, Any]:
    """Return fleet KPIs, failure risk distribution, live sensor chart series, and recent alerts."""
    with get_connection() as conn:
        machines = conn.execute("SELECT * FROM machines ORDER BY code ASC").fetchall()
        sim_state = conn.execute("SELECT * FROM simulator_state WHERE id = 1").fetchone()
        recent_alerts = conn.execute(
            "SELECT * FROM alerts ORDER BY id DESC LIMIT 6"
        ).fetchall()

        machine_items = []
        risk_dist = {"normal": 0, "warning": 0, "critical": 0}
        health_scores: List[float] = []

        for m in machines:
            status = m["status"]
            if status in risk_dist:
                risk_dist[status] += 1
            health_scores.append(float(m["health_score"]))

            latest_r = conn.execute(
                "SELECT * FROM sensor_readings WHERE machine_id = ? ORDER BY id DESC LIMIT 1",
                (m["id"],),
            ).fetchone()
            latest_p = conn.execute(
                "SELECT * FROM predictions WHERE machine_id = ? ORDER BY id DESC LIMIT 1",
                (m["id"],),
            ).fetchone()

            machine_items.append(
                {
                    "id": m["id"],
                    "name": m["name"],
                    "code": m["code"],
                    "type": m["type"],
                    "location": m["location"],
                    "status": status,
                    "health_score": m["health_score"],
                    "active_fault": m["active_fault"],
                    "is_simulating": bool(m["is_simulating"]),
                    "temp_c": latest_r["temp_c"] if latest_r else 0.0,
                    "vibration_mms": latest_r["vibration_mms"] if latest_r else 0.0,
                    "rpm": latest_r["rpm"] if latest_r else 0.0,
                    "torque_nm": latest_r["torque_nm"] if latest_r else 0.0,
                    "failure_probability": latest_p["failure_probability"] if latest_p else 0.0,
                    "confidence": latest_p["confidence"] if latest_p else 0.0,
                    "is_anomaly": bool(latest_p["is_anomaly"]) if latest_p else False,
                }
            )

        # Build aligned live telemetry series from the latest 20 readings per machine
        per_machine_rows: Dict[str, List[Any]] = {}
        max_len = 0
        for m in machines:
            mid = m["id"]
            rows = conn.execute(
                """
                SELECT sr.timestamp, sr.temp_c, sr.vibration_mms, sr.health_score,
                       p.failure_probability
                FROM sensor_readings sr
                LEFT JOIN predictions p ON p.reading_id = sr.id
                WHERE sr.machine_id = ?
                ORDER BY sr.id DESC LIMIT 20
                """,
                (mid,),
            ).fetchall()
            ordered = list(reversed(rows))
            per_machine_rows[mid] = ordered
            max_len = max(max_len, len(ordered))

    live_series: List[Dict[str, Any]] = []
    for idx in range(max_len):
        point: Dict[str, Any] = {"step": idx + 1, "timestamp": ""}
        for mid, rows in per_machine_rows.items():
            if idx < len(rows):
                r = rows[idx]
                if not point["timestamp"]:
                    point["timestamp"] = r["timestamp"]
                point[f"{mid}_temp"] = r["temp_c"]
                point[f"{mid}_vib"] = r["vibration_mms"]
                point[f"{mid}_health"] = r["health_score"]
                point[f"{mid}_risk"] = round((r["failure_probability"] or 0.0) * 100.0, 1)
        live_series.append(point)

    avg_health = round(sum(health_scores) / len(health_scores), 1) if health_scores else 0.0

    return {
        "kpis": {
            "total_machines": len(machines),
            "healthy_machines": risk_dist["normal"],
            "warning_machines": risk_dist["warning"],
            "critical_machines": risk_dist["critical"],
            "average_health": avg_health,
        },
        "risk_distribution": [
            {"name": "Normal", "key": "normal", "count": risk_dist["normal"]},
            {"name": "Warning", "key": "warning", "count": risk_dist["warning"]},
            {"name": "Critical", "key": "critical", "count": risk_dist["critical"]},
        ],
        "simulator_running": bool(sim_state["is_running"]) if sim_state else False,
        "active_model_version": ml_engine.active_version,
        "machines": machine_items,
        "live_series": live_series,
        "recent_alerts": [
            {
                "id": a["id"],
                "machine_id": a["machine_id"],
                "machine_name": a["machine_name"],
                "timestamp": a["timestamp"],
                "severity": a["severity"],
                "title": a["title"],
                "abnormal_reading": a["abnormal_reading"],
                "recommended_inspection": a["recommended_inspection"],
                "failure_probability": a["failure_probability"],
                "acknowledged": bool(a["acknowledged"]),
                "feedback_status": a["feedback_status"],
            }
            for a in recent_alerts
        ],
        "disclaimer": SIMULATION_DISCLAIMER,
    }


@router.get("/analytics")
def get_analytics(limit: int = Query(default=40, ge=10, le=200)) -> Dict[str, Any]:
    """Return historical trends (health, temp, vibration, failure risk) and machine comparisons."""
    with get_connection() as conn:
        machines = conn.execute("SELECT * FROM machines ORDER BY code ASC").fetchall()
        per_machine: Dict[str, List[Any]] = {}
        max_len = 0

        comparison: List[Dict[str, Any]] = []
        for m in machines:
            mid = m["id"]
            rows = conn.execute(
                """
                SELECT sr.timestamp, sr.temp_c, sr.vibration_mms, sr.rpm, sr.torque_nm,
                       sr.health_score, sr.status, p.failure_probability, p.is_anomaly
                FROM sensor_readings sr
                LEFT JOIN predictions p ON p.reading_id = sr.id
                WHERE sr.machine_id = ?
                ORDER BY sr.id DESC LIMIT ?
                """,
                (mid, limit),
            ).fetchall()
            ordered = list(reversed(rows))
            per_machine[mid] = ordered
            max_len = max(max_len, len(ordered))

            agg = conn.execute(
                """
                SELECT
                    COUNT(sr.id) AS reading_count,
                    AVG(sr.health_score) AS avg_health,
                    AVG(sr.temp_c) AS avg_temp,
                    AVG(sr.vibration_mms) AS avg_vib,
                    AVG(sr.rpm) AS avg_rpm,
                    AVG(sr.torque_nm) AS avg_torque,
                    AVG(COALESCE(p.failure_probability, 0.0)) AS avg_risk,
                    MAX(COALESCE(p.failure_probability, 0.0)) AS max_risk,
                    SUM(COALESCE(p.is_anomaly, 0)) AS anomaly_count
                FROM sensor_readings sr
                LEFT JOIN predictions p ON p.reading_id = sr.id
                WHERE sr.machine_id = ?
                """,
                (mid,),
            ).fetchone()
            alert_count = conn.execute(
                "SELECT COUNT(*) AS c FROM alerts WHERE machine_id = ? AND severity IN ('warning', 'critical')",
                (mid,),
            ).fetchone()["c"]

            comparison.append(
                {
                    "machine_id": mid,
                    "name": m["name"],
                    "code": m["code"],
                    "status": m["status"],
                    "current_health": m["health_score"],
                    "reading_count": agg["reading_count"] or 0,
                    "avg_health": round(agg["avg_health"] or 0.0, 1),
                    "avg_temp_c": round(agg["avg_temp"] or 0.0, 2),
                    "avg_vibration_mms": round(agg["avg_vib"] or 0.0, 2),
                    "avg_rpm": round(agg["avg_rpm"] or 0.0, 1),
                    "avg_torque_nm": round(agg["avg_torque"] or 0.0, 1),
                    "avg_risk_pct": round((agg["avg_risk"] or 0.0) * 100.0, 1),
                    "max_risk_pct": round((agg["max_risk"] or 0.0) * 100.0, 1),
                    "anomaly_count": int(agg["anomaly_count"] or 0),
                    "alert_count": int(alert_count),
                }
            )

    trends: List[Dict[str, Any]] = []
    for idx in range(max_len):
        item: Dict[str, Any] = {"index": idx + 1, "timestamp": ""}
        health_vals: List[float] = []
        for mid, rows in per_machine.items():
            if idx < len(rows):
                r = rows[idx]
                if not item["timestamp"]:
                    item["timestamp"] = r["timestamp"]
                item[f"{mid}_health"] = r["health_score"]
                item[f"{mid}_temp"] = r["temp_c"]
                item[f"{mid}_vib"] = r["vibration_mms"]
                item[f"{mid}_risk"] = round((r["failure_probability"] or 0.0) * 100.0, 1)
                health_vals.append(float(r["health_score"]))
        item["fleet_avg_health"] = round(sum(health_vals) / len(health_vals), 1) if health_vals else 0.0
        trends.append(item)

    return {
        "trends": trends,
        "comparison": comparison,
        "disclaimer": SIMULATION_DISCLAIMER,
    }


@router.get("/analytics/export")
def export_analytics_csv() -> StreamingResponse:
    """Export persisted sensor readings and AI predictions as a downloadable CSV report."""
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT
                sr.id AS reading_id,
                sr.timestamp,
                m.code AS machine_code,
                m.name AS machine_name,
                sr.temp_c,
                sr.vibration_mms,
                sr.rpm,
                sr.torque_nm,
                sr.health_score,
                sr.status,
                sr.fault_mode,
                p.failure_probability,
                p.confidence,
                p.is_anomaly,
                p.anomaly_score,
                p.model_version,
                p.explanations_json
            FROM sensor_readings sr
            JOIN machines m ON m.id = sr.machine_id
            LEFT JOIN predictions p ON p.reading_id = sr.id
            ORDER BY sr.id DESC
            LIMIT 1000
            """
        ).fetchall()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "reading_id",
            "timestamp",
            "machine_code",
            "machine_name",
            "temperature_c",
            "vibration_mms",
            "rpm",
            "torque_nm",
            "health_score",
            "status",
            "fault_mode",
            "simulated_failure_probability",
            "model_confidence",
            "is_anomaly",
            "anomaly_score",
            "model_version",
            "explanations",
        ]
    )
    for r in rows:
        try:
            expl = "; ".join(json.loads(r["explanations_json"])) if r["explanations_json"] else ""
        except Exception:
            expl = ""
        writer.writerow(
            [
                r["reading_id"],
                r["timestamp"],
                r["machine_code"],
                r["machine_name"],
                r["temp_c"],
                r["vibration_mms"],
                r["rpm"],
                r["torque_nm"],
                r["health_score"],
                r["status"],
                r["fault_mode"],
                r["failure_probability"],
                r["confidence"],
                bool(r["is_anomaly"]) if r["is_anomaly"] is not None else False,
                r["anomaly_score"],
                r["model_version"],
                expl,
            ]
        )

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="predictiq_telemetry_report.csv"'},
    )
