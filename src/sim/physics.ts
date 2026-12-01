export const WAP7_SPECS = {
  /** Total train mass: 123 t WAP-7 + ~777 t 16-coach LHB rake */
  totalMassKg: 900_000,
  /** Continuous power at rail in Watts (~6,125 HP) */
  maxPowerW: 4_560_000,
  /** Maximum starting tractive effort in Newtons (322 kN) */
  maxTractiveEffortN: 322_000,
  /** Maximum operating speed in km/h */
  maxSpeedKmh: 130,
  /** Maximum operating speed in m/s */
  maxSpeedMs: 130 / 3.6,
  /** Number of throttle notches (0..16) */
  maxNotch: 16,

  /** Davis drag equation coefficients: A + B*v + C*v^2 (v in m/s) */
  davisA_N: 9_500,
  davisB_NsPerM: 220,
  davisC_Ns2PerM2: 28,

  /** Pneumatic brake pipe constants (Indian Railways twin-pipe system) */
  nominalBrakePipeKgCm2: 5.0,
  fullServiceDropKgCm2: 1.5, // 5.0 -> 3.5 kg/cm² at 100% service brake
  serviceBrakeTimeConstantS: 0.82, // ~2.5s to reach 95% build or release
  emergencyBrakeTimeConstantS: 0.42, // faster emergency dump
  maxServiceBrakeForceN: 1_080_000, // ~1.20 m/s² max service deceleration
  emergencyBrakeMultiplier: 1.25, // ~1.50 m/s² emergency deceleration

  /** Gravity constant */
  gravityMs2: 9.80665,
} as const;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes WAP-7 tractive effort (Newtons) for a given throttle notch (0..16)
 * and forward speed (m/s). Follows a constant-torque region up to ~51 km/h
 * followed by a constant-power hyperbola up to the 130 km/h speed governor.
 */
export function computeTractiveEffortN(
  throttleNotch: number,
  velocityMs: number,
  brakePipePressureKgCm2: number,
  emergencyBrake: boolean
): number {
  if (emergencyBrake || throttleNotch <= 0) {
    return 0;
  }

  // P2A traction interlock: service brake pipe drop > 0.35 kg/cm² cuts traction power
  const bpDrop = WAP7_SPECS.nominalBrakePipeKgCm2 - brakePipePressureKgCm2;
  if (bpDrop > 0.35) {
    return 0;
  }

  const notch = clamp(Math.round(throttleNotch), 0, WAP7_SPECS.maxNotch);
  const ratio = notch / WAP7_SPECS.maxNotch;
  // Progressive notch curve: fine starting control in notches 1-4, full power at 16
  const powerFactor = 0.65 * ratio + 0.35 * ratio * ratio;

  const maxEffortAtNotch = WAP7_SPECS.maxTractiveEffortN * powerFactor;
  const maxPowerAtNotch = WAP7_SPECS.maxPowerW * powerFactor;

  const v = Math.max(0, velocityMs);
  let effortN =
    v < 0.5
      ? maxEffortAtNotch
      : Math.min(maxEffortAtNotch, maxPowerAtNotch / v);

  // Smooth speed governor taper from 128 km/h to 130 km/h
  const speedKmh = v * 3.6;
  if (speedKmh >= WAP7_SPECS.maxSpeedKmh) {
    return 0;
  }
  if (speedKmh > WAP7_SPECS.maxSpeedKmh - 2) {
    const taper = (WAP7_SPECS.maxSpeedKmh - speedKmh) / 2;
    effortN *= clamp(taper, 0, 1);
  }

  return effortN;
}

/**
 * Advances pneumatic brake pipe (BP) pressure toward the commanded target
 * with realistic ~2-3s build/release lag, and derives brake cylinder pressure.
 */
export function updateBrakePipePressure(
  currentBpKgCm2: number,
  brakeCommand: number,
  emergencyBrake: boolean,
  dt: number
): { brakePipePressureKgCm2: number; brakeCylinderPressureKgCm2: number; effectiveBrakeRatio: number } {
  const clampedCmd = clamp(brakeCommand, 0, 1);
  const targetBp = emergencyBrake
    ? 0.0
    : WAP7_SPECS.nominalBrakePipeKgCm2 - WAP7_SPECS.fullServiceDropKgCm2 * clampedCmd;

  const tau = emergencyBrake
    ? WAP7_SPECS.emergencyBrakeTimeConstantS
    : WAP7_SPECS.serviceBrakeTimeConstantS;

  const alpha = 1 - Math.exp(-dt / tau);
  let nextBp = currentBpKgCm2 + (targetBp - currentBpKgCm2) * alpha;

  // Snap final micro-epsilon within 0.002 kg/cm² so idle settles cleanly at 5.00
  if (Math.abs(targetBp - nextBp) < 0.002) {
    nextBp = targetBp;
  }

  nextBp = clamp(nextBp, 0, WAP7_SPECS.nominalBrakePipeKgCm2);

  const bpDrop = Math.max(0, WAP7_SPECS.nominalBrakePipeKgCm2 - nextBp);
  const effectiveBrakeRatio = clamp(
    bpDrop / WAP7_SPECS.fullServiceDropKgCm2,
    0,
    WAP7_SPECS.emergencyBrakeMultiplier
  );
  const brakeCylinderPressureKgCm2 = clamp(effectiveBrakeRatio * 3.8, 0, 4.2);

  return {
    brakePipePressureKgCm2: nextBp,
    brakeCylinderPressureKgCm2,
    effectiveBrakeRatio,
  };
}

