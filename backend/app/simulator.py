"""Live industrial sensor simulator, fault injector, and SQLite persistence."""

from __future__ import annotations

import asyncio
import json
import random
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from .config import (
    ALERT_COOLDOWN_SECONDS,
    FAULT_PATTERNS,
    MACHINE_PROFILES,
    SIMULATOR_INTERVAL_SECONDS,
)
from .database import get_connection, utc_now_iso
from .ml_engine import ml_engine


def _compute_health_score(
    machine_id: str,
    temp_c: float,
    vibration_mms: float,
    rpm: float,
    torque_nm: float,
    failure_probability: float,
) -> float:
    """Compute intuitive 0-100 health index from sensor deviations and ML risk."""
    nom = MACHINE_PROFILES[machine_id]["nominal"]
    temp_dev = max(0.0, (temp_c - nom["temp_c"]) / nom["temp_c"])
    vib_dev = max(0.0, (vibration_mms - nom["vibration_mms"]) / nom["vibration_mms"])
    rpm_dev = abs(rpm - nom["rpm"]) / nom["rpm"]
    torque_dev = max(0.0, (torque_nm - nom["torque_nm"]) / nom["torque_nm"])

    sensor_penalty = min(55.0, (temp_dev * 48.0) + (vib_dev * 18.0) + (rpm_dev * 55.0) + (torque_dev * 35.0))
    ml_penalty = failure_probability * 45.0
    health = max(5.0, min(99.5, 100.0 - sensor_penalty - ml_penalty))
    return round(health, 1)


def _recommended_inspection(machine_id: str, fault_mode: str, explanations: List[str]) -> str:
    """Provide actionable maintenance inspection guidance based on sensor symptoms."""
    joined = " ".join(explanations).lower()
    if fault_mode == "bearing_wear" or "vibration" in joined:
        if machine_id == "cooling-pump":
            return "Inspect pump impeller alignment, mechanical seal, and bearing housing lubrication."
        if machine_id == "production-conveyor":
            return "Check conveyor drive-roller bearings, belt tension, and gearbox coupling alignment."
        return "Inspect motor drive-end bearings, rotor balance, and shaft coupling alignment."
    if fault_mode == "overheating" or "temperature" in joined:
        if machine_id == "cooling-pump":
            return "Verify coolant intake flow, check for line blockage, and inspect heat exchanger valves."
        return "Check stator cooling airflow, inspect thermal sensors, and verify coolant jacket circulation."
    if fault_mode == "overload" or "torque" in joined or "speed" in joined:
        return "Inspect mechanical load on driven shaft, check for material jam, and verify VFD current draw."
    return "Verify sensor calibration and monitor telemetry for sustained multi-cycle drift."


def _generate_sensor_values(
    machine_id: str,
    fault_mode: str,
    prev_reading: Optional[Dict[str, float]] = None,
    rng: Optional[random.Random] = None,
) -> Dict[str, float]:
    """Generate a smooth, realistic simulated reading for the requested machine & fault mode."""
    r = rng or random
    profile = MACHINE_PROFILES[machine_id]
    nom = profile["nominal"]
    std = profile["std"]
    mult = FAULT_PATTERNS.get(fault_mode, FAULT_PATTERNS["none"])["multipliers"]

    target_temp = nom["temp_c"] * mult["temp_c"]
    target_vib = nom["vibration_mms"] * mult["vibration_mms"]
    target_rpm = nom["rpm"] * mult["rpm"]
    target_torque = nom["torque_nm"] * mult["torque_nm"]

    alpha = 0.62 if fault_mode == "none" else 0.72
    if prev_reading is not None:
        base_temp = prev_reading["temp_c"] + alpha * (target_temp - prev_reading["temp_c"])
        base_vib = prev_reading["vibration_mms"] + alpha * (target_vib - prev_reading["vibration_mms"])
        base_rpm = prev_reading["rpm"] + alpha * (target_rpm - prev_reading["rpm"])
        base_torque = prev_reading["torque_nm"] + alpha * (target_torque - prev_reading["torque_nm"])
    else:
        base_temp, base_vib, base_rpm, base_torque = target_temp, target_vib, target_rpm, target_torque

    jitter_scale = 0.85 if fault_mode == "none" else 1.15
    temp_c = round(max(15.0, base_temp + r.gauss(0.0, std["temp_c"] * jitter_scale)), 2)
    vibration_mms = round(max(0.2, base_vib + r.gauss(0.0, std["vibration_mms"] * jitter_scale)), 2)
    rpm = round(max(80.0, base_rpm + r.gauss(0.0, std["rpm"] * jitter_scale)), 1)
    torque_nm = round(max(5.0, base_torque + r.gauss(0.0, std["torque_nm"] * jitter_scale)), 2)

    return {
        "temp_c": temp_c,
        "vibration_mms": vibration_mms,
        "rpm": rpm,
        "torque_nm": torque_nm,
    }


