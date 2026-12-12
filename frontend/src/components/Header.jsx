import React from 'react';
import { Menu, Pause, Play, RefreshCw } from 'lucide-react';
import { NAV_ITEMS } from './Sidebar';

export function Header({
  activeTab,
  simulatorRunning,
  onToggleSimulator,
  onRefresh,
  isRefreshing,
  onOpenMobile,
  lastUpdated,
}) {
  const current = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  return (
    <header className="h-16 px-4 sm:px-6 flex items-center justify-between border-b border-slate-800/80 bg-[#080F1E]/85 backdrop-blur-md sticky top-0 z-30">
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMobile}
          className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-base sm:text-lg font-bold text-white tracking-tight">
            {current.label}
          </h1>
          <p className="text-[11px] text-slate-400 hidden sm:block">
            Simulated Industrial Sensor Telemetry · Scikit-learn Diagnostics · SQLite Persistence
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        {lastUpdated && (
          <span className="hidden md:inline-block text-[11px] font-mono text-slate-400 mr-1">
            Synced {lastUpdated}
          </span>
        )}

        <button
          onClick={onToggleSimulator}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
            simulatorRunning
              ? 'bg-amber-500/15 text-amber-200 border-amber-500/35 hover:bg-amber-500/25'
              : 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35 hover:bg-emerald-500/25'
          }`}
        >
          {simulatorRunning ? (
            <>
              <Pause className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pause Sim</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Start Sim</span>
            </>
          )}
        </button>

        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 transition cursor-pointer disabled:opacity-50"
          title="Refresh data from FastAPI backend"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-cyan-400' : ''}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>
    </header>
  );
}
