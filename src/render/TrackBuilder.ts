import * as THREE from 'three';
import { TrackMapper } from '../sim/track';
import type { RouteData, StationDef } from '../sim/types';

const CHUNK_LEN = 20;
const CHUNK_POOL_SIZE = 56; // 1120m window: [-120m, +1000m]
const CHUNK_BACK_COUNT = 6; // 6 * 20m = 120m behind train

const SLEEPER_SPACING = 0.65;
const SLEEPER_COUNT_PER_TRACK = 1760; // ~1144m window
const SLEEPER_BACK_COUNT = 190;

const OHE_SPACING = 50;
const OHE_POOL_SIZE = 25; // 1250m window
const OHE_BACK_COUNT = 3;

const GAUGE_HALF_M = 0.838; // 1676 mm broad gauge inner distance / 2
const RAIL_HALF_WIDTH = 0.036;
const RAIL_CENTER_OFFSET = GAUGE_HALF_M + RAIL_HALF_WIDTH; // 0.874 m
const ADJACENT_TRACK_OFFSET = 5.3; // Standard IR BG double-line track center spacing

// Scratch objects to avoid per-frame allocations
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _scale = new THREE.Vector3(1, 1, 1);

function createBallastTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#57534e';
  ctx.fillRect(0, 0, 256, 256);

  // Deterministic pseudo-random crushed granite gravel speckles
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 3600; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 1 + rand() * 2.5;
    const shade = Math.floor(60 + rand() * 65);
    ctx.fillStyle = `rgb(${shade + 4}, ${shade}, ${shade - 4})`;
    ctx.fillRect(x, y, r, r);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTerrainTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  // Warm Deccan dry-grass & red-earth tone
  ctx.fillStyle = '#656d42';
  ctx.fillRect(0, 0, 256, 256);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 2400; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 2 + rand() * 5;
    const h = 2 + rand() * 5;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(130, 108, 72, 0.35)' : 'rgba(84, 104, 52, 0.35)';
    ctx.fillRect(x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStationBoardTexture(station: StationDef): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  // Classic Indian Railways bright yellow board with black border & lettering
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 176);

  ctx.fillStyle = '#09090b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(station.name.toUpperCase(), 256, 78, 456);

  ctx.font = 'bold 30px monospace';
  ctx.fillText(`${station.code}  •  KM ${(station.distanceM / 1000).toFixed(1)}`, 256, 134, 456);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStopBoardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.fillStyle = '#dc2626';
  ctx.font = 'bold 38px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STOP', 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSpeedBoardTexture(limitKmh: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Circular yellow Indian Railways speed board with black border & digits
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(128, 128, 112, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#09090b';
  ctx.font = limitKmh >= 100 ? 'bold 96px sans-serif' : 'bold 112px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(limitKmh), 128, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStripedSpeedPostTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f8fafc' : '#09090b';
    ctx.fillRect(0, i * 32, 32, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface RingMeshBuffer {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  quadsPerChunk: number;
}

function createRingMeshBuffer(
  quadsPerChunk: number,
  material: THREE.Material
): RingMeshBuffer {
  const totalQuads = CHUNK_POOL_SIZE * quadsPerChunk;
  const vertsPerQuad = 4;
  const indicesPerQuad = 6;
  const totalVerts = totalQuads * vertsPerQuad;
  const totalIndices = totalQuads * indicesPerQuad;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);

  for (let q = 0; q < totalQuads; q++) {
    const vBase = q * 4;
    const iBase = q * 6;
    indices[iBase + 0] = vBase + 0;
    indices[iBase + 1] = vBase + 1;
    indices[iBase + 2] = vBase + 2;
    indices[iBase + 3] = vBase + 0;
    indices[iBase + 4] = vBase + 2;
    indices[iBase + 5] = vBase + 3;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;

  return { mesh, geometry, positions, normals, uvs, quadsPerChunk };
}

function writeQuad(
  buf: RingMeshBuffer,
  slot: number,
  quadOffset: number,
  p00: [number, number, number],
  p10: [number, number, number],
  p11: [number, number, number],
  p01: [number, number, number],
  normal: [number, number, number],
  uScale: number,
  vStart: number,
  vEnd: number
): void {
  const qIdx = slot * buf.quadsPerChunk + quadOffset;
  const vBase = qIdx * 4;
  const pArr = buf.positions;
  const nArr = buf.normals;
  const uArr = buf.uvs;

  const coords = [p00, p10, p11, p01];
  const uvCoords: Array<[number, number]> = [
    [0, vStart],
    [uScale, vStart],
    [uScale, vEnd],
    [0, vEnd],
  ];

  for (let i = 0; i < 4; i++) {
    const pOffset = (vBase + i) * 3;
    pArr[pOffset + 0] = coords[i][0];
    pArr[pOffset + 1] = coords[i][1];
    pArr[pOffset + 2] = coords[i][2];

    nArr[pOffset + 0] = normal[0];
    nArr[pOffset + 1] = normal[1];
    nArr[pOffset + 2] = normal[2];

    const uvOffset = (vBase + i) * 2;
    uArr[uvOffset + 0] = uvCoords[i][0];
    uArr[uvOffset + 1] = uvCoords[i][1];
  }
}

function clearChunkQuads(buf: RingMeshBuffer, slot: number): void {
  const startV = slot * buf.quadsPerChunk * 4 * 3;
  const endV = (slot + 1) * buf.quadsPerChunk * 4 * 3;
  buf.positions.fill(0, startV, endV);
}

interface OHEMastUnit {
  group: THREE.Group;
  wireGeometry: THREE.BufferGeometry;
  wirePositions: Float32Array;
  assignedMastIdx: number;
}

interface StationObject {
  station: StationDef;
  group: THREE.Group;
}

/**
 * Procedurally generates and recycles broad-gauge track, sleepers, ballast,
 * OHE masts + catenary wires, terrain corridors, and station platforms around
 * the train's current 1D track position `s`.
 */
export class TrackBuilder {
  public readonly root = new THREE.Group();

  private readonly route: RouteData;
  private readonly mapper: TrackMapper;

  // Ring-buffered track meshes
  private readonly chunkSlots = new Int32Array(CHUNK_POOL_SIZE).fill(Number.MIN_SAFE_INTEGER);
  private readonly railsBuf: RingMeshBuffer;
  private readonly ballastBuf: RingMeshBuffer;
  private readonly terrainBuf: RingMeshBuffer;

  // Instanced concrete sleepers (both tracks)
  private readonly sleeperMesh: THREE.InstancedMesh;
  private readonly sleeperSlots = new Int32Array(SLEEPER_COUNT_PER_TRACK).fill(
    Number.MIN_SAFE_INTEGER
  );

  // Pooled 50m OHE masts + catenary/contact wire spans
  private readonly ohePool: OHEMastUnit[] = [];

  // Station platforms + boards
  private readonly stations: StationObject[] = [];
  private readonly speedBoards: Array<{ distanceM: number; group: THREE.Group }> = [];

  // Shared materials/textures for clean disposal
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(route: RouteData) {
    this.route = route;
    this.mapper = new TrackMapper(route, 10);

    const ballastTex = createBallastTexture();
    const terrainTex = createTerrainTexture();
    this.disposables.push(ballastTex, terrainTex);

    const railMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.82,
      roughness: 0.28,
    });
    const ballastMat = new THREE.MeshStandardMaterial({
      map: ballastTex,
      roughness: 0.95,
      metalness: 0.05,
    });
    const terrainMat = new THREE.MeshStandardMaterial({
      map: terrainTex,
      roughness: 0.96,
      metalness: 0.0,
    });
    const sleeperMat = new THREE.MeshStandardMaterial({
      color: 0xa8a29e,
      roughness: 0.9,
      metalness: 0.05,
    });
    this.disposables.push(railMat, ballastMat, terrainMat, sleeperMat);

    // 4 rails * 3 quads (top + inner + outer side) = 12 quads/chunk
    this.railsBuf = createRingMeshBuffer(12, railMat);
    // 2 tracks * 3 quads (left slope + top + right slope) = 6 quads/chunk
    this.ballastBuf = createRingMeshBuffer(6, ballastMat);
    // Left terrain + center median + right terrain = 3 quads/chunk
    this.terrainBuf = createRingMeshBuffer(3, terrainMat);

    this.root.add(this.terrainBuf.mesh, this.ballastBuf.mesh, this.railsBuf.mesh);
    this.disposables.push(
      this.railsBuf.geometry,
      this.ballastBuf.geometry,
      this.terrainBuf.geometry
    );

    // Concrete sleepers (InstancedMesh covering both tracks)
    const sleeperGeo = new THREE.BoxGeometry(2.75, 0.15, 0.24);
    this.disposables.push(sleeperGeo);
    this.sleeperMesh = new THREE.InstancedMesh(
      sleeperGeo,
      sleeperMat,
      SLEEPER_COUNT_PER_TRACK * 2
    );
    this.sleeperMesh.frustumCulled = false;
    this.root.add(this.sleeperMesh);

    this.initOHEPool();
    this.initStations();
    this.initSpeedBoards();

    // Populate initial window around s = 0
    this.update(0);
  }

  private initOHEPool(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.65,
      roughness: 0.4,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x9ca3af,
      roughness: 0.9,
    });
    const insulatorMat = new THREE.MeshStandardMaterial({
      color: 0x7c2d12,
      roughness: 0.35,
      metalness: 0.1,
    });
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x1e293b,
    });

    const mastGeo = new THREE.BoxGeometry(0.24, 7.6, 0.24);
    const plinthGeo = new THREE.BoxGeometry(0.55, 0.6, 0.55);
    const boomGeo = new THREE.BoxGeometry(2.85, 0.09, 0.09);
    const stayGeo = new THREE.BoxGeometry(3.15, 0.06, 0.06);
    const insGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.38, 8);

    this.disposables.push(
      steelMat,
      concreteMat,
      insulatorMat,
      wireMat,
      mastGeo,
      plinthGeo,
      boomGeo,
      stayGeo,
      insGeo
    );

    // 50m span wire segments:
    // Per track (2 tracks):
    // - Contact wire (1 segment = 2 verts)
    // - Catenary wire (4 sub-segments for parabolic sag = 8 verts)
    // - 3 vertical droppers (3 segments = 6 verts)
    // Total = 16 segments = 32 vertices * 3 floats = 96 floats
    const WIRE_FLOATS = 32 * 3;

    for (let i = 0; i < OHE_POOL_SIZE; i++) {
      const group = new THREE.Group();

      // Central H-mast between the two tracks (x_local = +2.65m)
      const plinth = new THREE.Mesh(plinthGeo, concreteMat);
      plinth.position.set(0, -0.15, 0);
      group.add(plinth);

      const mast = new THREE.Mesh(mastGeo, steelMat);
      mast.position.set(0, 3.8, 0);
      group.add(mast);

      // Twin cantilevers serving active track (-2.65m left) and adjacent track (+2.65m right)
      for (const side of [-1, 1]) {
        const boom = new THREE.Mesh(boomGeo, steelMat);
        boom.position.set(side * 1.42, 5.55, 0);
        group.add(boom);

        const stay = new THREE.Mesh(stayGeo, steelMat);
        stay.position.set(side * 1.45, 6.22, 0);
        stay.rotation.z = side * -0.34;
        group.add(stay);

        const insTop = new THREE.Mesh(insGeo, insulatorMat);
        insTop.position.set(side * 0.4, 6.5, 0);
        insTop.rotation.z = Math.PI / 2;
        group.add(insTop);

        const insBot = new THREE.Mesh(insGeo, insulatorMat);
        insBot.position.set(side * 0.4, 5.55, 0);
        insBot.rotation.z = Math.PI / 2;
        group.add(insBot);
      }

      // Wire span geometry in world coordinates (separate from mast local transform)
      const wirePositions = new Float32Array(WIRE_FLOATS);
      const wireGeometry = new THREE.BufferGeometry();
      wireGeometry.setAttribute(
        'position',
        new THREE.BufferAttribute(wirePositions, 3)
      );
      const wireLines = new THREE.LineSegments(wireGeometry, wireMat);
      wireLines.frustumCulled = false;

      this.disposables.push(wireGeometry);

      const spanRoot = new THREE.Group();
      spanRoot.add(group);
      spanRoot.add(wireLines);
      this.root.add(spanRoot);

      this.ohePool.push({
        group: spanRoot,
        wireGeometry,
        wirePositions,
        assignedMastIdx: Number.MIN_SAFE_INTEGER,
      });
    }
  }

  private initStations(): void {
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x78716c,
      roughness: 0.9,
    });
    const copingMat = new THREE.MeshStandardMaterial({
      color: 0xd6d3d1,
      roughness: 0.85,
    });
    const yellowLineMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.6,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.65,
      metalness: 0.35,
    });
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.5,
      roughness: 0.5,
    });
    const stopBoardTex = createStopBoardTexture();
    const stopBoardMat = new THREE.MeshStandardMaterial({
      map: stopBoardTex,
      roughness: 0.5,
    });
    this.disposables.push(
      concreteMat,
      copingMat,
      yellowLineMat,
      roofMat,
      postMat,
      stopBoardTex,
      stopBoardMat
    );

    for (const station of this.route.stations) {
      const group = new THREE.Group();
      // Place KGI and RMGM platforms so stopMarkerM sits right at the far end of the platform
      const isOrigin = station.distanceM === 0;
      const startS = isOrigin
        ? -30
        : station.stopMarkerM - station.platformLengthM + 25;
      const endS = isOrigin
        ? station.platformLengthM - 30
        : station.stopMarkerM + 25;
      const midPlatformS = (startS + endS) * 0.5;
      const segLen = 25;

      // Build platform segments along track curvature/gradient on the left side (-1.68m to -8.68m)
      for (let s = startS; s < endS; s += segLen) {
        const sNext = Math.min(endS, s + segLen);
        const midS = (s + sNext) * 0.5;
        const len = sNext - s;
        const p = this.mapper.sampleAt(Math.max(0, midS));

        const segGroup = new THREE.Group();
        segGroup.position.set(p.x, p.y, midS < 0 ? -midS : p.z);
        segGroup.rotation.set(p.pitchRad, -p.headingRad, 0, 'YXZ');

        // Main platform deck (height 0.84m above railhead)
        const deckGeo = new THREE.BoxGeometry(7.0, 1.25, len + 0.15);
        const deck = new THREE.Mesh(deckGeo, concreteMat);
        deck.position.set(-5.18, 0.215, 0); // top at 0.84m
        segGroup.add(deck);

        // Coping stone strip
        const copeGeo = new THREE.BoxGeometry(0.45, 0.08, len + 0.15);
        const cope = new THREE.Mesh(copeGeo, copingMat);
        cope.position.set(-1.9, 0.84, 0);
        segGroup.add(cope);

        // Yellow safety tactile line
        const lineGeo = new THREE.BoxGeometry(0.22, 0.02, len + 0.15);
        const line = new THREE.Mesh(lineGeo, yellowLineMat);
        line.position.set(-2.22, 0.86, 0);
        segGroup.add(line);

        this.disposables.push(deckGeo, copeGeo, lineGeo);
        group.add(segGroup);
      }

      // Platform canopy shelter centered over middle 150m
      const canopyHalf = 75;
      for (let s = midPlatformS - canopyHalf; s < midPlatformS + canopyHalf; s += 25) {
        if (s < startS || s > endS - 10) continue;
        const p = this.mapper.sampleAt(Math.max(0, s + 12.5));
        const shelter = new THREE.Group();
        shelter.position.set(p.x, p.y, p.z);
        shelter.rotation.set(p.pitchRad, -p.headingRad, 0, 'YXZ');

        const roofGeo = new THREE.BoxGeometry(4.4, 0.12, 25.1);
        const roof = new THREE.Mesh(roofGeo, roofMat);
        roof.position.set(-5.6, 4.3, 0);
        shelter.add(roof);

        const colGeo = new THREE.CylinderGeometry(0.1, 0.1, 3.5, 8);
        const col = new THREE.Mesh(colGeo, postMat);
        col.position.set(-5.6, 2.55, 0);
        shelter.add(col);

        this.disposables.push(roofGeo, colGeo);
        group.add(shelter);
      }

      // Iconic yellow Indian Railways station nameboards with black text
      const boardTex = createStationBoardTexture(station);
      const boardMat = new THREE.MeshStandardMaterial({
        map: boardTex,
        roughness: 0.45,
      });
      const boardGeo = new THREE.BoxGeometry(3.2, 1.2, 0.12);
      const legGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6);
      this.disposables.push(boardTex, boardMat, boardGeo, legGeo);

      const boardOffsets = isOrigin
        ? [45, 210, 390]
        : [startS + 55, midPlatformS, endS - 55];

      for (const bs of boardOffsets) {
        if (bs < 0) continue;
        const p = this.mapper.sampleAt(bs);
        const boardGroup = new THREE.Group();
        boardGroup.position.set(p.x, p.y, p.z);
        boardGroup.rotation.set(p.pitchRad, -p.headingRad, 0, 'YXZ');

        const boardMesh = new THREE.Mesh(boardGeo, boardMat);
        boardMesh.position.set(-3.8, 2.6, 0);
        boardGroup.add(boardMesh);

        for (const lx of [-4.9, -2.7]) {
          const leg = new THREE.Mesh(legGeo, postMat);
          leg.position.set(lx, 1.8, 0);
          boardGroup.add(leg);
        }

        group.add(boardGroup);
      }

      // Prominent Loco STOP marker board at station.stopMarkerM (far end of KGI/RMGM platforms)
      const pStop = this.mapper.sampleAt(station.stopMarkerM);
      const stopGroup = new THREE.Group();
      stopGroup.position.set(pStop.x, pStop.y, pStop.z);
      stopGroup.rotation.set(pStop.pitchRad, -pStop.headingRad, 0, 'YXZ');

      const stopPlateGeo = new THREE.BoxGeometry(0.9, 0.9, 0.09);
      const stopPostGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6);
      this.disposables.push(stopPlateGeo, stopPostGeo);

      const stopPlate = new THREE.Mesh(stopPlateGeo, stopBoardMat);
      stopPlate.position.set(-1.95, 2.55, 0);
      stopGroup.add(stopPlate);

      const stopPost = new THREE.Mesh(stopPostGeo, postMat);
      stopPost.position.set(-1.95, 1.65, 0);
      stopGroup.add(stopPost);

      group.add(stopGroup);

      this.root.add(group);
      this.stations.push({ station, group });
    }
  }

  private initSpeedBoards(): void {
    const stripedTex = createStripedSpeedPostTexture();
    const postMat = new THREE.MeshStandardMaterial({
      map: stripedTex,
      roughness: 0.6,
    });
    const backMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.6,
      metalness: 0.3,
    });
    const postGeo = new THREE.CylinderGeometry(0.05, 0.06, 3.0, 8);
    const backGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.06, 24);
    const faceGeo = new THREE.CircleGeometry(0.49, 24);
    this.disposables.push(stripedTex, postMat, backMat, postGeo, backGeo, faceGeo);

    for (const zone of this.route.speedZones) {
      const dist = zone.startM === 0 ? 35 : zone.startM;
      const p = this.mapper.sampleAt(dist);

      const boardTex = createSpeedBoardTexture(zone.limitKmh);
      const faceMat = new THREE.MeshStandardMaterial({
        map: boardTex,
        roughness: 0.45,
      });
      this.disposables.push(boardTex, faceMat);

      const group = new THREE.Group();
      group.position.set(p.x, p.y, p.z);
      group.rotation.set(0, -p.headingRad, 0);

      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(-2.55, 1.45, 0);
      group.add(post);

      const back = new THREE.Mesh(backGeo, backMat);
      back.rotation.x = Math.PI / 2;
      back.position.set(-2.55, 2.95, 0);
      group.add(back);

      const face = new THREE.Mesh(faceGeo, faceMat);
      face.position.set(-2.55, 2.95, 0.035);
      group.add(face);

      this.root.add(group);
      this.speedBoards.push({ distanceM: dist, group });
    }
  }

  public update(trainDistanceM: number): void {
    this.updateTrackChunks(trainDistanceM);
    this.updateSleepers(trainDistanceM);
    this.updateOHEMasts(trainDistanceM);
    this.updateStationsVisibility(trainDistanceM);
  }

  private updateTrackChunks(s: number): void {
    const startChunk = Math.floor(s / CHUNK_LEN) - CHUNK_BACK_COUNT;
    let railsDirty = false;
    let ballastDirty = false;
    let terrainDirty = false;

    for (let i = 0; i < CHUNK_POOL_SIZE; i++) {
      const chunkIdx = startChunk + i;
      const slot = ((chunkIdx % CHUNK_POOL_SIZE) + CHUNK_POOL_SIZE) % CHUNK_POOL_SIZE;
      if (this.chunkSlots[slot] === chunkIdx) continue;

      this.chunkSlots[slot] = chunkIdx;
      const s0 = chunkIdx * CHUNK_LEN;
      const s1 = s0 + CHUNK_LEN;

      if (s1 < -120 || s0 > this.route.lengthM + 320) {
        clearChunkQuads(this.railsBuf, slot);
        clearChunkQuads(this.ballastBuf, slot);
        clearChunkQuads(this.terrainBuf, slot);
      } else {
        this.writeTrackChunkGeometry(slot, s0, s1);
      }
      railsDirty = true;
      ballastDirty = true;
      terrainDirty = true;
    }

    if (railsDirty) {
      this.railsBuf.geometry.attributes.position.needsUpdate = true;
      this.railsBuf.geometry.attributes.normal.needsUpdate = true;
      this.railsBuf.geometry.attributes.uv.needsUpdate = true;
    }
    if (ballastDirty) {
      this.ballastBuf.geometry.attributes.position.needsUpdate = true;
      this.ballastBuf.geometry.attributes.normal.needsUpdate = true;
      this.ballastBuf.geometry.attributes.uv.needsUpdate = true;
    }
    if (terrainDirty) {
      this.terrainBuf.geometry.attributes.position.needsUpdate = true;
      this.terrainBuf.geometry.attributes.normal.needsUpdate = true;
      this.terrainBuf.geometry.attributes.uv.needsUpdate = true;
    }
  }

  private writeTrackChunkGeometry(slot: number, s0: number, s1: number): void {
    const p0 = this.mapper.sampleAt(Math.max(0, s0));
    const p1 = this.mapper.sampleAt(Math.max(0, s1));

    // Handle negative pre-origin s smoothly by extending backward from SBC origin
    const y0 = s0 < 0 ? p0.y : p0.y;
    const z0 = s0 < 0 ? -s0 : p0.z;
    const x0 = s0 < 0 ? 0 : p0.x;
    const h0 = s0 < 0 ? 0 : p0.headingRad;

    const y1 = s1 < 0 ? p1.y : p1.y;
    const z1 = s1 < 0 ? -s1 : p1.z;
    const x1 = s1 < 0 ? 0 : p1.x;
    const h1 = s1 < 0 ? 0 : p1.headingRad;

    // Right lateral unit vectors
    const rx0 = Math.cos(h0);
    const rz0 = Math.sin(h0);
    const rx1 = Math.cos(h1);
    const rz1 = Math.sin(h1);

    const pt0 = (lat: number, yOff: number): [number, number, number] => [
      x0 + rx0 * lat,
      y0 + yOff,
      z0 + rz0 * lat,
    ];
    const pt1 = (lat: number, yOff: number): [number, number, number] => [
      x1 + rx1 * lat,
      y1 + yOff,
      z1 + rz1 * lat,
    ];

    const v0 = s0 * 0.25;
    const v1 = s1 * 0.25;

    // 1. Rails (active track at 0, adjacent track at +5.3m)
    let rQuad = 0;
    const railOffsets = [
      -RAIL_CENTER_OFFSET,
      RAIL_CENTER_OFFSET,
      ADJACENT_TRACK_OFFSET - RAIL_CENTER_OFFSET,
      ADJACENT_TRACK_OFFSET + RAIL_CENTER_OFFSET,
    ];
    for (const rc of railOffsets) {
      const l = rc - RAIL_HALF_WIDTH;
      const r = rc + RAIL_HALF_WIDTH;
      // Top running surface (y = 0)
      writeQuad(
        this.railsBuf,
        slot,
        rQuad++,
        pt0(l, 0),
        pt0(r, 0),
        pt1(r, 0),
        pt1(l, 0),
        [0, 1, 0],
        1,
        v0,
        v1
      );
      // Left web side
      writeQuad(
        this.railsBuf,
        slot,
        rQuad++,
        pt0(l, -0.15),
        pt0(l, 0),
        pt1(l, 0),
        pt1(l, -0.15),
        [-rx0, 0, -rz0],
        1,
        v0,
        v1
      );
      // Right web side
      writeQuad(
        this.railsBuf,
        slot,
        rQuad++,
        pt0(r, 0),
        pt0(r, -0.15),
        pt1(r, -0.15),
        pt1(r, 0),
        [rx0, 0, rz0],
        1,
        v0,
        v1
      );
    }

    // 2. Crushed stone ballast beds (both tracks)
    let bQuad = 0;
    for (const tc of [0, ADJACENT_TRACK_OFFSET]) {
      // Left slope
      writeQuad(
        this.ballastBuf,
        slot,
        bQuad++,
        pt0(tc - 2.4, -0.45),
        pt0(tc - 1.65, -0.17),
        pt1(tc - 1.65, -0.17),
        pt1(tc - 2.4, -0.45),
        [-0.35 * rx0, 0.93, -0.35 * rz0],
        1,
        v0,
        v1
      );
      // Top ballast bed
      writeQuad(
        this.ballastBuf,
        slot,
        bQuad++,
        pt0(tc - 1.65, -0.17),
        pt0(tc + 1.65, -0.17),
        pt1(tc + 1.65, -0.17),
        pt1(tc - 1.65, -0.17),
        [0, 1, 0],
        2,
        v0,
        v1
      );
      // Right slope
      writeQuad(
        this.ballastBuf,
        slot,
        bQuad++,
        pt0(tc + 1.65, -0.17),
        pt0(tc + 2.4, -0.45),
        pt1(tc + 2.4, -0.45),
        pt1(tc + 1.65, -0.17),
        [0.35 * rx0, 0.93, 0.35 * rz0],
        1,
        v0,
        v1
      );
    }

    // 3. Mild countryside terrain strips (left, center cess, right)
    const tv0 = s0 * 0.05;
    const tv1 = s1 * 0.05;
    const undulate0 = Math.sin(s0 * 0.015) * 1.4;
    const undulate1 = Math.sin(s1 * 0.015) * 1.4;

    // Left terrain (-170m to -2.3m)
    writeQuad(
      this.terrainBuf,
      slot,
      0,
      pt0(-170, -0.45 + undulate0),
      pt0(-2.3, -0.45),
      pt1(-2.3, -0.45),
      pt1(-170, -0.45 + undulate1),
      [0, 1, 0],
      10,
      tv0,
      tv1
    );
    // Center cess between tracks (+2.3m to +3.0m)
    writeQuad(
      this.terrainBuf,
      slot,
      1,
      pt0(2.3, -0.45),
      pt0(3.0, -0.45),
      pt1(3.0, -0.45),
      pt1(2.3, -0.45),
      [0, 1, 0],
      0.5,
      tv0,
      tv1
    );
    // Right terrain (+7.6m to +170m)
    writeQuad(
      this.terrainBuf,
      slot,
      2,
      pt0(7.6, -0.45),
      pt0(170, -0.45 - undulate0),
      pt1(170, -0.45 - undulate1),
      pt1(7.6, -0.45),
      [0, 1, 0],
      10,
      tv0,
      tv1
    );
  }

  private updateSleepers(s: number): void {
    const startIdx = Math.floor(s / SLEEPER_SPACING) - SLEEPER_BACK_COUNT;
    let dirty = false;

    for (let i = 0; i < SLEEPER_COUNT_PER_TRACK; i++) {
      const sleeperIdx = startIdx + i;
      const slot =
        ((sleeperIdx % SLEEPER_COUNT_PER_TRACK) + SLEEPER_COUNT_PER_TRACK) %
        SLEEPER_COUNT_PER_TRACK;
      if (this.sleeperSlots[slot] === sleeperIdx) continue;

      this.sleeperSlots[slot] = sleeperIdx;
      const dist = sleeperIdx * SLEEPER_SPACING;
      dirty = true;

      if (dist < -100 || dist > this.route.lengthM + 300) {
        _scale.set(0, 0, 0);
        _mat4.compose(_pos.set(0, -50, 0), _quat.identity(), _scale);
        this.sleeperMesh.setMatrixAt(slot * 2, _mat4);
        this.sleeperMesh.setMatrixAt(slot * 2 + 1, _mat4);
        continue;
      }

      const p = this.mapper.sampleAt(Math.max(0, dist));
      const xBase = dist < 0 ? 0 : p.x;
      const zBase = dist < 0 ? -dist : p.z;
      const heading = dist < 0 ? 0 : p.headingRad;
      const pitch = dist < 0 ? 0 : p.pitchRad;

      _euler.set(pitch, -heading, 0, 'YXZ');
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);

      // Active track sleeper
      _pos.set(xBase, p.y - 0.21, zBase);
      _mat4.compose(_pos, _quat, _scale);
      this.sleeperMesh.setMatrixAt(slot * 2, _mat4);

      // Adjacent track sleeper (+5.3m right)
      const rx = Math.cos(heading);
      const rz = Math.sin(heading);
      _pos.set(xBase + rx * ADJACENT_TRACK_OFFSET, p.y - 0.21, zBase + rz * ADJACENT_TRACK_OFFSET);
      _mat4.compose(_pos, _quat, _scale);
      this.sleeperMesh.setMatrixAt(slot * 2 + 1, _mat4);
    }

    if (dirty) {
      this.sleeperMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateOHEMasts(s: number): void {
    const startMastIdx = Math.floor(s / OHE_SPACING) - OHE_BACK_COUNT;

    for (let i = 0; i < OHE_POOL_SIZE; i++) {
      const mastIdx = startMastIdx + i;
      const slot = ((mastIdx % OHE_POOL_SIZE) + OHE_POOL_SIZE) % OHE_POOL_SIZE;
      const unit = this.ohePool[slot];
      if (unit.assignedMastIdx === mastIdx) continue;

      unit.assignedMastIdx = mastIdx;
      const s0 = mastIdx * OHE_SPACING;
      const s1 = s0 + OHE_SPACING;

      if (s0 < -100 || s0 > this.route.lengthM + 250) {
        unit.group.visible = false;
        continue;
      }
      unit.group.visible = true;

      const p0 = this.sampleExtended(s0);
      const p1 = this.sampleExtended(s1);

      // Mast sits in central median at +2.65m right of active track
      const rx0 = Math.cos(p0.headingRad);
      const rz0 = Math.sin(p0.headingRad);
      const mastGroup = unit.group.children[0] as THREE.Group;
      mastGroup.position.set(p0.x + rx0 * 2.65, p0.y, p0.z + rz0 * 2.65);
      mastGroup.rotation.set(0, -p0.headingRad, 0);

      // Update contact + catenary + dropper wires between s0 and s1
      const stagger0 = mastIdx % 2 === 0 ? 0.2 : -0.2;
      const stagger1 = -stagger0;
      const arr = unit.wirePositions;
      let ptr = 0;

      const pushSeg = (
        ax: number,
        ay: number,
        az: number,
        bx: number,
        by: number,
        bz: number
      ) => {
        arr[ptr++] = ax;
        arr[ptr++] = ay;
        arr[ptr++] = az;
        arr[ptr++] = bx;
        arr[ptr++] = by;
        arr[ptr++] = bz;
      };

      const rx1 = Math.cos(p1.headingRad);
      const rz1 = Math.sin(p1.headingRad);

      for (const trackCenter of [0, ADJACENT_TRACK_OFFSET]) {
        // Contact wire at 5.50m with zigzag stagger
        const c0x = p0.x + rx0 * (trackCenter + stagger0);
        const c0z = p0.z + rz0 * (trackCenter + stagger0);
        const c1x = p1.x + rx1 * (trackCenter + stagger1);
        const c1z = p1.z + rz1 * (trackCenter + stagger1);
        pushSeg(c0x, p0.y + 5.5, c0z, c1x, p1.y + 5.5, c1z);

        // Catenary wire in 4 sub-segments with parabolic sag from 6.50m down to 5.95m mid-span
        const subCount = 4;
        for (let k = 0; k < subCount; k++) {
          const tA = k / subCount;
          const tB = (k + 1) / subCount;
          const sagA = 0.55 * 4 * tA * (1 - tA);
          const sagB = 0.55 * 4 * tB * (1 - tB);

          const sA = s0 + OHE_SPACING * tA;
          const sB = s0 + OHE_SPACING * tB;
          const pA = this.sampleExtended(sA);
          const pB = this.sampleExtended(sB);

          const rxA = Math.cos(pA.headingRad);
          const rzA = Math.sin(pA.headingRad);
          const rxB = Math.cos(pB.headingRad);
          const rzB = Math.sin(pB.headingRad);

          const stagA = stagger0 + (stagger1 - stagger0) * tA;
          const stagB = stagger0 + (stagger1 - stagger0) * tB;

          pushSeg(
            pA.x + rxA * (trackCenter + stagA * 0.35),
            pA.y + 6.5 - sagA,
            pA.z + rzA * (trackCenter + stagA * 0.35),
            pB.x + rxB * (trackCenter + stagB * 0.35),
            pB.y + 6.5 - sagB,
            pB.z + rzB * (trackCenter + stagB * 0.35)
          );
        }

        // 3 vertical dropper wires at t = 0.25, 0.5, 0.75
        for (const tD of [0.25, 0.5, 0.75]) {
          const sag = 0.55 * 4 * tD * (1 - tD);
          const pD = this.sampleExtended(s0 + OHE_SPACING * tD);
          const rxD = Math.cos(pD.headingRad);
          const rzD = Math.sin(pD.headingRad);
          const stagD = stagger0 + (stagger1 - stagger0) * tD;

          pushSeg(
            pD.x + rxD * (trackCenter + stagD),
            pD.y + 5.5,
            pD.z + rzD * (trackCenter + stagD),
            pD.x + rxD * (trackCenter + stagD * 0.35),
            pD.y + 6.5 - sag,
            pD.z + rzD * (trackCenter + stagD * 0.35)
          );
        }
      }

      unit.wireGeometry.attributes.position.needsUpdate = true;
    }
  }

  private sampleExtended(s: number) {
    if (s < 0) {
      const origin = this.mapper.sampleAt(0);
      return {
        x: 0,
        y: origin.y,
        z: -s,
        headingRad: 0,
        pitchRad: 0,
      };
    }
    return this.mapper.sampleAt(s);
  }

  private updateStationsVisibility(s: number): void {
    for (const item of this.stations) {
      const dist = Math.abs(item.station.stopMarkerM - s);
      item.group.visible = dist < 1350;
    }
    for (const sb of this.speedBoards) {
      const delta = sb.distanceM - s;
      sb.group.visible = delta > -80 && delta < 1100;
    }
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
