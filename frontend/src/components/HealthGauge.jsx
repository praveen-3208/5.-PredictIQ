import React from 'react';

export function HealthGauge({
  value = 0,
  label = 'Health Index',
  sublabel = '',
  mode = 'health', // 'health' (higher is green) | 'risk' (higher is red)
  size = 132,
}) {
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 0.75; // 270 degree gauge
  const arcLength = circumference * arcFraction;
  const dashOffset = arcLength - (clamped / 100) * arcLength;

  let strokeColor = '#10B981';
  if (mode === 'health') {
    if (clamped < 55) strokeColor = '#F43F5E';
    else if (clamped < 80) strokeColor = '#F59E0B';
  } else {
    if (clamped >= 70) strokeColor = '#F43F5E';
    else if (clamped >= 35) strokeColor = '#F59E0B';
    else strokeColor = '#06B6D4';
  }

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="overflow-visible">
          <g transform={`rotate(135 ${size / 2} ${size / 2})`}>
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="rgba(148, 163, 184, 0.14)"
              strokeWidth={strokeWidth}
              strokeDasharray={`${arcLength} ${circumference}`}
              strokeLinecap="round"
            />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeDasharray={`${arcLength} ${circumference}`}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              style={{
                transition: 'stroke-dashoffset 450ms ease, stroke 300ms ease',
                filter: `drop-shadow(0 0 8px ${strokeColor}55)`,
              }}
            />
          </g>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
          <span className="text-2xl font-bold tracking-tight text-white font-mono">
            {clamped.toFixed(1)}%
          </span>
          {sublabel && (
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400 mt-0.5">
              {sublabel}
            </span>
          )}
        </div>
      </div>
      <span className="text-xs font-medium text-slate-300 -mt-2">{label}</span>
    </div>
  );
}
