import React from 'react';
import { getAspectRuleText } from '../sim/signaling';
import type { SignalAspect, TelemetrySnapshot } from '../sim/types';

export interface CabHUDProps {
  telemetry: TelemetrySnapshot;
  onThrottleUp: () => void;
  onThrottleDown: () => void;
  onBrakeApply: () => void;
  onBrakeRelease: () => void;
  onEmergencyBrake: () => void;
  onReleaseEmergencyBrake: () => void;
  onToggleDoors: () => void;
  onToggleHeadlight: () => void;
  onReset: () => void;
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${Math.round(meters)} m`;
}

function aspectBadgeClasses(aspect: SignalAspect): string {
  switch (aspect) {
    case 'GREEN':
      return 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300';
    case 'DOUBLE_YELLOW':
      return 'border-amber-400/50 bg-amber-400/15 text-amber-300';
    case 'YELLOW':
      return 'border-yellow-500/50 bg-yellow-500/15 text-yellow-300';
    case 'RED':
      return 'border-rose-500/60 bg-rose-500/20 text-rose-300';
  }
}

function aspectDotColor(aspect: SignalAspect): string {
  switch (aspect) {
    case 'GREEN':
      return 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]';
    case 'DOUBLE_YELLOW':
      return 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]';
    case 'YELLOW':
      return 'bg-yellow-400 shadow-[0_0_8px_rgba(250,204,21,0.8)]';
    case 'RED':
      return 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]';
  }
}

const SpeedometerGauge: React.FC<{
  speedKmh: number;
  limitKmh: number;
  accelerationMs2: number;
  isOverspeed: boolean;
}> = ({ speedKmh, limitKmh, accelerationMs2, isOverspeed }) => {
  const maxGauge = 140;
  const startAngle = -215;
  const endAngle = 35;
  const sweep = endAngle - startAngle; // 250 deg
  const clampedSpeed = Math.min(Math.max(speedKmh, 0), maxGauge);
  const speedAngle = startAngle + (clampedSpeed / maxGauge) * sweep;
  const limitAngle = startAngle + (Math.min(limitKmh, maxGauge) / maxGauge) * sweep;

  const polarToCartesian = (cx: number, cy: number, r: number, angleDeg: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  };

  const describeArc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
    const start = polarToCartesian(cx, cy, r, a0);
    const end = polarToCartesian(cx, cy, r, a1);
    const largeArc = a1 - a0 <= 180 ? '0' : '1';
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
  };

  const needleTip = polarToCartesian(130, 130, 86, speedAngle);
  const limitTickOuter = polarToCartesian(130, 130, 108, limitAngle);
  const limitTickInner = polarToCartesian(130, 130, 88, limitAngle);

  const ticks = [0, 20, 40, 60, 80, 100, 120, 140];

  return (
    <div className="flex flex-col items-center justify-center">
      <svg viewBox="0 0 260 220" className="w-full max-w-[270px] select-none">
        {/* Background track arc */}
        <path
          d={describeArc(130, 130, 98, startAngle, endAngle)}
          fill="none"
          stroke="#1e293b"
          strokeWidth="12"
          strokeLinecap="round"
        />

        {/* Active speed progress arc */}
        {clampedSpeed > 0.2 && (
          <path
            d={describeArc(130, 130, 98, startAngle, speedAngle)}
            fill="none"
            stroke={isOverspeed ? '#f43f5e' : '#38bdf8'}
            strokeWidth="12"
            strokeLinecap="round"
          />
        )}

        {/* Speed limit marker */}
        <line
          x1={limitTickInner.x}
          y1={limitTickInner.y}
          x2={limitTickOuter.x}
          y2={limitTickOuter.y}
          stroke="#f59e0b"
          strokeWidth="3.5"
          strokeLinecap="round"
        />

        {/* Scale ticks and labels */}
        {ticks.map((val) => {
          const ang = startAngle + (val / maxGauge) * sweep;
          const pOuter = polarToCartesian(130, 130, 84, ang);
          const pInner = polarToCartesian(130, 130, 76, ang);
          const pLabel = polarToCartesian(130, 130, 63, ang);
          return (
            <g key={val}>
              <line
                x1={pInner.x}
                y1={pInner.y}
                x2={pOuter.x}
                y2={pOuter.y}
                stroke="#64748b"
                strokeWidth="2"
              />
              <text
                x={pLabel.x}
                y={pLabel.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-slate-400 text-[10px] font-semibold"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Needle */}
        <line
          x1="130"
          y1="130"
          x2={needleTip.x}
          y2={needleTip.y}
          stroke={isOverspeed ? '#fb7185' : '#f8fafc'}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="130" cy="130" r="6" fill="#0f172a" stroke="#94a3b8" strokeWidth="2.5" />

        {/* Digital Readout */}
        <text
          x="130"
          y="168"
          textAnchor="middle"
          className={`font-mono-tabular text-[34px] font-bold ${
            isOverspeed ? 'fill-rose-400' : 'fill-slate-50'
          }`}
        >
          {speedKmh.toFixed(1)}
        </text>
        <text
          x="130"
          y="188"
          textAnchor="middle"
          className="fill-slate-400 text-[11px] font-semibold tracking-widest uppercase"
        >
          KM/H
        </text>
        <text
          x="130"
          y="206"
          textAnchor="middle"
          className="font-mono-tabular fill-slate-500 text-[11px]"
        >
          {accelerationMs2 >= 0 ? '+' : ''}
          {accelerationMs2.toFixed(2)} m/s²
        </text>
      </svg>
    </div>
  );
};

const FourAspectSignalHead: React.FC<{ aspect: SignalAspect }> = ({ aspect }) => {
  // Indian Railways 4-aspect vertical sequence (top to bottom): Yellow (upper), Green, Yellow (lower), Red
  const upperYellowOn = aspect === 'DOUBLE_YELLOW';
  const greenOn = aspect === 'GREEN';
  const lowerYellowOn = aspect === 'YELLOW' || aspect === 'DOUBLE_YELLOW';
  const redOn = aspect === 'RED';

  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-700/80 bg-slate-950 px-3 py-3.5 shadow-inner">
      <div
        title="Upper Yellow"
        className={`h-6 w-6 rounded-full border transition-all ${
          upperYellowOn
            ? 'border-amber-200 bg-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.95)]'
            : 'border-slate-800 bg-slate-900'
        }`}
      />
      <div
        title="Green"
        className={`h-6 w-6 rounded-full border transition-all ${
          greenOn
            ? 'border-emerald-200 bg-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.95)]'
            : 'border-slate-800 bg-slate-900'
        }`}
      />
      <div
        title="Lower Yellow"
        className={`h-6 w-6 rounded-full border transition-all ${
          lowerYellowOn
            ? 'border-yellow-200 bg-yellow-400 shadow-[0_0_14px_rgba(250,204,21,0.95)]'
            : 'border-slate-800 bg-slate-900'
        }`}
      />
      <div
        title="Red"
        className={`h-6 w-6 rounded-full border transition-all ${
          redOn
            ? 'border-rose-200 bg-rose-500 shadow-[0_0_16px_rgba(244,63,94,0.95)]'
            : 'border-slate-800 bg-slate-900'
        }`}
      />
    </div>
  );
};

export const CabHUD: React.FC<CabHUDProps> = ({
  telemetry,
  onThrottleUp,
  onThrottleDown,
  onBrakeApply,
  onBrakeRelease,
  onEmergencyBrake,
  onReleaseEmergencyBrake,
  onToggleDoors,
  onToggleHeadlight,
  onReset,
}) => {
  const bpPct = (telemetry.brakePipePressureKgCm2 / 5.0) * 100;
  const bcPct = (telemetry.brakeCylinderPressureKgCm2 / 4.2) * 100;
  const targetBp = telemetry.emergencyBrake
    ? 0
    : 5.0 - 1.5 * telemetry.brakeCommand;
  const targetBpPct = (targetBp / 5.0) * 100;
  const progressPct = Math.min(
    100,
    Math.max(0, (telemetry.positionM / telemetry.routeLengthM) * 100)
  );

  const runBadge = (() => {
    switch (telemetry.runStatus) {
      case 'READY':
        return { text: 'AT ORIGIN — READY', cls: 'border-sky-500/40 bg-sky-500/15 text-sky-300' };
      case 'RUNNING':
        return { text: 'IN SERVICE', cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' };
      case 'DWELLING':
        return { text: 'STATION DWELL', cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300' };
      case 'COMPLETED':
        return { text: 'TERMINUS REACHED', cls: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200' };
      case 'FAILED_SPAD':
        return { text: 'SPAD — RUN FAILED', cls: 'border-rose-500/70 bg-rose-500/25 text-rose-200' };
    }
  })();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between p-4 md:p-6 gap-4">
      {/* Top Cab Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 px-5 py-3.5 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400 font-bold text-sm">
            WAP7
          </div>
          <div>
            <h1 className="text-base md:text-lg font-semibold tracking-tight text-slate-50">
              RailSim India — Driver Display Unit
            </h1>
            <p className="text-xs text-slate-400">
              KSR Bengaluru (SBC) → Kengeri (KGI) → Ramanagaram (RMGM) • 12.0 km Electrified
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className={`rounded-full border px-3 py-1 text-xs font-semibold tracking-wide ${runBadge.cls}`}>
            {runBadge.text}
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-xs">
            <span className="text-slate-400 mr-2">TIME</span>
            <span className="font-mono-tabular font-semibold text-slate-100">
              {formatTime(telemetry.elapsedTimeS)}
            </span>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-xs">
            <span className="text-slate-400 mr-2">SCORE</span>
            <span className="font-mono-tabular font-semibold text-amber-300">
              {telemetry.score}
            </span>
          </div>
          <button
            type="button"
            onClick={onReset}
            className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 transition cursor-pointer"
          >
            Reset Run
          </button>
        </div>
      </header>

      {/* SPAD or Completion Banner */}
      {telemetry.spadTriggered && (
        <div className="rounded-2xl border border-rose-500/60 bg-rose-950/60 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-rose-300 uppercase tracking-wider">
              Signal Passed at Danger (SPAD) — {telemetry.spadSignalId}
            </p>
            <p className="text-xs text-rose-200/80 mt-0.5">
              Emergency brake engaged automatically. Reset the run to restart from KSR Bengaluru (SBC).
            </p>
          </div>
          <button
            type="button"
            onClick={onReset}
            className="rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs font-bold text-white cursor-pointer"
          >
            Restart Scenario
          </button>
        </div>
      )}

      {telemetry.runStatus === 'COMPLETED' && (
        <div className="rounded-2xl border border-emerald-500/50 bg-emerald-950/50 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-emerald-300 uppercase tracking-wider">
              Arrived at Ramanagaram (RMGM) Terminus
            </p>
            <p className="text-xs text-emerald-200/80 mt-0.5">
              Run completed in {formatTime(telemetry.elapsedTimeS)} with final score {telemetry.score}/1000.
            </p>
          </div>
          <button
            type="button"
            onClick={onReset}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white cursor-pointer"
          >
            Drive Again
          </button>
        </div>
      )}

      {/* Main 3-Column Instrument Panel */}
      <main className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1">
        {/* LEFT COLUMN: Throttle Notch Bar (0-16) & Brake Pipe Pressure Gauge */}
        <section className="lg:col-span-4 rounded-2xl border border-slate-800 bg-slate-900/85 p-5 flex flex-col justify-between gap-5">
          {/* Throttle Notch (0-16) */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Throttle Master Controller
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Notches 0–16 • {telemetry.tractiveEffortKn.toFixed(0)} kN TE
                </p>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="text-xs text-slate-400">NOTCH</span>
                <span className="font-mono-tabular text-2xl font-bold text-sky-400">
                  {telemetry.throttleNotch}
                </span>
                <span className="text-xs text-slate-500">/16</span>
              </div>
            </div>

            {/* 16-segment notch bar */}
            <div className="grid grid-cols-16 gap-1 h-12 items-end rounded-xl border border-slate-800 bg-slate-950 p-2">
              {Array.from({ length: 16 }, (_, idx) => {
                const notchNum = idx + 1;
                const active = telemetry.throttleNotch >= notchNum;
                const heightPct = 35 + ((idx + 1) / 16) * 65;
                const barColor =
                  notchNum >= 13
                    ? 'bg-amber-400'
                    : notchNum >= 7
                    ? 'bg-sky-400'
                    : 'bg-emerald-400';
                return (
                  <div
                    key={notchNum}
                    style={{ height: `${heightPct}%` }}
                    className={`rounded-sm transition-colors ${
                      active ? barColor : 'bg-slate-800'
                    }`}
                    title={`Notch ${notchNum}`}
                  />
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onThrottleDown}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-700 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Notch − (S)
              </button>
              <button
                type="button"
                onClick={onThrottleUp}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-700 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Notch + (W)
              </button>
            </div>
          </div>

          <hr className="border-slate-800" />

          {/* Brake Pipe & Cylinder Pressure Gauge */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Twin-Pipe Air Brakes
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Cmd {Math.round(telemetry.brakeCommand * 100)}% • {telemetry.brakingForceKn.toFixed(0)} kN
                </p>
              </div>
              {telemetry.emergencyBrake && (
                <span className="rounded-md bg-rose-500/20 border border-rose-500/50 px-2 py-0.5 text-[11px] font-bold text-rose-300 animate-pulse">
                  EMERGENCY
                </span>
              )}
            </div>

            {/* Brake Pipe (BP) Gauge */}
            <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-3.5">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="font-semibold text-slate-300">Brake Pipe (BP)</span>
                  <span className="font-mono-tabular font-bold text-emerald-400">
                    {telemetry.brakePipePressureKgCm2.toFixed(2)}{' '}
                    <span className="text-slate-500 font-normal">/ 5.00 kg/cm²</span>
                  </span>
                </div>
                <div className="relative h-3.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-75 ${
                      telemetry.emergencyBrake
                        ? 'bg-rose-500'
                        : telemetry.brakePipePressureKgCm2 < 4.7
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                    }`}
                    style={{ width: `${bpPct}%` }}
                  />
                  {/* Commanded target pressure tick */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white/90"
                    style={{ left: `${targetBpPct}%` }}
                    title={`Target BP: ${targetBp.toFixed(2)} kg/cm²`}
                  />
                </div>
              </div>

              {/* Brake Cylinder (BC) Gauge */}
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="font-semibold text-slate-300">Brake Cylinder (BC)</span>
                  <span className="font-mono-tabular font-bold text-amber-300">
                    {telemetry.brakeCylinderPressureKgCm2.toFixed(2)}{' '}
                    <span className="text-slate-500 font-normal">kg/cm²</span>
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-75"
                    style={{ width: `${bcPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onBrakeApply}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-700 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Apply (A)
              </button>
              <button
                type="button"
                onClick={onBrakeRelease}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-700 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Release (D)
              </button>
              {telemetry.emergencyBrake && !telemetry.spadTriggered && telemetry.speedKmh < 0.5 ? (
                <button
                  type="button"
                  onClick={onReleaseEmergencyBrake}
                  className="rounded-lg border border-amber-500/60 bg-amber-500/20 hover:bg-amber-500/30 px-3 py-1.5 text-xs font-bold text-amber-200 cursor-pointer"
                >
                  Clear E-Brk
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onEmergencyBrake}
                  className="rounded-lg border border-rose-500/50 bg-rose-500/20 hover:bg-rose-500/30 px-3 py-1.5 text-xs font-bold text-rose-300 cursor-pointer"
                >
                  E-Brk (E)
                </button>
              )}
            </div>
          </div>
        </section>

        {/* CENTER COLUMN: Speedometer & Speed Limits */}
        <section className="lg:col-span-4 rounded-2xl border border-slate-800 bg-slate-900/85 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Speedometer & Line Limits
            </h2>
            <div className="flex items-center gap-2">
              {telemetry.isOverspeed && (
                <span className="rounded-md bg-rose-500/25 border border-rose-500/60 px-2 py-0.5 text-[11px] font-bold text-rose-300 animate-pulse">
                  OVERSPEED
                </span>
              )}
              {telemetry.isHarshBraking && (
                <span className="rounded-md bg-amber-500/25 border border-amber-500/60 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                  HARSH BRAKE
                </span>
              )}
            </div>
          </div>

          <SpeedometerGauge
            speedKmh={telemetry.speedKmh}
            limitKmh={telemetry.currentSpeedLimitKmh}
            accelerationMs2={telemetry.accelerationMs2}
            isOverspeed={telemetry.isOverspeed}
          />

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Section Limit
              </div>
              <div className="font-mono-tabular text-xl font-bold text-amber-400 mt-0.5">
                {telemetry.currentSpeedLimitKmh}
                <span className="text-xs font-normal text-slate-500 ml-1">km/h</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Upcoming Limit
              </div>
              {telemetry.upcomingSpeedLimit ? (
                <>
                  <div className="font-mono-tabular text-xl font-bold text-sky-300 mt-0.5">
                    {telemetry.upcomingSpeedLimit.limitKmh}
                    <span className="text-xs font-normal text-slate-500 ml-1">km/h</span>
                  </div>
                  <div className="font-mono-tabular text-[11px] text-slate-400">
                    in {formatDistance(telemetry.upcomingSpeedLimit.distanceM)}
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-500 mt-2">Terminus Ahead</div>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Gradient
              </div>
              <div className="font-mono-tabular text-xl font-bold text-slate-200 mt-0.5">
                {telemetry.currentGradientPerMille > 0 ? '+' : ''}
                {telemetry.currentGradientPerMille.toFixed(1)}
                <span className="text-xs font-normal text-slate-500 ml-0.5">‰</span>
              </div>
              <div className="text-[11px] text-slate-500">
                {telemetry.currentGradientPerMille > 0.2
                  ? 'Uphill'
                  : telemetry.currentGradientPerMille < -0.2
                  ? 'Downhill'
                  : 'Level'}
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Next Signal Aspect & Next Station Distance */}
        <section className="lg:col-span-4 rounded-2xl border border-slate-800 bg-slate-900/85 p-5 flex flex-col justify-between gap-5">
          {/* Next Signal Aspect */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                4-Aspect Signal Ahead
              </h2>
              {telemetry.nextSignal && (
                <span className="font-mono-tabular text-xs font-semibold text-slate-300">
                  {formatDistance(telemetry.nextSignal.distanceM)}
                </span>
              )}
            </div>

            {telemetry.nextSignal ? (
              <div className="flex items-center gap-4 rounded-xl border border-slate-800 bg-slate-950/90 p-3.5">
                <FourAspectSignalHead aspect={telemetry.nextSignal.aspect} />
                <div className="flex-1 min-w-0">
                  <div className="text-xs text-slate-400 truncate">
                    {telemetry.nextSignal.id} • {telemetry.nextSignal.name}
                  </div>
                  <div
                    className={`mt-1.5 inline-block rounded-lg border px-2.5 py-1 text-xs font-bold ${aspectBadgeClasses(
                      telemetry.nextSignal.aspect
                    )}`}
                  >
                    {telemetry.nextSignal.aspect.replace('_', ' ')}
                  </div>
                  <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                    {getAspectRuleText(telemetry.nextSignal.aspect)}
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-400">
                No signals remaining ahead.
              </div>
            )}
          </div>

          <hr className="border-slate-800" />

          {/* Next Station & Doors */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Next Scheduled Station
              </h2>
              <span
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold border ${
                  telemetry.doorsOpen
                    ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                DOORS {telemetry.doorsOpen ? 'OPEN' : 'CLOSED'}
              </span>
            </div>

            {telemetry.nextStation ? (
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <span className="font-mono-tabular text-lg font-bold text-slate-50">
                      {telemetry.nextStation.code}
                    </span>
                    <span className="text-sm text-slate-300 ml-2">
                      {telemetry.nextStation.name}
                    </span>
                  </div>
                  <div className="font-mono-tabular text-lg font-bold text-sky-400">
                    {formatDistance(telemetry.nextStation.distanceM)}
                  </div>
                </div>

                {telemetry.nextStation.atPlatform ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-emerald-300 font-semibold">
                        At Platform (Stop Offset:{' '}
                        {telemetry.nextStation.stopMarkerDeltaM >= 0 ? '+' : ''}
                        {telemetry.nextStation.stopMarkerDeltaM.toFixed(0)} m)
                      </span>
                      {!telemetry.nextStation.isTerminus && (
                        <span className="font-mono-tabular text-amber-300 font-semibold">
                          Dwell: {telemetry.nextStation.dwellRemainingS.toFixed(1)}s
                        </span>
                      )}
                    </div>

                    {!telemetry.nextStation.isTerminus &&
                      telemetry.nextStation.dwellSecondsTotal > 0 && (
                        <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-amber-400 transition-all duration-100"
                            style={{
                              width: `${
                                ((telemetry.nextStation.dwellSecondsTotal -
                                  telemetry.nextStation.dwellRemainingS) /
                                  telemetry.nextStation.dwellSecondsTotal) *
                                100
                              }%`,
                            }}
                          />
                        </div>
                      )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-400">
                        {telemetry.speedKmh < 0.5
                          ? telemetry.doorsOpen
                            ? telemetry.nextStation.dwellCompleted
                              ? 'Dwell complete — press O to close doors'
                              : 'Boarding passengers...'
                            : 'Stopped — press O to open doors'
                          : 'Bring train to a stop (< 0.5 km/h)'}
                      </span>
                      <button
                        type="button"
                        disabled={!telemetry.canToggleDoors}
                        onClick={onToggleDoors}
                        className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-3 py-1 text-xs font-semibold text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                      >
                        Doors (O)
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 flex items-center justify-between">
                    <span>
                      {telemetry.nextStation.isTerminus
                        ? 'Terminus Stop'
                        : `Scheduled Dwell: ${telemetry.nextStation.dwellSecondsTotal}s`}
                    </span>
                    <span className="text-slate-500">
                      Marker km {((telemetry.nextStation.distanceM + telemetry.positionM) / 1000).toFixed(1)}
                    </span>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </section>
      </main>

      {/* Bottom Route Strip & Controls Legend */}
      <footer className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-3">
        {/* Route Progress Track */}
        <div>
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>
              Distance Covered:{' '}
              <strong className="font-mono-tabular text-slate-200">
                {(telemetry.positionM / 1000).toFixed(2)} km
              </strong>{' '}
              / {(telemetry.routeLengthM / 1000).toFixed(1)} km
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onToggleHeadlight}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                  telemetry.headlightOn
                    ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                Headlight (H): {telemetry.headlightOn ? 'ON' : 'OFF'}
              </button>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                  telemetry.hornActive
                    ? 'border-sky-400/60 bg-sky-400/20 text-sky-200'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                Horn (Space)
              </span>
            </div>
          </div>

          <div className="relative h-7 flex items-center">
            <div className="h-1.5 w-full rounded-full bg-slate-800" />
            <div
              className="absolute left-0 h-1.5 rounded-full bg-sky-500/70"
              style={{ width: `${progressPct}%` }}
            />

            {/* Signal aspect dots along route */}
            {telemetry.signalsSummary.map((sig) => {
              const leftPct = Math.min(100, (sig.distanceM / telemetry.routeLengthM) * 100);
              return (
                <div
                  key={sig.id}
                  title={`${sig.id} (${(sig.distanceM / 1000).toFixed(2)} km): ${sig.aspect}`}
                  className={`absolute -translate-x-1/2 h-2.5 w-2.5 rounded-full ${aspectDotColor(
                    sig.aspect
                  )}`}
                  style={{ left: `${leftPct}%` }}
                />
              );
            })}

            {/* Station markers */}
            {telemetry.stations.map((st) => {
              const leftPct = Math.min(100, (st.distanceM / telemetry.routeLengthM) * 100);
              return (
                <div
                  key={st.id}
                  className="absolute -translate-x-1/2 flex flex-col items-center"
                  style={{ left: `${leftPct}%` }}
                >
                  <div
                    className={`h-3.5 w-3.5 rounded-sm border ${
                      st.completed
                        ? 'border-emerald-300 bg-emerald-500'
                        : 'border-slate-300 bg-slate-700'
                    }`}
                  />
                  <span className="mt-0.5 text-[10px] font-bold text-slate-300">
                    {st.code}
                  </span>
                </div>
              );
            })}

            {/* Train indicator */}
            <div
              className="absolute -translate-x-1/2 h-4 w-4 rounded-full border-2 border-white bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.9)]"
              style={{ left: `${progressPct}%` }}
              title="WAP-7 Locomotive"
            />
          </div>
        </div>

        {/* Keybind Legend */}
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
          <span>
            <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200 font-mono-tabular">W</kbd> /{' '}
            <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200 font-mono-tabular">S</kbd> Throttle Notch
          </span>
          <span>
            <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200 font-mono-tabular">A</kbd> /{' '}
            <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200 font-mono-tabular">D</kbd> Air Brake Apply/Release
          </span>
          <span>
            <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-rose-300 font-mono-tabular">E</kbd> Emergency Brake
          </span>
          <span>
            <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200 font-mono-tabular">O</kbd> Open/Close Doors
          </span>
          <span>
            <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200 font-mono-tabular">H</kbd> Headlight
          </span>
          <span>
            <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200 font-mono-tabular">Space</kbd> Horn
          </span>
        </div>
      </footer>
    </div>
  );
};
