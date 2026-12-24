import * as THREE from 'three';
import { CONFIG, type TowerKind } from '../config.ts';
import type { Commander } from '../sim/commander.ts';
import type { Defense, Tower } from '../sim/defense.ts';
import { LANE_LENGTH, lanePoint } from '../sim/lane.ts';
import { Mark, type Decals } from './decals.ts';
import type { Fx } from './fx.ts';
import { castleGeometry, gateGeometry, padGeometry, rubbleGeometry, scaffoldGeometry, towerGeometry, wagonGeometry, wallGeometry } from './models.ts';

const MAX_ARROWS = 160;
/** The gate lifts for a wagon this close. */
const GATE_OPENS_AT = 4.5;
const GATE_LIFT = 2.6;
const MAX_SHELLS = 40;
const SHELL_APEX = 7.5;
const MUZZLE = 3;
const RECOIL = 0.16;
const GATE_HALF = CONFIG.lane.halfWidth + 0.35;
const TOWER_SCALE = 1.25;
const COLLAPSE_TIME = 1.8;

interface PadView { tower: THREE.Mesh; scaffold: THREE.Mesh; rubble: THREE.Mesh; recoil: number; shown: Tower | null }

/** Castle, wall, towers and what they fire, drawn from the defense's state. */
export class Kingdom {
  readonly castleAt = lanePoint(LANE_LENGTH + 0.4);
  readonly gateAt = lanePoint(CONFIG.lane.gateAt + 0.3);
  private readonly castle: THREE.Mesh;
  private readonly gate: THREE.Mesh;
  private readonly pads: PadView[];
  private readonly wagons: THREE.Mesh[];
  private readonly arrows: THREE.InstancedMesh;
  private readonly shells: THREE.InstancedMesh;
  private readonly towers = new Map<string, THREE.BufferGeometry>();
  private readonly dummy = new THREE.Object3D();
  private castleHp = 0;
  private jolt = 0;
  private collapse = 0;
  /** The static shadow map is only redrawn when something that casts into it has changed. */
  shadowsDirty = true;

  constructor(scene: THREE.Scene, solid: THREE.Material, wagons: number) {
    const add = (geometry: THREE.BufferGeometry, at: { x: number; z: number }, turn = 0) => {
      const mesh = new THREE.Mesh(geometry, solid);
      mesh.position.set(at.x, 0, at.z);
      mesh.rotation.y = turn;
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };
    const facing = (p: { tx: number; tz: number }) => Math.atan2(-p.tx, -p.tz);
    this.castle = add(castleGeometry(), this.castleAt, facing(this.castleAt));
    add(wallGeometry(GATE_HALF), this.gateAt, facing(this.gateAt));
    this.gate = add(gateGeometry(GATE_HALF), this.gateAt, facing(this.gateAt));
    this.pads = CONFIG.pads.map(({ at, side }) => {
      const p = lanePoint(at, side);
      const toLane = Math.atan2(p.tz * Math.sign(side), -p.tx * Math.sign(side));
      add(padGeometry(), p);
      const view = { tower: add(padGeometry(), p, toLane), scaffold: add(scaffoldGeometry(), p, toLane), rubble: add(rubbleGeometry(), p), recoil: 0, shown: null };
      view.scaffold.scale.setScalar(TOWER_SCALE);
      view.tower.visible = view.scaffold.visible = view.rubble.visible = false;
      return view;
    });
    const cart = wagonGeometry();
    this.wagons = Array.from({ length: wagons }, () => add(cart, { x: 0, z: 0 }));
    for (const wagon of this.wagons) wagon.castShadow = false;
    this.arrows = projectiles(scene, new THREE.BoxGeometry(0.09, 0.09, 0.85), '#fffdf0', MAX_ARROWS);
    this.shells = projectiles(scene, new THREE.IcosahedronGeometry(0.42, 1), '#2b2d3d', MAX_SHELLS);
  }

  reset(): void {
    this.collapse = this.jolt = 0;
    this.castle.position.y = 0;
    this.castle.rotation.z = 0;
    for (const pad of this.pads) { pad.rubble.visible = false; pad.recoil = 0; }
    this.shadowsDirty = true;
  }

  /** World height of a finished tower's tip, for what floats above it. */
  static tipOf(level: number): number { return (3.8 + level * 0.45) * TOWER_SCALE; }

  recoil(pad: number): void { this.pads[pad].recoil = RECOIL; }

  buildDone(pad: number, fx: Fx): void {
    const { x, z } = this.pads[pad].tower.position;
    fx.ring(x, z, 0.8, 3, 0.45, '#ffe27a');
    fx.dust(x, z, 10, 1);
    this.pads[pad].recoil = RECOIL * 2;
  }

  towerDown(x: number, z: number): void {
    const view = this.pads.find((p) => Math.hypot(p.tower.position.x - x, p.tower.position.z - z) < 0.1);
    if (view) view.rubble.visible = true;
  }

  update(d: Defense, commander: Commander, dt: number, won: boolean, decals: Decals, fx: Fx): void {
    this.updateCastle(d, dt, won, fx);
    if (this.gate.visible !== d.gateHp > 0) {
      this.gate.visible = d.gateHp > 0;
      this.shadowsDirty = true;
    }
    this.updateWagons(commander, dt, decals);
    d.pads.forEach((pad, i) => this.updatePad(this.pads[i], pad.tower, dt));
    this.drawArrows(d);
    this.drawShells(d, decals, fx);
  }

