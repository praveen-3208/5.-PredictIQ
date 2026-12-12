"""Configuration, machine baseline profiles, fault definitions, and thresholds."""

import os
from pathlib import Path
from typing import Dict, Any, List, Optional

BASE_DIR = Path(__file__).resolve().parent.parent

_env_data_dir = os.getenv("PREDICTIQ_DATA_DIR", "").strip()
DATA_DIR = Path(_env_data_dir) if _env_data_dir else (BASE_DIR / "data")

_env_models_dir = os.getenv("PREDICTIQ_MODELS_DIR", "").strip()
MODELS_DIR = Path(_env_models_dir) if _env_models_dir else (
    (DATA_DIR / "models") if _env_data_dir else (BASE_DIR / "models")
)

_env_db_path = os.getenv("PREDICTIQ_DB_PATH", "").strip()
DB_PATH = Path(_env_db_path) if _env_db_path else (DATA_DIR / "predictiq.db")

DEFAULT_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]


def get_cors_origins() -> List[str]:
    """Return allowed CORS origins from CORS_ORIGINS env var or local dev defaults."""
    raw = os.getenv("CORS_ORIGINS", "").strip()
    if not raw:
        return DEFAULT_CORS_ORIGINS
    origins = [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]
    return origins or DEFAULT_CORS_ORIGINS


def get_cors_origin_regex() -> Optional[str]:
    """Return optional CORS origin regex (e.g. for Vercel preview deployments)."""
    regex = os.getenv("CORS_ORIGIN_REGEX", "").strip()
    return regex or None

SIMULATION_DISCLAIMER = (
    "Simulated failure risk estimate generated from synthetic sensor profiles and "
    "operator feedback — not a verified real-world failure probability."
)

RETRAIN_FEEDBACK_THRESHOLD = 4
SIMULATOR_INTERVAL_SECONDS = 3.0
ALERT_COOLDOWN_SECONDS = 25

MACHINE_PROFILES: Dict[str, Dict[str, Any]] = {
    "industrial-motor": {
        "id": "industrial-motor",
        "name": "Industrial Motor",
        "code": "MTR-01",
        "type": "150 kW Induction Drive Motor",
        "location": "Bay A · Main Drive Line",
        "description": "Primary three-phase induction motor driving the high-load extrusion shaft.",
        "nominal": {
            "temp_c": 62.0,
            "vibration_mms": 2.1,
            "rpm": 1480.0,
            "torque_nm": 185.0,
        },
        "std": {
            "temp_c": 2.2,
            "vibration_mms": 0.25,
            "rpm": 14.0,
            "torque_nm": 6.5,
        },
        "limits": {
            "temp_warning": 78.0,
            "temp_critical": 90.0,
            "vibration_warning": 4.5,
            "vibration_critical": 6.8,
            "rpm_low_warning": 1340.0,
            "rpm_low_critical": 1200.0,
            "torque_warning": 225.0,
            "torque_critical": 255.0,
        },
    },
    "cooling-pump": {
        "id": "cooling-pump",
        "name": "Cooling Pump",
        "code": "PMP-02",
        "type": "Centrifugal Coolant Pump",
        "location": "Bay B · Thermal Loop",
        "description": "Closed-loop centrifugal pump circulating chilled glycol to motor jackets.",
        "nominal": {
            "temp_c": 46.0,
            "vibration_mms": 1.6,
            "rpm": 2920.0,
            "torque_nm": 78.0,
        },
        "std": {
            "temp_c": 1.8,
            "vibration_mms": 0.20,
            "rpm": 22.0,
            "torque_nm": 3.5,
        },
        "limits": {
            "temp_warning": 62.0,
            "temp_critical": 74.0,
            "vibration_warning": 3.6,
            "vibration_critical": 5.5,
            "rpm_low_warning": 2650.0,
            "rpm_low_critical": 2400.0,
            "torque_warning": 98.0,
            "torque_critical": 115.0,
        },
    },
    "production-conveyor": {
        "id": "production-conveyor",
        "name": "Production Conveyor",
        "code": "CNV-03",
        "type": "Heavy-Duty Belt & Gearbox",
        "location": "Bay C · Assembly Line",
        "description": "Variable-speed palletized conveyor belt transporting machined assemblies.",
        "nominal": {
            "temp_c": 52.0,
            "vibration_mms": 1.9,
            "rpm": 620.0,
            "torque_nm": 240.0,
        },
        "std": {
            "temp_c": 2.0,
            "vibration_mms": 0.22,
            "rpm": 8.5,
            "torque_nm": 9.0,
        },
        "limits": {
            "temp_warning": 68.0,
            "temp_critical": 80.0,
            "vibration_warning": 4.1,
            "vibration_critical": 6.2,
            "rpm_low_warning": 550.0,
            "rpm_low_critical": 480.0,
            "torque_warning": 295.0,
            "torque_critical": 335.0,
        },
    },
}

FAULT_PATTERNS: Dict[str, Dict[str, Any]] = {
    "none": {
        "label": "Healthy / Nominal",
        "description": "Normal operating envelope with natural stochastic sensor jitter.",
        "multipliers": {"temp_c": 1.0, "vibration_mms": 1.0, "rpm": 1.0, "torque_nm": 1.0},
    },
    "bearing_wear": {
        "label": "Bearing Wear (Simulated Fault)",
        "description": "Progressive rotor/bearing degradation: sharp vibration surge, elevated friction heat, mild RPM drag.",
        "multipliers": {"temp_c": 1.36, "vibration_mms": 3.15, "rpm": 0.91, "torque_nm": 1.14},
    },
    "overheating": {
        "label": "Thermal Overheating (Simulated Fault)",
        "description": "Cooling starvation or winding heat buildup: high temperature rise and elevated vibration.",
        "multipliers": {"temp_c": 1.56, "vibration_mms": 1.85, "rpm": 0.94, "torque_nm": 1.18},
    },
    "overload": {
        "label": "Mechanical Overload (Simulated Fault)",
        "description": "Excessive shaft load: high torque spike, significant RPM sag, rising thermal load.",
        "multipliers": {"temp_c": 1.32, "vibration_mms": 2.35, "rpm": 0.79, "torque_nm": 1.44},
    },
    "sensor_spike": {
        "label": "Transient Sensor Spike (Simulated Anomaly)",
        "description": "Short-lived isolated vibration/thermal spike useful for testing anomaly detection & false-alarm feedback.",
        "multipliers": {"temp_c": 1.18, "vibration_mms": 2.55, "rpm": 0.98, "torque_nm": 1.05},
    },
}
