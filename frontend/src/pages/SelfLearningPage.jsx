import React, { useEffect, useState } from 'react';
import {
  BrainCircuit,
  CheckCircle2,
  GitCommitHorizontal,
  Info,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { api, formatDateTime } from '../api/client';
import { EmptyState, ErrorBanner, LoadingPanel } from '../components/LoadingEmptyError';
import { StatusBadge } from '../components/StatusBadge';

export function SelfLearningPage({ onDataChanged, refreshSignal }) {
  const [modelsData, setModelsData] = useState(null);
  const [feedbackData, setFeedbackData] = useState(null);
  const [pendingAlerts, setPendingAlerts] = useState([]);
  const [notesById, setNotesById] = useState({});
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const [retrainOutcome, setRetrainOutcome] = useState(null);
  const [error, setError] = useState('');

  const loadAll = async () => {
    try {
      setError('');
      const [models, feedback, alertsRes] = await Promise.all([
        api.getModels(),
        api.getFeedback(),
        api.getAlerts({ limit: 50 }),
      ]);
      setModelsData(models);
      setFeedbackData(feedback);
      setPendingAlerts(
        (alertsRes.alerts || []).filter(
          (a) => a.feedback_status === 'pending' && a.severity !== 'normal'
        )
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  const handleLabelAlert = async (alertId, label) => {
    try {
      setError('');
      const note = notesById[alertId] || '';
      const res = await api.submitFeedback(alertId, label, note);
      if (res.auto_retrain?.retrained) {
        setRetrainOutcome(res.auto_retrain);
      }
      await loadAll();
      if (onDataChanged) onDataChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRetrain = async (force = false) => {
    try {
      setRetraining(true);
      setError('');
      const res = await api.retrainModel(force);
      setRetrainOutcome(res);
      await loadAll();
      if (onDataChanged) onDataChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setRetraining(false);
    }
  };

  if (loading && !modelsData) {
    return <LoadingPanel message="Loading Self-Learning AI console..." />;
  }

  const activeModel = modelsData?.active_model;
  const pendingCount = feedbackData?.pending_for_retrain ?? 0;
  const threshold = feedbackData?.retrain_threshold ?? 4;
  const progressPct = Math.min(100, Math.round((pendingCount / threshold) * 100));

  return (
    <div className="space-y-6">
      <ErrorBanner error={error} onRetry={loadAll} />

      {/* Active Model & Retraining Trigger */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <BrainCircuit className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-white">Active Scikit-learn Classifier</h2>
                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-xs font-mono text-cyan-200">
                    {activeModel?.version || 'v1.0.0'}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  RandomForestClassifier + separate IsolationForest anomaly detector · Evaluated against fixed holdout & feedback validation
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                disabled={retraining || pendingCount < threshold}
                onClick={() => handleRetrain(false)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition cursor-pointer disabled:cursor-not-allowed"
                title={
                  pendingCount < threshold
                    ? `Requires ${threshold} new labelled feedback records (${pendingCount} ready)`
                    : 'Retrain model with new feedback'
                }
              >
                <RefreshCw className={`h-3.5 w-3.5 ${retraining ? 'animate-spin' : ''}`} />
                Retrain ({pendingCount}/{threshold})
              </button>

              <button
                disabled={retraining}
                onClick={() => handleRetrain(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 transition cursor-pointer disabled:opacity-50"
              >
                Force Retrain
              </button>
            </div>
          </div>

          {/* Measured Metrics of Active Model */}
          {activeModel && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <MetricBox label="Accuracy" value={`${(activeModel.accuracy * 100).toFixed(2)}%`} />
              <MetricBox label="Precision" value={`${(activeModel.precision_score * 100).toFixed(2)}%`} />
              <MetricBox label="Recall" value={`${(activeModel.recall_score * 100).toFixed(2)}%`} />
              <MetricBox label="F1 Score" value={`${(activeModel.f1_score * 100).toFixed(2)}%`} />
              <MetricBox label="ROC-AUC" value={`${(activeModel.roc_auc * 100).toFixed(2)}%`} />
            </div>
          )}

          {/* Honest Evaluation Notice */}
          <div className="rounded-xl bg-[#091122] border border-slate-800 p-3.5 text-xs text-slate-300 flex items-start gap-2.5">
            <Info className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-200">Latest Evaluation Result</p>
              <p className="text-slate-400 mt-0.5">
                {retrainOutcome?.evaluation_summary || activeModel?.evaluation_summary}
              </p>
            </div>
          </div>
        </div>

        {/* Feedback Buffer Card */}
        <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="text-sm font-bold text-white">Self-Learning Feedback Buffer</h3>
            <p className="text-xs text-slate-400 mt-1">
              Label alerts below as <strong>Real Failure</strong> or <strong>False Alarm</strong>. Every {threshold} new confirmed records automatically trigger a measured retraining cycle.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">New Feedback Queued</span>
              <span className="font-mono font-bold text-cyan-300">
                {pendingCount} / {threshold}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-800">
            <div className="rounded-xl bg-slate-900/70 p-3">
              <span className="text-[11px] text-slate-400 block">Total Confirmed</span>
              <span className="text-lg font-bold font-mono text-white">
                {feedbackData?.total_feedback ?? 0}
              </span>
            </div>
            <div className="rounded-xl bg-slate-900/70 p-3">
              <span className="text-[11px] text-slate-400 block">Model Versions</span>
              <span className="text-lg font-bold font-mono text-cyan-300">
                {modelsData?.versions?.length ?? 1}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Pending Alerts Queue for Operator Confirmation */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-white">Alerts Awaiting Operator Confirmation</h3>
          <p className="text-xs text-slate-400">
            Confirm whether each abnormal alert represented a real fault or a false alarm to store labelled ground truth in SQLite.
          </p>
        </div>

        {pendingAlerts.length === 0 ? (
          <EmptyState
            title="All abnormal alerts have been labelled"
            description="Inject a fault or sensor spike in the Live Simulator to generate new alerts for feedback."
          />
        ) : (
          <div className="space-y-3">
            {pendingAlerts.map((a) => (
              <div
                key={a.id}
                className="rounded-xl bg-[#091122] border border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={a.severity} />
                    <span className="text-sm font-bold text-white">{a.machine_name}</span>
                    <span className="text-xs text-slate-300">{a.title}</span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {formatDateTime(a.timestamp)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">{a.abnormal_reading}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Optional inspection notes..."
                    value={notesById[a.id] || ''}
                    onChange={(e) =>
                      setNotesById((prev) => ({ ...prev, [a.id]: e.target.value }))
                    }
                    className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 w-52"
                  />
                  <button
                    onClick={() => handleLabelAlert(a.id, 'real_failure')}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 px-3 py-1.5 text-xs font-semibold text-rose-200 transition cursor-pointer"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" /> Real Failure
                  </button>
                  <button
                    onClick={() => handleLabelAlert(a.id, 'false_alarm')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition cursor-pointer"
                  >
                    <ThumbsDown className="h-3.5 w-3.5" /> False Alarm
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Model Version & Retraining History */}
      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <GitCommitHorizontal className="h-4 w-4 text-cyan-400" />
          <h3 className="text-sm font-bold text-white">Model Version & Retraining History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-mono uppercase text-[11px]">
                <th className="py-2.5 pr-4">Version</th>
                <th className="py-2.5 pr-4">Created</th>
                <th className="py-2.5 pr-4">Trigger</th>
                <th className="py-2.5 pr-4">Feedback Used</th>
                <th className="py-2.5 pr-4">Accuracy</th>
                <th className="py-2.5 pr-4">F1</th>
                <th className="py-2.5 pr-4">Measured Verdict</th>
                <th className="py-2.5">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(modelsData?.versions || []).map((v) => (
                <tr key={v.id} className="hover:bg-slate-800/30">
                  <td className="py-3 pr-4 font-mono font-bold text-cyan-300">{v.version}</td>
                  <td className="py-3 pr-4 font-mono text-slate-400">{formatDateTime(v.created_at)}</td>
                  <td className="py-3 pr-4 text-slate-300">{v.trigger_reason}</td>
                  <td className="py-3 pr-4 font-mono text-slate-200">{v.feedback_samples}</td>
                  <td className="py-3 pr-4 font-mono text-slate-200">{(v.accuracy * 100).toFixed(2)}%</td>
                  <td className="py-3 pr-4 font-mono text-slate-200">{(v.f1_score * 100).toFixed(2)}%</td>
                  <td className="py-3 pr-4 text-slate-300 max-w-md">{v.evaluation_summary}</td>
                  <td className="py-3">
                    {v.is_active ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> Active
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-500">Archived</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmed Feedback Log */}
      {(feedbackData?.feedback || []).length > 0 && (
        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Confirmed Operator Feedback Log (SQLite)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-mono uppercase text-[11px]">
                  <th className="py-2 pr-4">Timestamp</th>
                  <th className="py-2 pr-4">Machine</th>
                  <th className="py-2 pr-4">Alert</th>
                  <th className="py-2 pr-4">Operator Label</th>
                  <th className="py-2 pr-4">Notes</th>
                  <th className="py-2">Retrain Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {feedbackData.feedback.map((fb) => (
                  <tr key={fb.id}>
                    <td className="py-2.5 pr-4 font-mono text-slate-400">{formatDateTime(fb.created_at)}</td>
                    <td className="py-2.5 pr-4 font-semibold text-white">{fb.machine_name}</td>
                    <td className="py-2.5 pr-4 text-slate-300">{fb.alert_title || `Alert #${fb.alert_id}`}</td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          fb.label === 'real_failure'
                            ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                            : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        }`}
                      >
                        {fb.label === 'real_failure' ? 'Real Failure' : 'False Alarm'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-slate-400">{fb.notes || '--'}</td>
                    <td className="py-2.5 text-slate-300">
                      {fb.used_in_retrain ? 'Included in retrain' : 'Queued'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricBox({ label, value }) {
  return (
    <div className="rounded-xl bg-[#091122] border border-slate-800 p-3">
      <span className="text-[11px] text-slate-400 block">{label}</span>
      <span className="text-base font-bold font-mono text-white mt-0.5 block">{value}</span>
    </div>
  );
}
