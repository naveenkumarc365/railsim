import * as THREE from 'three';
import { TrackMapper, type TrackPoint3D } from '../sim/track';
import type { SimulationState } from '../sim/types';

const LOCO_LENGTH_M = 20.5;
const COACH_LENGTH_M = 22.4;
const COACH_PITCH_M = 24.0;
const COACH_COUNT = 4;

type CoachLivery = 'RED_LHB' | 'BLUE_LHB';

/**
 * Procedural 3D Indian Railways WAP-7 electric locomotive (white-and-red livery,
 * raised pantograph touching the 5.5m OHE contact wire, glowing headlights)
 * pulling 4 blue/red LHB passenger coaches aligned along TrackMapper.
 */
export class TrainMesh {
  public readonly root = new THREE.Group();

  private readonly mapper: TrackMapper;
  private readonly locoGroup = new THREE.Group();
  private readonly coaches: THREE.Group[] = [];

  private readonly headlightMatOn: THREE.MeshStandardMaterial;
  private readonly headlightMatOff: THREE.MeshStandardMaterial;
  private readonly headlightMeshes: THREE.Mesh[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(mapper: TrackMapper) {
    this.mapper = mapper;

    this.headlightMatOn = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xffe4a0,
      emissiveIntensity: 4.0,
      toneMapped: false,
    });
    this.headlightMatOff = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0x000000,
      roughness: 0.3,
    });
    this.disposables.push(this.headlightMatOn, this.headlightMatOff);

    this.buildWap7Loco();
    this.root.add(this.locoGroup);

    const liveries: CoachLivery[] = ['RED_LHB', 'BLUE_LHB', 'BLUE_LHB', 'RED_LHB'];
    for (let i = 0; i < COACH_COUNT; i++) {
      const coach = this.buildLhbCoach(liveries[i], i === COACH_COUNT - 1);
      this.coaches.push(coach);
      this.root.add(coach);
    }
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

  private buildWap7Loco(): void {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42, metalness: 0.1 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.15 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75, metalness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.7 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.75 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });

    this.disposables.push(whiteMat, redMat, darkMat, glassMat, steelMat, yellowMat);

    // Underframe chassis
    const chassisGeo = new THREE.BoxGeometry(3.08, 0.32, LOCO_LENGTH_M);
    const chassis = new THREE.Mesh(chassisGeo, darkMat);
    chassis.position.set(0, 0.88, 0);
    this.locoGroup.add(chassis);

    // Lower vermilion red livery band
    const lowerBodyGeo = new THREE.BoxGeometry(3.12, 0.88, LOCO_LENGTH_M - 0.3);
    const lowerBody = new THREE.Mesh(lowerBodyGeo, redMat);
    lowerBody.position.set(0, 1.48, 0);
    this.locoGroup.add(lowerBody);

    // Upper crisp white WAP-7 body
    const upperBodyGeo = new THREE.BoxGeometry(3.1, 1.98, LOCO_LENGTH_M - 0.5);
    const upperBody = new THREE.Mesh(upperBodyGeo, whiteMat);
    upperBody.position.set(0, 2.9, 0);
    this.locoGroup.add(upperBody);

    // Thin red accent stripe at mid-upper body
    const stripeGeo = new THREE.BoxGeometry(3.13, 0.14, LOCO_LENGTH_M - 0.45);
    const stripe = new THREE.Mesh(stripeGeo, redMat);
    stripe.position.set(0, 2.15, 0);
    this.locoGroup.add(stripe);

    // Roof equipment cowl & resistor box
    const roofGeo = new THREE.BoxGeometry(2.65, 0.28, LOCO_LENGTH_M - 1.6);
    const roof = new THREE.Mesh(roofGeo, darkMat);
    roof.position.set(0, 4.02, 0);
    this.locoGroup.add(roof);

    // Side louver grilles
    const grilleGeo = new THREE.BoxGeometry(3.14, 0.9, 10.5);
    const grille = new THREE.Mesh(grilleGeo, darkMat);
    grille.position.set(0, 3.05, 0);
    this.locoGroup.add(grille);

    // Front & rear cab windshields + buffer beams + headlights
    const windGeo = new THREE.BoxGeometry(2.45, 0.78, 0.08);
    const bufferGeo = new THREE.BoxGeometry(3.16, 0.34, 0.28);
    const hlGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.12, 14);
    const markerGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.1, 12);

    this.disposables.push(
      chassisGeo,
      lowerBodyGeo,
      upperBodyGeo,
      stripeGeo,
      roofGeo,
      grilleGeo,
      windGeo,
      bufferGeo,
      hlGeo,
      markerGeo
    );

    for (const dir of [-1, 1]) {
      const endZ = dir * (LOCO_LENGTH_M * 0.5);

      const wind = new THREE.Mesh(windGeo, glassMat);
      wind.position.set(0, 3.2, dir * (LOCO_LENGTH_M * 0.5 - 0.22));
      this.locoGroup.add(wind);

      const buffer = new THREE.Mesh(bufferGeo, yellowMat);
      buffer.position.set(0, 0.92, endZ + dir * 0.1);
      this.locoGroup.add(buffer);

      // Twin-beam front headlights (on front cab dir === -1)
      if (dir === -1) {
        for (const hx of [-0.52, 0.52]) {
          const hl = new THREE.Mesh(hlGeo, this.headlightMatOn);
          hl.rotation.x = Math.PI / 2;
          hl.position.set(hx, 2.02, endZ - 0.08);
          this.locoGroup.add(hl);
          this.headlightMeshes.push(hl);
        }
        const topMarker = new THREE.Mesh(markerGeo, this.headlightMatOn);
        topMarker.rotation.x = Math.PI / 2;
        topMarker.position.set(0, 3.74, endZ - 0.14);
        this.locoGroup.add(topMarker);
        this.headlightMeshes.push(topMarker);
      }
    }

    // Co-Co bogies & 6 wheel pairs sitting on 1676mm rails (±0.874m)
    const bogieGeo = new THREE.BoxGeometry(2.55, 0.45, 4.4);
    const wheelGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.15, 14);
    this.disposables.push(bogieGeo, wheelGeo);

    for (const bz of [-5.6, 5.6]) {
      const bogie = new THREE.Mesh(bogieGeo, darkMat);
      bogie.position.set(0, 0.58, bz);
      this.locoGroup.add(bogie);

      for (const wz of [-1.55, 0, 1.55]) {
        for (const wx of [-0.874, 0.874]) {
          const wheel = new THREE.Mesh(wheelGeo, steelMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(wx, 0.54, bz + wz);
          this.locoGroup.add(wheel);
        }
      }
    }

    // Raised Roof Pantograph reaching up to y = 5.50m OHE contact wire
    const pantoGroup = new THREE.Group();
    pantoGroup.position.set(0, 4.16, 5.4);

    const pantoBaseGeo = new THREE.BoxGeometry(1.1, 0.14, 1.1);
    const pantoBase = new THREE.Mesh(pantoBaseGeo, darkMat);
    pantoGroup.add(pantoBase);

    // Lower arm (4.16 -> 4.86)
    const armGeo = new THREE.BoxGeometry(0.08, 1.05, 0.08);
    const lowerArm = new THREE.Mesh(armGeo, redMat);
    lowerArm.position.set(0, 0.36, 0.38);
    lowerArm.rotation.x = 0.72;
    pantoGroup.add(lowerArm);

    // Upper arm (4.86 -> 5.46)
    const upperArm = new THREE.Mesh(armGeo, redMat);
    upperArm.position.set(0, 0.98, 0.38);
    upperArm.rotation.x = -0.72;
    pantoGroup.add(upperArm);

    // Collector bow / pan shoe touching 5.50m contact wire
    const panShoeGeo = new THREE.BoxGeometry(1.6, 0.06, 0.24);
    const panShoe = new THREE.Mesh(panShoeGeo, steelMat);
    panShoe.position.set(0, 1.32, 0); // 4.16 + 1.32 = 5.48m
    pantoGroup.add(panShoe);

    this.disposables.push(pantoBaseGeo, armGeo, panShoeGeo);
    this.locoGroup.add(pantoGroup);
  }

  private buildLhbCoach(livery: CoachLivery, isLastCoach: boolean): THREE.Group {
    const group = new THREE.Group();

    const bodyColor = livery === 'RED_LHB' ? 0xb91c1c : 0x1d4ed8;
    const bandColor = livery === 'RED_LHB' ? 0xcbd5e1 : 0xe2e8f0;

    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.45, metalness: 0.15 });
    const bandMat = new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.4, metalness: 0.2 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55, metalness: 0.3 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 });
    const windowMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.6 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.75 });

    this.disposables.push(bodyMat, bandMat, roofMat, darkMat, windowMat, steelMat);

    // Underframe
    const underGeo = new THREE.BoxGeometry(3.04, 0.3, COACH_LENGTH_M);
    const under = new THREE.Mesh(underGeo, darkMat);
    under.position.set(0, 0.85, 0);
    group.add(under);

    // Main coach shell
    const bodyGeo = new THREE.BoxGeometry(3.1, 2.7, COACH_LENGTH_M);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.set(0, 2.35, 0);
    group.add(body);

    // Contrast horizontal band
    const bandGeo = new THREE.BoxGeometry(3.12, 0.42, COACH_LENGTH_M + 0.02);
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.set(0, 1.45, 0);
    group.add(band);

    // Continuous dark tinted window strip on both sides
    const winGeo = new THREE.BoxGeometry(3.13, 0.72, COACH_LENGTH_M - 2.2);
    const win = new THREE.Mesh(winGeo, windowMat);
    win.position.set(0, 2.65, 0);
    group.add(win);

    // Rounded/cambered LHB roof
    const roofGeo = new THREE.BoxGeometry(2.85, 0.36, COACH_LENGTH_M - 0.1);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, 3.86, 0);
    group.add(roof);

    // Vestibule gangway at front end connecting to preceding coach/loco
    const gangGeo = new THREE.BoxGeometry(1.5, 2.3, 1.7);
    const gang = new THREE.Mesh(gangGeo, darkMat);
    gang.position.set(0, 2.2, -(COACH_LENGTH_M * 0.5 + 0.8));
    group.add(gang);

    // Fiat-type LHB bogies + wheels
    const bogieGeo = new THREE.BoxGeometry(2.5, 0.4, 3.4);
    const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.14, 12);
    this.disposables.push(underGeo, bodyGeo, bandGeo, winGeo, roofGeo, gangGeo, bogieGeo, wheelGeo);

    for (const bz of [-7.4, 7.4]) {
      const bogie = new THREE.Mesh(bogieGeo, darkMat);
      bogie.position.set(0, 0.54, bz);
      group.add(bogie);

      for (const wz of [-1.2, 1.2]) {
        for (const wx of [-0.874, 0.874]) {
          const wheel = new THREE.Mesh(wheelGeo, steelMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(wx, 0.46, bz + wz);
          group.add(wheel);
        }
      }
    }

    // Glowing red tail lamp on the last coach
    if (isLastCoach) {
      const tailGeo = new THREE.SphereGeometry(0.14, 10, 8);
      const tailMat = new THREE.MeshStandardMaterial({
        color: 0xff2244,
        emissive: 0xff1133,
        emissiveIntensity: 3.0,
        toneMapped: false,
      });
      this.disposables.push(tailGeo, tailMat);
      const tail = new THREE.Mesh(tailGeo, tailMat);
      tail.position.set(0, 1.7, COACH_LENGTH_M * 0.5 + 0.08);
      group.add(tail);
    }

    return group;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public update(state: Readonly<SimulationState>): void {
    if (!this.root.visible) return;

    const headS = state.positionM;

    // Update headlight emissive state
    const hlMat = state.controls.headlightOn ? this.headlightMatOn : this.headlightMatOff;
    for (const hl of this.headlightMeshes) {
      if (hl.material !== hlMat) {
        hl.material = hlMat;
      }
    }

    // Position WAP-7 loco centered at headS - 10.25m
    const locoCenterS = headS - LOCO_LENGTH_M * 0.5;
    const pLoco = this.sampleExtended(locoCenterS);
    this.locoGroup.position.set(pLoco.x, pLoco.y, pLoco.z);
    this.locoGroup.rotation.set(pLoco.pitchRad, -pLoco.headingRad, 0, 'YXZ');

    // Position 4 trailing LHB coaches individually along track curves & gradients
    for (let i = 0; i < this.coaches.length; i++) {
      const coachCenterS =
        headS - LOCO_LENGTH_M - 1.5 - COACH_LENGTH_M * 0.5 - i * COACH_PITCH_M;
      const pCoach = this.sampleExtended(coachCenterS);
      const coach = this.coaches[i];
      coach.position.set(pCoach.x, pCoach.y, pCoach.z);
      coach.rotation.set(pCoach.pitchRad, -pCoach.headingRad, 0, 'YXZ');
    }
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
