import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SoundEngine } from '../audio/SoundEngine';
import { SceneManager, type CameraMode } from '../render/SceneManager';
import { SimEngine } from '../sim/engine';
import type { SimulationState, TelemetrySnapshot } from '../sim/types';
import { CabHUD } from './CabHUD';
import { RunSummaryModal, type RunSummaryData } from './RunSummaryModal';

function buildRunSummary(state: Readonly<SimulationState>): RunSummaryData | null {
  if (state.runStatus !== 'COMPLETED' && state.runStatus !== 'FAILED_SPAD') {
    return null;
  }

  const kgiErr = state.stationStates['kgi']?.stopErrorM ?? null;
  const rmgmErr = state.stationStates['rmgm']?.stopErrorM ?? null;

  let stopAccuracyPenalty = 0;
  for (const err of [kgiErr, rmgmErr]) {
    if (err !== null && Math.abs(err) > 30) {
      stopAccuracyPenalty += Math.min(100, Math.round((Math.abs(err) - 30) * 1.5));
    }
  }

  const overspeedPenalty = Math.round(state.overspeedSeconds * 4);
  const harshBrakingPenalty = state.harshBrakingCount * 25;
  const finalScore = state.spadTriggered
    ? 0
    : Math.max(0, Math.round(state.score) - stopAccuracyPenalty);

  return {
    runStatus: state.runStatus,
    elapsedTimeS: state.elapsedTimeS,
    maxSpeedReachedKmh: state.maxSpeedReachedKmh,
    overspeedSeconds: state.overspeedSeconds,
    overspeedPenalty,
    harshBrakingCount: state.harshBrakingCount,
    harshBrakingPenalty,
    kgiStopErrorM: kgiErr,
    rmgmStopErrorM: rmgmErr,
    stopAccuracyPenalty,
    spadTriggered: state.spadTriggered,
    spadSignalId: state.spadSignalId,
    finalScore,
  };
}

const HUD_REFRESH_INTERVAL_MS = 50; // ~20 Hz throttled HUD telemetry

