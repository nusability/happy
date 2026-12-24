import * as THREE from 'three';
import { Mark, type Decals } from './decals.ts';

const MAX_PARTICLES = 1400;
const MAX_SPLATS = 260;
const SPLAT_LIFE = 5;

interface Particle { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; gravity: number; life: number; span: number; color: THREE.Color }
interface Ring { x: number; z: number; from: number; to: number; life: number; span: number; color: string }
interface Splat { x: number; z: number; radius: number; life: number; color: string }

export interface Burst {
  color: string; count: number; speed: number; size: number; span: number;
  up?: number; spread?: number; gravity?: number; grow?: number; y?: number;
}

const PUFF = { gravity: -1.5, grow: 1.6 };

/** Chunky particles, shock rings, splats and screen shake. Purely cosmetic, so Math.random is fine. */
export class Fx {
  private readonly particles: Particle[] = [];
  private readonly rings: Ring[] = [];
  private readonly splats: Splat[] = [];
  private readonly mesh: THREE.InstancedMesh;
  private readonly colors = new Map<string, THREE.Color>();
  private readonly m = new THREE.Matrix4();
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** 0..1. The camera shakes with its square. */
  trauma = 0;

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ emissive: '#ffffff', emissiveIntensity: 0.12 }), MAX_PARTICLES);
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  reset(): void {
    this.particles.length = this.rings.length = this.splats.length = 0;
    this.trauma = 0;
  }

  shake(amount: number): void { if (!this.calm) this.trauma = Math.min(1, this.trauma + amount); }

  burst(x: number, z: number, b: Burst): void {
    let color = this.colors.get(b.color);
    if (!color) this.colors.set(b.color, color = new THREE.Color(b.color));
    for (let n = 0; n < b.count && this.particles.length < MAX_PARTICLES; n++) {
      const a = Math.random() * Math.PI * 2;
      const v = b.speed * (0.35 + Math.random() * 0.65);
      const off = (b.spread ?? 0) * Math.sqrt(Math.random());
      this.particles.push({
        x: x + Math.cos(a) * off, y: b.y ?? 0.35, z: z + Math.sin(a) * off,
        vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: (b.up ?? b.speed) * (0.4 + Math.random() * 0.8),
        size: b.size * (0.6 + Math.random() * 0.7), grow: b.grow ?? 0, gravity: b.gravity ?? 16,
        life: 0, span: b.span * (0.7 + Math.random() * 0.5), color,
      });
    }
  }

  dust(x: number, z: number, count: number, spread: number, color = '#fff0cc'): void {
    this.burst(x, z, { color, count, speed: 2.6, up: 1.4, size: 0.3, span: 0.7, spread, ...PUFF });
  }

  smoke(x: number, y: number, z: number, count: number, spread: number): void {
    this.burst(x, z, { color: '#5a5468', count, speed: 0.8, up: 2.4, size: 0.4, span: 1.3, spread, y, ...PUFF });
  }

  ring(x: number, z: number, from: number, to: number, span: number, color: string): void {
    this.rings.push({ x, z, from, to, life: 0, span, color });
  }

  splat(x: number, z: number, radius: number, color: string): void {
    if (this.splats.length >= MAX_SPLATS) this.splats.shift();
    this.splats.push({ x, z, radius, life: 0, color });
  }

  explode(x: number, z: number, radius: number, hot = '#ffb01f'): void {
    const k = radius * radius;
    this.ring(x, z, radius * 0.3, radius * 1.35, 0.35, '#fff6d6');
    this.burst(x, z, { color: '#fff3b0', count: 3 + k, speed: radius * 2.4, size: 0.34, span: 0.3 });
    this.burst(x, z, { color: hot, count: 4 + k * 1.6, speed: radius * 3, size: 0.28, span: 0.5 });
    this.burst(x, z, { color: '#ff5a1f', count: 3 + k, speed: radius * 2.2, size: 0.24, span: 0.6 });
    this.smoke(x, 0.6, z, 2 + k * 0.6, radius * 0.6);
  }

  update(dt: number, decals: Decals): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    fade(this.splats, dt, SPLAT_LIFE, (s) => decals.add(Mark.splat, s.x, s.z, s.radius * Math.min(1, 0.5 + s.life * 6), 0, s.color, 0.6 * Math.min(1, (SPLAT_LIFE - s.life) / 2)));
    fade(this.rings, dt, null, (r) => {
      const t = r.life / r.span;
      decals.add(Mark.ring, r.x, r.z, r.from + (r.to - r.from) * (1 - (1 - t) ** 3), 0, r.color, 1 - t);
    });
    let n = 0;
    fade(this.particles, dt, null, (p) => {
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.08) { p.y = 0.08; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; }
      const t = p.life / p.span;
      const size = p.size * (1 + p.grow * t) * Math.min(1, (1 - t) * 2.2);
      this.m.makeScale(size, size, size).setPosition(p.x, p.y, p.z);
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n++, p.color);
    });
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

/** Ages each item, draws the living and drops the rest by swapping in the last. */
function fade<T extends { life: number; span?: number }>(items: T[], dt: number, span: number | null, draw: (item: T) => void): void {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    item.life += dt;
    if (item.life >= (span ?? item.span!)) {
      items[i] = items[items.length - 1];
      items.pop();
    } else draw(item);
  }
}
