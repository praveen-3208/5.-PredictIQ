import React from 'react';
import { ArrowUpRight, Cpu, Droplets, Layers } from 'lucide-react';
import { getStatusColorHex, StatusBadge } from '../components/StatusBadge';
import { LoadingPanel } from '../components/LoadingEmptyError';

export function DigitalFactoryPage({ machines, loading, onOpenMachine }) {
  if (loading && (!machines || machines.length === 0)) {
    return <LoadingPanel message="Rendering Digital Factory floor..." />;
  }

  const byId = Object.fromEntries((machines || []).map((m) => [m.id, m]));
  const pump = byId['cooling-pump'];
  const motor = byId['industrial-motor'];
  const conveyor = byId['production-conveyor'];

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white">Interactive Digital Factory Floor</h2>
          <p className="text-xs text-slate-400">
            Live schematic of Bay A–C connected equipment. Click any machine unit to open its Machine Monitoring telemetry view.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 text-emerald-300">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Normal
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-300">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Warning
          </span>
          <span className="inline-flex items-center gap-1.5 text-rose-300">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400" /> Critical
          </span>
        </div>
      </div>

      {/* Interactive Factory Floor Schematic */}
      <div className="glass-panel rounded-2xl p-4 sm:p-6 overflow-hidden">
        <div className="relative rounded-2xl bg-[#060B16] border border-slate-800/90 p-4 sm:p-6">
          <svg
            viewBox="0 0 1000 420"
            className="w-full h-auto"
            role="img"
            aria-label="Digital Factory interactive machine layout"
          >
            <defs>
              <pattern id="factoryGrid" width="32" height="32" patternUnits="userSpaceOnUse">
                <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(56,189,248,0.06)" strokeWidth="1" />
              </pattern>
              <filter id="glowSoft" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="5" result="blur" />
                <feComposite in="SourceGraphic" in2="blur" operator="over" />
              </filter>
            </defs>

            <rect width="1000" height="420" rx="16" fill="url(#factoryGrid)" />

            {/* Zone labels */}
            <text x="55" y="42" fill="#64748B" fontSize="12" fontFamily="JetBrains Mono" fontWeight="600">
              BAY B · THERMAL COOLANT LOOP
            </text>
            <text x="375" y="42" fill="#64748B" fontSize="12" fontFamily="JetBrains Mono" fontWeight="600">
              BAY A · MAIN DRIVE LINE
            </text>
            <text x="695" y="42" fill="#64748B" fontSize="12" fontFamily="JetBrains Mono" fontWeight="600">
              BAY C · ASSEMBLY CONVEYOR
            </text>

            {/* Connecting Coolant Pipe: Pump -> Motor */}
            <path
              d="M 295 190 L 365 190"
              stroke="#1E293B"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M 295 190 L 365 190"
              stroke="#06B6D4"
              strokeWidth="3"
              className="flow-animated"
            />

            {/* Connecting Drive Shaft / Power Coupling: Motor -> Conveyor */}
            <path
              d="M 635 190 L 705 190"
              stroke="#1E293B"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M 635 190 L 705 190"
              stroke="#3B82F6"
              strokeWidth="3"
              className="flow-animated"
            />

            {/* 1. COOLING PUMP NODE */}
            <FactoryUnitNode
              x={45}
              y={70}
              width={250}
              height={265}
              machine={pump}
              kind="pump"
              onClick={() => pump && onOpenMachine(pump.id)}
            />

            {/* 2. INDUSTRIAL MOTOR NODE */}
            <FactoryUnitNode
              x={365}
              y={70}
              width={270}
              height={265}
              machine={motor}
              kind="motor"
              onClick={() => motor && onOpenMachine(motor.id)}
            />

            {/* 3. PRODUCTION CONVEYOR NODE */}
            <FactoryUnitNode
              x={705}
              y={70}
              width={250}
              height={265}
              machine={conveyor}
              kind="conveyor"
              onClick={() => conveyor && onOpenMachine(conveyor.id)}
            />
          </svg>
        </div>

        {/* Accessible Quick Cards Below Schematic */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5">
          {[
            { machine: pump, icon: Droplets, subtitle: 'Centrifugal Coolant Pump' },
            { machine: motor, icon: Cpu, subtitle: '150 kW Induction Drive Motor' },
            { machine: conveyor, icon: Layers, subtitle: 'Heavy-Duty Belt & Gearbox' },
          ].map(({ machine, icon: Icon, subtitle }) => {
            if (!machine) return null;
            return (
              <button
                key={machine.id}
                onClick={() => onOpenMachine(machine.id)}
                className="text-left rounded-xl bg-[#0B1325] hover:bg-[#101C36] border border-slate-800 hover:border-cyan-500/40 p-4 transition flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center text-cyan-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">{machine.name}</p>
                    <p className="text-[11px] text-slate-400">{subtitle}</p>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge status={machine.status} pulse={machine.status !== 'normal'} />
                  <span className="text-[11px] text-cyan-400 inline-flex items-center gap-0.5 font-medium">
                    Inspect <ArrowUpRight className="h-3 w-3" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function FactoryUnitNode({ x, y, width, height, machine, kind, onClick }) {
  const status = machine?.status || 'normal';
  const color = getStatusColorHex(status);
  const name = machine?.name || kind;
  const code = machine?.code || '--';
  const health = machine ? `${machine.health_score.toFixed(1)}%` : '--';
  const temp = machine?.latest_reading ? `${machine.latest_reading.temp_c.toFixed(1)}°C` : '--';
  const vib = machine?.latest_reading ? `${machine.latest_reading.vibration_mms.toFixed(2)} mm/s` : '--';
  const risk = machine?.latest_prediction
    ? `${(machine.latest_prediction.failure_probability * 100).toFixed(0)}%`
    : '--';

  return (
    <g
      transform={`translate(${x}, ${y})`}
      onClick={onClick}
      style={{ cursor: 'pointer' }}
      className="group"
    >
      {/* Card Frame */}
      <rect
        width={width}
        height={height}
        rx="16"
        fill="#0D1629"
        stroke={color}
        strokeOpacity="0.65"
        strokeWidth="2"
      />
      {/* Top Glow Bar */}
      <rect x="14" y="12" width={width - 28} height="4" rx="2" fill={color} opacity="0.85" />

      {/* Header */}
      <text x="18" y="38" fill="#38BDF8" fontSize="11" fontFamily="JetBrains Mono" fontWeight="600">
        {code}
      </text>
      <circle cx={width - 26} cy="34" r="6" fill={color}>
        {status !== 'normal' && (
          <animate attributeName="opacity" values="1;0.3;1" dur="1.4s" repeatCount="indefinite" />
        )}
      </circle>
      <text x="18" y="58" fill="#F8FAFC" fontSize="15" fontWeight="700">
        {name}
      </text>

      {/* Machine Vector Illustration */}
      {kind === 'pump' && (
        <g transform={`translate(${width / 2 - 48}, 74)`}>
          <rect x="8" y="34" width="80" height="44" rx="8" fill="#13223F" stroke={color} strokeWidth="2" />
          <circle cx="48" cy="56" r="24" fill="#0B1325" stroke="#38BDF8" strokeWidth="2.5" />
          <circle cx="48" cy="56" r="9" fill={color} opacity="0.85" />
          <rect x="38" y="14" width="20" height="18" rx="3" fill="#1E293B" stroke="#64748B" strokeWidth="1.5" />
          <rect x="76" y="48" width="20" height="16" rx="3" fill="#1E293B" stroke="#64748B" strokeWidth="1.5" />
        </g>
      )}

      {kind === 'motor' && (
        <g transform={`translate(${width / 2 - 58}, 74)`}>
          <rect x="10" y="24" width="90" height="58" rx="10" fill="#13223F" stroke={color} strokeWidth="2" />
          {/* Cooling fins */}
          <line x1="24" y1="34" x2="86" y2="34" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="2" />
          <line x1="24" y1="45" x2="86" y2="45" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="2" />
          <line x1="24" y1="56" x2="86" y2="56" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="2" />
          <line x1="24" y1="67" x2="86" y2="67" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="2" />
          {/* Rotor shaft */}
          <rect x="100" y="46" width="18" height="14" rx="2" fill="#94A3B8" />
          <circle cx="10" cy="53" r="6" fill={color} />
        </g>
      )}

      {kind === 'conveyor' && (
        <g transform={`translate(${width / 2 - 58}, 78)`}>
          <rect x="6" y="34" width="104" height="28" rx="14" fill="#13223F" stroke={color} strokeWidth="2" />
          <circle cx="22" cy="48" r="8" fill="#0B1325" stroke="#38BDF8" strokeWidth="2" />
          <circle cx="58" cy="48" r="8" fill="#0B1325" stroke="#38BDF8" strokeWidth="2" />
          <circle cx="94" cy="48" r="8" fill="#0B1325" stroke="#38BDF8" strokeWidth="2" />
          <rect x="34" y="14" width="22" height="16" rx="3" fill="#1E3A8A" stroke="#60A5FA" strokeWidth="1.5" />
          <rect x="66" y="18" width="20" height="12" rx="3" fill="#0E7490" stroke="#22D3EE" strokeWidth="1.5" />
        </g>
      )}

      {/* Telemetry Footer Box */}
      <rect x="14" y="176" width={width - 28} height="74" rx="10" fill="#091122" stroke="#1E293B" />
      <text x="26" y="198" fill="#94A3B8" fontSize="10">HEALTH</text>
      <text x="26" y="214" fill="#FFFFFF" fontSize="13" fontFamily="JetBrains Mono" fontWeight="700">{health}</text>

      <text x={width / 2 + 6} y="198" fill="#94A3B8" fontSize="10">AI RISK</text>
      <text x={width / 2 + 6} y="214" fill={color} fontSize="13" fontFamily="JetBrains Mono" fontWeight="700">{risk}</text>

      <text x="26" y="236" fill="#CBD5E1" fontSize="11" fontFamily="JetBrains Mono">
        {temp} · {vib}
      </text>
    </g>
  );
}
