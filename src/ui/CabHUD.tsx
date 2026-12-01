import React, { useState } from 'react';
import type { CameraMode } from '../render/SceneManager';
import { getAspectRuleText } from '../sim/signaling';
import type { SignalAspect, TelemetrySnapshot } from '../sim/types';

export interface CabHUDProps {
  telemetry: TelemetrySnapshot;
  isMuted: boolean;
  cameraMode: CameraMode;
  onToggleMute: () => void;
  onToggleCamera: () => void;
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
      return 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300';
    case 'DOUBLE_YELLOW':
      return 'border-amber-400/50 bg-amber-400/20 text-amber-300';
    case 'YELLOW':
      return 'border-yellow-400/50 bg-yellow-500/20 text-yellow-300';
    case 'RED':
      return 'border-rose-500/60 bg-rose-500/25 text-rose-300';
  }
}

function aspectDotColor(aspect: SignalAspect): string {
  switch (aspect) {
    case 'GREEN':
      return 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]';
    case 'DOUBLE_YELLOW':
      return 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]';
    case 'YELLOW':
      return 'bg-yellow-400 shadow-[0_0_6px_rgba(250,204,21,0.9)]';
    case 'RED':
      return 'bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.95)]';
  }
}

const CompactSpeedometer: React.FC<{
  speedKmh: number;
  limitKmh: number;
  accelerationMs2: number;
  isOverspeed: boolean;
}> = ({ speedKmh, limitKmh, accelerationMs2, isOverspeed }) => {
  const maxGauge = 140;
  const startAngle = -195;
  const endAngle = 15;
  const sweep = endAngle - startAngle; // 210 deg
  const clampedSpeed = Math.min(Math.max(speedKmh, 0), maxGauge);
  const speedAngle = startAngle + (clampedSpeed / maxGauge) * sweep;
  const limitAngle = startAngle + (Math.min(limitKmh, maxGauge) / maxGauge) * sweep;

  const polar = (cx: number, cy: number, r: number, angleDeg: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };

  const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
    const start = polar(cx, cy, r, a0);
    const end = polar(cx, cy, r, a1);
    const largeArc = a1 - a0 <= 180 ? '0' : '1';
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
  };

  const limitInner = polar(80, 68, 45, limitAngle);
  const limitOuter = polar(80, 68, 59, limitAngle);

  return (
    <svg viewBox="0 0 160 96" className="w-[144px] h-[86px] shrink-0 select-none">
      <path
        d={arc(80, 68, 52, startAngle, endAngle)}
        fill="none"
        stroke="rgba(51,65,85,0.7)"
        strokeWidth="8"
        strokeLinecap="round"
      />
      {clampedSpeed > 0.2 && (
        <path
          d={arc(80, 68, 52, startAngle, speedAngle)}
          fill="none"
          stroke={isOverspeed ? '#fb7185' : '#38bdf8'}
          strokeWidth="8"
          strokeLinecap="round"
        />
      )}
      <line
        x1={limitInner.x}
        y1={limitInner.y}
        x2={limitOuter.x}
        y2={limitOuter.y}
        stroke="#f59e0b"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <text
        x="80"
        y="66"
        textAnchor="middle"
        className={`font-mono-tabular text-[26px] font-bold ${
          isOverspeed ? 'fill-rose-400' : 'fill-slate-50'
        }`}
      >
        {speedKmh.toFixed(1)}
      </text>
      <text
        x="80"
        y="80"
        textAnchor="middle"
        className="fill-slate-400 text-[9px] font-semibold tracking-widest uppercase"
      >
        KM/H
      </text>
      <text
        x="80"
        y="92"
        textAnchor="middle"
        className="font-mono-tabular fill-slate-400 text-[9px]"
      >
        {accelerationMs2 >= 0 ? '+' : ''}
        {accelerationMs2.toFixed(2)} m/s²
      </text>
    </svg>
  );
};

