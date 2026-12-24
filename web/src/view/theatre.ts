import * as THREE from 'three';
import { CONFIG, type UnitKind } from '../config.ts';
import type { SimEvent } from '../sim/events.ts';
import { BOSS, KINDS } from '../sim/horde.ts';
import type { Match } from '../sim/match.ts';
import { Decals, Mark } from './decals.ts';
import { Fx } from './fx.ts';
import { Kingdom } from './kingdom.ts';
import { Overlay } from './overlay.ts';
import { PALETTE as C } from './palette.ts';
import { Rift } from './rift.ts';
import { buildScenery } from './scenery.ts';
import { Stage, type Insets } from './stage.ts';
import { UnitView } from './units.ts';

const SPLAT_COLORS: Record<UnitKind, string> = {
  goblin: C.goblin, brute: C.brute, imp: C.imp, jelly: C.jelly, jellyling: C.jelly, boss: C.boss,
};
/** Arrows land by the hundred; one in this many shows its number. */
const ARROW_NUMBERS = 5;

/** Everything visible: draws the match's state and turns its events into fireworks. */
export class Theatre {
  private readonly stage: Stage;
  private readonly decals: Decals;
  private readonly fx: Fx;
  private readonly units: UnitView;
  private readonly kingdom: Kingdom;
  private readonly rift: Rift;
  private readonly overlay: Overlay;
  private arrows = 0;
  private time = 0;

  constructor(canvas: HTMLCanvasElement, overlay: HTMLCanvasElement) {
    this.stage = new Stage(canvas);
    const { scene } = this.stage;
    const solid = new THREE.MeshLambertMaterial({ vertexColors: true });
    buildScenery(scene, solid);
    this.kingdom = new Kingdom(scene, solid);
    this.rift = new Rift(scene, solid);
    this.decals = new Decals(scene);
    this.units = new UnitView(scene);
    this.fx = new Fx(scene);
    this.overlay = new Overlay(overlay, this.stage, this.kingdom);
  }

  resize(width: number, height: number, insets: Insets): void {
    this.stage.resize(width, height, insets);
    this.overlay.resize();
  }

  reset(): void {
    this.fx.reset();
    this.units.reset();
    this.kingdom.reset();
    this.rift.reset();
    this.overlay.reset();
  }

  draw(match: Match, dt: number): void {
    this.time += dt;
    this.decals.begin();
    for (const event of match.events) this.react(event);
    const won = match.phase === 'won';
    this.rift.update(dt, this.decals, this.fx);
    this.auras(match);
    this.units.draw(match.horde, dt, this.time, won, this.decals);
    this.kingdom.update(match.defense, dt, won, this.decals, this.fx);
    this.fx.update(dt, this.decals);
    this.decals.end();
    if (this.kingdom.shadowsDirty) {
      this.stage.renderer.shadowMap.needsUpdate = true;
      this.kingdom.shadowsDirty = false;
    }
    this.stage.render(this.fx.trauma, this.time);
    this.overlay.draw(match, dt);
  }

  private auras({ horde: h }: Match): void {
    for (let i = 0; i < h.top; i++) {
      if (!h.alive[i] || h.kind[i] !== BOSS) continue;
      const pulse = 0.5 + 0.2 * Math.sin(this.time * 6);
      this.decals.add(Mark.ring, h.x[i], h.z[i], CONFIG.boss.aura.radius, 0, C.aura, pulse);
      this.decals.add(Mark.disc, h.x[i], h.z[i], CONFIG.boss.aura.radius, 0, C.aura, 0.2);
    }
  }

  private react(e: SimEvent): void {
    const { fx, overlay } = this;
    switch (e.type) {
      case 'spawn': this.rift.summon(SPLAT_COLORS[e.kind], e.kind === 'boss', fx); break;
      case 'hit':
        if (this.arrows++ % ARROW_NUMBERS === 0) overlay.number(e.amount, e.x, 1, e.z, 14, '#ffffff');
        break;
      case 'death': {
        if (e.kind === 'boss') {
          fx.explode(e.x, e.z, 5, C.aura);
          fx.splat(e.x, e.z, 4, C.boss);
          fx.shake(0.8);
        }
        this.units.fling(KINDS.indexOf(e.kind), e.x, e.z, e.vx, e.vz, e.scale);
        const color = SPLAT_COLORS[e.kind];
        fx.splat(e.x, e.z, 0.5 * e.scale + 0.2, color);
        fx.burst(e.x, e.z, { color, count: 3, speed: 3.2, up: 4.5, size: 0.13 * Math.min(2, e.scale) + 0.03, span: 0.5 });
        break;
      }
      case 'explosion':
        fx.explode(e.x, e.z, e.source === 'imp' ? e.radius : e.radius * 1.05);
        if (e.source === 'mortar') {
          fx.splat(e.x, e.z, e.radius * 0.8, '#6b4a3a');
          fx.shake(0.3);
          overlay.number(e.amount, e.x, 1.2, e.z, Math.min(34, 19 + e.amount / 90), '#ff7a1a');
        } else {
          fx.shake(0.06);
          overlay.number(e.amount, e.x, 1.5, e.z, 15, '#ffd21f');
        }
        break;
      case 'slam':
        fx.ring(e.x, e.z, 0.5, e.radius * 1.3, 0.4, '#ffe9c4');
        fx.dust(e.x, e.z, 18, e.radius * 0.7);
        fx.shake(0.4);
        break;
      case 'shot': this.kingdom.recoil(e.pad); break;
      case 'frost':
        this.kingdom.recoil(e.pad);
        fx.ring(e.x, e.z, 0.8, e.radius, 0.55, C.ice);
        fx.ring(e.x, e.z, 0.4, e.radius * 0.7, 0.7, '#ffffff');
        fx.burst(e.x, e.z, { color: C.ice, count: 16, speed: 7, up: 1.5, size: 0.16, span: 0.55, gravity: 2 });
        break;
      case 'buildDone': this.kingdom.buildDone(e.pad, fx); break;
      case 'towerDown':
        this.kingdom.towerDown(e.x, e.z);
        this.rubble(e.x, e.z, 2.6);
        fx.shake(0.45);
        break;
      case 'gateDown':
        this.rubble(this.kingdom.gateAt.x, this.kingdom.gateAt.z, 3.6);
        fx.shake(1);
        break;
      case 'over': if (e.won) fx.shake(1); break;
      // Announced by the HUD.
      case 'buildStart': case 'frenzy': case 'rally': break;
    }
  }

  private rubble(x: number, z: number, radius: number): void {
    this.fx.explode(x, z, radius);
    this.fx.burst(x, z, { color: C.wall, count: 16, speed: 7, up: 9, size: 0.3, span: 0.9, y: 1.5 });
    this.fx.burst(x, z, { color: C.roof, count: 9, speed: 7, up: 10, size: 0.28, span: 0.9, y: 2 });
  }
}
