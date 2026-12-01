import type { SignalAspect, SignalDef, SignalState, StationVisitState } from './types';

/**
 * Creates initial signal states sorted by track distance.
 */
export function createInitialSignals(defs: SignalDef[]): SignalState[] {
  return [...defs]
    .sort((a, b) => a.distanceM - b.distanceM)
    .map((def) => ({
      def,
      aspect: def.alwaysRed ? 'RED' : 'GREEN',
      passed: false,
    }));
}

/**
 * Evaluates 4-aspect Indian Railways block signaling aspects from back to front:
 * - A signal whose block is held (alwaysRed, or clearedByStationId not yet completed) is RED.
 * - Signal immediately preceding a RED signal is YELLOW (Caution, 30 km/h).
 * - Signal immediately preceding a YELLOW signal is DOUBLE_YELLOW (Attention, 60 km/h).
 * - Otherwise GREEN (Proceed).
 *
 * Also tracks passed signals and returns any newly triggered SPAD.
 */
export function updateSignalsAndCheckSpad(
  signals: SignalState[],
  previousPositionM: number,
  currentPositionM: number,
  stationStates: Record<string, StationVisitState>
): { spadSignalId: string | null } {
  // 1. Check SPAD against the aspect that was active when the train crossed the signal
  let spadSignalId: string | null = null;
  for (const sig of signals) {
    if (
      !sig.passed &&
      previousPositionM < sig.def.distanceM &&
      currentPositionM >= sig.def.distanceM
    ) {
      sig.passed = true;
      if (sig.aspect === 'RED' && spadSignalId === null) {
        spadSignalId = sig.def.id;
      }
    }
  }

  // 2. Recompute 4-aspect cascade from the furthest signal backwards
  for (let i = signals.length - 1; i >= 0; i--) {
    const sig = signals[i];
    const isStationHold =
      sig.def.clearedByStationId !== undefined &&
      !stationStates[sig.def.clearedByStationId]?.dwellCompleted;

    if (sig.def.alwaysRed || isStationHold) {
      sig.aspect = 'RED';
      continue;
    }

    const nextSig = i + 1 < signals.length ? signals[i + 1] : null;
    if (!nextSig) {
      sig.aspect = 'GREEN';
    } else if (nextSig.aspect === 'RED') {
      sig.aspect = 'YELLOW';
    } else if (nextSig.aspect === 'YELLOW') {
      sig.aspect = 'DOUBLE_YELLOW';
    } else {
      sig.aspect = 'GREEN';
    }
  }

  return { spadSignalId };
}

/**
 * Returns the nearest unpassed signal ahead of currentPositionM.
 */
export function getNextSignal(
  signals: SignalState[],
  currentPositionM: number
): { signal: SignalState; distanceM: number } | null {
  for (const sig of signals) {
    if (sig.def.distanceM >= currentPositionM) {
      return {
        signal: sig,
        distanceM: sig.def.distanceM - currentPositionM,
      };
    }
  }
  return null;
}

export function getAspectRuleText(aspect: SignalAspect): string {
  switch (aspect) {
    case 'GREEN':
      return 'CLEAR — Sectional Max Speed';
    case 'DOUBLE_YELLOW':
      return 'ATTENTION — Pass Next at 60 km/h';
    case 'YELLOW':
      return 'CAUTION — Prepare to Stop (30 km/h)';
    case 'RED':
      return 'DANGER — Stop Before Signal';
  }
}