const MiniFourAspectHead: React.FC<{ aspect: SignalAspect }> = ({ aspect }) => {
  const upperYellowOn = aspect === 'DOUBLE_YELLOW';
  const greenOn = aspect === 'GREEN';
  const lowerYellowOn = aspect === 'YELLOW' || aspect === 'DOUBLE_YELLOW';
  const redOn = aspect === 'RED';

  return (
    <div className="flex flex-col items-center gap-1 rounded-lg border border-white/15 bg-slate-950/90 px-1.5 py-1.5">
      <div
        className={`h-2.5 w-2.5 rounded-full ${
          upperYellowOn
            ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.95)]'
            : 'bg-slate-800'
        }`}
      />
      <div
        className={`h-2.5 w-2.5 rounded-full ${
          greenOn
            ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)]'
            : 'bg-slate-800'
        }`}
      />
      <div
        className={`h-2.5 w-2.5 rounded-full ${
          lowerYellowOn
            ? 'bg-yellow-400 shadow-[0_0_8px_rgba(250,204,21,0.95)]'
            : 'bg-slate-800'
        }`}
      />
      <div
        className={`h-2.5 w-2.5 rounded-full ${
          redOn
            ? 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.95)]'
            : 'bg-slate-800'
        }`}
      />
    </div>
  );
};

const SpeakerIcon: React.FC<{ muted: boolean }> = ({ muted }) =>
  muted ? (
    <svg viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
      <path d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM12.293 7.293a1 1 0 011.414 0L15 8.586l1.293-1.293a1 1 0 111.414 1.414L16.414 10l1.293 1.293a1 1 0 01-1.414 1.414L15 11.414l-1.293 1.293a1 1 0 01-1.414-1.414L13.586 10l-1.293-1.293a1 1 0 010-1.414z" />
    </svg>
  ) : (
    <svg viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
      <path
        fillRule="evenodd"
        d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071 1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414zm-2.829 2.828a1 1 0 011.415 0A5.983 5.983 0 0115 10a5.984 5.984 0 01-1.757 4.243 1 1 0 01-1.415-1.415A3.984 3.984 0 0013 10a3.983 3.983 0 00-1.172-2.828 1 1 0 010-1.415z"
        clipRule="evenodd"
      />
    </svg>
  );

