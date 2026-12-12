"""Scikit-learn Predictive Maintenance & Anomaly Detection Engine."""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from .config import (
    MACHINE_PROFILES,
    MODELS_DIR,
    RETRAIN_FEEDBACK_THRESHOLD,
    SIMULATION_DISCLAIMER,
)
from .database import get_connection, utc_now_iso

FEATURE_NAMES = [
    "temp_ratio",
    "vib_ratio",
    "rpm_ratio",
    "torque_ratio",
    "temp_z",
    "vib_z",
    "rpm_z",
    "torque_z",
]


def extract_features(
    machine_id: str, temp_c: float, vibration_mms: float, rpm: float, torque_nm: float
) -> np.ndarray:
    """Transform raw sensor readings into machine-normalized feature vectors."""
    profile = MACHINE_PROFILES[machine_id]
    nom = profile["nominal"]
    std = profile["std"]

    temp_ratio = temp_c / nom["temp_c"]
    vib_ratio = vibration_mms / nom["vibration_mms"]
    rpm_ratio = rpm / nom["rpm"]
    torque_ratio = torque_nm / nom["torque_nm"]

    temp_z = (temp_c - nom["temp_c"]) / std["temp_c"]
    vib_z = (vibration_mms - nom["vibration_mms"]) / std["vibration_mms"]
    rpm_z = (rpm - nom["rpm"]) / std["rpm"]
    torque_z = (torque_nm - nom["torque_nm"]) / std["torque_nm"]

    return np.array(
        [temp_ratio, vib_ratio, rpm_ratio, torque_ratio, temp_z, vib_z, rpm_z, torque_z],
        dtype=np.float64,
    )


