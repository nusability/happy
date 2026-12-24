import { CONFIG, type TowerKind } from '../config.ts';
import type { SimEvent } from './events.ts';
import { BOSS, NONE, type Horde, type Obstacle } from './horde.ts';
import { LANE_LENGTH, lanePoint } from './lane.ts';
import type { Rng } from './rng.ts';

export interface Tower {
  kind: TowerKind;
  /** 0 while the first level is under construction. */
  level: number;
  hp: number;
  maxHp: number;
  cooldown: number;
  /** Set while masons are at it. A tower under construction doesn't fire. */
  build: { elapsed: number; toLevel: number } | null;
}

export interface Pad extends Obstacle { x: number; z: number; tower: Tower | null }

export interface Arrow {
  fromX: number; fromY: number; fromZ: number;
  toX: number; toZ: number;
  target: number; gen: number; damage: number;
  elapsed: number; flight: number;
}

export interface Shell {
  fromX: number; fromZ: number; toX: number; toZ: number;
  damage: number; elapsed: number; flight: number; radius: number;
}

const TOWER_KINDS = Object.keys(CONFIG.builder.weights) as TowerKind[];
const MAX_LEVEL = CONFIG.towerLevels.hp.length;
const ARROW_KNOCKBACK = 2.2;
const BATTLEMENTS = { height: 4.2, halfWidth: 3 };
const TOWER_TOP = 3;

/** The happy kingdom: gate, castle, towers, everything they fire, and who builds them. */
export class Defense {
  readonly pads: Pad[];
  readonly arrows: Arrow[] = [];
  readonly shells: Shell[] = [];
  gateHp = CONFIG.gate.hp;
  castleHp = CONFIG.castle.hp;
  nextBuildIn = CONFIG.builder.interval;
  private guardCooldown = 0;
  private readonly horde: Horde;
  private readonly rng: Rng;
  private readonly events: SimEvent[];
  private readonly castle = lanePoint(LANE_LENGTH);

  constructor(horde: Horde, rng: Rng, events: SimEvent[]) {
    this.horde = horde;
    this.rng = rng;
    this.events = events;
    this.pads = CONFIG.pads.map(({ at, side, start }) => {
      const { x, z } = lanePoint(at, side);
      return { s: at, lat: side, x, z, attackers: 0, standing: !!start, tower: start ? this.raise(start, 1) : null };
    });
  }

  /** The point on the lane the horde can't pass yet. */
  get wall(): number { return this.gateHp > 0 ? CONFIG.lane.gateAt : LANE_LENGTH; }

  step(dt: number, elapsed: number, rallying: boolean): void {
    this.build(dt * (rallying ? CONFIG.pressure.rallyBuildSpeed : 1), elapsed);
    if (rallying) this.castleHp = Math.min(CONFIG.castle.hp, this.castleHp + CONFIG.pressure.rallyRepairPerSecond * dt);
    this.pads.forEach((pad, i) => this.fire(pad, i, dt));
    this.guard(dt);
    this.flyArrows(dt);
    this.flyShells(dt);
  }

  hitPad(pad: Pad, amount: number): void {
    const { tower } = pad;
    if (!tower) return;
    tower.hp -= amount;
    if (tower.hp > 0) return;
    pad.tower = null;
    pad.standing = false;
    this.events.push({ type: 'towerDown', x: pad.x, z: pad.z });
  }

  /** Damages whatever bars the lane at its current end: the gate, then the castle. */
  hitWall(amount: number): void {
    if (this.gateHp > 0) {
      this.gateHp = Math.max(0, this.gateHp - amount);
      if (this.gateHp === 0) this.events.push({ type: 'gateDown' });
    } else this.castleHp = Math.max(0, this.castleHp - amount);
  }

  private raise(kind: TowerKind, level: number): Tower {
    const hp = CONFIG.towers[kind].hp * CONFIG.towerLevels.hp[Math.max(1, level) - 1];
    return { kind, level, hp, maxHp: hp, cooldown: this.rng() * CONFIG.towers[kind].interval, build: null };
  }

  // The commander ------------------------------------------------------------------------

