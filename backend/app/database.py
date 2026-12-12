"""SQLite database initialization, thread-safe connection management, and helpers."""

from __future__ import annotations

import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator, Optional

from .config import DB_PATH, MACHINE_PROFILES, SIMULATOR_INTERVAL_SECONDS

_db_lock = threading.RLock()
_active_db_path: Path = DB_PATH


def set_db_path(path: Path) -> None:
    """Override the SQLite database path (primarily for isolated testing)."""
    global _active_db_path
    _active_db_path = path


def get_db_path() -> Path:
    """Return the active SQLite database path."""
    return _active_db_path


def utc_now_iso() -> str:
    """Return the current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def get_connection(db_path: Optional[Path] = None) -> Iterator[sqlite3.Connection]:
    """Yield a thread-safe SQLite connection configured with row_factory."""
    target = db_path or _active_db_path
    target.parent.mkdir(parents=True, exist_ok=True)
    with _db_lock:
        conn = sqlite3.connect(str(target), check_same_thread=False, timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA journal_mode = WAL;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def init_db(db_path: Optional[Path] = None) -> None:
    """Create all SQLite tables and ensure baseline machine & simulator rows exist."""
    target_path = db_path or _active_db_path
    target_path.parent.mkdir(parents=True, exist_ok=True)
    with get_connection(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS machines (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                code TEXT NOT NULL,
                type TEXT NOT NULL,
                location TEXT NOT NULL,
                description TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'normal',
                health_score REAL NOT NULL DEFAULT 95.0,
                active_fault TEXT NOT NULL DEFAULT 'none',
                is_simulating INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sensor_readings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                machine_id TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                temp_c REAL NOT NULL,
                vibration_mms REAL NOT NULL,
                rpm REAL NOT NULL,
                torque_nm REAL NOT NULL,
                health_score REAL NOT NULL,
                status TEXT NOT NULL,
                fault_mode TEXT NOT NULL DEFAULT 'none',
                is_simulated INTEGER NOT NULL DEFAULT 1,
                FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_readings_machine_ts
                ON sensor_readings(machine_id, id DESC);

            CREATE TABLE IF NOT EXISTS predictions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                reading_id INTEGER NOT NULL,
                machine_id TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                failure_probability REAL NOT NULL,
                confidence REAL NOT NULL,
                risk_level TEXT NOT NULL,
                is_anomaly INTEGER NOT NULL,
                anomaly_score REAL NOT NULL,
                model_version TEXT NOT NULL,
                explanations_json TEXT NOT NULL,
                disclaimer TEXT NOT NULL,
                FOREIGN KEY (reading_id) REFERENCES sensor_readings(id) ON DELETE CASCADE,
                FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_predictions_machine_id
                ON predictions(machine_id, id DESC);

            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                machine_id TEXT NOT NULL,
                machine_name TEXT NOT NULL,
                reading_id INTEGER,
                timestamp TEXT NOT NULL,
                severity TEXT NOT NULL,
                title TEXT NOT NULL,
                abnormal_reading TEXT NOT NULL,
                recommended_inspection TEXT NOT NULL,
                failure_probability REAL NOT NULL,
                acknowledged INTEGER NOT NULL DEFAULT 0,
                feedback_status TEXT NOT NULL DEFAULT 'pending',
                FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE,
                FOREIGN KEY (reading_id) REFERENCES sensor_readings(id) ON DELETE SET NULL
            );

            CREATE INDEX IF NOT EXISTS idx_alerts_ts
                ON alerts(id DESC);

            CREATE TABLE IF NOT EXISTS feedback (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                alert_id INTEGER NOT NULL,
                machine_id TEXT NOT NULL,
                reading_id INTEGER,
                label TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                used_in_retrain INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (alert_id) REFERENCES alerts(id) ON DELETE CASCADE,
                FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS model_versions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                version TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL,
                trigger_reason TEXT NOT NULL,
                training_samples INTEGER NOT NULL,
                feedback_samples INTEGER NOT NULL,
                accuracy REAL NOT NULL,
                precision_score REAL NOT NULL,
                recall_score REAL NOT NULL,
                f1_score REAL NOT NULL,
                roc_auc REAL NOT NULL,
                improved INTEGER NOT NULL DEFAULT 0,
                evaluation_summary TEXT NOT NULL,
                is_active INTEGER NOT NULL DEFAULT 0,
                model_path TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS simulator_state (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                is_running INTEGER NOT NULL DEFAULT 1,
                interval_seconds REAL NOT NULL DEFAULT 3.0,
                tick_count INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            );
            """
        )

        now = utc_now_iso()
        for machine_id, profile in MACHINE_PROFILES.items():
            conn.execute(
                """
                INSERT OR IGNORE INTO machines (
                    id, name, code, type, location, description,
                    status, health_score, active_fault, is_simulating, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'normal', 96.0, 'none', 1, ?)
                """,
                (
                    machine_id,
                    profile["name"],
                    profile["code"],
                    profile["type"],
                    profile["location"],
                    profile["description"],
                    now,
                ),
            )

        conn.execute(
            """
            INSERT OR IGNORE INTO simulator_state (id, is_running, interval_seconds, tick_count, updated_at)
            VALUES (1, 1, ?, 0, ?)
            """,
            (SIMULATOR_INTERVAL_SECONDS, now),
        )