export const CabHUD: React.FC<CabHUDProps> = ({
  telemetry,
  isMuted,
  cameraMode,
  onToggleMute,
  onToggleCamera,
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
  const [hudHidden, setHudHidden] = useState(false);

  const bpPct = (telemetry.brakePipePressureKgCm2 / 5.0) * 100;
  const bcPct = (telemetry.brakeCylinderPressureKgCm2 / 4.2) * 100;
  const targetBp = telemetry.emergencyBrake ? 0 : 5.0 - 1.5 * telemetry.brakeCommand;
  const targetBpPct = (targetBp / 5.0) * 100;
  const progressPct = Math.min(
    100,
    Math.max(0, (telemetry.positionM / telemetry.routeLengthM) * 100)
  );

  const runBadge = (() => {
    switch (telemetry.runStatus) {
      case 'READY':
        return { text: 'READY', cls: 'border-sky-400/40 bg-sky-500/20 text-sky-200' };
      case 'RUNNING':
        return { text: 'RUNNING', cls: 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200' };
      case 'DWELLING':
        return { text: 'DWELL', cls: 'border-amber-400/40 bg-amber-500/20 text-amber-200' };
      case 'COMPLETED':
        return { text: 'TERMINUS', cls: 'border-emerald-300/60 bg-emerald-500/25 text-emerald-100' };
      case 'FAILED_SPAD':
        return { text: 'SPAD FAIL', cls: 'border-rose-400/70 bg-rose-500/30 text-rose-100' };
    }
  })();

  if (hudHidden) {
    return (
      <div className="fixed inset-0 pointer-events-none z-20 flex items-start justify-end gap-2 p-3">
        <button
          type="button"
          onClick={onToggleMute}
          title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
          aria-label={isMuted ? 'Unmute Audio' : 'Mute Audio'}
          className={`pointer-events-auto flex items-center gap-1 rounded-xl border backdrop-blur-md px-2.5 py-1.5 text-xs font-semibold shadow-lg cursor-pointer ${
            isMuted
              ? 'border-rose-400/50 bg-rose-950/70 text-rose-200'
              : 'border-white/15 bg-slate-950/65 text-slate-200 hover:bg-slate-900/80'
          }`}
        >
          <SpeakerIcon muted={isMuted} />
        </button>
        <button
          type="button"
          onClick={() => setHudHidden(false)}
          className="pointer-events-auto rounded-xl border border-white/15 bg-slate-950/65 backdrop-blur-md px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-900/80 shadow-lg cursor-pointer"
        >
          Show HUD
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between p-2.5 md:p-3.5">
      {/* TOP EDGE DOCK (Compact glassmorphic strip) */}
      <div className="flex flex-col gap-2">
        <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-slate-950/65 backdrop-blur-md px-3.5 py-2 shadow-xl">
          {/* Left: Loco, Run Status, Time, Score */}
          <div className="flex items-center gap-2.5">
            <span className="rounded-lg bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-xs font-bold text-amber-300">
              WAP-7
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${runBadge.cls}`}
            >
              {runBadge.text}
            </span>
            <span className="font-mono-tabular text-xs text-slate-200">
              {formatTime(telemetry.elapsedTimeS)}
            </span>
            <span className="text-xs text-slate-400">
              SCORE <strong className="font-mono-tabular text-amber-300">{telemetry.score}</strong>
            </span>
          </div>

          {/* Center: Next Station + Dwell / Platform Prompt */}
          {telemetry.nextStation && (
            <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-slate-900/60 px-3 py-1 text-xs">
              <span className="text-slate-400">NEXT</span>
              <span className="font-mono-tabular font-bold text-slate-100">
                {telemetry.nextStation.code}
              </span>
              <span className="hidden sm:inline text-slate-300">
                {telemetry.nextStation.name}
              </span>
              <span className="font-mono-tabular font-bold text-sky-300">
                {formatDistance(telemetry.nextStation.distanceM)}
              </span>
              {telemetry.nextStation.atPlatform && (
                <span className="rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                  {telemetry.nextStation.isTerminus
                    ? `Platform (${telemetry.nextStation.stopMarkerDeltaM >= 0 ? '+' : ''}${telemetry.nextStation.stopMarkerDeltaM.toFixed(0)}m)`
                    : telemetry.doorsOpen
                    ? telemetry.nextStation.dwellCompleted
                      ? 'Dwell Done — Close Doors (O)'
                      : `Dwell ${telemetry.nextStation.dwellRemainingS.toFixed(1)}s`
                    : telemetry.speedKmh < 0.5
                    ? 'Stopped — Press O for Doors'
                    : 'At Platform'}
                </span>
              )}
            </div>
          )}

          {/* Right: Next 4-Aspect Signal + HUD Toggle + Reset */}
          <div className="flex items-center gap-2.5">
            {telemetry.nextSignal && (
              <div
                title={getAspectRuleText(telemetry.nextSignal.aspect)}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-900/60 px-2.5 py-1"
              >
                <MiniFourAspectHead aspect={telemetry.nextSignal.aspect} />
                <div className="leading-tight">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded border px-1.5 py-0.2 text-[10px] font-bold ${aspectBadgeClasses(
                        telemetry.nextSignal.aspect
                      )}`}
                    >
                      {telemetry.nextSignal.aspect.replace('_', ' ')}
                    </span>
                    <span className="font-mono-tabular text-xs font-semibold text-slate-100">
                      {formatDistance(telemetry.nextSignal.distanceM)}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate max-w-[140px]">
                    {telemetry.nextSignal.id}
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onToggleCamera}
              title="Toggle Cab / Chase Camera (C)"
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                cameraMode === 'CHASE'
                  ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                  : 'border-white/15 bg-slate-900/75 hover:bg-slate-800 text-slate-200'
              }`}
            >
              {cameraMode === 'CAB' ? 'Cab (C)' : 'Chase (C)'}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              aria-label={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              className={`flex items-center justify-center rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                isMuted
                  ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                  : 'border-white/15 bg-slate-900/75 hover:bg-slate-800 text-slate-200'
              }`}
            >
              <SpeakerIcon muted={isMuted} />
            </button>
            <button
              type="button"
              onClick={() => setHudHidden(true)}
              className="rounded-lg border border-white/15 bg-slate-900/75 hover:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 cursor-pointer"
            >
              Hide HUD
            </button>
            <button
              type="button"
              onClick={onReset}
              className="rounded-lg border border-white/15 bg-slate-900/75 hover:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 cursor-pointer"
            >
              Reset
            </button>
          </div>
        </header>

        {/* Station Stopping (±30m), Dwell Countdown, and Departure Prompts */}
        {telemetry.nextStation?.atPlatform &&
          !telemetry.nextStation.isTerminus &&
          telemetry.speedKmh < 0.5 &&
          !telemetry.doorsOpen &&
          !telemetry.nextStation.dwellCompleted && (
            <div
              className={`pointer-events-auto mx-auto flex flex-wrap items-center gap-3 rounded-xl border backdrop-blur-md px-4 py-2 text-xs shadow-xl ${
                Math.abs(telemetry.nextStation.stopMarkerDeltaM) <= 30
                  ? 'border-emerald-400/50 bg-emerald-950/75 text-emerald-100'
                  : 'border-amber-400/50 bg-amber-950/75 text-amber-100'
              }`}
            >
              {Math.abs(telemetry.nextStation.stopMarkerDeltaM) <= 30 ? (
                <span className="font-semibold">
                  At {telemetry.nextStation.name} ({telemetry.nextStation.code}) — Within ±30m Stop
                  Zone ({telemetry.nextStation.stopMarkerDeltaM >= 0 ? '+' : ''}
                  {telemetry.nextStation.stopMarkerDeltaM.toFixed(1)}m). Press{' '}
                  <kbd className="rounded bg-slate-900 px-1.5 py-0.5 font-mono-tabular">O</kbd> to
                  open doors.
                </span>
              ) : (
                <span className="font-semibold">
                  At {telemetry.nextStation.code} Platform —{' '}
                  {Math.abs(telemetry.nextStation.stopMarkerDeltaM).toFixed(1)}m{' '}
                  {telemetry.nextStation.stopMarkerDeltaM < 0 ? 'short of' : 'past'} STOP marker
                  (target ±30m). Adjust or press{' '}
                  <kbd className="rounded bg-slate-900 px-1.5 py-0.5 font-mono-tabular">O</kbd>.
                </span>
              )}
              <button
                type="button"
                onClick={onToggleDoors}
                className="rounded-lg bg-amber-400 hover:bg-amber-300 px-3 py-1 font-bold text-slate-950 cursor-pointer"
              >
                Open Doors (O)
              </button>
            </div>
          )}

        {telemetry.runStatus === 'DWELLING' && telemetry.nextStation && (
          <div className="pointer-events-auto mx-auto flex flex-col gap-1.5 min-w-[300px] rounded-xl border border-amber-400/50 bg-slate-950/80 backdrop-blur-md px-4 py-2.5 text-xs shadow-xl">
            <div className="flex items-center justify-between gap-4">
              <span className="font-bold text-amber-300">
                Boarding at {telemetry.nextStation.name} ({telemetry.nextStation.code})
              </span>
              <span className="font-mono-tabular font-bold text-slate-100">
                {telemetry.nextStation.dwellRemainingS.toFixed(1)}s
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-100"
                style={{
                  width: `${
                    telemetry.nextStation.dwellSecondsTotal > 0
                      ? ((telemetry.nextStation.dwellSecondsTotal -
                          telemetry.nextStation.dwellRemainingS) /
                          telemetry.nextStation.dwellSecondsTotal) *
                        100
                      : 100
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {telemetry.doorsOpen &&
          telemetry.runStatus !== 'DWELLING' &&
          telemetry.runStatus !== 'COMPLETED' &&
          telemetry.nextStation?.code === 'RMGM' && (
            <div className="pointer-events-auto mx-auto flex items-center gap-3 rounded-xl border border-emerald-400/60 bg-emerald-950/80 backdrop-blur-md px-4 py-2 text-xs shadow-xl">
              <span className="font-semibold text-emerald-100">
                Dwell Complete — Starter Signal Cleared! Press{' '}
                <kbd className="rounded bg-slate-900 px-1.5 py-0.5 font-mono-tabular">O</kbd> to
                close doors &amp; depart for RMGM.
              </span>
              <button
                type="button"
                onClick={onToggleDoors}
                className="rounded-lg bg-emerald-400 hover:bg-emerald-300 px-3 py-1 font-bold text-slate-950 cursor-pointer"
              >
                Close Doors (O)
              </button>
            </div>
          )}
      </div>

      {/* CENTER ~75% OF SCREEN LEFT COMPLETELY OPEN FOR 3D CAB VIEW */}

      {/* BOTTOM EDGE DOCK (Compact glassmorphic driver console) */}
      <footer className="pointer-events-auto rounded-2xl border border-white/10 bg-slate-950/65 backdrop-blur-md px-3.5 py-2.5 shadow-2xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-3">
          {/* LEFT: Throttle Notch Bar (0-16) */}
          <div className="lg:col-span-3 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Throttle <span className="text-slate-500">({telemetry.tractiveEffortKn.toFixed(0)} kN)</span>
              </span>
              <span className="font-mono-tabular font-bold text-sky-300">
                N{telemetry.throttleNotch}
                <span className="text-slate-500 font-normal">/16</span>
              </span>
            </div>

            <div className="grid grid-cols-16 gap-0.5 h-7 items-end rounded-lg border border-white/10 bg-slate-950/80 p-1">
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
                    className={`rounded-[2px] ${active ? barColor : 'bg-slate-800/90'}`}
                  />
                );
              })}
            </div>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={onThrottleDown}
                className="flex-1 rounded-md border border-white/10 bg-slate-900/75 hover:bg-slate-800 py-0.5 text-[11px] font-semibold text-slate-200 cursor-pointer"
              >
                − (S)
              </button>
              <button
                type="button"
                onClick={onThrottleUp}
                className="flex-1 rounded-md border border-white/10 bg-slate-900/75 hover:bg-slate-800 py-0.5 text-[11px] font-semibold text-slate-200 cursor-pointer"
              >
                + (W)
              </button>
            </div>
          </div>

          {/* CENTER: Speedometer + Limits + Route Progress */}
          <div className="lg:col-span-5 flex items-center gap-3 border-y lg:border-y-0 lg:border-x border-white/10 py-1.5 lg:py-0 lg:px-3">
            <CompactSpeedometer
              speedKmh={telemetry.speedKmh}
              limitKmh={telemetry.currentSpeedLimitKmh}
              accelerationMs2={telemetry.accelerationMs2}
              isOverspeed={telemetry.isOverspeed}
            />

            <div className="flex-1 min-w-0 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3">
                  <div>
                    <span className="text-[10px] uppercase text-slate-400 mr-1">Limit</span>
                    <strong className="font-mono-tabular text-amber-300">
                      {telemetry.currentSpeedLimitKmh}
                    </strong>
                  </div>
                  {telemetry.upcomingSpeedLimit && (
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 mr-1">Next</span>
                      <strong className="font-mono-tabular text-sky-300">
                        {telemetry.upcomingSpeedLimit.limitKmh}
                      </strong>
                      <span className="font-mono-tabular text-[10px] text-slate-400 ml-1">
                        ({formatDistance(telemetry.upcomingSpeedLimit.distanceM)})
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-[10px] uppercase text-slate-400 mr-1">Grade</span>
                    <strong className="font-mono-tabular text-slate-200">
                      {telemetry.currentGradientPerMille > 0 ? '+' : ''}
                      {telemetry.currentGradientPerMille.toFixed(1)}‰
                    </strong>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {telemetry.isOverspeed && (
                    <span className="rounded bg-rose-500/30 border border-rose-400/60 px-1.5 py-0.5 text-[10px] font-bold text-rose-200 animate-pulse">
                      OVERSPEED
                    </span>
                  )}
                  {telemetry.isHarshBraking && (
                    <span className="rounded bg-amber-500/30 border border-amber-400/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                      HARSH
                    </span>
                  )}
                </div>
              </div>

              {/* Compact 12 km Route Bar */}
              <div>
                <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                  <span>
                    Pos:{' '}
                    <strong className="font-mono-tabular text-slate-200">
                      {(telemetry.positionM / 1000).toFixed(2)} km
                    </strong>
                  </span>
                  <span>12.0 km</span>
                </div>
                <div className="relative h-5 flex items-center">
                  <div className="h-1 w-full rounded-full bg-slate-800" />
                  <div
                    className="absolute left-0 h-1 rounded-full bg-sky-400/80"
                    style={{ width: `${progressPct}%` }}
                  />
                  {telemetry.signalsSummary.map((sig) => (
                    <div
                      key={sig.id}
                      title={`${sig.id}: ${sig.aspect}`}
                      className={`absolute -translate-x-1/2 h-2 w-2 rounded-full ${aspectDotColor(
                        sig.aspect
                      )}`}
                      style={{
                        left: `${Math.min(100, (sig.distanceM / telemetry.routeLengthM) * 100)}%`,
                      }}
                    />
                  ))}
                  {telemetry.stations.map((st) => (
                    <div
                      key={st.id}
                      className="absolute -translate-x-1/2 flex flex-col items-center"
                      style={{
                        left: `${Math.min(100, (st.distanceM / telemetry.routeLengthM) * 100)}%`,
                      }}
                    >
                      <div
                        className={`h-2.5 w-2.5 rounded-xs border ${
                          st.completed
                            ? 'border-emerald-300 bg-emerald-500'
                            : 'border-slate-300 bg-slate-700'
                        }`}
                      />
                      <span className="text-[9px] font-bold text-slate-300 leading-none mt-0.5">
                        {st.code}
                      </span>
                    </div>
                  ))}
                  <div
                    className="absolute -translate-x-1/2 h-3 w-3 rounded-full border-2 border-white bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]"
                    style={{ left: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Brake Pipe Gauge + Switches */}
          <div className="lg:col-span-4 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Air Brakes{' '}
                <span className="text-slate-500">
                  ({Math.round(telemetry.brakeCommand * 100)}% • {telemetry.brakingForceKn.toFixed(0)} kN)
                </span>
              </span>
              <div className="flex items-center gap-1.5">
                {telemetry.emergencyBrake && (
                  <span className="rounded bg-rose-500/30 border border-rose-400/60 px-1.5 py-0.5 text-[10px] font-bold text-rose-200 animate-pulse">
                    EMERG
                  </span>
                )}
                <span className="font-mono-tabular font-bold text-emerald-300">
                  BP {telemetry.brakePipePressureKgCm2.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5">
              <div>
                <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                  <span>BP (kg/cm²)</span>
                  <span className="font-mono-tabular text-slate-200">
                    {telemetry.brakePipePressureKgCm2.toFixed(2)}
                  </span>
                </div>
                <div className="relative h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full ${
                      telemetry.emergencyBrake
                        ? 'bg-rose-500'
                        : telemetry.brakePipePressureKgCm2 < 4.7
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                    }`}
                    style={{ width: `${bpPct}%` }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white/90"
                    style={{ left: `${targetBpPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                  <span>BC (kg/cm²)</span>
                  <span className="font-mono-tabular text-amber-300">
                    {telemetry.brakeCylinderPressureKgCm2.toFixed(2)}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-500"
                    style={{ width: `${bcPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onBrakeApply}
                className="flex-1 rounded-md border border-white/10 bg-slate-900/75 hover:bg-slate-800 py-0.5 text-[11px] font-semibold text-slate-200 cursor-pointer"
              >
                Apply (A)
              </button>
              <button
                type="button"
                onClick={onBrakeRelease}
                className="flex-1 rounded-md border border-white/10 bg-slate-900/75 hover:bg-slate-800 py-0.5 text-[11px] font-semibold text-slate-200 cursor-pointer"
              >
                Rel (D)
              </button>
              {telemetry.emergencyBrake && !telemetry.spadTriggered && telemetry.speedKmh < 0.5 ? (
                <button
                  type="button"
                  onClick={onReleaseEmergencyBrake}
                  className="rounded-md border border-amber-400/60 bg-amber-500/20 hover:bg-amber-500/30 px-2 py-0.5 text-[11px] font-bold text-amber-200 cursor-pointer"
                >
                  Clear E
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onEmergencyBrake}
                  className="rounded-md border border-rose-400/50 bg-rose-500/20 hover:bg-rose-500/30 px-2 py-0.5 text-[11px] font-bold text-rose-200 cursor-pointer"
                >
                  E-Brk (E)
                </button>
              )}
              <button
                type="button"
                disabled={!telemetry.canToggleDoors}
                onClick={onToggleDoors}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  telemetry.doorsOpen
                    ? 'border-amber-400/60 bg-amber-500/25 text-amber-200'
                    : 'border-white/10 bg-slate-900/75 text-slate-300'
                }`}
              >
                Doors (O)
              </button>
              <button
                type="button"
                onClick={onToggleHeadlight}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                  telemetry.headlightOn
                    ? 'border-amber-400/60 bg-amber-500/25 text-amber-200'
                    : 'border-white/10 bg-slate-900/75 text-slate-400'
                }`}
              >
                Lamp (H)
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