/**
 * Computes rolling + aerodynamic drag using the Davis resistance equation.
 */
export function computeDavisDragN(velocityMs: number): number {
  const v = Math.max(0, velocityMs);
  return (
    WAP7_SPECS.davisA_N +
    WAP7_SPECS.davisB_NsPerM * v +
    WAP7_SPECS.davisC_Ns2PerM2 * v * v
  );
}

/**
 * Computes longitudinal gravity component from track gradient (per-mille ‰).
 * Positive grade (uphill) resists forward motion (returns negative force).
 */
export function computeGradientForceN(gradePerMille: number): number {
  const sinTheta = gradePerMille / 1000;
  return -WAP7_SPECS.totalMassKg * WAP7_SPECS.gravityMs2 * sinTheta;
}

export interface PhysicsStepInput {
  positionM: number;
  velocityMs: number;
  brakePipePressureKgCm2: number;
  throttleNotch: number;
  brakeCommand: number;
  emergencyBrake: boolean;
  gradePerMille: number;
  dt: number;
}

export interface PhysicsStepResult {
  positionM: number;
  velocityMs: number;
  accelerationMs2: number;
  brakePipePressureKgCm2: number;
  brakeCylinderPressureKgCm2: number;
  tractiveEffortN: number;
  brakingForceN: number;
  dragForceN: number;
  gradientForceN: number;
}

/**
 * Executes a single fixed-timestep longitudinal train physics step.
 */
export function stepTrainPhysics(input: PhysicsStepInput): PhysicsStepResult {
  const {
    positionM,
    velocityMs,
    brakePipePressureKgCm2,
    throttleNotch,
    brakeCommand,
    emergencyBrake,
    gradePerMille,
    dt,
  } = input;

  const brakeState = updateBrakePipePressure(
    brakePipePressureKgCm2,
    brakeCommand,
    emergencyBrake,
    dt
  );

  const tractiveEffortN = computeTractiveEffortN(
    throttleNotch,
    velocityMs,
    brakeState.brakePipePressureKgCm2,
    emergencyBrake
  );

  const maxBrakeForce =
    brakeState.effectiveBrakeRatio * WAP7_SPECS.maxServiceBrakeForceN;
  const dragForceN = computeDavisDragN(velocityMs);
  const gradientForceN = computeGradientForceN(gradePerMille);

  // Resistive forces (drag + brakes) oppose forward motion and hold at rest
  let netForceN: number;
  let appliedBrakingForceN = 0;

  if (velocityMs <= 0.001) {
    // At rest: train only moves forward if tractive + downhill gradient exceeds static drag + brakes
    const drivingForce = tractiveEffortN + gradientForceN;
    const holdingForce = dragForceN + maxBrakeForce;
    if (drivingForce > holdingForce) {
      netForceN = drivingForce - holdingForce;
      appliedBrakingForceN = maxBrakeForce;
    } else {
      netForceN = 0;
      appliedBrakingForceN = maxBrakeForce;
    }
  } else {
    appliedBrakingForceN = maxBrakeForce;
    netForceN = tractiveEffortN + gradientForceN - dragForceN - appliedBrakingForceN;
  }

  const accelerationMs2 = netForceN / WAP7_SPECS.totalMassKg;
  let nextVelocityMs = velocityMs + accelerationMs2 * dt;

  // Prevent reversing from braking or static drag
  if (nextVelocityMs <= 0) {
    nextVelocityMs = 0;
  }

  // Trapezoidal integration for accurate 1D displacement
  const avgVelocityMs = 0.5 * (velocityMs + nextVelocityMs);
  const nextPositionM = positionM + avgVelocityMs * dt;

  return {
    positionM: nextPositionM,
    velocityMs: nextVelocityMs,
    accelerationMs2: nextVelocityMs === 0 && velocityMs === 0 ? 0 : accelerationMs2,
    brakePipePressureKgCm2: brakeState.brakePipePressureKgCm2,
    brakeCylinderPressureKgCm2: brakeState.brakeCylinderPressureKgCm2,
    tractiveEffortN,
    brakingForceN: appliedBrakingForceN,
    dragForceN,
    gradientForceN,
  };
}
