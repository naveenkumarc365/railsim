import routeJson from '../data/sbc-rmgm.route.json';
import {
  WAP7_SPECS,
  clamp,
  stepTrainPhysics,
} from './physics';
import {
  createInitialSignals,
  getNextSignal,
  updateSignalsAndCheckSpad,
} from './signaling';
import {
  getGradientAt,
  getSpeedLimitAt,
  getUpcomingSpeedZone,
} from './track';
import type {
  RouteData,
  SimulationState,
  StationDef,
  StationVisitState,
  TelemetrySnapshot,
} from './types';

export const FIXED_DT = 1 / 60;
const PLATFORM_STOP_TOLERANCE_M = 150;
const STOPPED_THRESHOLD_MS = 0.14; // ~0.5 km/h
const HARSH_BRAKING_THRESHOLD_MS2 = 1.2;

export const DEFAULT_ROUTE: RouteData = routeJson as RouteData;

export class SimEngine {
  private readonly route: RouteData;
  private state: SimulationState;
  private accumulatorS = 0;
  private wasHarshBraking = false;

  constructor(route: RouteData = DEFAULT_ROUTE) {
    this.route = route;
    this.state = this.createInitialState();
  }

  private createInitialState(): SimulationState {
    const stationStates: Record<string, StationVisitState> = {};
    for (const st of this.route.stations) {
      const isOrigin = st.distanceM === 0;
      stationStates[st.id] = {
        stationId: st.id,
        arrived: isOrigin,
        dwellRemainingS: st.dwellSeconds,
        dwellCompleted: isOrigin,
        stopErrorM: isOrigin ? 0 : null,
      };
    }

    const signals = createInitialSignals(this.route.signals);
    updateSignalsAndCheckSpad(signals, -1, 0, stationStates);

    return {
      elapsedTimeS: 0,
      positionM: 0,
      velocityMs: 0,
      accelerationMs2: 0,
      brakePipePressureKgCm2: WAP7_SPECS.nominalBrakePipeKgCm2,
      brakeCylinderPressureKgCm2: 0,
      tractiveEffortN: 0,
      brakingForceN: 0,
      dragForceN: 0,
      gradientForceN: 0,
      currentSpeedLimitKmh: getSpeedLimitAt(this.route, 0),
      currentGradientPerMille: getGradientAt(this.route, 0),
      controls: {
        throttleNotch: 0,
        brakeCommand: 0,
        emergencyBrake: false,
        doorsOpen: false,
        headlightOn: true,
        hornActive: false,
      },
      signals,
      stationStates,
      runStatus: 'READY',
      spadTriggered: false,
      spadSignalId: null,
      score: 1000,
      overspeedSeconds: 0,
      harshBrakingCount: 0,
      maxSpeedReachedKmh: 0,
    };
  }

  public reset(): void {
    this.accumulatorS = 0;
    this.wasHarshBraking = false;
    this.state = this.createInitialState();
  }

  public getState(): Readonly<SimulationState> {
    return this.state;
  }

  public getRoute(): Readonly<RouteData> {
    return this.route;
  }

  // --- Controller commands ---

  public throttleUp(): void {
    if (this.state.controls.emergencyBrake || this.state.controls.doorsOpen) {
      return;
    }
    this.state.controls.throttleNotch = clamp(
      this.state.controls.throttleNotch + 1,
      0,
      WAP7_SPECS.maxNotch
    );
  }

  public throttleDown(): void {
    this.state.controls.throttleNotch = clamp(
      this.state.controls.throttleNotch - 1,
      0,
      WAP7_SPECS.maxNotch
    );
  }

  public setThrottle(notch: number): void {
    if (this.state.controls.emergencyBrake || this.state.controls.doorsOpen) {
      this.state.controls.throttleNotch = 0;
      return;
    }
    this.state.controls.throttleNotch = clamp(
      Math.round(notch),
      0,
      WAP7_SPECS.maxNotch
    );
  }

  public brakeApply(delta = 0.1): void {
    this.state.controls.brakeCommand = clamp(
      this.state.controls.brakeCommand + delta,
      0,
      1
    );
  }

  public brakeRelease(delta = 0.1): void {
    this.state.controls.brakeCommand = clamp(
      this.state.controls.brakeCommand - delta,
      0,
      1
    );
  }

  public setBrake(command: number): void {
    this.state.controls.brakeCommand = clamp(command, 0, 1);
  }

  public triggerEmergencyBrake(): void {
    this.state.controls.emergencyBrake = true;
    this.state.controls.throttleNotch = 0;
  }

  public releaseEmergencyBrake(): void {
    // Allow clearing manual emergency brake once train is stopped (unless SPAD-failed)
    if (
      !this.state.spadTriggered &&
      this.state.velocityMs <= STOPPED_THRESHOLD_MS
    ) {
      this.state.controls.emergencyBrake = false;
    }
  }

  public toggleHeadlight(): void {
    this.state.controls.headlightOn = !this.state.controls.headlightOn;
  }

