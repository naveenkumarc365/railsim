import React from 'react';
import type { RunStatus } from '../sim/types';

export interface RunSummaryData {
  runStatus: Extract<RunStatus, 'COMPLETED' | 'FAILED_SPAD'>;
  elapsedTimeS: number;
  maxSpeedReachedKmh: number;
  overspeedSeconds: number;
  overspeedPenalty: number;
  harshBrakingCount: number;
  harshBrakingPenalty: number;
  kgiStopErrorM: number | null;
  rmgmStopErrorM: number | null;
  stopAccuracyPenalty: number;
  spadTriggered: boolean;
  spadSignalId: string | null;
  finalScore: number;
}

interface RunSummaryModalProps {
  summary: RunSummaryData;
  onDriveAgain: () => void;
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatStopAccuracy(errorM: number | null): {
  label: string;
  withinTarget: boolean;
} {
  if (errorM === null) {
    return { label: 'Not Reached', withinTarget: false };
  }
  const abs = Math.abs(errorM);
  const dir = errorM >= 0 ? 'past' : 'short';
  const sign = errorM >= 0 ? '+' : '';
  return {
    label: `${sign}${errorM.toFixed(1)} m (${abs.toFixed(1)} m ${dir})`,
    withinTarget: abs <= 30,
  };
}

export const RunSummaryModal: React.FC<RunSummaryModalProps> = ({
  summary,
  onDriveAgain,
}) => {
  const isSpad = summary.runStatus === 'FAILED_SPAD' || summary.spadTriggered;
  const kgi = formatStopAccuracy(summary.kgiStopErrorM);
  const rmgm = formatStopAccuracy(summary.rmgmStopErrorM);

  const grade = isSpad
    ? 'FAILED'
    : summary.finalScore >= 950
    ? 'S — MASTER PILOT'
    : summary.finalScore >= 850
    ? 'A — EXPRESS GRADE'
    : summary.finalScore >= 700
    ? 'B — QUALIFIED'
    : 'C — NEEDS REVIEW';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/70 backdrop-blur-md p-4">
      <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-slate-900/95 shadow-2xl overflow-hidden text-slate-100">
        {/* Top Banner */}
        <div
          className={`px-6 py-4 border-b ${
            isSpad
              ? 'border-rose-500/40 bg-rose-950/70'
              : 'border-emerald-500/40 bg-emerald-950/70'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p
                className={`text-[11px] font-bold uppercase tracking-widest ${
                  isSpad ? 'text-rose-300' : 'text-emerald-300'
                }`}
              >
                {isSpad ? 'Run Terminated — SPAD' : 'Service Complete — RMGM'}
              </p>
              <h2 className="text-xl font-bold text-white mt-0.5">
                {isSpad
                  ? `Passed ${summary.spadSignalId ?? 'Signal'} at Danger`
                  : 'Arrived at Ramanagaram (RMGM)'}
              </h2>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-300">
                Final Score
              </div>
              <div
                className={`font-mono-tabular text-3xl font-extrabold ${
                  isSpad ? 'text-rose-400' : 'text-amber-300'
                }`}
              >
                {summary.finalScore}
                <span className="text-sm font-normal text-slate-400">/1000</span>
              </div>
            </div>
          </div>
          <div className="mt-2 inline-block rounded-md border border-white/15 bg-slate-950/60 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-slate-200">
            {grade}
          </div>
        </div>

        {/* Performance Metrics */}
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Elapsed Time
              </div>
              <div className="font-mono-tabular text-lg font-bold text-slate-100 mt-0.5">
                {formatTime(summary.elapsedTimeS)}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Max Speed
              </div>
              <div className="font-mono-tabular text-lg font-bold text-sky-300 mt-0.5">
                {summary.maxSpeedReachedKmh.toFixed(1)}{' '}
                <span className="text-xs font-normal text-slate-400">km/h</span>
              </div>
            </div>
          </div>

          {/* Stopping Accuracy */}
          <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3.5 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Platform Stopping Accuracy (Target ±30 m)
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Kengeri (KGI)</span>
              <span
                className={`font-mono-tabular font-semibold ${
                  summary.kgiStopErrorM === null
                    ? 'text-slate-500'
                    : kgi.withinTarget
                    ? 'text-emerald-300'
                    : 'text-amber-300'
                }`}
              >
                {kgi.label}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Ramanagaram (RMGM)</span>
              <span
                className={`font-mono-tabular font-semibold ${
                  summary.rmgmStopErrorM === null
                    ? 'text-slate-500'
                    : rmgm.withinTarget
                    ? 'text-emerald-300'
                    : 'text-amber-300'
                }`}
              >
                {rmgm.label}
              </span>
            </div>
          </div>

          {/* Penalties Breakdown */}
          <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3.5 space-y-1.5 text-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Penalties
            </div>
            <div className="flex justify-between">
              <span className="text-slate-300">
                Overspeeding ({summary.overspeedSeconds.toFixed(1)} s)
              </span>
              <span className="font-mono-tabular text-rose-300">
                −{summary.overspeedPenalty} pts
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-300">
                Harsh Braking (&gt;1.2 m/s², {summary.harshBrakingCount}×)
              </span>
              <span className="font-mono-tabular text-rose-300">
                −{summary.harshBrakingPenalty} pts
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-300">Stop Marker Miss (&gt;±30 m)</span>
              <span className="font-mono-tabular text-rose-300">
                −{summary.stopAccuracyPenalty} pts
              </span>
            </div>
            {isSpad && (
              <div className="flex justify-between font-semibold">
                <span className="text-rose-300">
                  SPAD Violation ({summary.spadSignalId})
                </span>
                <span className="font-mono-tabular text-rose-400">−1000 pts</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onDriveAgain}
            className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 py-2.5 text-sm font-bold text-slate-950 transition shadow-lg cursor-pointer"
          >
            Drive Again
          </button>
        </div>
      </div>
    </div>
  );
};
