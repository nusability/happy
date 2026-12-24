import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { lanePoint } from '../sim/lane.ts';
import { Mark, type Decals } from './decals.ts';
import type { Fx } from './fx.ts';
import { riftRimGeometry } from './models.ts';
import { PALETTE as C } from './palette.ts';

const { at, radius } = CONFIG.lane.rift;
const IDLE_SIZE = 0.72;
const CLOSE_TIME = 1.1;
const EMBERS_PER_SECOND = 14;

/** The summoning rift: it idles small, and tears wide open in the colour of whatever comes through. */
export class Rift {
  private readonly at = lanePoint(at);
  private color: string = C.aura;
  /** 1 as a batch comes through, back to 0 as the rift settles. */
  private open = 0;
  private turn = 0;

  constructor(scene: THREE.Scene, solid: THREE.Material) {
    const rim = new THREE.Mesh(riftRimGeometry(radius), solid);
    rim.position.set(this.at.x, 0, this.at.z);
    rim.castShadow = true;
    scene.add(rim);
  }

  reset(): void { this.open = 0; }

  summon(color: string, boss: boolean, fx: Fx): void {
    const { x, z } = this.at;
    this.open = 1;
    this.color = color;
    fx.ring(x, z, radius * 0.6, boss ? 10 : 6.5, 0.5, color);
    fx.ring(x, z, radius * 0.4, boss ? 7 : 4.5, 0.65, '#ffffff');
    fx.burst(x, z, { color, count: boss ? 50 : 26, speed: 5, up: 11, size: 0.24, span: 0.8, spread: radius * 0.8 });
    fx.dust(x, z, boss ? 60 : 34, radius + 0.6, '#f7dfae');
    fx.shake(boss ? 0.75 : 0.22);
  }

  update(dt: number, decals: Decals, fx: Fx): void {
    const { x, z } = this.at;
    this.open = Math.max(0, this.open - dt / CLOSE_TIME);
    this.turn += dt * (2.2 + this.open * 14);
    const size = radius * (IDLE_SIZE + (1.12 - IDLE_SIZE) * Math.min(1, this.open * 2));
    decals.add(Mark.splat, x, z, radius * 2, 0, C.bossDark, 0.55);
    decals.add(Mark.disc, x, z, size * 1.7, 0, this.color, 0.45 + this.open * 0.45);
    decals.add(Mark.vortex, x, z, size, this.turn, C.aura, 1);
    if (this.open > 0) decals.add(Mark.vortex, x, z, size, this.turn, this.color, Math.min(1, this.open * 2));
    if (Math.random() < dt * EMBERS_PER_SECOND) fx.burst(x, z, { color: C.aura, count: 1, speed: 0.4, up: 3, size: 0.13, span: 0.9, spread: size, gravity: -2 });
  }
}