export const App: React.FC = () => {
  const engineRef = useRef<SimEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new SimEngine();
  }

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sceneManagerRef = useRef<SceneManager | null>(null);
  const soundEngineRef = useRef<SoundEngine | null>(null);

  const [isMuted, setIsMuted] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('CAB');
  const isMutedRef = useRef(false);
  const cameraModeRef = useRef<CameraMode>('CAB');

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(() =>
    engineRef.current!.getSnapshot()
  );

  // Track held brake keys for smooth progressive braking alongside single-tap steps
  const heldKeysRef = useRef<Set<string>>(new Set());

  const syncSnapshot = useCallback(() => {
    if (engineRef.current) {
      setTelemetry(engineRef.current.getSnapshot());
    }
  }, []);

  useEffect(() => {
    const container = viewportRef.current;
    const engine = engineRef.current!;
    if (!container) return;

    const sceneManager = new SceneManager(container, engine.getRoute());
    sceneManager.setCameraMode(cameraModeRef.current);
    sceneManagerRef.current = sceneManager;

    const soundEngine = new SoundEngine();
    soundEngine.setMuted(isMutedRef.current);
    soundEngineRef.current = soundEngine;

    let rafId = 0;
    let lastTime = performance.now();
    let lastHudUpdate = lastTime;

    const frame = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      // Continuous smooth brake ramp when holding A or D
      if (heldKeysRef.current.has('KeyA')) {
        engine.brakeApply(dt * 0.45);
      }
      if (heldKeysRef.current.has('KeyD')) {
        engine.brakeRelease(dt * 0.45);
      }

      engine.step(dt);
      const simState = engine.getState();
      sceneManager.render(simState, dt);
      soundEngine.update(simState, dt);

      if (now - lastHudUpdate >= HUD_REFRESH_INTERVAL_MS) {
        lastHudUpdate = now;
        setTelemetry(engine.getSnapshot());
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      sceneManager.dispose();
      sceneManagerRef.current = null;
      soundEngine.dispose();
      soundEngineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const unlockAudio = () => {
      soundEngineRef.current?.unlock();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      unlockAudio();
      const engine = engineRef.current;
      if (!engine) return;

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space') {
        e.preventDefault();
        engine.setHorn(true);
        syncSnapshot();
        return;
      }

      switch (e.code) {
        case 'KeyW':
          e.preventDefault();
          engine.throttleUp();
          syncSnapshot();
          break;
        case 'KeyS':
          e.preventDefault();
          engine.throttleDown();
          syncSnapshot();
          break;
        case 'KeyA':
          e.preventDefault();
          if (!e.repeat) {
            engine.brakeApply(0.1);
            syncSnapshot();
          }
          heldKeysRef.current.add('KeyA');
          break;
        case 'KeyD':
          e.preventDefault();
          if (!e.repeat) {
            const snap = engine.getSnapshot();
            if (snap.emergencyBrake && !snap.spadTriggered && snap.speedKmh < 0.5) {
              engine.releaseEmergencyBrake();
            }
            engine.brakeRelease(0.1);
            syncSnapshot();
          }
          heldKeysRef.current.add('KeyD');
          break;
        case 'KeyE':
          e.preventDefault();
          if (!e.repeat) {
            engine.triggerEmergencyBrake();
            syncSnapshot();
          }
          break;
        case 'KeyO':
          e.preventDefault();
          if (!e.repeat) {
            engine.toggleDoors();
            syncSnapshot();
          }
          break;
        case 'KeyH':
          e.preventDefault();
          if (!e.repeat) {
            engine.toggleHeadlight();
            syncSnapshot();
          }
          break;
        case 'KeyC':
          e.preventDefault();
          if (!e.repeat && sceneManagerRef.current) {
            const nextMode = sceneManagerRef.current.toggleCameraMode();
            cameraModeRef.current = nextMode;
            setCameraMode(nextMode);
          }
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      heldKeysRef.current.delete(e.code);

      if (e.code === 'Space') {
        e.preventDefault();
        engine.setHorn(false);
        syncSnapshot();
      }
    };

    const onBlur = () => {
      heldKeysRef.current.clear();
      engineRef.current?.setHorn(false);
    };

    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [syncSnapshot]);

  const handleToggleMute = useCallback(() => {
    soundEngineRef.current?.unlock();
    if (soundEngineRef.current) {
      const nextMuted = soundEngineRef.current.toggleMute();
      isMutedRef.current = nextMuted;
      setIsMuted(nextMuted);
    }
  }, []);

  const handleToggleCamera = useCallback(() => {
    soundEngineRef.current?.unlock();
    if (sceneManagerRef.current) {
      const nextMode = sceneManagerRef.current.toggleCameraMode();
      cameraModeRef.current = nextMode;
      setCameraMode(nextMode);
    }
  }, []);

  const handleReset = useCallback(() => {
    engineRef.current?.reset();
    syncSnapshot();
  }, [syncSnapshot]);

  const runSummary = useMemo(() => {
    if (telemetry.runStatus !== 'COMPLETED' && telemetry.runStatus !== 'FAILED_SPAD') {
      return null;
    }
    return buildRunSummary(engineRef.current!.getState());
  }, [telemetry]);

  return (
    <div className="fixed inset-0 bg-slate-950 overflow-hidden">
      {/* Full-screen Three.js 3D cab viewport */}
      <div ref={viewportRef} className="absolute inset-0 w-full h-full" />

      {/* Compact semi-transparent glassmorphic HUD overlay */}
      <CabHUD
        telemetry={telemetry}
        isMuted={isMuted}
        cameraMode={cameraMode}
        onToggleMute={handleToggleMute}
        onToggleCamera={handleToggleCamera}
        onThrottleUp={() => {
          engineRef.current?.throttleUp();
          syncSnapshot();
        }}
        onThrottleDown={() => {
          engineRef.current?.throttleDown();
          syncSnapshot();
        }}
        onBrakeApply={() => {
          engineRef.current?.brakeApply(0.1);
          syncSnapshot();
        }}
        onBrakeRelease={() => {
          engineRef.current?.brakeRelease(0.1);
          syncSnapshot();
        }}
        onEmergencyBrake={() => {
          engineRef.current?.triggerEmergencyBrake();
          syncSnapshot();
        }}
        onReleaseEmergencyBrake={() => {
          engineRef.current?.releaseEmergencyBrake();
          syncSnapshot();
        }}
        onToggleDoors={() => {
          engineRef.current?.toggleDoors();
          syncSnapshot();
        }}
        onToggleHeadlight={() => {
          engineRef.current?.toggleHeadlight();
          syncSnapshot();
        }}
        onReset={handleReset}
      />

      {runSummary && (
        <RunSummaryModal summary={runSummary} onDriveAgain={handleReset} />
      )}
    </div>
  );
};
export default App;