  private updateCastle(d: Defense, dt: number, won: boolean, fx: Fx): void {
    if (d.castleHp < this.castleHp - 1) this.jolt = 1;
    this.castleHp = d.castleHp;
    this.jolt = Math.max(0, this.jolt - dt * 8);
    this.castle.scale.set(1 + this.jolt * 0.008, 1 - this.jolt * 0.014, 1 + this.jolt * 0.008);
    const { x, z } = this.castleAt;
    const damage = 1 - d.castleHp / d.level.castleHp;
    if (!won) {
      if (damage > 0.25 && Math.random() < damage * dt * 16) fx.smoke(x + (Math.random() - 0.5) * 9, 4.5, z - 3, 2, 0.6);
      return;
    }
    if (this.collapse >= 1) return;
    this.collapse = Math.min(1, this.collapse + dt / COLLAPSE_TIME);
    this.castle.position.y = -9 * this.collapse ** 2;
    this.castle.rotation.z = Math.sin(this.collapse * 40) * 0.025;
    this.shadowsDirty = true;
    if (Math.random() < dt * 14) {
      fx.explode(x + (Math.random() - 0.5) * 11, z - Math.random() * 7, 2.6);
      fx.shake(0.25);
    }
  }

  private updateWagons(commander: Commander, dt: number, decals: Decals): void {
    let lift = 0;
    commander.wagons.forEach((w, i) => {
      const mesh = this.wagons[i];
      mesh.visible = w.standing;
      if (!w.standing) return;
      mesh.position.set(w.x, Math.abs(Math.sin(w.s * 2.2)) * 0.12, w.z);
      mesh.rotation.set(0, Math.atan2(w.tx, w.tz), Math.sin(w.s * 2.2) * 0.05);
      decals.shadow(w.x, w.z, 1.5);
      decals.add(Mark.ring, w.x, w.z, 1.9, 0, '#ffd21f', 0.6 + 0.3 * Math.sin(w.s * 5));
      if (Math.abs(w.s - CONFIG.lane.gateAt) < GATE_OPENS_AT) lift = GATE_LIFT;
    });
    const step = lift - this.gate.position.y;
    if (step === 0) return;
    this.gate.position.y += Math.sign(step) * Math.min(Math.abs(step), dt * 6);
    this.shadowsDirty = true;
  }

  private updatePad(view: PadView, tower: Tower | null, dt: number): void {
    const building = !!tower?.build;
    if (tower && (view.shown !== tower || view.scaffold.visible !== building)) {
      view.tower.geometry = this.geometry(tower.kind, tower.build?.toLevel ?? tower.level);
      view.rubble.visible = false;
      this.shadowsDirty = true;
    }
    if (!tower && view.shown) this.shadowsDirty = true;
    view.shown = tower;
    view.tower.visible = !!tower;
    view.scaffold.visible = building;
    if (!tower) return;
    view.recoil = Math.max(0, view.recoil - dt);
    const kick = (view.recoil / RECOIL) * 0.13;
    const grown = tower.build ? Math.max(0.12, tower.level > 0 ? 0.75 + 0.25 * progress(tower) : progress(tower)) : 1;
    view.tower.scale.set(1 + kick, grown * (1 - kick), 1 + kick).multiplyScalar(TOWER_SCALE);
    if (building) this.shadowsDirty = true;
  }

  private geometry(kind: TowerKind, level: number): THREE.BufferGeometry {
    const key = kind + level;
    let g = this.towers.get(key);
    if (!g) this.towers.set(key, g = towerGeometry(kind, level));
    return g;
  }

  private drawArrows(d: Defense): void {
    const n = Math.min(MAX_ARROWS, d.arrows.length);
    for (let i = 0; i < n; i++) {
      const a = d.arrows[i];
      const t = a.elapsed / a.flight;
      this.dummy.position.set(a.fromX + (a.toX - a.fromX) * t, a.fromY + (0.4 - a.fromY) * t, a.fromZ + (a.toZ - a.fromZ) * t);
      this.dummy.lookAt(a.toX, 0.4, a.toZ);
      this.dummy.updateMatrix();
      this.arrows.setMatrixAt(i, this.dummy.matrix);
    }
    this.arrows.count = n;
    this.arrows.instanceMatrix.needsUpdate = true;
    this.dummy.rotation.set(0, 0, 0);
  }

  private drawShells(d: Defense, decals: Decals, fx: Fx): void {
    const n = Math.min(MAX_SHELLS, d.shells.length);
    for (let i = 0; i < n; i++) {
      const s = d.shells[i];
      const t = s.elapsed / s.flight;
      const x = s.fromX + (s.toX - s.fromX) * t;
      const y = MUZZLE * (1 - t) + 4 * SHELL_APEX * t * (1 - t);
      const z = s.fromZ + (s.toZ - s.fromZ) * t;
      this.dummy.position.set(x, y, z);
      this.dummy.updateMatrix();
      this.shells.setMatrixAt(i, this.dummy.matrix);
      decals.add(Mark.telegraph, s.toX, s.toZ, s.radius, t, '#ff2b2b', 0.85);
      decals.shadow(x, z, 0.5);
      fx.burst(x, z, { color: '#f4f4ff', count: Math.random() < 0.5 ? 1 : 0, speed: 0.3, size: 0.17, span: 0.35, y, gravity: 0 });
    }
    this.shells.count = n;
    this.shells.instanceMatrix.needsUpdate = true;
  }
}

export const progress = (tower: Tower): number => tower.build ? Math.min(1, tower.build.elapsed / CONFIG.commander.buildTime) : 1;

function projectiles(scene: THREE.Scene, geometry: THREE.BufferGeometry, color: string, capacity: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.3 }), capacity);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}
