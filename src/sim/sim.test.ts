import { describe, expect, it } from 'vitest';
import { DEFAULT_ROUTE, FIXED_DT, SimEngine } from './engine';
import {
  WAP7_SPECS,
  computeTractiveEffortN,
  stepTrainPhysics,
} from './physics';
import { TrackMapper } from './track';

function runTicks(engine: SimEngine, seconds: number): void {
  const ticks = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < ticks; i++) {
    engine.stepFixed();
  }
}

describe('WAP-7 Physics & Acceleration', () => {
  it('accelerates smoothly from rest under throttle and respects higher notches', () => {
    const lowNotch = new SimEngine();
    lowNotch.setThrottle(4);
    runTicks(lowNotch, 15);

    const highNotch = new SimEngine();
    highNotch.setThrottle(16);
    runTicks(highNotch, 15);

    const lowSnap = lowNotch.getSnapshot();
    const highSnap = highNotch.getSnapshot();

    expect(lowSnap.speedKmh).toBeGreaterThan(2);
    expect(highSnap.speedKmh).toBeGreaterThan(lowSnap.speedKmh);
    expect(highSnap.positionM).toBeGreaterThan(lowSnap.positionM);
    expect(highSnap.tractiveEffortKn).toBeGreaterThan(0);
  });

  it('caps speed at the WAP-7 130 km/h maximum via governor', () => {
    const effortAt130 = computeTractiveEffortN(
      16,
      130 / 3.6,
      WAP7_SPECS.nominalBrakePipeKgCm2,
      false
    );
    expect(effortAt130).toBe(0);

    // Simulate long flat acceleration to verify speed does not exceed 130 km/h
    let v = 30;
    let pos = 0;
    let bp: number = WAP7_SPECS.nominalBrakePipeKgCm2;
    for (let i = 0; i < 60 * 120; i++) {
      const res = stepTrainPhysics({
        positionM: pos,
        velocityMs: v,
        brakePipePressureKgCm2: bp,
        throttleNotch: 16,
        brakeCommand: 0,
        emergencyBrake: false,
        gradePerMille: 0,
        dt: FIXED_DT,
      });
      pos = res.positionM;
      v = res.velocityMs;
      bp = res.brakePipePressureKgCm2;
    }

    expect(v * 3.6).toBeLessThanOrEqual(130.05);
    expect(v * 3.6).toBeGreaterThan(128);
  });
});

describe('Coasting, Drag & Gradient Pull', () => {
  it('decelerates gradually from Davis rolling and aerodynamic drag when coasting on level track', () => {
    const initialVelocityMs = 25; // 90 km/h
    let v = initialVelocityMs;
    let pos = 0;
    let bp: number = WAP7_SPECS.nominalBrakePipeKgCm2;

    for (let i = 0; i < 60 * 20; i++) {
      const res = stepTrainPhysics({
        positionM: pos,
        velocityMs: v,
        brakePipePressureKgCm2: bp,
        throttleNotch: 0,
        brakeCommand: 0,
        emergencyBrake: false,
        gradePerMille: 0,
        dt: FIXED_DT,
      });
      pos = res.positionM;
      v = res.velocityMs;
      bp = res.brakePipePressureKgCm2;
    }

    // Should slow down noticeably over 20s of coasting, yet still be rolling
    expect(v).toBeLessThan(initialVelocityMs);
    expect(v).toBeGreaterThan(20);
  });

  it('applies uphill resistance and downhill gravity assist accurately', () => {
    const stepCoasting = (gradePerMille: number) => {
      let v = 20;
      let pos = 0;
      for (let i = 0; i < 60 * 15; i++) {
        const res = stepTrainPhysics({
          positionM: pos,
          velocityMs: v,
          brakePipePressureKgCm2: WAP7_SPECS.nominalBrakePipeKgCm2,
          throttleNotch: 0,
          brakeCommand: 0,
          emergencyBrake: false,
          gradePerMille,
          dt: FIXED_DT,
        });
        pos = res.positionM;
        v = res.velocityMs;
      }
      return v;
    };

    const flatV = stepCoasting(0);
    const uphillV = stepCoasting(6);
    const downhillV = stepCoasting(-8);

    expect(uphillV).toBeLessThan(flatV);
    expect(downhillV).toBeGreaterThan(flatV);
  });
});

