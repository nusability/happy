import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { KINDS, type Horde } from '../sim/horde.ts';
import { unitGeometry } from './models.ts';
import type { Decals } from './decals.ts';

interface Gait { hopsPerSecond: number; hop: number; sway: number; squash: number }

const GAITS: Record<string, Gait> = {
  goblin: { hopsPerSecond: 4.2, hop: 0.2, sway: 0.2, squash: 0 },
  brute: { hopsPerSecond: 1.7, hop: 0.12, sway: 0.08, squash: 0.2 },
  imp: { hopsPerSecond: 5, hop: 0.16, sway: 0.16, squash: 0 },
  jelly: { hopsPerSecond: 2, hop: 0.35, sway: 0, squash: 0.28 },
  bat: { hopsPerSecond: 5, hop: 0.25, sway: 0.12, squash: 0.45 },
  thief: { hopsPerSecond: 4.6, hop: 0.16, sway: 0.22, squash: 0 },
  jellyling: { hopsPerSecond: 2.8, hop: 0.35, sway: 0, squash: 0.28 },
  boss: { hopsPerSecond: 1.2, hop: 0.12, sway: 0.13, squash: 0.03 },
};
/** Everyone leaps out of the rift, some higher than others. */
const LEAP = { time: 0.55, height: 3 };
const POP_IN = 0.28;
const ALTITUDE = 1.7;
const MAX_CORPSES = 220;
const GRAVITY = 22;

interface Corpse { kind: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number; life: number; scale: number }

/** One instanced mesh per kind, holding the living and the ones currently flying through the air. */
export class UnitView {
  private readonly meshes: THREE.InstancedMesh[];
  private readonly tints: THREE.InstancedBufferAttribute[];
  private readonly corpses: Corpse[] = [];
  private readonly used = new Array<number>(KINDS.length).fill(0);
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly p = new THREE.Vector3();
  private readonly v = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const material = hordeMaterial();
    const capacity = CONFIG.maxUnits + MAX_CORPSES;
    this.tints = KINDS.map(() => new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage));
    this.meshes = KINDS.map((kind, k) => {
      const geometry = unitGeometry(kind);
      geometry.setAttribute('aTint', this.tints[k]);
      const mesh = new THREE.InstancedMesh(geometry, material, capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    });
  }

  reset(): void { this.corpses.length = 0; }

  fling(kind: number, x: number, z: number, vx: number, vz: number, scale: number): void {
    if (this.corpses.length >= MAX_CORPSES) this.corpses.shift();
    const jitter = () => (Math.random() - 0.5) * 3;
    this.corpses.push({
      kind, x, y: 0.2, z, scale,
      vx: vx * 0.75 + jitter(), vz: vz * 0.75 + jitter(), vy: 4 + Math.random() * 3 + Math.hypot(vx, vz) * 0.45,
      spin: 8 + Math.random() * 10, life: 0,
    });
  }

  /** `cheering` makes everyone jump on the spot: the crown is down. */
  draw(h: Horde, dt: number, time: number, cheering: boolean, decals: Decals): void {
    this.used.fill(0);
    for (let i = 0; i < h.top; i++) {
      if (!h.alive[i]) continue;
      const k = h.kind[i];
      const gait = GAITS[KINDS[k]];
      const clock = cheering ? time : h.age[i];
      const beat = (clock * gait.hopsPerSecond * (h.slow[i] > 0 ? 0.5 : 1) + h.phase[i]) * Math.PI;
      const bounce = Math.abs(Math.sin(beat));
      const scale = h.scaleOf(i) * Math.min(1, 0.2 + h.age[i] / POP_IN);
      const squash = 1 + (bounce - 0.5) * gait.squash;
      const lunge = h.attacking[i] ? Math.max(0, Math.sin(clock * 12 + h.phase[i] * 9)) * 0.55 : 0;
      this.e.set(lunge, cheering ? h.phase[i] * 6 : Math.atan2(h.tx[i], h.tz[i]), Math.cos(beat) * gait.sway);
      this.q.setFromEuler(this.e);
      this.p.set(h.x[i], bounce * gait.hop * scale * (cheering ? 3 : 1) + this.leap(h, i) + (h.stats(i).flies ? ALTITUDE * Math.min(1, h.age[i] * 2) : 0), h.z[i]);
      this.v.set(scale / Math.sqrt(squash), scale * squash, scale / Math.sqrt(squash));
      this.put(k, h.flash[i] > 0 ? 1 : 0, h.slow[i] > 0 ? 1 : 0);
      decals.shadow(h.x[i], h.z[i], scale * 0.52);
    }
    for (let n = this.corpses.length - 1; n >= 0; n--) {
      const c = this.corpses[n];
      c.life += dt;
      c.vy -= GRAVITY * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      if (c.y < 0) { this.corpses.splice(n, 1); continue; }
      this.e.set(c.life * c.spin, c.spin, 0);
      this.q.setFromEuler(this.e);
      this.p.set(c.x, c.y, c.z);
      this.v.setScalar(c.scale);
      this.put(c.kind, c.life < 0.07 ? 1 : 0, 0);
    }
    this.meshes.forEach((mesh, k) => {
      const n = this.used[k];
      mesh.count = n;
      mesh.visible = n > 0;
      for (const attribute of [mesh.instanceMatrix, this.tints[k]]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, n * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    });
  }

  private leap(h: Horde, i: number): number {
    const t = h.age[i] / LEAP.time;
    if (t >= 1 || !h.summoned[i]) return 0;
    return 4 * t * (1 - t) * LEAP.height * (0.5 + h.phase[i] * 0.6);
  }

  private put(kind: number, flash: number, chill: number): void {
    const n = this.used[kind]++;
    this.m.compose(this.p, this.q, this.v);
    this.m.toArray(this.meshes[kind].instanceMatrix.array, n * 16);
    this.tints[kind].array[n * 2] = flash;
    this.tints[kind].array[n * 2 + 1] = chill;
  }
}

/** Lambert, plus a per-instance white hit flash and an icy tint. */
function hordeMaterial(): THREE.Material {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aTint;\nvarying vec2 vTint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = aTint;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTint;')
      .replace('#include <opaque_fragment>', `
        outgoingLight = mix(outgoingLight, vec3(0.25, 0.8, 1.0), vTint.y * 0.5);
        outgoingLight = mix(outgoingLight, vec3(1.0), vTint.x * 0.85);
        #include <opaque_fragment>`);
  };
  return material;
}
