import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Cpu,
  Gauge,
  Info,
  RotateCw,
  ShieldAlert,
  Thermometer,
  Wrench,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, formatShortTime } from '../api/client';
import { HealthGauge } from '../components/HealthGauge';
import { ErrorBanner, LoadingPanel } from '../components/LoadingEmptyError';
import { StatusBadge } from '../components/StatusBadge';

export function MachinesPage({ machines, selectedMachineId, onSelectMachine, refreshSignal }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const activeId = selectedMachineId || machines?.[0]?.id || 'industrial-motor';

  const loadDetail = async () => {
    try {
      setError('');
      const res = await api.getMachineDetail(activeId, 35);
      setDetail(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, refreshSignal]);

  const machine = detail?.machine;
  const reading = machine?.latest_reading;
  const prediction = machine?.latest_prediction;
  const timeline = (detail?.timeline || []).map((t) => ({
    ...t,
    timeLabel: formatShortTime(t.timestamp),
    riskPct: Number(((t.failure_probability || 0) * 100).toFixed(1)),
  }));

  return (
    <div className="space-y-6">
      {/* Machine Selector Tabs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(machines || []).map((m) => {
          const isSelected = m.id === activeId;
          return (
            <button
              key={m.id}
              onClick={() => onSelectMachine(m.id)}
              className={`text-left rounded-2xl p-4 border transition cursor-pointer ${
                isSelected
                  ? 'bg-gradient-to-br from-blue-600/20 to-cyan-500/15 border-cyan-400/50 shadow-lg shadow-cyan-500/10'
                  : 'glass-panel glass-panel-hover'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-mono text-cyan-400">{m.code}</span>
                  <p className="text-sm font-bold text-white">{m.name}</p>
                </div>
                <StatusBadge status={m.status} pulse={m.status !== 'normal'} />
              </div>
              <div className="mt-2.5 flex items-center justify-between text-xs text-slate-400">
                <span>Health: <strong className="text-white font-mono">{m.health_score.toFixed(1)}%</strong></span>
                <span>
                  Risk:{' '}
                  <strong className="text-cyan-300 font-mono">
                    {m.latest_prediction ? `${(m.latest_prediction.failure_probability * 100).toFixed(1)}%` : '--'}
                  </strong>
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <ErrorBanner error={error} onRetry={loadDetail} />

      {loading && !detail ? (
        <LoadingPanel message="Loading machine diagnostics..." />
      ) : machine ? (
        <>
          {/* Machine Header & Gauges */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="xl:col-span-2 glass-panel rounded-2xl p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-[11px] font-mono text-cyan-300">
                      {machine.code}
                    </span>
                    <span className="text-xs text-slate-400">{machine.location}</span>
                  </div>
                  <h2 className="text-xl font-extrabold text-white mt-1">{machine.name}</h2>
                  <p className="text-xs text-slate-400 mt-0.5">{machine.description}</p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <StatusBadge status={machine.status} pulse={machine.status !== 'normal'} size="lg" />
                  <span className="text-[11px] font-mono text-slate-400">
                    Fault Mode: <span className="text-slate-200">{machine.active_fault}</span>
                  </span>
                </div>
              </div>

              {/* 4 Sensor Readout Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <SensorMetricCard
                  icon={Thermometer}
                  label="Temperature"
                  value={reading ? `${reading.temp_c.toFixed(1)} °C` : '--'}
                  nominal={`Nom ${machine.nominal?.temp_c ?? '--'} °C`}
                  warn={reading && reading.temp_c >= (machine.limits?.temp_warning ?? 999)}
                />
                <SensorMetricCard
                  icon={Activity}
                  label="Vibration"
                  value={reading ? `${reading.vibration_mms.toFixed(2)} mm/s` : '--'}
                  nominal={`Nom ${machine.nominal?.vibration_mms ?? '--'} mm/s`}
                  warn={reading && reading.vibration_mms >= (machine.limits?.vibration_warning ?? 999)}
                />
                <SensorMetricCard
                  icon={RotateCw}
                  label="Rotational Speed"
                  value={reading ? `${reading.rpm.toFixed(0)} RPM` : '--'}
                  nominal={`Nom ${machine.nominal?.rpm ?? '--'} RPM`}
                  warn={reading && reading.rpm <= (machine.limits?.rpm_low_warning ?? 0)}
                />
                <SensorMetricCard
                  icon={Wrench}
                  label="Shaft Torque"
                  value={reading ? `${reading.torque_nm.toFixed(1)} Nm` : '--'}
                  nominal={`Nom ${machine.nominal?.torque_nm ?? '--'} Nm`}
                  warn={reading && reading.torque_nm >= (machine.limits?.torque_warning ?? 999)}
                />
              </div>

              {/* AI Explainability Panel */}
              <div className="rounded-xl bg-[#091122] border border-slate-800 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Cpu className="h-4 w-4 text-cyan-400" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                      AI Prediction Explainability & Anomaly Analysis
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-mono">
                    <span className="text-slate-400">
                      Model: <strong className="text-cyan-300">{prediction?.model_version || '--'}</strong>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border ${
                        prediction?.is_anomaly
                          ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                          : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      }`}
                    >
                      {prediction?.is_anomaly ? 'Anomaly Flagged' : 'In-Distribution'}
                    </span>
                  </div>
                </div>

                <ul className="space-y-1.5">
                  {(prediction?.explanations || []).map((reason, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-slate-300">
                      <AlertCircle className="h-3.5 w-3.5 text-cyan-400 shrink-0 mt-0.5" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>

                {prediction?.disclaimer && (
                  <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-800/80 flex items-center gap-1.5">
                    <Info className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                    {prediction.disclaimer}
                  </p>
                )}
              </div>
            </div>

            {/* Right Column: Health & Failure Probability Gauges */}
            <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center gap-2">
                <Gauge className="h-4 w-4 text-cyan-400" />
                <h3 className="text-sm font-bold text-white">Health & Risk Gauges</h3>
              </div>

              <div className="grid grid-cols-2 xl:grid-cols-1 gap-4 py-2">
                <HealthGauge
                  value={machine.health_score}
                  label="Machine Health"
                  sublabel={machine.status}
                  mode="health"
                  size={140}
                />
                <HealthGauge
                  value={(prediction?.failure_probability || 0) * 100}
                  label="Simulated Failure Risk"
                  sublabel={
                    prediction ? `Conf ${(prediction.confidence * 100).toFixed(0)}%` : '--'
                  }
                  mode="risk"
                  size={140}
                />
              </div>

              <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">IsolationForest Score</span>
                  <span className="font-mono text-slate-200">
                    {prediction ? prediction.anomaly_score.toFixed(3) : '--'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Classifier Confidence</span>
                  <span className="font-mono text-cyan-300">
                    {prediction ? `${(prediction.confidence * 100).toFixed(1)}%` : '--'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Live Machine Sensor Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-panel rounded-2xl p-5">
              <h3 className="text-sm font-bold text-white mb-1">Temperature & Vibration History</h3>
              <p className="text-xs text-slate-400 mb-4">Recent readings stored in SQLite</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={timeline} margin={{ top: 5, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                    <XAxis dataKey="timeLabel" tick={{ fill: '#94A3B8', fontSize: 11 }} minTickGap={24} />
                    <YAxis yAxisId="left" tick={{ fill: '#94A3B8', fontSize: 11 }} unit="°C" />
                    <YAxis yAxisId="right" orientation="right" tick={{ fill: '#94A3B8', fontSize: 11 }} unit="mm/s" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B1325',
                        border: '1px solid rgba(56,189,248,0.25)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="temp_c"
                      name="Temp (°C)"
                      stroke="#06B6D4"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="vibration_mms"
                      name="Vibration (mm/s)"
                      stroke="#F59E0B"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <h3 className="text-sm font-bold text-white mb-1">Health Score & Simulated Failure Risk</h3>
              <p className="text-xs text-slate-400 mb-4">Synchronized telemetry & ML inference timeline</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={timeline} margin={{ top: 5, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                    <XAxis dataKey="timeLabel" tick={{ fill: '#94A3B8', fontSize: 11 }} minTickGap={24} />
                    <YAxis domain={[0, 100]} tick={{ fill: '#94A3B8', fontSize: 11 }} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B1325',
                        border: '1px solid rgba(56,189,248,0.25)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="health_score"
                      name="Health (%)"
                      stroke="#10B981"
                      strokeWidth={2.2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="riskPct"
                      name="Failure Risk (%)"
                      stroke="#F43F5E"
                      strokeWidth={2.2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Machine Recent Alerts */}
          {detail?.alerts?.length > 0 && (
            <div className="glass-panel rounded-2xl p-5">
              <div className="flex items-center gap-2 mb-3">
                <ShieldAlert className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">Recent Alerts for {machine.name}</h3>
              </div>
              <div className="space-y-2">
                {detail.alerts.slice(0, 5).map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl bg-slate-900/70 border border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={a.severity} />
                        <span className="text-xs font-semibold text-white">{a.title}</span>
                      </div>
                      <p className="text-xs text-slate-400">{a.abnormal_reading}</p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">
                      {formatShortTime(a.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

function SensorMetricCard({ icon: Icon, label, value, nominal, warn }) {
  return (
    <div
      className={`rounded-xl p-3.5 border transition ${
        warn
          ? 'bg-amber-950/25 border-amber-500/40'
          : 'bg-[#091122] border-slate-800/90'
      }`}
    >
      <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
        <span>{label}</span>
        <Icon className={`h-4 w-4 ${warn ? 'text-amber-400' : 'text-cyan-400'}`} />
      </div>
      <p className="text-lg font-bold font-mono text-white">{value}</p>
      <p className="text-[10px] font-mono text-slate-500 mt-0.5">{nominal}</p>
    </div>
  );
}
