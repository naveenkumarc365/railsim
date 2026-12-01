import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SimEngine } from '../sim/engine';
import type { TelemetrySnapshot } from '../sim/types';
import { CabHUD } from './CabHUD';

const HUD_REFRESH_INTERVAL_MS = 50; // ~20 Hz throttled HUD telemetry

export const App: React.FC = () => {
  const engineRef = useRef<SimEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new SimEngine();
  }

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
    let rafId = 0;
    let lastTime = performance.now();
    let lastHudUpdate = lastTime;

    const frame = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const engine = engineRef.current!;

      // Continuous smooth brake ramp when holding A or D
      if (heldKeysRef.current.has('KeyA')) {
        engine.brakeApply(dt * 0.45);
      }
      if (heldKeysRef.current.has('KeyD')) {
        engine.brakeRelease(dt * 0.45);
      }

      engine.step(dt);

      if (now - lastHudUpdate >= HUD_REFRESH_INTERVAL_MS) {
        lastHudUpdate = now;
        setTelemetry(engine.getSnapshot());
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      // Ignore inputs if focus is inside an input/textarea
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space') {
        e.preventDefault();
        engine.setHorn(true);
        syncSnapshot();
        return;
      }

      // Prevent key repeat spamming for discrete toggles/notches unless holding W/S slowly?
      // Discrete notch steps on initial press (or browser repeat) feel responsive:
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
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      heldKeysRef.current.delete(e.code);

      if (e.code === 'Space') {
        engine.setHorn(false);
        syncSnapshot();
      }
    };

    const onBlur = () => {
      heldKeysRef.current.clear();
      engineRef.current?.setHorn(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [syncSnapshot]);

  return (
    <CabHUD
      telemetry={telemetry}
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
      onReset={() => {
        engineRef.current?.reset();
        syncSnapshot();
      }}
    />
  );
};
export default App;
