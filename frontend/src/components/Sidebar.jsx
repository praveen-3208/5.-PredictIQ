import React from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BrainCircuit,
  Cpu,
  Factory,
  Gauge,
  Radio,
  ShieldCheck,
  X,
} from 'lucide-react';

export const NAV_ITEMS = [
  { id: 'overview', label: 'Overview Dashboard', icon: Gauge },
  { id: 'factory', label: 'Digital Factory', icon: Factory },
  { id: 'machines', label: 'Machine Monitoring', icon: Cpu },
  { id: 'simulator', label: 'Live Simulator', icon: Radio },
  { id: 'alerts', label: 'Smart Alerts', icon: Bell },
  { id: 'self-learning', label: 'Self-Learning AI', icon: BrainCircuit },
  { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
  unackAlerts = 0,
  simulatorRunning = false,
  modelVersion = 'v1.0.0',
}) {
  const handleSelect = (id) => {
    onSelectTab(id);
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-68 flex flex-col bg-[#080F1E] border-r border-slate-800/80 transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <Activity className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-base font-extrabold tracking-tight text-white">
                  Predict<span className="text-cyan-400">IQ</span>
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/25">
                  AI
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-tight">Predictive Maintenance</p>
            </div>
          </div>
          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
            Operations Center
          </p>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-blue-600/25 to-cyan-500/15 text-cyan-200 border border-cyan-500/35 shadow-sm shadow-cyan-500/10'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/55 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 ${active ? 'text-cyan-400' : 'text-slate-400'}`}
                  />
                  {item.label}
                </span>
                {item.id === 'alerts' && unackAlerts > 0 && (
                  <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 font-mono">
                    {unackAlerts}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* System Status Footer */}
        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="rounded-xl bg-[#0D172B] border border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Telemetry Stream</span>
              <span
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  simulatorRunning ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    simulatorRunning ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                  }`}
                />
                {simulatorRunning ? 'Live' : 'Paused'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Active ML Model</span>
              <span className="font-mono text-cyan-300 font-semibold">{modelVersion}</span>
            </div>
            <div className="flex items-center gap-1.5 pt-1 text-[10px] text-slate-500 border-t border-slate-800/80">
              <ShieldCheck className="h-3.5 w-3.5 text-cyan-400/70 shrink-0" />
              <span>Software-only simulation mode</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
