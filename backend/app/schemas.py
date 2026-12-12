"""Pydantic validation schemas for PredictIQ REST APIs."""

from __future__ import annotations

from typing import List, Literal, Optional
from pydantic import BaseModel, Field

MachineId = Literal["industrial-motor", "cooling-pump", "production-conveyor"]
FaultMode = Literal["none", "bearing_wear", "overheating", "overload", "sensor_spike"]
SeverityLevel = Literal["normal", "warning", "critical"]
FeedbackLabel = Literal["real_failure", "false_alarm"]


class SensorEvaluationRequest(BaseModel):
    machine_id: MachineId
    temp_c: float = Field(..., ge=-20.0, le=250.0, description="Temperature in Celsius")
    vibration_mms: float = Field(..., ge=0.0, le=50.0, description="Vibration RMS in mm/s")
    rpm: float = Field(..., ge=0.0, le=10000.0, description="Rotational speed in RPM")
    torque_nm: float = Field(..., ge=0.0, le=1500.0, description="Shaft torque in Nm")


class SimulatorToggleRequest(BaseModel):
    machine_id: Optional[MachineId] = None


class SimulatorTickRequest(BaseModel):
    machine_id: Optional[MachineId] = None
    count: int = Field(default=1, ge=1, le=20)


class FaultInjectionRequest(BaseModel):
    machine_id: MachineId
    fault_mode: FaultMode


class FeedbackSubmitRequest(BaseModel):
    alert_id: int = Field(..., ge=1)
    label: FeedbackLabel
    notes: str = Field(default="", max_length=500)


class RetrainRequest(BaseModel):
    force: bool = Field(
        default=False,
        description="Allow retraining even if pending feedback count is below the automatic threshold.",
    )


class ReadingOut(BaseModel):
    id: int
    machine_id: str
    timestamp: str
    temp_c: float
    vibration_mms: float
    rpm: float
    torque_nm: float
    health_score: float
    status: SeverityLevel
    fault_mode: str
    is_simulated: bool


class PredictionOut(BaseModel):
    id: Optional[int] = None
    reading_id: Optional[int] = None
    machine_id: str
    timestamp: str
    failure_probability: float
    confidence: float
    risk_level: SeverityLevel
    is_anomaly: bool
    anomaly_score: float
    model_version: str
    explanations: List[str]
    disclaimer: str


class MachineSummaryOut(BaseModel):
    id: str
    name: str
    code: str
    type: str
    location: str
    description: str
    status: SeverityLevel
    health_score: float
    active_fault: str
    is_simulating: bool
    updated_at: str
    nominal: dict
    limits: dict
    latest_reading: Optional[ReadingOut] = None
    latest_prediction: Optional[PredictionOut] = None


class AlertOut(BaseModel):
    id: int
    machine_id: str
    machine_name: str
    reading_id: Optional[int]
    timestamp: str
    severity: SeverityLevel
    title: str
    abnormal_reading: str
    recommended_inspection: str
    failure_probability: float
    acknowledged: bool
    feedback_status: str