  public setHorn(active: boolean): void {
    this.state.controls.hornActive = active;
  }

  public toggleDoors(): boolean {
    if (!this.canToggleDoors()) {
      return false;
    }
    this.state.controls.doorsOpen = !this.state.controls.doorsOpen;
    if (this.state.controls.doorsOpen) {
      this.state.controls.throttleNotch = 0;
    }
    return true;
  }

  public canToggleDoors(): boolean {
    if (this.state.velocityMs > STOPPED_THRESHOLD_MS) {
      return false;
    }
    return this.getPlatformStationAt(this.state.positionM) !== null;
  }

  private getPlatformStationAt(positionM: number): StationDef | null {
    for (const st of this.route.stations) {
      const halfZone = Math.max(st.platformLengthM * 0.5, PLATFORM_STOP_TOLERANCE_M);
      if (Math.abs(positionM - st.stopMarkerM) <= halfZone) {
        return st;
      }
    }
    return null;
  }

  /**
   * Advances the simulation by real elapsed dtSeconds using fixed 1/60s ticks.
   */
  public step(dtSeconds: number): void {
    const safeDt = clamp(dtSeconds, 0, 0.25);
    this.accumulatorS += safeDt;
    while (this.accumulatorS >= FIXED_DT) {
      this.stepFixed();
      this.accumulatorS -= FIXED_DT;
    }
  }

  /**
   * Executes exactly one fixed timestep (1/60s). Useful for deterministic tests.
   */
  public stepFixed(): void {
    const s = this.state;

    // Doors open locks out traction
    if (s.controls.doorsOpen) {
      s.controls.throttleNotch = 0;
    }

    const prevPosM = s.positionM;
    const grade = getGradientAt(this.route, prevPosM);
    const speedLimitKmh = getSpeedLimitAt(this.route, prevPosM);

    const phys = stepTrainPhysics({
      positionM: prevPosM,
      velocityMs: s.velocityMs,
      brakePipePressureKgCm2: s.brakePipePressureKgCm2,
      throttleNotch: s.controls.throttleNotch,
      brakeCommand: s.controls.brakeCommand,
      emergencyBrake: s.controls.emergencyBrake,
      gradePerMille: grade,
      dt: FIXED_DT,
    });

    s.elapsedTimeS += FIXED_DT;
    s.positionM = phys.positionM;
    s.velocityMs = phys.velocityMs;
    s.accelerationMs2 = phys.accelerationMs2;
    s.brakePipePressureKgCm2 = phys.brakePipePressureKgCm2;
    s.brakeCylinderPressureKgCm2 = phys.brakeCylinderPressureKgCm2;
    s.tractiveEffortN = phys.tractiveEffortN;
    s.brakingForceN = phys.brakingForceN;
    s.dragForceN = phys.dragForceN;
    s.gradientForceN = phys.gradientForceN;
    s.currentGradientPerMille = getGradientAt(this.route, s.positionM);
    s.currentSpeedLimitKmh = speedLimitKmh;

    const speedKmh = s.velocityMs * 3.6;
    if (speedKmh > s.maxSpeedReachedKmh) {
      s.maxSpeedReachedKmh = speedKmh;
    }

    // Track overspeed & harsh braking penalties
    if (speedKmh > speedLimitKmh + 1) {
      s.overspeedSeconds += FIXED_DT;
      s.score = Math.max(0, s.score - 4 * FIXED_DT);
    }

    const isHarsh = s.accelerationMs2 < -HARSH_BRAKING_THRESHOLD_MS2 && s.velocityMs > 0.5;
    if (isHarsh && !this.wasHarshBraking) {
      s.harshBrakingCount += 1;
      s.score = Math.max(0, s.score - 25);
    }
    this.wasHarshBraking = isHarsh;

    // Update station arrival & dwell logic before signaling (so KGI dwell completion clears starter)
    this.updateStations(FIXED_DT);

    // Update 4-aspect signals & SPAD detection
    const { spadSignalId } = updateSignalsAndCheckSpad(
      s.signals,
      prevPosM,
      s.positionM,
      s.stationStates
    );

    if (spadSignalId !== null && !s.spadTriggered) {
      s.spadTriggered = true;
      s.spadSignalId = spadSignalId;
      s.controls.emergencyBrake = true;
      s.controls.throttleNotch = 0;
      s.runStatus = 'FAILED_SPAD';
      s.score = 0;
    }

    // Update overall run status if not already failed or completed
    if (s.runStatus !== 'FAILED_SPAD' && s.runStatus !== 'COMPLETED') {
      const currentStation = this.getPlatformStationAt(s.positionM);
      const stState = currentStation ? s.stationStates[currentStation.id] : null;
      if (
        currentStation &&
        stState &&
        !stState.dwellCompleted &&
        s.velocityMs <= STOPPED_THRESHOLD_MS &&
        s.controls.doorsOpen
      ) {
        s.runStatus = 'DWELLING';
      } else if (s.positionM > 1 || s.velocityMs > STOPPED_THRESHOLD_MS || s.controls.throttleNotch > 0) {
        s.runStatus = 'RUNNING';
      }
    }
  }