describe('Air Brake Pipe Pressure Lag', () => {
  it('takes ~2-3 seconds to build and release brake pipe pressure rather than snapping', () => {
    const engine = new SimEngine();
    engine.setBrake(1.0);

    // After 1 tick (1/60s), pressure must NOT snap to 3.5 kg/cm²
    engine.stepFixed();
    const afterOneTick = engine.getSnapshot().brakePipePressureKgCm2;
    expect(afterOneTick).toBeGreaterThan(4.9);

    // After 1.0s total, pressure is partway through the 1.5 kg/cm² drop
    runTicks(engine, 1.0 - FIXED_DT);
    const after1s = engine.getSnapshot().brakePipePressureKgCm2;
    expect(after1s).toBeLessThan(4.2);
    expect(after1s).toBeGreaterThan(3.7);

    // After 2.5s total, pressure reaches >95% of target drop (target = 3.50)
    runTicks(engine, 1.5);
    const after2_5s = engine.getSnapshot().brakePipePressureKgCm2;
    expect(after2_5s).toBeLessThan(3.6);
    expect(after2_5s).toBeGreaterThanOrEqual(3.5);

    // Now release brakes completely and verify gradual ~2-3s recovery
    engine.setBrake(0.0);
    engine.stepFixed();
    expect(engine.getSnapshot().brakePipePressureKgCm2).toBeLessThan(3.65);

    runTicks(engine, 2.5 - FIXED_DT);
    const released2_5s = engine.getSnapshot().brakePipePressureKgCm2;
    expect(released2_5s).toBeGreaterThan(4.9);
    expect(released2_5s).toBeLessThanOrEqual(5.0);
  });
});

describe('4-Aspect Signaling & SPAD Detection', () => {
  it('displays 4-aspect cascade approaching KGI and triggers SPAD if passing RED starter', () => {
    const engine = new SimEngine();

    // Check initial cascade on route: SIG-AUTO-2 is DOUBLE_YELLOW, SIG-KGI-H is YELLOW, SIG-KGI-S is RED
    const initialSignals = engine.getSnapshot().signalsSummary;
    const byId = Object.fromEntries(initialSignals.map((s) => [s.id, s.aspect]));
    expect(byId['SIG-SBC-S1']).toBe('GREEN');
    expect(byId['SIG-AUTO-2']).toBe('DOUBLE_YELLOW');
    expect(byId['SIG-KGI-H']).toBe('YELLOW');
    expect(byId['SIG-KGI-S']).toBe('RED');

    // Drive straight through KGI without stopping -> should trigger SPAD at SIG-KGI-S (5850m)
    engine.setThrottle(16);
    let safetyTicks = 0;
    while (!engine.getSnapshot().spadTriggered && safetyTicks < 60 * 400) {
      engine.stepFixed();
      safetyTicks++;
    }

    const snap = engine.getSnapshot();
    expect(snap.spadTriggered).toBe(true);
    expect(snap.spadSignalId).toBe('SIG-KGI-S');
    expect(snap.emergencyBrake).toBe(true);
    expect(snap.throttleNotch).toBe(0);
    expect(snap.runStatus).toBe('FAILED_SPAD');
    expect(snap.score).toBe(0);
  });

  it('clears Kengeri starter signal after completing 20s dwell with doors open', () => {
    const engine = new SimEngine();

    // Accelerate to ~85 km/h, coast, and brake cleanly onto KGI platform (5500m)
    engine.setThrottle(12);
    while (engine.getSnapshot().positionM < 5100) {
      if (engine.getSnapshot().speedKmh > 85) {
        engine.setThrottle(0);
      }
      engine.stepFixed();
    }
    engine.setThrottle(0);
    engine.setBrake(0.65);
    while (engine.getSnapshot().speedKmh > 0.05) {
      engine.stepFixed();
    }
    engine.setBrake(0);
    runTicks(engine, 2.0);

    const arrived = engine.getSnapshot();
    expect(arrived.nextStation?.code).toBe('KGI');
    expect(arrived.nextStation?.atPlatform).toBe(true);
    expect(arrived.canToggleDoors).toBe(true);

    // Open doors and wait 20s dwell
    expect(engine.toggleDoors()).toBe(true);
    runTicks(engine, 20.5);

    const afterDwell = engine.getSnapshot();
    const kgiStarter = afterDwell.signalsSummary.find((s) => s.id === 'SIG-KGI-S');
    expect(kgiStarter?.aspect).toBe('GREEN');
    expect(afterDwell.nextStation?.code).toBe('RMGM');
  });
});

describe('Route & Track Mapper', () => {
  it('maps 1D route distances smoothly to 3D coordinates', () => {
    const mapper = new TrackMapper(DEFAULT_ROUTE);
    const start = mapper.sampleAt(0);
    const mid = mapper.sampleAt(5500);
    const end = mapper.sampleAt(12000);

    expect(start.x).toBe(0);
    expect(start.y).toBe(0);
    expect(start.z).toBe(0);
    expect(mid.z).toBeLessThan(0);
    expect(end.z).toBeLessThan(mid.z);
  });
});
