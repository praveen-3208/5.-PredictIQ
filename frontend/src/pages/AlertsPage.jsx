import React, { useEffect, useState } from 'react';
import { Bell, Check, CheckCircle2, ShieldAlert, ThumbsDown, ThumbsUp, Wrench } from 'lucide-react';
import { api, formatDateTime } from '../api/client';
import { EmptyState, ErrorBanner, LoadingPanel } from '../components/LoadingEmptyError';
import { StatusBadge } from '../components/StatusBadge';

export function AlertsPage({ onDataChanged, refreshSignal }) {
  const [alertData, setAlertData] = useState(null);
  const [severityFilter, setSeverityFilter] = useState('all');
  const [machineFilter, setMachineFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  const loadAlerts = async () => {
    try {
      setError('');
      const res = await api.getAlerts({
        severity: severityFilter,
        machineId: machineFilter,
        limit: 80,
      });
      setAlertData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [severityFilter, machineFilter, refreshSignal]);

  const handleAcknowledge = async (id) => {
    try {
      await api.acknowledgeAlert(id);
      await loadAlerts();
      if (onDataChanged) onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleQuickFeedback = async (alertId, label) => {
    try {
      const res = await api.submitFeedback(alertId, label, 'Submitted from Smart Alerts center');
      if (res.auto_retrain?.retrained) {
        setFeedbackMsg(
          `Feedback saved & threshold reached: Model retrained to ${res.auto_retrain.version}. ${res.auto_retrain.evaluation_summary}`
        );
      } else {
        setFeedbackMsg(
          `Saved as ${label === 'real_failure' ? 'Real Failure' : 'False Alarm'} (${res.pending_for_retrain}/${res.retrain_threshold} toward auto-retrain).`
        );
      }
      await loadAlerts();
      if (onDataChanged) onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading && !alertData) {
    return <LoadingPanel message="Loading smart alert history..." />;
  }

  const counts = alertData?.counts || { normal: 0, warning: 0, critical: 0 };
  const alerts = alertData?.alerts || [];

  return (
    <div className="space-y-6">
      <ErrorBanner error={error} onRetry={loadAlerts} />

      {feedbackMsg && (
        <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/30 px-4 py-2.5 text-xs text-cyan-200 flex items-center justify-between">
          <span>{feedbackMsg}</span>
          <button onClick={() => setFeedbackMsg('')} className="text-cyan-400 hover:text-white cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Summary & Filters */}
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all', label: `All (${counts.normal + counts.warning + counts.critical})` },
            { id: 'critical', label: `Critical (${counts.critical})` },
            { id: 'warning', label: `Warning (${counts.warning})` },
            { id: 'normal', label: `Normal (${counts.normal})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSeverityFilter(tab.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                severityFilter === tab.id
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                  : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400">Machine:</label>
          <select
            value={machineFilter}
            onChange={(e) => setMachineFilter(e.target.value)}
            className="rounded-xl bg-[#091122] border border-slate-700 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
          >
            <option value="all">All Machines</option>
            <option value="industrial-motor">Industrial Motor</option>
            <option value="cooling-pump">Cooling Pump</option>
            <option value="production-conveyor">Production Conveyor</option>
          </select>
        </div>
      </div>

      {/* Alert List */}
      {alerts.length === 0 ? (
        <EmptyState
          title="No alerts match the current filter"
          description="Use the Live Simulator to inject a fault pattern and trigger Warning or Critical alerts."
        />
      ) : (
        <div className="space-y-3">
          {alerts.map((a) => (
            <div
              key={a.id}
              className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-2 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <StatusBadge status={a.severity} pulse={a.severity !== 'normal' && !a.acknowledged} />
                  <span className="text-sm font-bold text-white">{a.machine_name}</span>
                  <span className="text-xs text-slate-300 font-medium">— {a.title}</span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {formatDateTime(a.timestamp)}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-[#091122] border border-slate-800/90 p-3">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1 mb-1">
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                      Abnormal Reading
                    </span>
                    <p className="text-slate-200">{a.abnormal_reading}</p>
                  </div>
                  <div className="rounded-xl bg-[#091122] border border-slate-800/90 p-3">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1 mb-1">
                      <Wrench className="h-3.5 w-3.5 text-cyan-400" />
                      Recommended Inspection
                    </span>
                    <p className="text-slate-200">{a.recommended_inspection}</p>
                  </div>
                </div>
              </div>

              {/* Action Controls */}
              <div className="flex flex-wrap lg:flex-col items-center lg:items-end gap-2 shrink-0">
                <span className="text-[11px] font-mono text-slate-400">
                  Risk: <strong className="text-cyan-300">{(a.failure_probability * 100).toFixed(1)}%</strong>
                </span>

                {a.feedback_status === 'pending' && a.severity !== 'normal' ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleQuickFeedback(a.id, 'real_failure')}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200 transition cursor-pointer"
                    >
                      <ThumbsUp className="h-3 w-3" /> Real Failure
                    </button>
                    <button
                      onClick={() => handleQuickFeedback(a.id, 'false_alarm')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 transition cursor-pointer"
                    >
                      <ThumbsDown className="h-3 w-3" /> False Alarm
                    </button>
                  </div>
                ) : a.feedback_status !== 'pending' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-[11px] font-semibold text-blue-200">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Labeled: {a.feedback_status === 'real_failure' ? 'Real Failure' : 'False Alarm'}
                  </span>
                ) : null}

                {!a.acknowledged ? (
                  <button
                    onClick={() => handleAcknowledge(a.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition cursor-pointer"
                  >
                    <Check className="h-3 w-3" /> Acknowledge
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <Bell className="h-3 w-3" /> Acknowledged
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