  private updateStations(dt: number): void {
    const s = this.state;
    const isStopped = s.velocityMs <= STOPPED_THRESHOLD_MS;
    const currentStation = this.getPlatformStationAt(s.positionM);

    if (!currentStation || !isStopped) {
      return;
    }

    const visit = s.stationStates[currentStation.id];
    if (!visit) {
      return;
    }

    if (!visit.arrived) {
      visit.arrived = true;
      visit.stopErrorM = s.positionM - currentStation.stopMarkerM;
    }

    if (currentStation.isTerminus) {
      if (!visit.dwellCompleted) {
        visit.dwellCompleted = true;
        visit.dwellRemainingS = 0;
        s.runStatus = 'COMPLETED';
      }
      return;
    }

    // Scheduled intermediate stop (e.g. KGI): requires doors open to count down dwell
    if (!visit.dwellCompleted && s.controls.doorsOpen) {
      visit.dwellRemainingS = Math.max(0, visit.dwellRemainingS - dt);
      if (visit.dwellRemainingS <= 0) {
        visit.dwellCompleted = true;
      }
    }
  }

  public getSnapshot(): TelemetrySnapshot {
    const s = this.state;
    const speedKmh = s.velocityMs * 3.6;
    const nextSig = getNextSignal(s.signals, s.positionM);
    const upcomingZone = getUpcomingSpeedZone(this.route, s.positionM);
    const platformStation = this.getPlatformStationAt(s.positionM);

    // Find next relevant station (current platform if not completed, or next ahead)
    let targetStation: StationDef | null = null;
    if (platformStation && (!s.stationStates[platformStation.id]?.dwellCompleted || platformStation.isTerminus)) {
      targetStation = platformStation;
    } else {
      for (const st of this.route.stations) {
        if (st.distanceM > 0 && !s.stationStates[st.id]?.dwellCompleted) {
          targetStation = st;
          break;
        }
      }
    }

    const targetVisit = targetStation ? s.stationStates[targetStation.id] : null;

    return {
      elapsedTimeS: s.elapsedTimeS,
      positionM: s.positionM,
      routeLengthM: this.route.lengthM,
      speedKmh,
      accelerationMs2: s.accelerationMs2,
      throttleNotch: s.controls.throttleNotch,
      brakeCommand: s.controls.brakeCommand,
      brakePipePressureKgCm2: s.brakePipePressureKgCm2,
      brakeCylinderPressureKgCm2: s.brakeCylinderPressureKgCm2,
      emergencyBrake: s.controls.emergencyBrake,
      doorsOpen: s.controls.doorsOpen,
      canToggleDoors: this.canToggleDoors(),
      headlightOn: s.controls.headlightOn,
      hornActive: s.controls.hornActive,
      tractiveEffortKn: s.tractiveEffortN / 1000,
      brakingForceKn: s.brakingForceN / 1000,
      currentSpeedLimitKmh: s.currentSpeedLimitKmh,
      upcomingSpeedLimit: upcomingZone
        ? {
            limitKmh: upcomingZone.zone.limitKmh,
            distanceM: upcomingZone.distanceToStartM,
          }
        : null,
      currentGradientPerMille: s.currentGradientPerMille,
      nextSignal: nextSig
        ? {
            id: nextSig.signal.def.id,
            name: nextSig.signal.def.name,
            aspect: nextSig.signal.aspect,
            distanceM: nextSig.distanceM,
          }
        : null,
      nextStation: targetStation && targetVisit
        ? {
            id: targetStation.id,
            code: targetStation.code,
            name: targetStation.name,
            distanceM: Math.max(0, targetStation.distanceM - s.positionM),
            stopMarkerDeltaM: s.positionM - targetStation.stopMarkerM,
            atPlatform: platformStation?.id === targetStation.id,
            dwellSecondsTotal: targetStation.dwellSeconds,
            dwellRemainingS: targetVisit.dwellRemainingS,
            dwellCompleted: targetVisit.dwellCompleted,
            isTerminus: Boolean(targetStation.isTerminus),
          }
        : null,
      stations: this.route.stations.map((st) => ({
        id: st.id,
        code: st.code,
        name: st.name,
        distanceM: st.distanceM,
        completed: Boolean(s.stationStates[st.id]?.dwellCompleted),
      })),
      signalsSummary: s.signals.map((sig) => ({
        id: sig.def.id,
        distanceM: sig.def.distanceM,
        aspect: sig.aspect,
      })),
      runStatus: s.runStatus,
      spadTriggered: s.spadTriggered,
      spadSignalId: s.spadSignalId,
      score: Math.round(s.score),
      isOverspeed: speedKmh > s.currentSpeedLimitKmh + 1,
      isHarshBraking: s.accelerationMs2 < -HARSH_BRAKING_THRESHOLD_MS2 && s.velocityMs > 0.5,
    };
  }
}
