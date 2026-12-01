import * as THREE from 'three';
import { TrackMapper, type TrackPoint3D } from '../sim/track';
import type { RouteData, SimulationState } from '../sim/types';
import { SceneryBuilder } from './SceneryBuilder';
import { SignalMeshManager } from './SignalMesh';
import { TrackBuilder } from './TrackBuilder';
import { TrainMesh } from './TrainMesh';

export type CameraMode = 'CAB' | 'CHASE';

const CAB_EYE_HEIGHT_M = 3.2; // Indian Railways WAP-7 cab eye-level above railhead

const _cabPos = new THREE.Vector3();
const _chasePos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _cabQuat = new THREE.Quaternion();
const _chaseQuat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _lookMat = new THREE.Matrix4();
const _upVec = new THREE.Vector3(0, 1, 0);

function createSkyDome(): { mesh: THREE.Mesh; dispose: () => void } {
  const geo = new THREE.SphereGeometry(2200, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color('#2563eb') }, // crisp Indian afternoon zenith
      midColor: { value: new THREE.Color('#7dd3fc') }, // warm sky blue
      horizonColor: { value: new THREE.Color('#dbeafe') }, // sunlit haze matching scene fog
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition - cameraPosition).y;
        float t1 = smoothstep(0.0, 0.25, max(h, 0.0));
        float t2 = smoothstep(0.25, 0.85, max(h, 0.0));
        vec3 col = mix(horizonColor, midColor, t1);
        col = mix(col, topColor, t2);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  return {
    mesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Manages the imperative Three.js 3D cab viewport, sunlit skybox, distance fog,
 * lighting, headlight beam, and speed-scaled cab vibration.
 * Reads SimulationState without ever mutating physics state.
 */
export class SceneManager {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly mapper: TrackMapper;
  private readonly trackBuilder: TrackBuilder;
  private readonly signalManager: SignalMeshManager;
  private readonly sceneryBuilder: SceneryBuilder;
  private readonly trainMesh: TrainMesh;
  private readonly skyDome: { mesh: THREE.Mesh; dispose: () => void };

  private readonly headlight: THREE.SpotLight;
  private readonly headlightTarget: THREE.Object3D;
  private readonly cabHoodMesh: THREE.Mesh;

  private readonly container: HTMLElement;
  private readonly resizeObserver: ResizeObserver;
  private bobPhase = 0;
  private cameraMode: CameraMode = 'CAB';
  private chaseBlend = 0;

  constructor(container: HTMLElement, route: RouteData) {
    this.container = container;
    this.mapper = new TrackMapper(route, 10);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // Sunlit distance fog matching skybox horizon
    this.scene.fog = new THREE.Fog('#dbeafe', 280, 1150);

    this.camera = new THREE.PerspectiveCamera(
      62,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.15,
      2600
    );

    // Skybox dome
    this.skyDome = createSkyDome();
    this.scene.add(this.skyDome.mesh);

    // Warm sunlit Indian afternoon lighting
    const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x78716c, 0.95);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    sunLight.position.set(120, 210, -80);
    this.scene.add(sunLight);

    // Locomotive twin-beam headlight
    this.headlight = new THREE.SpotLight(0xfff7ed, 80, 180, Math.PI / 7, 0.45, 1.2);
    this.headlightTarget = new THREE.Object3D();
    this.scene.add(this.headlight, this.headlightTarget);
    this.headlight.target = this.headlightTarget;

    // Subtle WAP-7 short hood / nose edge at bottom of cab windshield for forward depth reference
    const hoodGeo = new THREE.BoxGeometry(2.6, 0.35, 1.6);
    const hoodMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c, // WAP-7 vermilion/crimson nose livery hint
      roughness: 0.45,
      metalness: 0.25,
    });
    this.cabHoodMesh = new THREE.Mesh(hoodGeo, hoodMat);
    this.scene.add(this.cabHoodMesh);

    // Track, sleepers, ballast, OHE masts, terrain, speed boards, and station platforms
    this.trackBuilder = new TrackBuilder(route);
    this.scene.add(this.trackBuilder.root);

    // 3D 4-aspect signal posts synced to src/sim/signaling.ts
    this.signalManager = new SignalMeshManager(route, this.mapper);
    this.scene.add(this.signalManager.root);

    // Lightweight instanced trees, bushes, distant buildings, and boundary walls
    this.sceneryBuilder = new SceneryBuilder(route, this.mapper);
    this.scene.add(this.sceneryBuilder.root);

    // Procedural WAP-7 locomotive + 4 LHB coaches (visible in external chase cam)
    this.trainMesh = new TrainMesh(this.mapper);
    this.trainMesh.setVisible(false);
    this.scene.add(this.trainMesh.root);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = (): void => {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  public toggleCameraMode(): CameraMode {
    this.cameraMode = this.cameraMode === 'CAB' ? 'CHASE' : 'CAB';
    return this.cameraMode;
  }

  private sampleExtended(s: number): TrackPoint3D {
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

  public render(state: Readonly<SimulationState>, dtSeconds: number): void {
    const s = state.positionM;
    const speedKmh = state.velocityMs * 3.6;

    // Update pooled track, sleepers, OHE masts, station visibility, and live signal aspects
    this.trackBuilder.update(s);
    this.signalManager.update(state.signals, s);

    // Smooth camera mode blend (0 = Cab View, 1 = Elevated Chase Cam)
    const targetBlend = this.cameraMode === 'CHASE' ? 1 : 0;
    const blendStep = Math.min(1, dtSeconds * 5.5);
    this.chaseBlend += (targetBlend - this.chaseBlend) * blendStep;
    if (Math.abs(targetBlend - this.chaseBlend) < 0.002) {
      this.chaseBlend = targetBlend;
    }

    const showTrain = this.chaseBlend >= 0.08;
    this.trainMesh.setVisible(showTrain);
    this.cabHoodMesh.visible = !showTrain;
    if (showTrain) {
      this.trainMesh.update(state);
    }

    const pt = this.mapper.sampleAt(s);
    const fx = Math.sin(pt.headingRad);
    const fz = -Math.cos(pt.headingRad);
    const rx = Math.cos(pt.headingRad);
    const rz = Math.sin(pt.headingRad);

    // Subtle speed-scaled cab head-bob / rail-joint vibration
    const speedNorm = Math.min(1, Math.max(0, speedKmh / 130));
    this.bobPhase += dtSeconds * (6 + speedNorm * 24);

    // Rail-joint periodic thump every 13m + suspension micro-sway
    const jointPulse = Math.pow(Math.abs(Math.sin((Math.PI * s) / 13)), 8) * speedNorm;
    const vertBob =
      (Math.sin(this.bobPhase) * 0.008 + Math.sin(this.bobPhase * 2.3) * 0.004) * speedNorm -
      jointPulse * 0.012;
    const horizBob = Math.cos(this.bobPhase * 0.7) * 0.006 * speedNorm;
    const rollBob = Math.sin(this.bobPhase * 0.65) * 0.0018 * speedNorm;

    // Cab camera pose
    _cabPos.set(
      pt.x + rx * horizBob,
      pt.y + CAB_EYE_HEIGHT_M + vertBob,
      pt.z + rz * horizBob
    );
    _euler.set(pt.pitchRad - 0.045, -pt.headingRad, rollBob, 'YXZ');
    _cabQuat.setFromEuler(_euler);

    if (this.chaseBlend === 0) {
      this.camera.position.copy(_cabPos);
      this.camera.quaternion.copy(_cabQuat);
    } else {
      // Elevated trailing chase camera (+7.5m right, +8.6m above rail, 24m behind nose)
      const pBehind = this.sampleExtended(s - 24);
      const bx = Math.cos(pBehind.headingRad);
      const bz = Math.sin(pBehind.headingRad);
      _chasePos.set(
        pBehind.x + bx * 7.5,
        pBehind.y + 8.6,
        pBehind.z + bz * 7.5
      );

      const pAhead = this.sampleExtended(s + 10);
      _lookTarget.set(pAhead.x, pAhead.y + 2.2, pAhead.z);
      _lookMat.lookAt(_chasePos, _lookTarget, _upVec);
      _chaseQuat.setFromRotationMatrix(_lookMat);

      const smooth = this.chaseBlend * this.chaseBlend * (3 - 2 * this.chaseBlend);
      this.camera.position.lerpVectors(_cabPos, _chasePos, smooth);
      this.camera.quaternion.slerpQuaternions(_cabQuat, _chaseQuat, smooth);
    }

    // Keep sky dome centered on camera
    this.skyDome.mesh.position.copy(this.camera.position);

    // Position subtle WAP-7 short nose apron in cab view
    this.cabHoodMesh.position.set(pt.x + fx * 2.05, pt.y + 1.98, pt.z + fz * 2.05);
    this.cabHoodMesh.rotation.set(pt.pitchRad, -pt.headingRad, 0, 'YXZ');

    // Sync locomotive headlight beam
    this.headlight.intensity = state.controls.headlightOn ? 85 : 0;
    this.headlight.position.set(pt.x + fx * 0.4, pt.y + 2.1, pt.z + fz * 0.4);
    this.headlightTarget.position.set(pt.x + fx * 46, pt.y + 0.1, pt.z + fz * 46);

    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver.disconnect();
    this.trackBuilder.dispose();
    this.signalManager.dispose();
    this.sceneryBuilder.dispose();
    this.trainMesh.dispose();
    this.skyDome.dispose();
    this.cabHoodMesh.geometry.dispose();
    (this.cabHoodMesh.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
