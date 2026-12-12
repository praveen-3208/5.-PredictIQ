import React, { useEffect, useState } from 'react';
import { Download, Info } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, formatShortTime } from '../api/client';
import { EmptyState, ErrorBanner, LoadingPanel } from '../components/LoadingEmptyError';
import { StatusBadge } from '../components/StatusBadge';

export function AnalyticsPage({ refreshSignal }) {
  const [data, setData] = useState(null);
  const [limit, setLimit] = useState(40);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = async () => {
    try {
      setError('');
      const res = await api.getAnalytics(limit);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limit, refreshSignal]);

  if (loading && !data) {
    return <LoadingPanel message="Aggregating historical analytics from SQLite..." />;
  }

  const trends = (data?.trends || []).map((t) => ({
    ...t,
    timeLabel: t.timestamp ? formatShortTime(t.timestamp) : `#${t.index}`,
  }));
  const comparison = data?.comparison || [];

  return (
    <div className="space-y-6">
      <ErrorBanner error={error} onRetry={loadAnalytics} />

      {/* Header Bar with Window Selector + CSV Export */}
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white">Historical Analytics & Machine Comparison</h2>
          <p className="text-xs text-slate-400">
            Aggregated sensor telemetry, health score trajectories, and simulated failure-risk history from SQLite
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-400">Window:</label>
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="rounded-xl bg-[#091122] border border-slate-700 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
            >
              <option value={20}>Last 20 samples</option>
              <option value={40}>Last 40 samples</option>
              <option value={80}>Last 80 samples</option>
              <option value={150}>Last 150 samples</option>
            </select>
          </div>

          <a
            href={api.getExportCsvUrl()}
            download="predictiq_telemetry_report.csv"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-cyan-500/15 transition"
          >
            <Download className="h-4 w-4" />
            Download CSV Report
          </a>
        </div>
      </div>

      {data?.disclaimer && (
        <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/20 px-4 py-2.5 flex items-center gap-2.5 text-xs text-cyan-200/90">
          <Info className="h-4 w-4 text-cyan-400 shrink-0" />
          <span>{data.disclaimer}</span>
        </div>
      )}

      {trends.length === 0 ? (
        <EmptyState title="No historical analytics available" />
      ) : (
        <>
          {/* 1. Machine Health History & Failure Risk History */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-panel rounded-2xl p-5">
              <h3 className="text-sm font-bold text-white">Machine Health History (%)</h3>
              <p className="text-xs text-slate-400 mb-4">Composite health trajectories across all 3 machines</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trends} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                    <XAxis dataKey="timeLabel" tick={{ fill: '#94A3B8', fontSize: 11 }} minTickGap={24} />
                    <YAxis domain={[0, 100]} width={46} tick={{ fill: '#94A3B8', fontSize: 11 }} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B1325',
                        border: '1px solid rgba(56,189,248,0.25)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line type="monotone" dataKey="industrial-motor_health" name="Industrial Motor" stroke="#06B6D4" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="cooling-pump_health" name="Cooling Pump" stroke="#3B82F6" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="production-conveyor_health" name="Production Conveyor" stroke="#10B981" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <h3 className="text-sm font-bold text-white">Simulated Failure-Risk History (%)</h3>
              <p className="text-xs text-slate-400 mb-4">ML failure probability evolution over time</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trends} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                    <XAxis dataKey="timeLabel" tick={{ fill: '#94A3B8', fontSize: 11 }} minTickGap={24} />
                    <YAxis domain={[0, 100]} width={46} tick={{ fill: '#94A3B8', fontSize: 11 }} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B1325',
                        border: '1px solid rgba(56,189,248,0.25)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line type="monotone" dataKey="industrial-motor_risk" name="Industrial Motor" stroke="#F43F5E" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="cooling-pump_risk" name="Cooling Pump" stroke="#F59E0B" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="production-conveyor_risk" name="Production Conveyor" stroke="#A855F7" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* 2. Temperature & Vibration Trends */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-panel rounded-2xl p-5">
              <h3 className="text-sm font-bold text-white">Temperature Trends (°C)</h3>
              <p className="text-xs text-slate-400 mb-4">Thermal behavior across simulated equipment</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trends} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                    <XAxis dataKey="timeLabel" tick={{ fill: '#94A3B8', fontSize: 11 }} minTickGap={24} />
                    <YAxis width={48} tick={{ fill: '#94A3B8', fontSize: 11 }} unit="°C" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B1325',
                        border: '1px solid rgba(56,189,248,0.25)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line type="monotone" dataKey="industrial-motor_temp" name="Industrial Motor" stroke="#06B6D4" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="cooling-pump_temp" name="Cooling Pump" stroke="#3B82F6" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="production-conveyor_temp" name="Production Conveyor" stroke="#10B981" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <h3 className="text-sm font-bold text-white">Vibration Trends (mm/s)</h3>
              <p className="text-xs text-slate-400 mb-4">RMS mechanical vibration monitoring</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trends} margin={{ top: 5, right: 12, left: 6, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                    <XAxis dataKey="timeLabel" tick={{ fill: '#94A3B8', fontSize: 11 }} minTickGap={24} />
                    <YAxis width={66} tick={{ fill: '#94A3B8', fontSize: 11 }} unit=" mm/s" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B1325',
                        border: '1px solid rgba(56,189,248,0.25)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line type="monotone" dataKey="industrial-motor_vib" name="Industrial Motor" stroke="#F59E0B" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="cooling-pump_vib" name="Cooling Pump" stroke="#22D3EE" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="production-conveyor_vib" name="Production Conveyor" stroke="#34D399" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* 3. Side-by-Side Machine Comparison Chart & Summary Table */}
          <div className="glass-panel rounded-2xl p-5 space-y-5">
            <div>
              <h3 className="text-sm font-bold text-white">Machine Comparison Overview</h3>
              <p className="text-xs text-slate-400">
                Average health index vs. average & peak simulated failure risk across all persisted SQLite records
              </p>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={comparison}
                  margin={{ top: 10, right: 20, left: 0, bottom: 4 }}
                  barGap={6}
                  barCategoryGap="28%"
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                  <XAxis dataKey="name" tick={{ fill: '#CBD5E1', fontSize: 12 }} />
                  <YAxis domain={[0, 100]} width={46} tick={{ fill: '#94A3B8', fontSize: 11 }} unit="%" />
                  <Tooltip
                    cursor={{ fill: 'rgba(56, 189, 248, 0.08)' }}
                    contentStyle={{
                      backgroundColor: '#0B1325',
                      border: '1px solid rgba(56,189,248,0.25)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="avg_health" name="Avg Health (%)" fill="#10B981" barSize={28} radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="avg_risk_pct" name="Avg Risk (%)" fill="#06B6D4" barSize={28} radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="max_risk_pct" name="Peak Risk (%)" fill="#F43F5E" barSize={28} radius={[6, 6, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-mono uppercase text-[11px]">
                    <th className="py-2.5 pr-4">Machine</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Readings</th>
                    <th className="py-2.5 pr-4">Avg Health</th>
                    <th className="py-2.5 pr-4">Avg Temp</th>
                    <th className="py-2.5 pr-4">Avg Vib</th>
                    <th className="py-2.5 pr-4">Avg Risk</th>
                    <th className="py-2.5 pr-4">Anomalies</th>
                    <th className="py-2.5">Alerts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {comparison.map((c) => (
                    <tr key={c.machine_id} className="hover:bg-slate-800/30">
                      <td className="py-3 pr-4 font-bold text-white">
                        {c.name} <span className="text-[10px] font-mono text-cyan-400">({c.code})</span>
                      </td>
                      <td className="py-3 pr-4"><StatusBadge status={c.status} /></td>
                      <td className="py-3 pr-4 font-mono text-slate-300">{c.reading_count}</td>
                      <td className="py-3 pr-4 font-mono text-emerald-300">{c.avg_health.toFixed(1)}%</td>
                      <td className="py-3 pr-4 font-mono text-slate-200">{c.avg_temp_c.toFixed(1)}°C</td>
                      <td className="py-3 pr-4 font-mono text-slate-200">{c.avg_vibration_mms.toFixed(2)} mm/s</td>
                      <td className="py-3 pr-4 font-mono text-cyan-300">{c.avg_risk_pct.toFixed(1)}%</td>
                      <td className="py-3 pr-4 font-mono text-amber-300">{c.anomaly_count}</td>
                      <td className="py-3 font-mono text-rose-300">{c.alert_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
