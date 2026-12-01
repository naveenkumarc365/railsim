import type { CurvatureZone, GradientZone, RouteData, SpeedZone } from './types';

export interface TrackPoint3D {
  x: number;
  y: number;
  z: number;
  headingRad: number;
  pitchRad: number;
}

/**
 * Looks up the active speed limit (km/h) at a given 1D track distance.
 */
export function getSpeedLimitAt(route: RouteData, distanceM: number): number {
  const clamped = Math.max(0, distanceM);
  for (const zone of route.speedZones) {
    if (clamped >= zone.startM && clamped < zone.endM) {
      return zone.limitKmh;
    }
  }
  const last = route.speedZones[route.speedZones.length - 1];
  return last ? last.limitKmh : 130;
}

/**
 * Returns the next upcoming speed limit zone ahead of distanceM, if any.
 */
export function getUpcomingSpeedZone(
  route: RouteData,
  distanceM: number
): { zone: SpeedZone; distanceToStartM: number } | null {
  for (const zone of route.speedZones) {
    if (zone.startM > distanceM) {
      return {
        zone,
        distanceToStartM: zone.startM - distanceM,
      };
    }
  }
  return null;
}

/**
 * Looks up the track gradient (in per-mille ‰) at a given 1D track distance.
 */
export function getGradientAt(route: RouteData, distanceM: number): number {
  const clamped = Math.max(0, distanceM);
  for (const g of route.gradients) {
    if (clamped >= g.startM && clamped < g.endM) {
      return g.gradePerMille;
    }
  }
  const last = route.gradients[route.gradients.length - 1];
  return last ? last.gradePerMille : 0;
}

/**
 * Looks up horizontal curvature (1/m) at a given 1D track distance.
 */
export function getCurvatureAt(route: RouteData, distanceM: number): number {
  const clamped = Math.max(0, distanceM);
  for (const c of route.curvatures) {
    if (clamped >= c.startM && clamped < c.endM) {
      return c.curvaturePerM;
    }
  }
  return 0;
}

/**
 * Pure 1D-to-3D track coordinate mapper using numerical integration of
 * horizontal curvature and vertical gradient zones.
 * Decoupled from Three.js so it can be shared by sim and future 3D renderers.
 */
export class TrackMapper {
  private readonly samples: Array<{ s: number; point: TrackPoint3D }> = [];
  private readonly stepM: number;

  constructor(route: RouteData, stepM = 20) {
    this.stepM = stepM;
    this.buildLookup(route);
  }

  private buildLookup(route: RouteData): void {
    const totalLength = Math.max(route.lengthM, 12400);
    let x = 0;
    let y = 0;
    let z = 0;
    let heading = 0;

    this.samples.push({
      s: 0,
      point: { x, y, z, headingRad: heading, pitchRad: Math.atan(getGradientAt(route, 0) / 1000) },
    });

    for (let s = this.stepM; s <= totalLength; s += this.stepM) {
      const midS = s - this.stepM * 0.5;
      const curvature = getCurvatureAt(route, midS);
      const grade = getGradientAt(route, midS) / 1000;
      const pitch = Math.atan(grade);

      heading += curvature * this.stepM;
      const horizStep = this.stepM * Math.cos(pitch);
      x += Math.sin(heading) * horizStep;
      z -= Math.cos(heading) * horizStep;
      y += Math.sin(pitch) * this.stepM;

      this.samples.push({
        s,
        point: { x, y, z, headingRad: heading, pitchRad: pitch },
      });
    }
  }

  public sampleAt(distanceM: number): TrackPoint3D {
    if (this.samples.length === 0) {
      return { x: 0, y: 0, z: 0, headingRad: 0, pitchRad: 0 };
    }
    const clamped = Math.max(0, distanceM);
    const exactIdx = clamped / this.stepM;
    const idx0 = Math.min(Math.floor(exactIdx), this.samples.length - 1);
    const idx1 = Math.min(idx0 + 1, this.samples.length - 1);
    if (idx0 === idx1) {
      return { ...this.samples[idx0].point };
    }
    const t = exactIdx - idx0;
    const p0 = this.samples[idx0].point;
    const p1 = this.samples[idx1].point;
    return {
      x: p0.x + (p1.x - p0.x) * t,
      y: p0.y + (p1.y - p0.y) * t,
      z: p0.z + (p1.z - p0.z) * t,
      headingRad: p0.headingRad + (p1.headingRad - p0.headingRad) * t,
      pitchRad: p0.pitchRad + (p1.pitchRad - p0.pitchRad) * t,
    };
  }
}

export type { GradientZone, CurvatureZone };