  private build(dt: number, elapsed: number): void {
    for (let i = 0; i < this.pads.length; i++) {
      const { tower } = this.pads[i];
      if (!tower?.build) continue;
      tower.build.elapsed += dt;
      if (tower.build.elapsed < CONFIG.builder.buildTime) continue;
      const level = tower.build.toLevel;
      this.pads[i].tower = this.raise(tower.kind, level);
      this.events.push({ type: 'buildDone', pad: i, kind: tower.kind, level });
    }
    this.nextBuildIn -= dt;
    if (this.nextBuildIn > 0) return;
    this.nextBuildIn += CONFIG.builder.interval;
    const jobs = CONFIG.builder.jobs.filter((j) => elapsed >= j.from).at(-1)!.count;
    for (let n = 0; n < jobs; n++) this.startJob();
  }

  private startJob(): void {
    const indices = this.pads.map((_, i) => i);
    const free = indices.filter((i) => !this.pads[i].tower);
    const upgradable = indices.filter((i) => {
      const t = this.pads[i].tower;
      return t && !t.build && t.level < MAX_LEVEL;
    });
    if (!free.length && !upgradable.length) return;
    const expand = free.length > 0 && (!upgradable.length || this.rng() < CONFIG.builder.newTowerChance);
    const options = expand ? free : upgradable;
    const index = options[Math.floor(this.rng() * options.length)];
    const pad = this.pads[index];
    if (expand) {
      pad.tower = this.raise(this.wanted(), 0);
      pad.standing = true;
    }
    const tower = pad.tower!;
    tower.build = { elapsed: 0, toLevel: tower.level + 1 };
    this.events.push({ type: 'buildStart', pad: index });
  }

  /** The kind furthest below its share, so every defence ends up mixed. */
  private wanted(): TowerKind {
    const share = (kind: TowerKind) =>
      this.pads.filter((p) => p.tower?.kind === kind).length / CONFIG.builder.weights[kind];
    return TOWER_KINDS.reduce((best, kind) => (share(kind) < share(best) ? kind : best));
  }

  // Shooting -----------------------------------------------------------------------------

  private fire(pad: Pad, index: number, dt: number): void {
    const { tower } = pad;
    if (!tower || tower.build) return;
    tower.cooldown -= dt;
    if (tower.cooldown > 0) return;
    const damage = CONFIG.towers[tower.kind].damage * CONFIG.towerLevels.damage[tower.level - 1];
    const fired =
      tower.kind === 'archer' ? this.shoot(pad.x, TOWER_TOP, pad.z, CONFIG.towers.archer.range, damage)
      : tower.kind === 'mortar' ? this.lob(pad, damage)
      : this.pulse(pad, index, damage);
    if (!fired) return;
    tower.cooldown = CONFIG.towers[tower.kind].interval * CONFIG.towerLevels.interval[tower.level - 1];
    if (tower.kind !== 'frost') this.events.push({ type: 'shot', pad: index });
  }

  private guard(dt: number): void {
    this.guardCooldown -= dt;
    if (this.guardCooldown > 0 || this.castleHp <= 0) return;
    const { damage, interval, range } = CONFIG.castle.guard;
    const x = this.castle.x + (this.rng() * 2 - 1) * BATTLEMENTS.halfWidth;
    if (this.shoot(x, BATTLEMENTS.height, this.castle.z, range, damage)) this.guardCooldown = interval;
  }

  /** One arrow at the boss if there is one in range (it tanks), else at the front-runner. */
  private shoot(x: number, y: number, z: number, range: number, damage: number): boolean {
    const h = this.horde;
    let target = NONE;
    let best = -1;
    for (let i = 0; i < h.top; i++) {
      if (!h.alive[i] || h.incoming[i] >= h.hp[i]) continue;
      if ((h.x[i] - x) ** 2 + (h.z[i] - z) ** 2 > range * range) continue;
      const rank = h.s[i] + (h.kind[i] === BOSS ? LANE_LENGTH : 0);
      if (rank > best) { best = rank; target = i; }
    }
    if (target === NONE) return false;
    h.incoming[target] += damage;
    this.arrows.push({
      fromX: x, fromY: y, fromZ: z, toX: h.x[target], toZ: h.z[target],
      target, gen: h.gen[target], damage, elapsed: 0, flight: CONFIG.towers.archer.flight,
    });
    return true;
  }

