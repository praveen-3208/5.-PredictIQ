"""End-to-end API and quality verification tests for PredictIQ backend."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sklearn.ensemble import IsolationForest, RandomForestClassifier

from app.database import get_connection, set_db_path
from app.main import app
from app.ml_engine import ml_engine


@pytest.fixture()
def isolated_env(tmp_path: Path):
    test_db = tmp_path / "test_predictiq.db"
    test_models = tmp_path / "models"
    set_db_path(test_db)
    ml_engine.models_dir = test_models
    ml_engine.classifier = None
    ml_engine.anomaly_detector = None
    ml_engine.active_version = "v1.0.0"
    return test_db, test_models


@pytest.fixture()
def client(isolated_env):
    with TestClient(app) as tc:
        tc.post("/api/simulator/pause")
        yield tc


def test_health_and_overview(client: TestClient):
    root = client.get("/")
    assert root.status_code == 200
    assert root.json()["service"] == "PredictIQ API"

    res = client.get("/api/health")
    assert res.status_code == 200
    health_body = res.json()
    assert health_body["status"] == "ok"
    assert health_body["database"] == "ok"
    assert health_body["model_ready"] is True

    alias = client.get("/health")
    assert alias.status_code == 200
    assert alias.json()["status"] == "ok"

    ov = client.get("/api/overview")
    assert ov.status_code == 200
    data = ov.json()
    assert data["kpis"]["total_machines"] == 3
    assert len(data["machines"]) == 3
    assert len(data["live_series"]) > 0
    assert "not a verified real-world" in data["disclaimer"].lower()


def test_machines_and_detail(client: TestClient):
    res = client.get("/api/machines")
    assert res.status_code == 200
    machines = res.json()
    ids = {m["id"] for m in machines}
    assert ids == {"industrial-motor", "cooling-pump", "production-conveyor"}

    detail = client.get("/api/machines/industrial-motor")
    assert detail.status_code == 200
    payload = detail.json()
    assert payload["machine"]["name"] == "Industrial Motor"
    assert len(payload["timeline"]) >= 10

    missing = client.get("/api/machines/nonexistent")
    assert missing.status_code == 404

    readings = client.get("/api/machines/cooling-pump/readings?limit=12")
    assert readings.status_code == 200
    assert len(readings.json()) <= 12


def test_ml_models_random_forest_and_isolation_forest(client: TestClient):
    assert isinstance(ml_engine.classifier.named_steps["clf"], RandomForestClassifier)
    assert isinstance(ml_engine.anomaly_detector.named_steps["iso"], IsolationForest)

    # Nominal reading -> low risk, not an anomaly
    nom_res = client.post(
        "/api/predictions/evaluate",
        json={
            "machine_id": "cooling-pump",
            "temp_c": 46.0,
            "vibration_mms": 1.6,
            "rpm": 2920.0,
            "torque_nm": 78.0,
        },
    )
    assert nom_res.status_code == 200
    nom_body = nom_res.json()
    assert nom_body["failure_probability"] < 0.25
    assert nom_body["is_anomaly"] is False
    assert 0.45 <= nom_body["confidence"] <= 0.99

    # Severe abnormal reading -> high risk and IsolationForest anomaly flagged
    fault_res = client.post(
        "/api/predictions/evaluate",
        json={
            "machine_id": "industrial-motor",
            "temp_c": 102.0,
            "vibration_mms": 9.2,
            "rpm": 1180.0,
            "torque_nm": 255.0,
        },
    )
    assert fault_res.status_code == 200
    fault_body = fault_res.json()
    assert fault_body["failure_probability"] > 0.70
    assert fault_body["risk_level"] == "critical"
    assert fault_body["is_anomaly"] is True
    assert len(fault_body["explanations"]) >= 2


def test_predictions_and_validation(client: TestClient):
    res = client.get("/api/predictions?limit=10")
    assert res.status_code == 200
    assert len(res.json()) > 0

    eval_bad = client.post(
        "/api/predictions/evaluate",
        json={
            "machine_id": "industrial-motor",
            "temp_c": 999.0,
            "vibration_mms": -2.0,
            "rpm": 1400.0,
            "torque_nm": 180.0,
        },
    )
    assert eval_bad.status_code == 422


def test_simulator_controls_and_error_cases(client: TestClient):
    status = client.get("/api/simulator/status")
    assert status.status_code == 200
    assert status.json()["is_running"] is False

    # Per-machine start & pause
    start_m = client.post("/api/simulator/start", json={"machine_id": "cooling-pump"})
    assert start_m.status_code == 200
    assert start_m.json()["is_running"] is True

    pause_m = client.post("/api/simulator/pause", json={"machine_id": "cooling-pump"})
    assert pause_m.status_code == 200
    pump_state = next(m for m in pause_m.json()["machines"] if m["id"] == "cooling-pump")
    assert pump_state["is_simulating"] is False

    # Global start then pause
    assert client.post("/api/simulator/start").status_code == 200
    assert client.post("/api/simulator/pause").json()["is_running"] is False

    # Error handling for non-existent alerts & invalid inputs
    assert client.post("/api/alerts/999999/acknowledge").status_code == 404
    assert (
        client.post(
            "/api/feedback",
            json={"alert_id": 999999, "label": "real_failure", "notes": "missing"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/simulator/fault",
            json={"machine_id": "industrial-motor", "fault_mode": "invalid_fault"},
        ).status_code
        == 422
    )


def test_feedback_queue_reset_only_after_successful_retraining(client: TestClient):
    # Generate 4 distinct alerts across machines/faults
    faults = [
        ("industrial-motor", "bearing_wear"),
        ("cooling-pump", "overheating"),
        ("production-conveyor", "overload"),
        ("industrial-motor", "overheating"),
    ]
    for machine_id, fault_mode in faults:
        res = client.post(
            "/api/simulator/fault",
            json={"machine_id": machine_id, "fault_mode": fault_mode},
        )
        assert res.status_code == 200

    alerts_res = client.get("/api/alerts?limit=50")
    assert alerts_res.status_code == 200
    pending_alerts = [
        a for a in alerts_res.json()["alerts"]
        if a["feedback_status"] == "pending" and a["severity"] in ("warning", "critical")
    ]
    assert len(pending_alerts) >= 4

    # 1. Submit 2 feedbacks (below threshold=4)
    for idx in range(2):
        fb = client.post(
            "/api/feedback",
            json={
                "alert_id": pending_alerts[idx]["id"],
                "label": "real_failure" if idx == 0 else "false_alarm",
                "notes": f"Batch 1 sample {idx}",
            },
        )
        assert fb.status_code == 200
        assert fb.json()["auto_retrain"] is None
        assert fb.json()["pending_for_retrain"] == idx + 1

    # Duplicate submission on same alert must be rejected (409) and not affect queue
    dup = client.post(
        "/api/feedback",
        json={"alert_id": pending_alerts[0]["id"], "label": "false_alarm"},
    )
    assert dup.status_code == 409

    # Attempt non-forced retrain below threshold -> must NOT retrain or reset queue
    retrain_blocked = client.post("/api/models/retrain", json={"force": False})
    assert retrain_blocked.status_code == 200
    assert retrain_blocked.json()["retrained"] is False
    assert retrain_blocked.json()["pending_feedback"] == 2

    fb_list = client.get("/api/feedback").json()
    assert fb_list["pending_for_retrain"] == 2

    # 2. Submit 3rd feedback -> still below threshold
    fb3 = client.post(
        "/api/feedback",
        json={"alert_id": pending_alerts[2]["id"], "label": "real_failure", "notes": "Sample 3"},
    )
    assert fb3.status_code == 200
    assert fb3.json()["pending_for_retrain"] == 3
    assert fb3.json()["auto_retrain"] is None

    # 3. Submit 4th feedback -> automatically triggers retraining and resets queue ONLY after success
    fb4 = client.post(
        "/api/feedback",
        json={"alert_id": pending_alerts[3]["id"], "label": "false_alarm", "notes": "Sample 4"},
    )
    assert fb4.status_code == 200
    fb4_body = fb4.json()
    assert fb4_body["auto_retrain"] is not None
    assert fb4_body["auto_retrain"]["retrained"] is True
    assert fb4_body["auto_retrain"]["promoted"] is True
    assert fb4_body["pending_for_retrain"] == 0

    # Verify model version & evaluation metrics persisted in SQLite
    models_data = client.get("/api/models").json()
    assert models_data["pending_for_retrain"] == 0
    assert len(models_data["versions"]) >= 2
    active = models_data["active_model"]
    assert active["version"] == fb4_body["auto_retrain"]["version"]
    assert active["feedback_samples"] == 4
    for metric_key in ("accuracy", "precision_score", "recall_score", "f1_score", "roc_auc"):
        assert 0.0 <= active[metric_key] <= 1.0

    # Reset all faults
    assert client.post("/api/simulator/reset").status_code == 200


def test_feedback_queue_not_reset_on_rejected_retrain(client: TestClient, monkeypatch):
    # Generate an alert and submit 1 feedback item
    client.post(
        "/api/simulator/fault",
        json={"machine_id": "cooling-pump", "fault_mode": "bearing_wear"},
    )
    alerts = client.get("/api/alerts?limit=20").json()["alerts"]
    pending_alert = next(a for a in alerts if a["feedback_status"] == "pending" and a["severity"] != "normal")

    fb = client.post(
        "/api/feedback",
        json={"alert_id": pending_alert["id"], "label": "real_failure", "notes": "Verify queue preservation"},
    )
    assert fb.status_code == 200
    assert fb.json()["pending_for_retrain"] == 1

    # Simulate a candidate model regression (candidate F1 drops below active F1)
    orig_eval = ml_engine._evaluate_model
    calls = {"n": 0}

    def fake_eval(model, X_eval, y_eval):
        calls["n"] += 1
        if calls["n"] == 1:
            return {"accuracy": 0.99, "precision": 0.99, "recall": 0.99, "f1": 0.99, "roc_auc": 0.99}
        return {"accuracy": 0.80, "precision": 0.80, "recall": 0.80, "f1": 0.80, "roc_auc": 0.80}

    monkeypatch.setattr(ml_engine, "_evaluate_model", fake_eval)
    retrain_res = client.post("/api/models/retrain", json={"force": True}).json()
    monkeypatch.setattr(ml_engine, "_evaluate_model", orig_eval)

    assert retrain_res["retrained"] is True
    assert retrain_res["promoted"] is False
    # Queue must NOT be reset when candidate was rejected
    assert client.get("/api/feedback").json()["pending_for_retrain"] == 1


def test_sqlite_persistence_across_restart(isolated_env):
    # First lifespan: generate ticks & verify exact reading IDs persist across restart
    with TestClient(app) as tc1:
        tc1.post("/api/simulator/pause")
        before = tc1.get("/api/simulator/status").json()["total_readings_stored"]
        tick_res = tc1.post("/api/simulator/tick", json={"machine_id": "industrial-motor", "count": 2}).json()
        created_ids = [item["reading"]["id"] for item in tick_res["results"]]
        after_first = tc1.get("/api/simulator/status").json()["total_readings_stored"]
        assert after_first == before + 2

    # Second lifespan pointing to same SQLite DB: verify persisted readings & models reload
    ml_engine.classifier = None
    ml_engine.anomaly_detector = None
    with TestClient(app) as tc2:
        tc2.post("/api/simulator/pause")
        persisted = tc2.get("/api/simulator/status").json()["total_readings_stored"]
        assert persisted >= after_first
        motor_readings = tc2.get("/api/machines/industrial-motor/readings?limit=10").json()
        persisted_ids = {r["id"] for r in motor_readings}
        for cid in created_ids:
            assert cid in persisted_ids


def test_analytics_and_csv_export(client: TestClient):
    an_res = client.get("/api/analytics?limit=30")
    assert an_res.status_code == 200
    data = an_res.json()
    assert len(data["comparison"]) == 3
    assert len(data["trends"]) > 0

    csv_res = client.get("/api/analytics/export")
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    lines = csv_res.text.strip().splitlines()
    assert len(lines) > 5
    assert "machine_code" in lines[0]


def test_cors_env_parsing(monkeypatch):
    from app.config import get_cors_origin_regex, get_cors_origins, DEFAULT_CORS_ORIGINS

    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    monkeypatch.delenv("CORS_ORIGIN_REGEX", raising=False)
    assert get_cors_origins() == DEFAULT_CORS_ORIGINS
    assert get_cors_origin_regex() is None

    monkeypatch.setenv("CORS_ORIGINS", "https://predictiq.vercel.app/, http://localhost:5173 ")
    monkeypatch.setenv("CORS_ORIGIN_REGEX", r"https://.*\.vercel\.app")
    assert get_cors_origins() == ["https://predictiq.vercel.app", "http://localhost:5173"]
    assert get_cors_origin_regex() == r"https://.*\.vercel\.app"
