import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Flame,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Zap,
} from 'lucide-react';
import { api, formatShortTime } from '../api/client';
import { ErrorBanner, LoadingPanel } from '../components/LoadingEmptyError';
import { StatusBadge } from '../components/StatusBadge';

export function SimulatorPage({ onDataChanged, refreshSignal }) {
  const [simStatus, setSimStatus] = useState(null);
  const [selectedMachine, setSelectedMachine] = useState('industrial-motor');
  const [recentReadings, setRecentReadings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadData = async () => {
    try {
      setError('');
      const [statusData, readings] = await Promise.all([
        api.getSimulatorStatus(),
        api.getMachineReadings(selectedMachine, 14),
      ]);
      setSimStatus(statusData);
      setRecentReadings([...readings].reverse());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMachine, refreshSignal]);

  const runAction = async (label, fn) => {
    try {
      setBusyAction(label);
      setError('');
      const res = await fn();
      setNotice(label);
      await loadData();
      if (onDataChanged) onDataChanged();
      return res;
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction('');
    }
  };

  if (loading && !simStatus) {
    return <LoadingPanel message="Loading Live Simulator controls..." />;
  }

  const activeMachineObj = simStatus?.machines?.find((m) => m.id === selectedMachine);
  const faults = simStatus?.available_faults || [];

  return (
    <div className="space-y-6">
      <ErrorBanner error={error} onRetry={loadData} />

      {notice && (
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/25 px-4 py-2.5 text-xs text-cyan-200 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} className="text-cyan-400 hover:text-white cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Global Simulator Deck */}
      <div className="glass-panel rounded-2xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-bold text-white">Live Sensor Simulation Control Deck</h2>
            <p className="text-xs text-slate-400">
              Generate synthetic sensor telemetry, inject demonstration fault patterns, and persist readings to SQLite.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 border border-slate-800 px-3 py-1.5 text-xs font-mono text-slate-300">
              <Database className="h-3.5 w-3.5 text-cyan-400" />
              {simStatus?.total_readings_stored ?? 0} SQLite readings
            </span>

            {simStatus?.is_running ? (
              <button
                disabled={!!busyAction}
                onClick={() => runAction('Simulation paused globally.', () => api.pauseSimulator())}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 px-4 py-2 text-xs font-bold text-amber-200 transition cursor-pointer disabled:opacity-50"
              >
                <Pause className="h-4 w-4" />
                Pause Global Stream
              </button>
            ) : (
              <button
                disabled={!!busyAction}
                onClick={() => runAction('Simulation started globally.', () => api.startSimulator())}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 px-4 py-2 text-xs font-bold text-emerald-200 transition cursor-pointer disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                Start Global Stream
              </button>
            )}

            <button
              disabled={!!busyAction}
              onClick={() =>
                runAction(`Generated 1 simulated reading for ${activeMachineObj?.name || selectedMachine}.`, () =>
                  api.tickSimulator(selectedMachine, 1)
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600/25 hover:bg-blue-600/35 border border-blue-500/40 px-3.5 py-2 text-xs font-bold text-blue-200 transition cursor-pointer disabled:opacity-50"
            >
              <StepForward className="h-4 w-4" />
              Generate 1 Reading
            </button>

            <button
              disabled={!!busyAction}
              onClick={() =>
                runAction('All simulated faults cleared and machines reset to nominal.', () => api.resetSimulator())
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 transition cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset All Healthy
            </button>
          </div>
        </div>

        {/* Select Individual Machine */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            1. Select Target Machine
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(simStatus?.machines || []).map((m) => {
              const selected = m.id === selectedMachine;
              return (
                <div
                  key={m.id}
                  onClick={() => setSelectedMachine(m.id)}
                  className={`rounded-xl p-4 border transition cursor-pointer ${
                    selected
                      ? 'bg-blue-600/15 border-cyan-400/50'
                      : 'bg-[#091122] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-mono text-cyan-400">{m.code}</span>
                      <p className="text-sm font-bold text-white">{m.name}</p>
                    </div>
                    <StatusBadge status={m.status} pulse={m.status !== 'normal'} />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="text-slate-400">
                      Mode: <strong className="text-slate-200 font-mono">{m.active_fault}</strong>
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (m.is_simulating) {
                          runAction(`Paused ${m.name} stream.`, () => api.pauseSimulator(m.id));
                        } else {
                          runAction(`Resumed ${m.name} stream.`, () => api.startSimulator(m.id));
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        m.is_simulating
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      {m.is_simulating ? 'Streaming' : 'Paused'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Fault Simulation Control */}
        <div className="space-y-3 pt-2 border-t border-slate-800">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-rose-400" />
            <p className="text-xs font-semibold uppercase tracking-wider text-rose-300">
              2. Simulated Fault Injection Control — Target: {activeMachineObj?.name}
            </p>
          </div>
          <p className="text-xs text-slate-400">
            Select a clearly labelled simulated fault pattern below to inject abnormal sensor dynamics for demonstration and alert testing.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {faults.map((f) => {
              const isActive = activeMachineObj?.active_fault === f.id;
              const isFault = f.id !== 'none';
              return (
                <button
                  key={f.id}
                  disabled={!!busyAction}
                  onClick={() =>
                    runAction(
                      `Applied "${f.label}" on ${activeMachineObj?.name} and saved reading to SQLite.`,
                      () => api.injectFault(selectedMachine, f.id)
                    )
                  }
                  className={`text-left rounded-xl p-3.5 border transition cursor-pointer disabled:opacity-50 ${
                    isActive
                      ? isFault
                        ? 'bg-rose-500/20 border-rose-400/60 text-white'
                        : 'bg-emerald-500/20 border-emerald-400/60 text-white'
                      : 'bg-[#091122] border-slate-800 hover:border-slate-600 text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    {isFault ? (
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                    ) : (
                      <Zap className="h-4 w-4 text-emerald-400 shrink-0" />
                    )}
                    {isActive && (
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/10">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-bold leading-snug">{f.label}</p>
                  <p className="text-[11px] text-slate-400 mt-1 line-clamp-3">{f.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* SQLite Persisted Readings Table */}
      <div className="glass-panel rounded-2xl p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-bold text-white">
              Persisted SQLite Readings — {activeMachineObj?.name}
            </h3>
            <p className="text-xs text-slate-400">
              Latest simulated sensor telemetry saved to SQLite with real-time ML inference
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-mono uppercase text-[11px]">
                <th className="py-2.5 pr-4">Time</th>
                <th className="py-2.5 pr-4">Temp (°C)</th>
                <th className="py-2.5 pr-4">Vibration</th>
                <th className="py-2.5 pr-4">Speed</th>
                <th className="py-2.5 pr-4">Torque</th>
                <th className="py-2.5 pr-4">Health</th>
                <th className="py-2.5 pr-4">Sim Risk</th>
                <th className="py-2.5 pr-4">Fault Mode</th>
                <th className="py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {recentReadings.map((r) => (
                <tr key={r.id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-4 font-mono text-slate-400">{formatShortTime(r.timestamp)}</td>
                  <td className="py-2.5 pr-4 font-mono text-slate-200">{r.temp_c.toFixed(1)}°C</td>
                  <td className="py-2.5 pr-4 font-mono text-slate-200">{r.vibration_mms.toFixed(2)} mm/s</td>
                  <td className="py-2.5 pr-4 font-mono text-slate-200">{r.rpm.toFixed(0)} RPM</td>
                  <td className="py-2.5 pr-4 font-mono text-slate-200">{r.torque_nm.toFixed(1)} Nm</td>
                  <td className="py-2.5 pr-4 font-mono font-bold text-white">{r.health_score.toFixed(1)}%</td>
                  <td className="py-2.5 pr-4 font-mono text-cyan-300">
                    {r.failure_probability !== null && r.failure_probability !== undefined
                      ? `${(r.failure_probability * 100).toFixed(1)}%`
                      : '--'}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-slate-400">{r.fault_mode}</td>
                  <td className="py-2.5">
                    <StatusBadge status={r.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