  /** A shell at the thickest crowd of a few sampled, where it will be when the shell lands. */
  private lob(pad: Pad, damage: number): boolean {
    const h = this.horde;
    const { range, flight, radius } = CONFIG.towers.mortar;
    const inRange: number[] = [];
    for (let i = 0; i < h.top; i++) {
      if (h.alive[i] && (h.x[i] - pad.x) ** 2 + (h.z[i] - pad.z) ** 2 < range * range) inRange.push(i);
    }
    if (!inRange.length) return false;
    let target = inRange[0];
    let crowd = 0;
    for (let n = 0; n < 8; n++) {
      const i = inRange[Math.floor(this.rng() * inRange.length)];
      const c = h.crowdAt(i);
      if (c > crowd) { crowd = c; target = i; }
    }
    const lead = h.latch[target] === NONE ? h.speedOf(target, false) * flight : 0;
    const to = lanePoint(Math.min(this.wall - 0.5, h.s[target] + lead), h.lat[target]);
    this.shells.push({ fromX: pad.x, fromZ: pad.z, toX: to.x, toZ: to.z, damage, elapsed: 0, flight, radius });
    return true;
  }

  private pulse(pad: Pad, index: number, damage: number): boolean {
    const h = this.horde;
    const { range, slowTime } = CONFIG.towers.frost;
    let caught = false;
    for (let i = 0; i < h.top; i++) {
      if (!h.alive[i] || (h.x[i] - pad.x) ** 2 + (h.z[i] - pad.z) ** 2 > range * range) continue;
      caught = true;
      h.slow[i] = slowTime;
      h.hurt(i, damage, 0, 0);
    }
    if (caught) this.events.push({ type: 'frost', x: pad.x, z: pad.z, radius: range, pad: index });
    return caught;
  }

  private flyArrows(dt: number): void {
    const h = this.horde;
    for (let n = this.arrows.length - 1; n >= 0; n--) {
      const a = this.arrows[n];
      const live = h.alive[a.target] === 1 && h.gen[a.target] === a.gen;
      if (live) { a.toX = h.x[a.target]; a.toZ = h.z[a.target]; }
      a.elapsed += dt;
      if (a.elapsed < a.flight) continue;
      this.arrows.splice(n, 1);
      if (!live) continue;
      h.incoming[a.target] = Math.max(0, h.incoming[a.target] - a.damage);
      const dx = a.toX - a.fromX;
      const dz = a.toZ - a.fromZ;
      const d = Math.hypot(dx, dz) + 1e-4;
      // A boss takes too many to count one by one; the view sums those up.
      if (h.kind[a.target] !== BOSS) this.events.push({ type: 'hit', x: a.toX, z: a.toZ, amount: a.damage });
      h.hurt(a.target, a.damage, (dx / d) * ARROW_KNOCKBACK, (dz / d) * ARROW_KNOCKBACK);
    }
  }

  private flyShells(dt: number): void {
    const h = this.horde;
    const { knockback } = CONFIG.towers.mortar;
    for (let n = this.shells.length - 1; n >= 0; n--) {
      const shell = this.shells[n];
      shell.elapsed += dt;
      if (shell.elapsed < shell.flight) continue;
      this.shells.splice(n, 1);
      let total = 0;
      // Fixed before the blast, so the halves of a splitter it kills aren't hit by it too.
      const caught: number[] = [];
      for (let i = 0; i < h.top; i++) {
        if (h.alive[i] && (h.x[i] - shell.toX) ** 2 + (h.z[i] - shell.toZ) ** 2 < shell.radius ** 2) caught.push(i);
      }
      for (const i of caught) {
        const dx = h.x[i] - shell.toX;
        const dz = h.z[i] - shell.toZ;
        const d = Math.hypot(dx, dz) + 0.1;
        total += Math.min(shell.damage, h.hp[i]);
        h.hurt(i, shell.damage, (dx / d) * knockback, (dz / d) * knockback);
      }
      this.events.push({ type: 'explosion', source: 'mortar', x: shell.toX, z: shell.toZ, radius: shell.radius, amount: Math.round(total) });
    }
  }
}
