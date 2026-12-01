export type SignalAspect = 'GREEN' | 'DOUBLE_YELLOW' | 'YELLOW' | 'RED';

export interface StationDef {
  id: string;
  code: string;
  name: string;
  distanceM: number;
  platformLengthM: number;
  stopMarkerM: number;
  dwellSeconds: number;
  isTerminus?: boolean;
}

export interface SpeedZone {
  startM: number;
  endM: number;
  limitKmh: number;
  label?: string;
}

export interface GradientZone {
  startM: number;
  endM: number;
  /** Grade in per-mille (‰): +5 means +5m rise per 1000m (uphill), -5 means downhill */
  gradePerMille: number;
}

export interface CurvatureZone {
  startM: number;
  endM: number;
  /** Signed curvature in 1/meters (0 = straight, positive = right turn, negative = left turn) */
  curvaturePerM: number;
}

export interface SignalDef {
  id: string;
  name: string;
  distanceM: number;
  kind: 'STARTER' | 'AUTOMATIC' | 'HOME' | 'TERMINAL';
  /** Optional station ID whose completed dwell clears this starter signal */
  clearedByStationId?: string;
  /** If true, signal remains permanently RED (e.g. terminal dead-end buffer) */
  alwaysRed?: boolean;
}

export interface RouteData {
  id: string;
  name: string;
  lengthM: number;
  stations: StationDef[];
  speedZones: SpeedZone[];
  gradients: GradientZone[];
  curvatures: CurvatureZone[];
  signals: SignalDef[];
}

export interface SignalState {
  def: SignalDef;
  aspect: SignalAspect;
  passed: boolean;
}

export interface ControlInput {
  /** Throttle notch 0..16 */
  throttleNotch: number;
  /** Service air brake command 0.0..1.0 */
  brakeCommand: number;
  /** Emergency brake latched state */
  emergencyBrake: boolean;
  /** Passenger doors requested open */
  doorsOpen: boolean;
  /** Headlight beam state */
  headlightOn: boolean;
  /** Horn active state */
  hornActive: boolean;
}

export type RunStatus = 'READY' | 'RUNNING' | 'DWELLING' | 'COMPLETED' | 'FAILED_SPAD';

export interface StationVisitState {
  stationId: string;
  arrived: boolean;
  dwellRemainingS: number;
  dwellCompleted: boolean;
  stopErrorM: number | null;
}

export interface SimulationState {
  elapsedTimeS: number;
  positionM: number;
  velocityMs: number;
  accelerationMs2: number;

  /** Pneumatic brake pipe pressure (nominal 5.0 kg/cm²) */
  brakePipePressureKgCm2: number;
  /** Brake cylinder pressure (0.0 to 3.8 kg/cm² service / 4.2 emergency) */
  brakeCylinderPressureKgCm2: number;
  /** Current forces in Newtons */
  tractiveEffortN: number;
  brakingForceN: number;
  dragForceN: number;
  gradientForceN: number;

  /** Active route properties at current position */
  currentSpeedLimitKmh: number;
  currentGradientPerMille: number;

  controls: ControlInput;
  signals: SignalState[];
  stationStates: Record<string, StationVisitState>;

  runStatus: RunStatus;
  spadTriggered: boolean;
  spadSignalId: string | null;

  /** Scoring metrics */
  score: number;
  overspeedSeconds: number;
  harshBrakingCount: number;
  maxSpeedReachedKmh: number;
}

export interface TelemetrySnapshot {
  elapsedTimeS: number;
  positionM: number;
  routeLengthM: number;
  speedKmh: number;
  accelerationMs2: number;
  throttleNotch: number;
  brakeCommand: number;
  brakePipePressureKgCm2: number;
  brakeCylinderPressureKgCm2: number;
  emergencyBrake: boolean;
  doorsOpen: boolean;
  canToggleDoors: boolean;
  headlightOn: boolean;
  hornActive: boolean;
  tractiveEffortKn: number;
  brakingForceKn: number;
  currentSpeedLimitKmh: number;
  upcomingSpeedLimit: {
    limitKmh: number;
    distanceM: number;
  } | null;
  currentGradientPerMille: number;
  nextSignal: {
    id: string;
    name: string;
    aspect: SignalAspect;
    distanceM: number;
  } | null;
  nextStation: {
    id: string;
    code: string;
    name: string;
    distanceM: number;
    stopMarkerDeltaM: number;
    atPlatform: boolean;
    dwellSecondsTotal: number;
    dwellRemainingS: number;
    dwellCompleted: boolean;
    isTerminus: boolean;
  } | null;
  stations: Array<{
    id: string;
    code: string;
    name: string;
    distanceM: number;
    completed: boolean;
  }>;
  signalsSummary: Array<{
    id: string;
    distanceM: number;
    aspect: SignalAspect;
  }>;
  runStatus: RunStatus;
  spadTriggered: boolean;
  spadSignalId: string | null;
  score: number;
  isOverspeed: boolean;
  isHarshBraking: boolean;
}