def record_reading_and_predict(
    machine_id: str,
    temp_c: float,
    vibration_mms: float,
    rpm: float,
    torque_nm: float,
    fault_mode: str = "none",
    timestamp_iso: Optional[str] = None,
    create_alerts: bool = True,
) -> Dict[str, Any]:
    """Persist a sensor reading, run ML prediction, update machine status, and log smart alerts."""
    ts = timestamp_iso or utc_now_iso()
    pred = ml_engine.predict(machine_id, temp_c, vibration_mms, rpm, torque_nm)
    health_score = _compute_health_score(
        machine_id, temp_c, vibration_mms, rpm, torque_nm, pred["failure_probability"]
    )
    status = pred["risk_level"]
    if health_score < 50.0 and status != "critical":
        status = "critical"
    elif health_score < 76.0 and status == "normal":
        status = "warning"

    with get_connection() as conn:
        machine_row = conn.execute(
            "SELECT id, name, status AS prev_status FROM machines WHERE id = ?",
            (machine_id,),
        ).fetchone()
        if machine_row is None:
            raise ValueError(f"Unknown machine_id: {machine_id}")

        prev_status = machine_row["prev_status"]
        machine_name = machine_row["name"]

        cur = conn.execute(
            """
            INSERT INTO sensor_readings (
                machine_id, timestamp, temp_c, vibration_mms, rpm, torque_nm,
                health_score, status, fault_mode, is_simulated
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            """,
            (
                machine_id,
                ts,
                temp_c,
                vibration_mms,
                rpm,
                torque_nm,
                health_score,
                status,
                fault_mode,
            ),
        )
        reading_id = int(cur.lastrowid)

        pred_cur = conn.execute(
            """
            INSERT INTO predictions (
                reading_id, machine_id, timestamp, failure_probability, confidence,
                risk_level, is_anomaly, anomaly_score, model_version, explanations_json, disclaimer
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                reading_id,
                machine_id,
                ts,
                pred["failure_probability"],
                pred["confidence"],
                status,
                1 if pred["is_anomaly"] else 0,
                pred["anomaly_score"],
                pred["model_version"],
                json.dumps(pred["explanations"]),
                pred["disclaimer"],
            ),
        )
        prediction_id = int(pred_cur.lastrowid)

        conn.execute(
            """
            UPDATE machines
            SET status = ?, health_score = ?, updated_at = ?
            WHERE id = ?
            """,
            (status, health_score, ts, machine_id),
        )

        created_alert = None
        if create_alerts:
            should_alert = False
            alert_title = ""
            if status in ("warning", "critical"):
                if prev_status != status:
                    should_alert = True
                else:
                    last_alert = conn.execute(
                        """
                        SELECT timestamp FROM alerts
                        WHERE machine_id = ? AND severity = ?
                        ORDER BY id DESC LIMIT 1
                        """,
                        (machine_id, status),
                    ).fetchone()
                    if last_alert is None:
                        should_alert = True
                    else:
                        try:
                            last_dt = datetime.fromisoformat(last_alert["timestamp"])
                            curr_dt = datetime.fromisoformat(ts)
                            if (curr_dt - last_dt).total_seconds() >= ALERT_COOLDOWN_SECONDS:
                                should_alert = True
                        except ValueError:
                            should_alert = False

                fault_label = FAULT_PATTERNS.get(fault_mode, {}).get("label", "Abnormal Telemetry")
                alert_title = (
                    f"Critical Failure Risk ({fault_label})"
                    if status == "critical"
                    else f"Early Degradation Warning ({fault_label})"
                )
            elif status == "normal" and prev_status in ("warning", "critical"):
                should_alert = True
                alert_title = "Machine Returned to Normal Operating Envelope"

            if should_alert:
                abnormal_summary = pred["explanations"][0] if pred["explanations"] else (
                    f"Temp {temp_c:.1f}°C | Vib {vibration_mms:.2f} mm/s | {rpm:.0f} RPM | {torque_nm:.1f} Nm"
                )
                inspection = (
                    "No corrective inspection needed; routine telemetry nominal."
                    if status == "normal"
                    else _recommended_inspection(machine_id, fault_mode, pred["explanations"])
                )
                alert_cur = conn.execute(
                    """
                    INSERT INTO alerts (
                        machine_id, machine_name, reading_id, timestamp, severity,
                        title, abnormal_reading, recommended_inspection,
                        failure_probability, acknowledged, feedback_status
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
                    """,
                    (
                        machine_id,
                        machine_name,
                        reading_id,
                        ts,
                        status,
                        alert_title,
                        abnormal_summary,
                        inspection,
                        pred["failure_probability"],
                        1 if status == "normal" else 0,
                    ),
                )
                created_alert = {"id": int(alert_cur.lastrowid), "severity": status, "title": alert_title}

    return {
        "reading": {
            "id": reading_id,
            "machine_id": machine_id,
            "timestamp": ts,
            "temp_c": temp_c,
            "vibration_mms": vibration_mms,
            "rpm": rpm,
            "torque_nm": torque_nm,
            "health_score": health_score,
            "status": status,
            "fault_mode": fault_mode,
            "is_simulated": True,
        },
        "prediction": {**pred, "id": prediction_id, "reading_id": reading_id, "risk_level": status},
        "alert": created_alert,
    }


def seed_initial_history() -> None:
    """Populate realistic baseline history on first launch if SQLite has no readings yet."""
    with get_connection() as conn:
        count = conn.execute("SELECT COUNT(*) AS c FROM sensor_readings").fetchone()["c"]
        if count > 0:
            return

    rng = random.Random(2026)
    now = datetime.now(timezone.utc)
    steps = 16

    for machine_id in MACHINE_PROFILES:
        prev: Optional[Dict[str, float]] = None
        for step in range(steps):
            ts = (now - timedelta(minutes=(steps - step) * 2)).isoformat()
            # Give cooling-pump a brief mild warning episode mid-history so sample alerts & analytics are rich
            if machine_id == "cooling-pump" and step in (11, 12):
                fault_mode = "sensor_spike"
            else:
                fault_mode = "none"

            vals = _generate_sensor_values(machine_id, fault_mode, prev_reading=prev, rng=rng)
            prev = vals
            record_reading_and_predict(
                machine_id=machine_id,
                temp_c=vals["temp_c"],
                vibration_mms=vals["vibration_mms"],
                rpm=vals["rpm"],
                torque_nm=vals["torque_nm"],
                fault_mode=fault_mode,
                timestamp_iso=ts,
                create_alerts=(machine_id == "cooling-pump" and step in (11, 13)) or (
                    machine_id == "industrial-motor" and step == steps - 1
                ),
            )

    with get_connection() as conn:
        conn.execute(
            "UPDATE simulator_state SET tick_count = ?, updated_at = ? WHERE id = 1",
            (steps, utc_now_iso()),
        )


def step_simulation(machine_id: Optional[str] = None, force_run: bool = False) -> List[Dict[str, Any]]:
    """Advance simulation by one tick for either one machine or all active machines."""
    with get_connection() as conn:
        sim_row = conn.execute("SELECT * FROM simulator_state WHERE id = 1").fetchone()
        if not force_run and (sim_row is None or sim_row["is_running"] == 0):
            return []

        if machine_id:
            machines = conn.execute(
                "SELECT * FROM machines WHERE id = ?",
                (machine_id,),
            ).fetchall()
        else:
            machines = conn.execute(
                "SELECT * FROM machines WHERE is_simulating = 1 ORDER BY id ASC"
            ).fetchall()

        prev_by_machine: Dict[str, Optional[Dict[str, float]]] = {}
        for m in machines:
            last = conn.execute(
                """
                SELECT temp_c, vibration_mms, rpm, torque_nm
                FROM sensor_readings
                WHERE machine_id = ?
                ORDER BY id DESC LIMIT 1
                """,
                (m["id"],),
            ).fetchone()
            prev_by_machine[m["id"]] = dict(last) if last else None

    results: List[Dict[str, Any]] = []
    for m in machines:
        mid = m["id"]
        if not force_run and m["is_simulating"] == 0:
            continue
        fault_mode = m["active_fault"]
        vals = _generate_sensor_values(mid, fault_mode, prev_reading=prev_by_machine[mid])
        res = record_reading_and_predict(
            machine_id=mid,
            temp_c=vals["temp_c"],
            vibration_mms=vals["vibration_mms"],
            rpm=vals["rpm"],
            torque_nm=vals["torque_nm"],
            fault_mode=fault_mode,
        )
        results.append(res)

    if results:
        with get_connection() as conn:
            conn.execute(
                "UPDATE simulator_state SET tick_count = tick_count + 1, updated_at = ? WHERE id = 1",
                (utc_now_iso(),),
            )
    return results


async def run_background_simulator(stop_event: asyncio.Event) -> None:
    """Async background loop ticking the live simulator while running."""
    while not stop_event.is_set():
        interval = SIMULATOR_INTERVAL_SECONDS
        try:
            with get_connection() as conn:
                row = conn.execute("SELECT is_running, interval_seconds FROM simulator_state WHERE id = 1").fetchone()
                interval = float(row["interval_seconds"]) if row else SIMULATOR_INTERVAL_SECONDS
        except Exception:
            pass

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=max(1.0, interval))
            break
        except asyncio.TimeoutError:
            pass

        try:
            await asyncio.to_thread(step_simulation, None, False)
        except Exception:
            continue
