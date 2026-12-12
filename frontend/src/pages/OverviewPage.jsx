import React from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Info,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatShortTime } from '../api/client';
import { EmptyState, LoadingPanel } from '../components/LoadingEmptyError';
import { StatusBadge } from '../components/StatusBadge';

const RISK_COLORS = {
  normal: '#10B981',
  warning: '#F59E0B',
  critical: '#F43F5E',
};

export function OverviewPage({ data, loading, onOpenMachine, onNavigate }) {
  if (loading && !data) {
    return <LoadingPanel message="Loading fleet overview telemetry..." />;
  }
  if (!data) {
    return <EmptyState title="No overview data" description="Start the FastAPI backend to load simulated fleet metrics." />;
  }

  const { kpis, risk_distribution, machines, live_series, recent_alerts, disclaimer } = data;

  const chartData = (live_series || []).map((p) => ({
    ...p,
    timeLabel: p.timestamp ? formatShortTime(p.timestamp) : `#${p.step}`,
  }));

  return (
    <div className="space-y-6">
      {/* Simulation Transparency Banner */}
      <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/25 px-4 py-2.5 flex items-center gap-3 text-xs text-cyan-200/90">
        <Info className="h-4 w-4 text-cyan-400 shrink-0" />
        <span>{disclaimer}</span>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <KpiCard
          title="Total Machines"
          value={kpis.total_machines}
          subtitle="Monitored assets"
          icon={Cpu}
          accent="cyan"
        />
        <KpiCard
          title="Healthy Machines"
          value={kpis.healthy_machines}
          subtitle="Nominal operation"
          icon={CheckCircle2}
          accent="emerald"
        />
        <KpiCard
          title="Warning Machines"
          value={kpis.warning_machines}
          subtitle="Early drift / anomaly"
          icon={AlertTriangle}
          accent="amber"
        />
        <KpiCard
          title="Critical Machines"
          value={kpis.critical_machines}
          subtitle="Immediate inspection"
          icon={AlertOctagon}
          accent="rose"
        />
        <KpiCard
          title="Average Health"
          value={`${kpis.average_health.toFixed(1)}%`}
          subtitle="Fleet composite index"
          icon={Activity}
          accent="blue"
        />
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Live Sensor Temperature & Vibration Telemetry */}
        <div className="xl:col-span-2 glass-panel rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-white">Live Fleet Sensor Telemetry</h2>
              <p className="text-xs text-slate-400">
                Real-time simulated temperature (°C) across Industrial Motor, Cooling Pump, and Production Conveyor
              </p>
            </div>
            <button
              onClick={() => onNavigate('simulator')}
              className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
            >
              Open Simulator <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradMotor" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#06B6D4" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradPump" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradConv" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                <XAxis dataKey="timeLabel" tick={{ fill: '#94A3B8', fontSize: 11 }} minTickGap={24} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} unit="°C" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B1325',
                    border: '1px solid rgba(56,189,248,0.25)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="industrial-motor_temp"
                  name="Industrial Motor (°C)"
                  stroke="#06B6D4"
                  strokeWidth={2}
                  fill="url(#gradMotor)"
                />
                <Area
                  type="monotone"
                  dataKey="cooling-pump_temp"
                  name="Cooling Pump (°C)"
                  stroke="#3B82F6"
                  strokeWidth={2}
                  fill="url(#gradPump)"
                />
                <Area
                  type="monotone"
                  dataKey="production-conveyor_temp"
                  name="Production Conveyor (°C)"
                  stroke="#10B981"
                  strokeWidth={2}
                  fill="url(#gradConv)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Failure Risk Distribution */}
        <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-white">Failure Risk Distribution</h2>
            <p className="text-xs text-slate-400 mb-4">
              Current machine state breakdown from ML risk classifier
            </p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={risk_distribution} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                <XAxis dataKey="name" tick={{ fill: '#CBD5E1', fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip
                  cursor={{ fill: 'rgba(56, 189, 248, 0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0B1325',
                    border: '1px solid rgba(56,189,248,0.25)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Machines" radius={[8, 8, 0, 0]} barSize={44} isAnimationActive={false}>
                  {(risk_distribution || []).map((entry) => (
                    <Cell key={entry.key} fill={RISK_COLORS[entry.key] || '#06B6D4'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800/80 text-center">
            {risk_distribution.map((item) => (
              <div key={item.key} className="rounded-lg bg-slate-900/60 py-2 px-1">
                <p className="text-[11px] text-slate-400">{item.name}</p>
                <p className="text-base font-bold font-mono text-white">{item.count}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row: Machine Snapshot Cards + Recent Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Monitored Machines Snapshot</h2>
            <button
              onClick={() => onNavigate('factory')}
              className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
            >
              Digital Factory View <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {machines.map((m) => (
              <button
                key={m.id}
                onClick={() => onOpenMachine(m.id)}
                className="text-left glass-panel glass-panel-hover rounded-2xl p-4 space-y-3 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-mono text-cyan-400 uppercase">{m.code}</span>
                    <h3 className="text-sm font-bold text-white">{m.name}</h3>
                    <p className="text-[11px] text-slate-400">{m.location}</p>
                  </div>
                  <StatusBadge status={m.status} pulse={m.status !== 'normal'} />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                  <div className="rounded-lg bg-slate-900/70 p-2">
                    <span className="text-[10px] text-slate-400 block">Health</span>
                    <span className="font-mono font-bold text-white">{m.health_score.toFixed(1)}%</span>
                  </div>
                  <div className="rounded-lg bg-slate-900/70 p-2">
                    <span className="text-[10px] text-slate-400 block">AI Risk</span>
                    <span className="font-mono font-bold text-cyan-300">
                      {(m.failure_probability * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-900/70 p-2">
                    <span className="text-[10px] text-slate-400 block">Temp</span>
                    <span className="font-mono text-slate-200">{m.temp_c.toFixed(1)}°C</span>
                  </div>
                  <div className="rounded-lg bg-slate-900/70 p-2">
                    <span className="text-[10px] text-slate-400 block">Vibration</span>
                    <span className="font-mono text-slate-200">{m.vibration_mms.toFixed(2)} mm/s</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Recent Alerts */}
        <div className="glass-panel rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-white">Recent Alerts</h2>
            <button
              onClick={() => onNavigate('alerts')}
              className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              View All
            </button>
          </div>
          {recent_alerts.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 py-8">
              No recent alerts recorded yet.
            </div>
          ) : (
            <div className="space-y-2.5 overflow-y-auto max-h-72 pr-1">
              {recent_alerts.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl bg-slate-900/75 border border-slate-800/90 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{a.machine_name}</span>
                    <StatusBadge status={a.severity} />
                  </div>
                  <p className="text-xs text-slate-300 leading-snug">{a.title}</p>
                  <p className="text-[11px] text-slate-400 line-clamp-2">{a.abnormal_reading}</p>
                  <span className="text-[10px] font-mono text-slate-500 block">
                    {formatShortTime(a.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({ title, value, subtitle, icon: Icon, accent }) {
  const accentMap = {
    cyan: 'text-cyan-400 bg-cyan-500/15 border-cyan-500/30',
    emerald: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
    amber: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
    rose: 'text-rose-400 bg-rose-500/15 border-rose-500/30',
    blue: 'text-blue-400 bg-blue-500/15 border-blue-500/30',
  };

  return (
    <div className="glass-panel glass-panel-hover rounded-2xl p-4 flex items-center justify-between">
      <div>
        <p className="text-xs font-medium text-slate-400">{title}</p>
        <p className="text-2xl font-extrabold text-white font-mono mt-1">{value}</p>
        <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>
      </div>
      <div className={`h-11 w-11 rounded-xl border flex items-center justify-center ${accentMap[accent]}`}>
        <Icon className="h-5 w-5" />
      </div>
    </div>
  );
}
