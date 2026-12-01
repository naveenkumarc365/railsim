import * as THREE from 'three';
import { TrackMapper } from '../sim/track';
import type { RouteData, SignalAspect, SignalDef, SignalState } from '../sim/types';

function createStripedPostTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const bands = 10;
  const bandH = canvas.height / bands;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f8fafc' : '#09090b';
    ctx.fillRect(0, i * bandH, canvas.width, bandH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignalIdPlateTexture(signal: SignalDef): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 88);

  ctx.fillStyle = '#09090b';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const shortCode = signal.id.replace('SIG-', '');
  ctx.fillText(shortCode, 128, 48, 224);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGlowSpriteTexture(hexColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.22, hexColor);
  grad.addColorStop(0.55, `${hexColor}88`);
  grad.addColorStop(1.0, `${hexColor}00`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface LensMaterials {
  off: THREE.MeshStandardMaterial;
  redOn: THREE.MeshStandardMaterial;
  yellowOn: THREE.MeshStandardMaterial;
  greenOn: THREE.MeshStandardMaterial;
}

interface SignalPostUnit {
  id: string;
  distanceM: number;
  group: THREE.Group;
  upperYellowLens: THREE.Mesh;
  greenLens: THREE.Mesh;
  lowerYellowLens: THREE.Mesh;
  redLens: THREE.Mesh;
  upperYellowGlow: THREE.Sprite;
  greenGlow: THREE.Sprite;
  lowerYellowGlow: THREE.Sprite;
  redGlow: THREE.Sprite;
  lastAspect: SignalAspect | null;
}

/**
 * Builds and updates Indian Railways 4-aspect color-light signal posts
 * along the left side of the track, synchronized live with src/sim/signaling.ts.
 */
export class SignalMeshManager {
  public readonly root = new THREE.Group();

  private readonly units: SignalPostUnit[] = [];
  private readonly unitById = new Map<string, SignalPostUnit>();
  private readonly lensMats: LensMaterials;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(route: RouteData, mapper: TrackMapper) {
    const stripedTex = createStripedPostTexture();
    const postMat = new THREE.MeshStandardMaterial({
      map: stripedTex,
      roughness: 0.55,
      metalness: 0.15,
    });
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.5,
      metalness: 0.3,
    });
    const hoodMat = new THREE.MeshStandardMaterial({
      color: 0x09090b,
      roughness: 0.6,
      side: THREE.DoubleSide,
    });
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.5,
    });
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.85,
    });

    this.lensMats = {
      off: new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        emissive: 0x000000,
        roughness: 0.4,
      }),
      redOn: new THREE.MeshStandardMaterial({
        color: 0xff2e4c,
        emissive: 0xff1e3c,
        emissiveIntensity: 4.5,
        toneMapped: false,
      }),
      yellowOn: new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xffbf00,
        emissiveIntensity: 4.5,
        toneMapped: false,
      }),
      greenOn: new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x10ff70,
        emissiveIntensity: 4.5,
        toneMapped: false,
      }),
    };

    const redGlowTex = createGlowSpriteTexture('#ff2442');
    const yellowGlowTex = createGlowSpriteTexture('#ffc400');
    const greenGlowTex = createGlowSpriteTexture('#10ff78');

    const redGlowMat = new THREE.SpriteMaterial({
      map: redGlowTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const yellowGlowMat = new THREE.SpriteMaterial({
      map: yellowGlowTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const greenGlowMat = new THREE.SpriteMaterial({
      map: greenGlowTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });

    // Shared geometries
    const plinthGeo = new THREE.BoxGeometry(0.55, 0.5, 0.55);
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.13, 5.2, 10);
    const housingGeo = new THREE.BoxGeometry(0.76, 2.25, 0.42);
    const rimGeo = new THREE.BoxGeometry(0.84, 2.33, 0.08);
    const hoodGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.34, 12, 1, true, -Math.PI * 0.5, Math.PI);
    const lensGeo = new THREE.SphereGeometry(0.2, 14, 10);
    const plateGeo = new THREE.BoxGeometry(0.62, 0.24, 0.06);

    this.disposables.push(
      stripedTex,
      postMat,
      housingMat,
      hoodMat,
      bezelMat,
      baseMat,
      this.lensMats.off,
      this.lensMats.redOn,
      this.lensMats.yellowOn,
      this.lensMats.greenOn,
      redGlowTex,
      yellowGlowTex,
      greenGlowTex,
      redGlowMat,
      yellowGlowMat,
      greenGlowMat,
      plinthGeo,
      poleGeo,
      housingGeo,
      rimGeo,
      hoodGeo,
      lensGeo,
      plateGeo
    );

    // Build one 4-aspect signal post per signal in sbc-rmgm.route.json
    for (const sig of route.signals) {
      const p = mapper.sampleAt(sig.distanceM);
      const group = new THREE.Group();
      group.position.set(p.x, p.y, p.z);
      group.rotation.set(0, -p.headingRad, 0);

      // Place along left side of track (-2.35m from track centerline)
      const postAssembly = new THREE.Group();
      postAssembly.position.set(-2.35, 0, 0);

      const plinth = new THREE.Mesh(plinthGeo, baseMat);
      plinth.position.set(0, 0.05, 0);
      postAssembly.add(plinth);

      const pole = new THREE.Mesh(poleGeo, postMat);
      pole.position.set(0, 2.6, 0);
      postAssembly.add(pole);

      // Yellow signal ID number plate at eye height
      const plateTex = createSignalIdPlateTexture(sig);
      const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.4 });
      this.disposables.push(plateTex, plateMat);
      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.position.set(0, 2.55, 0.14);
      postAssembly.add(plate);

      // Signal head housing facing oncoming train (+Z direction)
      const headCenterY = 4.95;
      const housing = new THREE.Mesh(housingGeo, housingMat);
      housing.position.set(0, headCenterY, 0.18);
      postAssembly.add(housing);

      const rim = new THREE.Mesh(rimGeo, bezelMat);
      rim.position.set(0, headCenterY, 0.36);
      postAssembly.add(rim);

      const makeLensRow = (yOffset: number, glowMat: THREE.SpriteMaterial) => {
        const y = headCenterY + yOffset;

        const lens = new THREE.Mesh(lensGeo, this.lensMats.off);
        lens.position.set(0, y, 0.38);
        lens.scale.set(1, 1, 0.55);
        postAssembly.add(lens);

        const hood = new THREE.Mesh(hoodGeo, hoodMat);
        hood.rotation.x = -Math.PI / 2;
        hood.position.set(0, y + 0.04, 0.52);
        postAssembly.add(hood);

        const glow = new THREE.Sprite(glowMat);
        glow.position.set(0, y, 0.56);
        glow.visible = false;
        postAssembly.add(glow);

        return { lens, glow };
      };

      // Indian Railways 4-aspect vertical sequence (top -> bottom):
      // Upper Yellow, Green, Lower Yellow, Red
      const upperYellow = makeLensRow(0.75, yellowGlowMat);
      const green = makeLensRow(0.25, greenGlowMat);
      const lowerYellow = makeLensRow(-0.25, yellowGlowMat);
      const red = makeLensRow(-0.75, redGlowMat);

      group.add(postAssembly);
      this.root.add(group);

      const unit: SignalPostUnit = {
        id: sig.id,
        distanceM: sig.distanceM,
        group,
        upperYellowLens: upperYellow.lens,
        greenLens: green.lens,
        lowerYellowLens: lowerYellow.lens,
        redLens: red.lens,
        upperYellowGlow: upperYellow.glow,
        greenGlow: green.glow,
        lowerYellowGlow: lowerYellow.glow,
        redGlow: red.glow,
        lastAspect: null,
      };
      this.units.push(unit);
      this.unitById.set(sig.id, unit);
    }
  }

  public update(signals: readonly SignalState[], trainDistanceM: number): void {
    for (const sigState of signals) {
      const unit = this.unitById.get(sigState.def.id);
      if (!unit) continue;

      const delta = unit.distanceM - trainDistanceM;
      const inRange = delta > -100 && delta < 1200;
      unit.group.visible = inRange;
      if (!inRange) continue;

      if (unit.lastAspect !== sigState.aspect) {
        unit.lastAspect = sigState.aspect;
        this.applyAspect(unit, sigState.aspect);
      }

      // Scale additive glow halo gently with distance so aspects remain legible at 800m+
      const absDist = Math.max(10, Math.abs(delta));
      const glowScale = Math.min(8.5, Math.max(0.85, absDist * 0.011));
      unit.upperYellowGlow.scale.setScalar(glowScale);
      unit.greenGlow.scale.setScalar(glowScale);
      unit.lowerYellowGlow.scale.setScalar(glowScale);
      unit.redGlow.scale.setScalar(glowScale);
    }
  }

  private applyAspect(unit: SignalPostUnit, aspect: SignalAspect): void {
    const isDoubleYellow = aspect === 'DOUBLE_YELLOW';
    const isGreen = aspect === 'GREEN';
    const isYellow = aspect === 'YELLOW' || isDoubleYellow;
    const isRed = aspect === 'RED';

    unit.upperYellowLens.material = isDoubleYellow
      ? this.lensMats.yellowOn
      : this.lensMats.off;
    unit.upperYellowGlow.visible = isDoubleYellow;

    unit.greenLens.material = isGreen ? this.lensMats.greenOn : this.lensMats.off;
    unit.greenGlow.visible = isGreen;

    unit.lowerYellowLens.material = isYellow
      ? this.lensMats.yellowOn
      : this.lensMats.off;
    unit.lowerYellowGlow.visible = isYellow;

    unit.redLens.material = isRed ? this.lensMats.redOn : this.lensMats.off;
    unit.redGlow.visible = isRed;
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