def _generate_synthetic_dataset(seed: int = 42, n_per_class: int = 450) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Generate deterministic simulated sensor feature samples for training & holdout testing.

    Returns (X, y, X_healthy_only).
    """
    rng = np.random.default_rng(seed)
    machine_ids = list(MACHINE_PROFILES.keys())
    X_list: List[np.ndarray] = []
    y_list: List[int] = []
    X_healthy: List[np.ndarray] = []

    # 1. Healthy samples (label = 0)
    for _ in range(n_per_class):
        mid = machine_ids[int(rng.integers(0, len(machine_ids)))]
        nom = MACHINE_PROFILES[mid]["nominal"]
        std = MACHINE_PROFILES[mid]["std"]
        temp = nom["temp_c"] + rng.normal(0.0, std["temp_c"] * 1.1)
        vib = max(0.2, nom["vibration_mms"] + rng.normal(0.0, std["vibration_mms"] * 1.1))
        rpm = max(100.0, nom["rpm"] + rng.normal(0.0, std["rpm"] * 1.1))
        torque = max(5.0, nom["torque_nm"] + rng.normal(0.0, std["torque_nm"] * 1.1))
        feats = extract_features(mid, temp, vib, rpm, torque)
        X_list.append(feats)
        y_list.append(0)
        X_healthy.append(feats)

    # Mild benign drift / borderline non-failure samples (label = 0)
    for _ in range(n_per_class // 3):
        mid = machine_ids[int(rng.integers(0, len(machine_ids)))]
        nom = MACHINE_PROFILES[mid]["nominal"]
        std = MACHINE_PROFILES[mid]["std"]
        temp = nom["temp_c"] * rng.uniform(1.03, 1.14) + rng.normal(0.0, std["temp_c"] * 0.6)
        vib = nom["vibration_mms"] * rng.uniform(1.05, 1.45) + rng.normal(0.0, std["vibration_mms"] * 0.6)
        rpm = nom["rpm"] * rng.uniform(0.95, 1.03) + rng.normal(0.0, std["rpm"] * 0.6)
        torque = nom["torque_nm"] * rng.uniform(0.96, 1.12) + rng.normal(0.0, std["torque_nm"] * 0.6)
        feats = extract_features(mid, temp, vib, rpm, torque)
        X_list.append(feats)
        y_list.append(0)

    # 2. Failure / pre-failure fault samples (label = 1)
    fault_modes = ["bearing_wear", "overheating", "overload"]
    for _ in range(n_per_class):
        mid = machine_ids[int(rng.integers(0, len(machine_ids)))]
        nom = MACHINE_PROFILES[mid]["nominal"]
        std = MACHINE_PROFILES[mid]["std"]
        mode = fault_modes[int(rng.integers(0, len(fault_modes)))]
        severity = rng.uniform(0.65, 1.15)

        if mode == "bearing_wear":
            temp = nom["temp_c"] * (1.0 + 0.34 * severity) + rng.normal(0.0, std["temp_c"])
            vib = nom["vibration_mms"] * (1.0 + 2.05 * severity) + rng.normal(0.0, std["vibration_mms"])
            rpm = nom["rpm"] * (1.0 - 0.09 * severity) + rng.normal(0.0, std["rpm"])
            torque = nom["torque_nm"] * (1.0 + 0.14 * severity) + rng.normal(0.0, std["torque_nm"])
        elif mode == "overheating":
            temp = nom["temp_c"] * (1.0 + 0.52 * severity) + rng.normal(0.0, std["temp_c"])
            vib = nom["vibration_mms"] * (1.0 + 0.85 * severity) + rng.normal(0.0, std["vibration_mms"])
            rpm = nom["rpm"] * (1.0 - 0.06 * severity) + rng.normal(0.0, std["rpm"])
            torque = nom["torque_nm"] * (1.0 + 0.16 * severity) + rng.normal(0.0, std["torque_nm"])
        else:  # overload
            temp = nom["temp_c"] * (1.0 + 0.30 * severity) + rng.normal(0.0, std["temp_c"])
            vib = nom["vibration_mms"] * (1.0 + 1.35 * severity) + rng.normal(0.0, std["vibration_mms"])
            rpm = nom["rpm"] * (1.0 - 0.21 * severity) + rng.normal(0.0, std["rpm"])
            torque = nom["torque_nm"] * (1.0 + 0.42 * severity) + rng.normal(0.0, std["torque_nm"])

        feats = extract_features(mid, temp, max(0.2, vib), max(100.0, rpm), max(5.0, torque))
        X_list.append(feats)
        y_list.append(1)

    return np.vstack(X_list), np.array(y_list, dtype=np.int64), np.vstack(X_healthy)


class PredictiveMLEngine:
    """Manages failure risk classification, anomaly detection, explainability, and self-learning."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.classifier: Optional[Pipeline] = None
        self.anomaly_detector: Optional[Pipeline] = None
        self.active_version: str = "v1.0.0"
        self.models_dir: Path = MODELS_DIR

    def ensure_initialized(self) -> None:
        """Load active model from SQLite/disk or train initial baseline v1.0.0."""
        self.models_dir.mkdir(parents=True, exist_ok=True)
        with self._lock:
            with get_connection() as conn:
                row = conn.execute(
                    "SELECT * FROM model_versions WHERE is_active = 1 ORDER BY id DESC LIMIT 1"
                ).fetchone()

            if row is not None and Path(row["model_path"]).exists():
                bundle = joblib.load(row["model_path"])
                self.classifier = bundle["classifier"]
                self.anomaly_detector = bundle["anomaly_detector"]
                self.active_version = row["version"]
                return

            self._train_initial_baseline()

    def _build_classifier_pipeline(self, random_state: int = 42) -> Pipeline:
        return Pipeline(
            [
                ("scaler", StandardScaler()),
                (
                    "clf",
                    RandomForestClassifier(
                        n_estimators=120,
                        max_depth=8,
                        min_samples_leaf=3,
                        random_state=random_state,
                        class_weight="balanced",
                    ),
                ),
            ]
        )

    def _build_anomaly_pipeline(self, random_state: int = 42) -> Pipeline:
        return Pipeline(
            [
                ("scaler", StandardScaler()),
                (
                    "iso",
                    IsolationForest(
                        n_estimators=100,
                        contamination=0.04,
                        random_state=random_state,
                    ),
                ),
            ]
        )

    def _evaluate_model(
        self, model: Pipeline, X_eval: np.ndarray, y_eval: np.ndarray
    ) -> Dict[str, float]:
        y_pred = model.predict(X_eval)
        y_prob = model.predict_proba(X_eval)[:, 1]
        roc = (
            float(roc_auc_score(y_eval, y_prob))
            if len(np.unique(y_eval)) > 1
            else float(accuracy_score(y_eval, y_pred))
        )
        return {
            "accuracy": round(float(accuracy_score(y_eval, y_pred)), 4),
            "precision": round(float(precision_score(y_eval, y_pred, zero_division=0)), 4),
            "recall": round(float(recall_score(y_eval, y_pred, zero_division=0)), 4),
            "f1": round(float(f1_score(y_eval, y_pred, zero_division=0)), 4),
            "roc_auc": round(roc, 4),
        }

    def _train_initial_baseline(self) -> None:
        X_train, y_train, X_healthy = _generate_synthetic_dataset(seed=42, n_per_class=420)
        X_test, y_test, _ = _generate_synthetic_dataset(seed=1042, n_per_class=160)

        clf = self._build_classifier_pipeline(random_state=42)
        clf.fit(X_train, y_train)

        iso = self._build_anomaly_pipeline(random_state=42)
        iso.fit(X_healthy)

        metrics = self._evaluate_model(clf, X_test, y_test)
        version = "v1.0.0"
        model_path = self.models_dir / f"predictiq_{version}.joblib"
        joblib.dump({"classifier": clf, "anomaly_detector": iso}, model_path)

        with get_connection() as conn:
            conn.execute("UPDATE model_versions SET is_active = 0")
            conn.execute(
                """
                INSERT OR REPLACE INTO model_versions (
                    version, created_at, trigger_reason, training_samples, feedback_samples,
                    accuracy, precision_score, recall_score, f1_score, roc_auc,
                    improved, evaluation_summary, is_active, model_path
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (
                    version,
                    utc_now_iso(),
                    "Initial baseline model trained on simulated industrial profiles",
                    int(len(X_train)),
                    0,
                    metrics["accuracy"],
                    metrics["precision"],
                    metrics["recall"],
                    metrics["f1"],
                    metrics["roc_auc"],
                    0,
                    (
                        f"Baseline v1.0.0 evaluated on {len(X_test)} deterministic holdout samples "
                        f"(Accuracy={metrics['accuracy']:.3f}, F1={metrics['f1']:.3f}, ROC-AUC={metrics['roc_auc']:.3f})."
                    ),
                    str(model_path),
                ),
            )

        self.classifier = clf
        self.anomaly_detector = iso
        self.active_version = version

    def predict(
        self,
        machine_id: str,
        temp_c: float,
        vibration_mms: float,
        rpm: float,
        torque_nm: float,
    ) -> Dict[str, Any]:
        """Run failure risk classification, anomaly detection, and feature explanation."""
        with self._lock:
            if self.classifier is None or self.anomaly_detector is None:
                self.ensure_initialized()

            feats = extract_features(machine_id, temp_c, vibration_mms, rpm, torque_nm).reshape(1, -1)

            # Classifier prediction + tree-level consensus confidence
            prob_failure = float(self.classifier.predict_proba(feats)[0, 1])
            scaler = self.classifier.named_steps["scaler"]
            rf = self.classifier.named_steps["clf"]
            feats_scaled = scaler.transform(feats)
            tree_probs = np.array([tree.predict_proba(feats_scaled)[0, 1] for tree in rf.estimators_])
            tree_std = float(np.std(tree_probs))
            margin = abs(prob_failure - 0.5) * 2.0  # 0 at 0.5, 1 at 0 or 1
            confidence = float(np.clip(0.55 + 0.35 * margin - 0.25 * tree_std, 0.45, 0.99))

            # Separate Anomaly Detection (IsolationForest)
            raw_iso_pred = int(self.anomaly_detector.predict(feats)[0])  # -1 anomaly, 1 normal
            # decision_function > 0 for normal, < 0 for anomaly
            iso_decision = float(self.anomaly_detector.decision_function(feats)[0])
            is_anomaly = raw_iso_pred == -1
            # Convert decision score into intuitive 0..1 anomaly intensity (higher = more anomalous)
            anomaly_score = float(np.clip(0.5 - iso_decision * 1.8, 0.0, 1.0))

            if prob_failure >= 0.72:
                risk_level = "critical"
            elif prob_failure >= 0.38 or is_anomaly:
                risk_level = "warning"
            else:
                risk_level = "normal"

            explanations = self._explain_readings(
                machine_id, temp_c, vibration_mms, rpm, torque_nm, is_anomaly, prob_failure
            )

            return {
                "machine_id": machine_id,
                "timestamp": utc_now_iso(),
                "failure_probability": round(prob_failure, 4),
                "confidence": round(confidence, 4),
                "risk_level": risk_level,
                "is_anomaly": bool(is_anomaly),
                "anomaly_score": round(anomaly_score, 4),
                "model_version": self.active_version,
                "explanations": explanations,
                "disclaimer": SIMULATION_DISCLAIMER,
            }

    def _explain_readings(
        self,
        machine_id: str,
        temp_c: float,
        vibration_mms: float,
        rpm: float,
        torque_nm: float,
        is_anomaly: bool,
        prob_failure: float,
    ) -> List[str]:
        """Produce human-readable explanations for abnormal or nominal sensor readings."""
        profile = MACHINE_PROFILES[machine_id]
        nom = profile["nominal"]
        lim = profile["limits"]
        reasons: List[str] = []

        if temp_c >= lim["temp_critical"]:
            pct = ((temp_c - nom["temp_c"]) / nom["temp_c"]) * 100.0
            reasons.append(
                f"Critical temperature {temp_c:.1f}°C exceeds {lim['temp_critical']:.0f}°C limit (+{pct:.0f}% vs {nom['temp_c']:.0f}°C nominal)."
            )
        elif temp_c >= lim["temp_warning"]:
            pct = ((temp_c - nom["temp_c"]) / nom["temp_c"]) * 100.0
            reasons.append(
                f"Elevated temperature {temp_c:.1f}°C above {lim['temp_warning']:.0f}°C warning threshold (+{pct:.0f}% vs nominal)."
            )

        if vibration_mms >= lim["vibration_critical"]:
            pct = ((vibration_mms - nom["vibration_mms"]) / nom["vibration_mms"]) * 100.0
            reasons.append(
                f"Severe vibration {vibration_mms:.2f} mm/s exceeds {lim['vibration_critical']:.1f} mm/s critical limit (+{pct:.0f}% vs nominal)."
            )
        elif vibration_mms >= lim["vibration_warning"]:
            pct = ((vibration_mms - nom["vibration_mms"]) / nom["vibration_mms"]) * 100.0
            reasons.append(
                f"Elevated vibration {vibration_mms:.2f} mm/s above {lim['vibration_warning']:.1f} mm/s warning threshold (+{pct:.0f}% vs nominal)."
            )

        if rpm <= lim["rpm_low_critical"]:
            pct = ((nom["rpm"] - rpm) / nom["rpm"]) * 100.0
            reasons.append(
                f"Critical speed drop to {rpm:.0f} RPM (-{pct:.0f}% below {nom['rpm']:.0f} RPM nominal)."
            )
        elif rpm <= lim["rpm_low_warning"]:
            pct = ((nom["rpm"] - rpm) / nom["rpm"]) * 100.0
            reasons.append(
                f"Rotational speed sag to {rpm:.0f} RPM (-{pct:.0f}% below nominal)."
            )

        if torque_nm >= lim["torque_critical"]:
            pct = ((torque_nm - nom["torque_nm"]) / nom["torque_nm"]) * 100.0
            reasons.append(
                f"Critical shaft torque {torque_nm:.1f} Nm exceeds {lim['torque_critical']:.0f} Nm limit (+{pct:.0f}% vs nominal)."
            )
        elif torque_nm >= lim["torque_warning"]:
            pct = ((torque_nm - nom["torque_nm"]) / nom["torque_nm"]) * 100.0
            reasons.append(
                f"High shaft torque {torque_nm:.1f} Nm above {lim['torque_warning']:.0f} Nm warning threshold (+{pct:.0f}% vs nominal)."
            )

        if is_anomaly and not reasons:
            reasons.append(
                "IsolationForest detected an out-of-distribution multi-sensor combination relative to healthy baselines."
            )
        elif is_anomaly:
            reasons.append(
                "IsolationForest anomaly detector flagged multi-sensor pattern as statistically outside normal baseline."
            )

        if not reasons:
            reasons.append(
                f"All four sensors operate within healthy envelopes (simulated failure risk {prob_failure * 100:.1f}%)."
            )

        return reasons

    def retrain_with_feedback(self, force: bool = False) -> Dict[str, Any]:
        """Retrain classifier using synthetic baseline + confirmed SQLite operator feedback.

        Strictly compares active vs candidate models on the same evaluation set and
        never claims improvement unless measured evaluation metrics genuinely increase.
        """
        with self._lock:
            if self.classifier is None:
                self.ensure_initialized()

            with get_connection() as conn:
                feedback_rows = conn.execute(
                    """
                    SELECT f.id, f.machine_id, f.label, f.used_in_retrain,
                           sr.temp_c, sr.vibration_mms, sr.rpm, sr.torque_nm
                    FROM feedback f
                    LEFT JOIN sensor_readings sr ON f.reading_id = sr.id
                    ORDER BY f.id ASC
                    """
                ).fetchall()

                pending_count = sum(1 for r in feedback_rows if r["used_in_retrain"] == 0)
                if not force and pending_count < RETRAIN_FEEDBACK_THRESHOLD:
                    return {
                        "retrained": False,
                        "reason": (
                            f"Insufficient new labelled feedback ({pending_count}/"
                            f"{RETRAIN_FEEDBACK_THRESHOLD} required). Submit more feedback or pass force=true."
                        ),
                        "pending_feedback": pending_count,
                        "threshold": RETRAIN_FEEDBACK_THRESHOLD,
                        "active_version": self.active_version,
                    }

                version_count = conn.execute("SELECT COUNT(*) AS c FROM model_versions").fetchone()["c"]
                active_row = conn.execute(
                    "SELECT * FROM model_versions WHERE is_active = 1 ORDER BY id DESC LIMIT 1"
                ).fetchone()

            # Build synthetic base + feedback feature samples
            X_synth_train, y_synth_train, X_healthy = _generate_synthetic_dataset(seed=42, n_per_class=420)
            X_eval, y_eval, _ = _generate_synthetic_dataset(seed=1042, n_per_class=160)

            fb_features: List[np.ndarray] = []
            fb_labels: List[int] = []
            for row in feedback_rows:
                if row["temp_c"] is None:
                    continue
                feats = extract_features(
                    row["machine_id"],
                    float(row["temp_c"]),
                    float(row["vibration_mms"]),
                    float(row["rpm"]),
                    float(row["torque_nm"]),
                )
                fb_features.append(feats)
                fb_labels.append(1 if row["label"] == "real_failure" else 0)

            X_train = X_synth_train
            y_train = y_synth_train
            sample_weights = np.ones(len(X_synth_train), dtype=np.float64)

            if fb_features:
                X_fb = np.vstack(fb_features)
                y_fb = np.array(fb_labels, dtype=np.int64)
                # Split feedback deterministically if enough samples exist (>= 4) so half enters eval
                if len(X_fb) >= 4:
                    split_idx = max(2, len(X_fb) // 2)
                    X_fb_train, y_fb_train = X_fb[:split_idx], y_fb[:split_idx]
                    X_fb_eval, y_fb_eval = X_fb[split_idx:], y_fb[split_idx:]
                    X_eval = np.vstack([X_eval, X_fb_eval])
                    y_eval = np.concatenate([y_eval, y_fb_eval])
                else:
                    X_fb_train, y_fb_train = X_fb, y_fb

                X_train = np.vstack([X_train, X_fb_train])
                y_train = np.concatenate([y_train, y_fb_train])
                fb_weights = np.full(len(X_fb_train), 4.0, dtype=np.float64)
                sample_weights = np.concatenate([sample_weights, fb_weights])

                # Also augment healthy baseline for IsolationForest with confirmed false alarms
                false_alarm_feats = [
                    feat for feat, lbl in zip(X_fb_train, y_fb_train) if lbl == 0
                ]
                if false_alarm_feats:
                    X_healthy = np.vstack([X_healthy, np.vstack(false_alarm_feats)])

            # Evaluate CURRENT active model on exact same X_eval, y_eval
            active_metrics = self._evaluate_model(self.classifier, X_eval, y_eval)

            # Train candidate model
            candidate_clf = self._build_classifier_pipeline(random_state=42 + version_count)
            candidate_clf.fit(X_train, y_train, clf__sample_weight=sample_weights)

            candidate_iso = self._build_anomaly_pipeline(random_state=42 + version_count)
            candidate_iso.fit(X_healthy)

            candidate_metrics = self._evaluate_model(candidate_clf, X_eval, y_eval)

            # Honest comparison: only claim improvement if measured evaluation genuinely improved
            f1_delta = candidate_metrics["f1"] - active_metrics["f1"]
            auc_delta = candidate_metrics["roc_auc"] - active_metrics["roc_auc"]
            acc_delta = candidate_metrics["accuracy"] - active_metrics["accuracy"]
            measured_improved = (f1_delta > 1e-4) or (abs(f1_delta) <= 1e-4 and auc_delta > 1e-4)

            if measured_improved:
                eval_summary = (
                    f"Measured improvement on {len(X_eval)} evaluation samples: "
                    f"F1 {active_metrics['f1']:.4f} -> {candidate_metrics['f1']:.4f} "
                    f"(+{f1_delta:.4f}), Accuracy {active_metrics['accuracy']:.4f} -> {candidate_metrics['accuracy']:.4f}."
                )
            elif f1_delta < -1e-4 or acc_delta < -1e-4:
                eval_summary = (
                    f"No improvement observed on {len(X_eval)} evaluation samples: "
                    f"F1 {active_metrics['f1']:.4f} -> {candidate_metrics['f1']:.4f} "
                    f"({f1_delta:+.4f}). Candidate rejected; keeping {self.active_version} active."
                )
            else:
                eval_summary = (
                    f"Equivalent performance on {len(X_eval)} evaluation samples: "
                    f"F1={candidate_metrics['f1']:.4f}, Accuracy={candidate_metrics['accuracy']:.4f} "
                    f"(no measurable gain over {self.active_version})."
                )

            new_version = f"v1.{version_count}.0"
            model_path = self.models_dir / f"predictiq_{new_version}.joblib"

            # Promote candidate only if it improved OR tied (when incorporating new feedback without regression)
            promote = measured_improved or (f1_delta >= -1e-4 and acc_delta >= -1e-4)
            if promote:
                joblib.dump({"classifier": candidate_clf, "anomaly_detector": candidate_iso}, model_path)
                self.classifier = candidate_clf
                self.anomaly_detector = candidate_iso
                self.active_version = new_version
            else:
                # Save candidate artifact for audit trail, but do not mark active
                joblib.dump({"classifier": candidate_clf, "anomaly_detector": candidate_iso}, model_path)

            with get_connection() as conn:
                if promote:
                    conn.execute("UPDATE model_versions SET is_active = 0")
                conn.execute(
                    """
                    INSERT INTO model_versions (
                        version, created_at, trigger_reason, training_samples, feedback_samples,
                        accuracy, precision_score, recall_score, f1_score, roc_auc,
                        improved, evaluation_summary, is_active, model_path
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        new_version,
                        utc_now_iso(),
                        "Manual retrain" if force else "Feedback threshold retrain",
                        int(len(X_train)),
                        int(len(fb_features)),
                        candidate_metrics["accuracy"],
                        candidate_metrics["precision"],
                        candidate_metrics["recall"],
                        candidate_metrics["f1"],
                        candidate_metrics["roc_auc"],
                        1 if measured_improved else 0,
                        eval_summary,
                        1 if promote else 0,
                        str(model_path),
                    ),
                )
                if promote:
                    conn.execute("UPDATE feedback SET used_in_retrain = 1 WHERE used_in_retrain = 0")

            return {
                "retrained": True,
                "promoted": promote,
                "improved": measured_improved,
                "version": new_version,
                "active_version": self.active_version,
                "previous_metrics": active_metrics,
                "new_metrics": candidate_metrics,
                "feedback_samples_used": len(fb_features),
                "evaluation_summary": eval_summary,
                "previous_active_version": active_row["version"] if active_row else "v1.0.0",
            }


ml_engine = PredictiveMLEngine()
