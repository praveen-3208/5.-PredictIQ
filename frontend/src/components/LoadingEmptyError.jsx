import React from 'react';
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';

export function LoadingPanel({ message = 'Loading live telemetry...' }) {
  return (
    <div className="glass-panel rounded-2xl p-8 flex flex-col items-center justify-center min-h-[240px] gap-3">
      <div className="h-9 w-9 rounded-full border-2 border-cyan-500/30 border-t-cyan-400 animate-spin" />
      <p className="text-sm text-slate-400 font-medium">{message}</p>
    </div>
  );
}

export function ErrorBanner({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 text-rose-200 text-sm">
        <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0" />
        <div>
          <p className="font-semibold text-rose-100">Backend Connection Error</p>
          <p className="text-xs text-rose-300/90">{error}</p>
        </div>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 px-3 py-1.5 text-xs font-semibold text-rose-100 transition cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title = 'No records available', description = 'Try adjusting your filters or generating simulated readings.' }) {
  return (
    <div className="glass-panel rounded-2xl p-10 flex flex-col items-center justify-center text-center gap-2">
      <div className="h-11 w-11 rounded-xl bg-slate-800/80 border border-slate-700/70 flex items-center justify-center text-slate-400 mb-1">
        <Inbox className="h-5 w-5" />
      </div>
      <p className="text-sm font-semibold text-slate-200">{title}</p>
      <p className="text-xs text-slate-400 max-w-md">{description}</p>
    </div>
  );
}
