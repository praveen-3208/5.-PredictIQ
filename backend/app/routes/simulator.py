"""Live sensor simulator & fault injection REST endpoints."""

from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, Body

from ..config import FAULT_PATTERNS
from ..database import get_connection, utc_now_iso
from ..schemas import FaultInjectionRequest, SimulatorTickRequest, SimulatorToggleRequest
from ..simulator import step_simulation

router = APIRouter(prefix="/api/simulator", tags=["Simulator"])


def _get_status_payload() -> Dict[str, Any]:
    with get_connection() as conn:
        sim = conn.execute("SELECT * FROM simulator_state WHERE id = 1").fetchone()
        machines = conn.execute(
            "SELECT id, name, code, status, health_score, active_fault, is_simulating, updated_at FROM machines ORDER BY code ASC"
        ).fetchall()
        total_readings = conn.execute("SELECT COUNT(*) AS c FROM sensor_readings").fetchone()["c"]

    return {
        "is_running": bool(sim["is_running"]) if sim else False,
        "interval_seconds": sim["interval_seconds"] if sim else 3.0,
        "tick_count": sim["tick_count"] if sim else 0,
        "total_readings_stored": total_readings,
        "updated_at": sim["updated_at"] if sim else utc_now_iso(),
        "available_faults": [
            {"id": k, "label": v["label"], "description": v["description"]}
            for k, v in FAULT_PATTERNS.items()
        ],
        "machines": [
            {
                "id": m["id"],
                "name": m["name"],
                "code": m["code"],
                "status": m["status"],
                "health_score": m["health_score"],
                "active_fault": m["active_fault"],
                "is_simulating": bool(m["is_simulating"]),
                "updated_at": m["updated_at"],
            }
            for m in machines
        ],
    }


@router.get("/status")
def get_simulator_status() -> Dict[str, Any]:
    """Return global and per-machine simulator state."""
    return _get_status_payload()


@router.post("/start")
def start_simulator(payload: Optional[SimulatorToggleRequest] = Body(default=None)) -> Dict[str, Any]:
    """Start live simulation globally or for an individual machine."""
    now = utc_now_iso()
    machine_id = payload.machine_id if payload else None
    with get_connection() as conn:
        if machine_id:
            conn.execute(
                "UPDATE machines SET is_simulating = 1, updated_at = ? WHERE id = ?",
                (now, machine_id),
            )
            conn.execute(
                "UPDATE simulator_state SET is_running = 1, updated_at = ? WHERE id = 1",
                (now,),
            )
        else:
            conn.execute("UPDATE machines SET is_simulating = 1, updated_at = ?", (now,))
            conn.execute(
                "UPDATE simulator_state SET is_running = 1, updated_at = ? WHERE id = 1",
                (now,),
            )
    return _get_status_payload()


@router.post("/pause")
def pause_simulator(payload: Optional[SimulatorToggleRequest] = Body(default=None)) -> Dict[str, Any]:
    """Pause live simulation globally or for an individual machine."""
    now = utc_now_iso()
    machine_id = payload.machine_id if payload else None
    with get_connection() as conn:
        if machine_id:
            conn.execute(
                "UPDATE machines SET is_simulating = 0, updated_at = ? WHERE id = ?",
                (now, machine_id),
            )
        else:
            conn.execute(
                "UPDATE simulator_state SET is_running = 0, updated_at = ? WHERE id = 1",
                (now,),
            )
    return _get_status_payload()


@router.post("/tick")
def trigger_simulation_tick(payload: Optional[SimulatorTickRequest] = Body(default=None)) -> Dict[str, Any]:
    """Generate immediate simulated sensor reading(s), run AI prediction, and save to SQLite."""
    machine_id = payload.machine_id if payload else None
    count = payload.count if payload else 1
    generated = []
    for _ in range(count):
        generated.extend(step_simulation(machine_id=machine_id, force_run=True))

    return {
        "generated_count": len(generated),
        "results": generated,
        "simulator": _get_status_payload(),
    }


@router.post("/fault")
def inject_fault(payload: FaultInjectionRequest) -> Dict[str, Any]:
    """Apply or clear a simulated fault mode on a specific machine and generate an immediate reading."""
    now = utc_now_iso()
    with get_connection() as conn:
        conn.execute(
            "UPDATE machines SET active_fault = ?, is_simulating = 1, updated_at = ? WHERE id = ?",
            (payload.fault_mode, now, payload.machine_id),
        )
    # Generate two immediate ticks so the abnormal pattern reflects right away in charts & alerts
    generated = step_simulation(machine_id=payload.machine_id, force_run=True)
    return {
        "machine_id": payload.machine_id,
        "fault_mode": payload.fault_mode,
        "latest": generated[-1] if generated else None,
        "simulator": _get_status_payload(),
    }


@router.post("/reset")
def reset_all_faults() -> Dict[str, Any]:
    """Clear all simulated faults and return all machines to nominal simulation."""
    now = utc_now_iso()
    with get_connection() as conn:
        conn.execute(
            "UPDATE machines SET active_fault = 'none', is_simulating = 1, updated_at = ?",
            (now,),
        )
    generated = step_simulation(machine_id=None, force_run=True)
    return {
        "message": "All simulated machines reset to healthy nominal operation.",
        "generated_count": len(generated),
        "simulator": _get_status_payload(),
    }
