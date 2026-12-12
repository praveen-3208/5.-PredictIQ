import React from 'react';

const STATUS_STYLES = {
  normal: {
    label: 'Normal',
    bg: 'bg-emerald-500/15',
    text: 'text-emerald-300',
    border: 'border-emerald-500/35',
    dot: 'bg-emerald-400',
  },
  warning: {
    label: 'Warning',
    bg: 'bg-amber-500/15',
    text: 'text-amber-300',
    border: 'border-amber-500/40',
    dot: 'bg-amber-400',
  },
  critical: {
    label: 'Critical',
    bg: 'bg-rose-500/15',
    text: 'text-rose-300',
    border: 'border-rose-500/45',
    dot: 'bg-rose-400',
  },
};

export function StatusBadge({ status = 'normal', pulse = false, size = 'sm' }) {
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.normal;
  const padding = size === 'lg' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[11px]';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold tracking-wide uppercase ${padding} ${cfg.bg} ${cfg.text} ${cfg.border}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${cfg.dot} ${pulse ? 'animate-pulse' : ''}`}
      />
      {cfg.label}
    </span>
  );
}

export function getStatusColorHex(status) {
  if (status === 'critical') return '#F43F5E';
  if (status === 'warning') return '#F59E0B';
  return '#10B981';
}
