import * as THREE from 'three';
import { TrackMapper } from '../sim/track';
import type { RouteData } from '../sim/types';

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();

function createSeededRandom(seedInit: number): () => number {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function isNearStationPlatform(route: RouteData, s: number, marginM: number): boolean {
  for (const st of route.stations) {
    const startS =
      st.distanceM === 0
        ? -30
        : st.stopMarkerM - st.platformLengthM + 25;
    const endS =
      st.distanceM === 0
        ? st.platformLengthM - 30
        : st.stopMarkerM + 25;
    if (s >= startS - marginM && s <= endS + marginM) {
      return true;
    }
  }
  return false;
}

/**
 * Lightweight instanced scenery (trees, bushes, distant buildings, and station
 * boundary walls) rendered with only 5 InstancedMesh draw calls for locked 60 FPS.
 */
export class SceneryBuilder {
  public readonly root = new THREE.Group();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(route: RouteData, mapper: TrackMapper) {
    const rand = createSeededRandom(9001);

    // 1. Trees (trunks + low-poly canopies)
    const treePlacements: Array<{
      x: number;
      y: number;
      z: number;
      rotY: number;
      scale: number;
      canopyHex: string;
    }> = [];

    const treePalette = ['#3f6212', '#4d7c0f', '#15803d', '#65a30d', '#365314'];

    for (let s = 30; s < route.lengthM + 180; s += 16) {
      const p = mapper.sampleAt(Math.min(s, route.lengthM + 180));
      const rx = Math.cos(p.headingRad);
      const rz = Math.sin(p.headingRad);

      // Left side (-14m to -95m), skip station platform zone (-18m..0m)
      if (rand() > 0.22) {
        const minLeft = isNearStationPlatform(route, s, 40) ? 20 : 11.5;
        const lat = -(minLeft + rand() * 75);
        const undulate = Math.abs(lat) > 20 ? Math.sin(s * 0.015) * 0.8 : 0;
        treePlacements.push({
          x: p.x + rx * lat,
          y: p.y - 0.45 + undulate,
          z: p.z + rz * lat,
          rotY: rand() * Math.PI * 2,
          scale: 0.75 + rand() * 0.9,
          canopyHex: treePalette[Math.floor(rand() * treePalette.length)],
        });
      }

      // Right side (+13m to +100m beyond adjacent line)
      if (rand() > 0.22) {
        const minRight = isNearStationPlatform(route, s, 40) ? 14 : 11.5;
        const lat = minRight + rand() * 82;
        const undulate = Math.abs(lat) > 20 ? -Math.sin(s * 0.015) * 0.8 : 0;
        treePlacements.push({
          x: p.x + rx * lat,
          y: p.y - 0.45 + undulate,
          z: p.z + rz * lat,
          rotY: rand() * Math.PI * 2,
          scale: 0.75 + rand() * 0.95,
          canopyHex: treePalette[Math.floor(rand() * treePalette.length)],
        });
      }
    }

    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.8, 5);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.95 });
    const canopyGeo = new THREE.DodecahedronGeometry(2.3, 0);
    const canopyMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treePlacements.length);
    const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, treePlacements.length);
    trunkInst.frustumCulled = false;
    canopyInst.frustumCulled = false;

    for (let i = 0; i < treePlacements.length; i++) {
      const t = treePlacements[i];
      _euler.set(0, t.rotY, 0);
      _quat.setFromEuler(_euler);

      _scale.set(t.scale, t.scale, t.scale);
      _pos.set(t.x, t.y + 1.3 * t.scale, t.z);
      _mat4.compose(_pos, _quat, _scale);
      trunkInst.setMatrixAt(i, _mat4);

      _scale.set(t.scale * 1.1, t.scale * 0.95, t.scale * 1.1);
      _pos.set(t.x, t.y + 3.4 * t.scale, t.z);
      _mat4.compose(_pos, _quat, _scale);
      canopyInst.setMatrixAt(i, _mat4);

      _color.set(t.canopyHex);
      canopyInst.setColorAt(i, _color);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    this.root.add(trunkInst, canopyInst);
    this.disposables.push(trunkGeo, trunkMat, canopyGeo, canopyMat);

    // 2. Embankment Bushes / Shrubs
    const bushPlacements: Array<{
      x: number;
      y: number;
      z: number;
      sx: number;
      sy: number;
      sz: number;
      rotY: number;
      hex: string;
    }> = [];
    const bushPalette = ['#4d7c0f', '#65a30d', '#3f6212', '#84a94c'];

    for (let s = 20; s < route.lengthM + 150; s += 11) {
      if (isNearStationPlatform(route, s, 20)) continue;
      const p = mapper.sampleAt(s);
      const rx = Math.cos(p.headingRad);
      const rz = Math.sin(p.headingRad);

      if (rand() > 0.3) {
        const lat = -(5.5 + rand() * 18);
        bushPlacements.push({
          x: p.x + rx * lat,
          y: p.y - 0.35,
          z: p.z + rz * lat,
          sx: 0.8 + rand() * 0.9,
          sy: 0.55 + rand() * 0.45,
          sz: 0.8 + rand() * 0.9,
          rotY: rand() * Math.PI * 2,
          hex: bushPalette[Math.floor(rand() * bushPalette.length)],
        });
      }
      if (rand() > 0.3) {
        const lat = 10.5 + rand() * 18;
        bushPlacements.push({
          x: p.x + rx * lat,
          y: p.y - 0.35,
          z: p.z + rz * lat,
          sx: 0.8 + rand() * 0.9,
          sy: 0.55 + rand() * 0.45,
          sz: 0.8 + rand() * 0.9,
          rotY: rand() * Math.PI * 2,
          hex: bushPalette[Math.floor(rand() * bushPalette.length)],
        });
      }
    }

    const bushGeo = new THREE.DodecahedronGeometry(0.95, 0);
    const bushMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushPlacements.length);
    bushInst.frustumCulled = false;

    for (let i = 0; i < bushPlacements.length; i++) {
      const b = bushPlacements[i];
      _euler.set(0, b.rotY, 0);
      _quat.setFromEuler(_euler);
      _scale.set(b.sx, b.sy, b.sz);
      _pos.set(b.x, b.y + 0.35 * b.sy, b.z);
      _mat4.compose(_pos, _quat, _scale);
      bushInst.setMatrixAt(i, _mat4);
      _color.set(b.hex);
      bushInst.setColorAt(i, _color);
    }
    bushInst.instanceMatrix.needsUpdate = true;
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    this.root.add(bushInst);
    this.disposables.push(bushGeo, bushMat);

    // 3. Occasional Distant Buildings (denser around urban SBC/KGI/RMGM stretches)
    const bldgPlacements: Array<{
      x: number;
      y: number;
      z: number;
      w: number;
      h: number;
      d: number;
      rotY: number;
      hex: string;
    }> = [];
    const bldgPalette = ['#e7e5e4', '#d6d3d1', '#fed7aa', '#cbd5e1', '#fef08a'];

    for (let s = 40; s < route.lengthM + 120; s += 55) {
      const urbanDensity =
        s < 1600 || Math.abs(s - 5500) < 750 || s > 10900 ? 0.72 : 0.32;
      const p = mapper.sampleAt(s);
      const rx = Math.cos(p.headingRad);
      const rz = Math.sin(p.headingRad);

      for (const side of [-1, 1]) {
        if (rand() > urbanDensity) continue;
        const baseLat = side < 0 ? -(28 + rand() * 70) : 28 + rand() * 70;
        const h = 4.2 + rand() * (s < 1400 ? 11 : 6.5);
        const w = 6 + rand() * 9;
        const d = 6 + rand() * 10;
        bldgPlacements.push({
          x: p.x + rx * baseLat,
          y: p.y - 0.45,
          z: p.z + rz * baseLat,
          w,
          h,
          d,
          rotY: -p.headingRad + (rand() - 0.5) * 0.25,
          hex: bldgPalette[Math.floor(rand() * bldgPalette.length)],
        });
      }
    }

    const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
    const bldgMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05 });
    const bldgInst = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgPlacements.length);
    bldgInst.frustumCulled = false;

    for (let i = 0; i < bldgPlacements.length; i++) {
      const b = bldgPlacements[i];
      _euler.set(0, b.rotY, 0);
      _quat.setFromEuler(_euler);
      _scale.set(b.w, b.h, b.d);
      _pos.set(b.x, b.y + b.h * 0.5, b.z);
      _mat4.compose(_pos, _quat, _scale);
      bldgInst.setMatrixAt(i, _mat4);
      _color.set(b.hex);
      bldgInst.setColorAt(i, _color);
    }
    bldgInst.instanceMatrix.needsUpdate = true;
    if (bldgInst.instanceColor) bldgInst.instanceColor.needsUpdate = true;
    this.root.add(bldgInst);
    this.disposables.push(bldgGeo, bldgMat);

    // 4. Boundary Walls / Fences near Stations
    const wallPlacements: Array<{
      x: number;
      y: number;
      z: number;
      heading: number;
      pitch: number;
      tint: string;
    }> = [];

    for (const st of route.stations) {
      const startS = Math.max(0, st.distanceM - 480);
      const endS = Math.min(route.lengthM + 100, st.distanceM + 360);
      for (let s = startS; s < endS; s += 10) {
        const p = mapper.sampleAt(s);
        const rx = Math.cos(p.headingRad);
        const rz = Math.sin(p.headingRad);

        // Right-side boundary wall beyond adjacent track (+9.6m)
        wallPlacements.push({
          x: p.x + rx * 9.6,
          y: p.y + 0.45,
          z: p.z + rz * 9.6,
          heading: p.headingRad,
          pitch: p.pitchRad,
          tint: (Math.floor(s / 10) % 2 === 0 ? '#e2e8f0' : '#cbd5e1'),
        });

        // Left-side boundary wall behind platform / yard (-9.6m)
        wallPlacements.push({
          x: p.x - rx * 9.6,
          y: p.y + 0.45,
          z: p.z - rz * 9.6,
          heading: p.headingRad,
          pitch: p.pitchRad,
          tint: (Math.floor(s / 10) % 2 === 0 ? '#e2e8f0' : '#cbd5e1'),
        });
      }
    }

    const wallGeo = new THREE.BoxGeometry(0.24, 1.85, 9.7);
    const wallMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, wallPlacements.length);
    wallInst.frustumCulled = false;

    for (let i = 0; i < wallPlacements.length; i++) {
      const w = wallPlacements[i];
      _euler.set(w.pitch, -w.heading, 0, 'YXZ');
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);
      _pos.set(w.x, w.y, w.z);
      _mat4.compose(_pos, _quat, _scale);
      wallInst.setMatrixAt(i, _mat4);
      _color.set(w.tint);
      wallInst.setColorAt(i, _color);
    }
    wallInst.instanceMatrix.needsUpdate = true;
    if (wallInst.instanceColor) wallInst.instanceColor.needsUpdate = true;
    this.root.add(wallInst);
    this.disposables.push(wallGeo, wallMat);
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
