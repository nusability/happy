import { CONFIG, type UnitKind, type UnitStats, type Weapon } from '../config.ts';
import type { SimEvent } from './events.ts';
import { LANE_LENGTH, laneAt, type LanePoint } from './lane.ts';
import type { Rng } from './rng.ts';

export const KINDS: UnitKind[] = ['goblin', 'brute', 'imp', 'jelly', 'bat', 'thief', 'jellyling', 'boss'];
export const BOSS = KINDS.indexOf('boss');
const STATS: UnitStats[] = KINDS.map((k) => CONFIG.units[k]);

/** No target: takes the road, and whatever is beside it. */
export const NONE = -1;
/** Sent at the gate or the castle: stops for nothing on the way. */
export const WALL = -2;

const CELL = 0.8;
const LAT_SPAN = 11;
const COLS = Math.ceil((LAT_SPAN * 2) / CELL);
const ROWS = Math.ceil((LANE_LENGTH + 4) / CELL);
/** Units pushed apart move at most this far per step, so a packed spawn relaxes, not explodes. */
const MAX_PUSH = 0.09;
const LUNGE_DISTANCE = 2.4;
const ROBBER_SIGHT = 1;
/** Units leaving a tower stroll back to the road at no more than this. */
const RETURN_SPEED = 6;
const KNOCKBACK_DAMPING = 7;
const FLASH = 0.1;
/** A flash needs a gap before the next, or a boss under constant fire would just stay white. */
const FLASH_REST = 0.18;

/** A place off the road that units gather around: a tower, a grove or a wagon. */
export interface Target {
  s: number;
  lat: number;
  standing: boolean;
  attackers: number;
  /** Units spread out between these distances from its centre. */
  readonly ring: readonly [number, number];
  /** Who stops here unasked. */
  readonly lures: 'besiegers' | 'robbers' | 'nobody';
}

/**
 * All living units, as parallel arrays with stable slots: a slot stays the same unit until it
 * dies, and `gen` tells a reused slot from the one an arrow was aimed at.
 */
export class Horde {
  readonly alive = new Uint8Array(CONFIG.maxUnits);
  readonly gen = new Uint32Array(CONFIG.maxUnits);
  readonly kind = new Uint8Array(CONFIG.maxUnits);
  readonly s = new Float32Array(CONFIG.maxUnits);
  readonly lat = new Float32Array(CONFIG.maxUnits);
  readonly hp = new Float32Array(CONFIG.maxUnits);
  readonly maxHp = new Float32Array(CONFIG.maxUnits);
  /** Knockback velocity, in lane space. */
  readonly ks = new Float32Array(CONFIG.maxUnits);
  readonly kl = new Float32Array(CONFIG.maxUnits);
  readonly slow = new Float32Array(CONFIG.maxUnits);
  /** Above 0 while flashing from a hit; then counts down the rest before the next flash. */
  readonly flash = new Float32Array(CONFIG.maxUnits);
  readonly age = new Float32Array(CONFIG.maxUnits);
  readonly phase = new Float32Array(CONFIG.maxUnits);
  /** The target it was sent at: an index, WALL, or NONE. */
  readonly goal = new Int16Array(CONFIG.maxUnits);
  /** The target it is gathered around right now, or NONE. */
  readonly latch = new Int16Array(CONFIG.maxUnits);
  readonly tier = new Uint8Array(CONFIG.maxUnits);
  /** Came through the rift, as opposed to being born of a split. */
  readonly summoned = new Uint8Array(CONFIG.maxUnits);
  readonly slamIn = new Float32Array(CONFIG.maxUnits);
  readonly buffed = new Uint8Array(CONFIG.maxUnits);
  readonly attacking = new Uint8Array(CONFIG.maxUnits);
  /** Damage already in the air towards this unit, so archers don't all shoot the same goblin. */
  readonly incoming = new Float32Array(CONFIG.maxUnits);
  /** World position and heading, derived from s and lat each step. */
  readonly x = new Float32Array(CONFIG.maxUnits);
  readonly z = new Float32Array(CONFIG.maxUnits);
  readonly tx = new Float32Array(CONFIG.maxUnits);
  readonly tz = new Float32Array(CONFIG.maxUnits);

  count = 0;
  /** Slots at or above this have never been used. */
  top = 0;
  private free: number[] = [];
  private readonly cellHead = new Int32Array(ROWS * COLS);
  private readonly cellNext = new Int32Array(CONFIG.maxUnits);
  private readonly cellCount = new Uint16Array(ROWS * COLS);
  private readonly p: LanePoint = { x: 0, z: 0, tx: 0, tz: 0 };
  private readonly rng: Rng;
  private readonly events: SimEvent[];

  constructor(rng: Rng, events: SimEvent[]) {
    this.rng = rng;
    this.events = events;
  }

  /** Returns the slot, or NONE at the unit ceiling. */
  spawn(kind: UnitKind, s: number, lat: number, goal = NONE, tier = 1): number {
    let i = this.free.pop();
    if (i === undefined) {
      if (this.top >= CONFIG.maxUnits) return NONE;
      i = this.top++;
    }
    const k = KINDS.indexOf(kind);
    const hp = STATS[k].hp * (k === BOSS ? CONFIG.boss.hpByTier[tier - 1] : 1);
    this.alive[i] = 1;
    this.gen[i]++;
    this.kind[i] = k;
    this.s[i] = s;
    this.lat[i] = lat;
    this.hp[i] = this.maxHp[i] = hp;
    this.ks[i] = this.kl[i] = this.slow[i] = this.age[i] = this.incoming[i] = 0;
    this.flash[i] = -FLASH_REST;
    this.phase[i] = this.rng();
    this.goal[i] = goal;
    this.latch[i] = NONE;
    this.tier[i] = tier;
    this.slamIn[i] = CONFIG.boss.slam.interval;
    this.summoned[i] = 1;
    this.buffed[i] = this.attacking[i] = 0;
    this.place(i);
    this.count++;
    return i;
  }

  stats(i: number): UnitStats { return STATS[this.kind[i]]; }

  scaleOf(i: number): number {
    const base = this.stats(i).scale;
    return this.kind[i] === BOSS ? base * CONFIG.boss.scaleByTier[this.tier[i] - 1] : base;
  }

  speedOf(i: number): number {
    let v = this.stats(i).speed;
    if (this.kind[i] === BOSS) v *= CONFIG.boss.speedByTier[this.tier[i] - 1];
    if (this.buffed[i]) v *= CONFIG.boss.aura.speed;
    if (this.slow[i] > 0) v *= CONFIG.towers.frost.slow;
    // No two units keep step, which is what makes a batch string out into a flood.
    return v * (0.88 + this.phase[i] * 0.24);
  }

  /** (kx, kz) is the world direction and strength of the blow. */
  hurt(i: number, weapon: Weapon, amount: number, kx: number, kz: number): void {
    if (!this.alive[i]) return;
    this.hp[i] -= amount * this.vulnerability(i, weapon);
    if (this.flash[i] <= -FLASH_REST) this.flash[i] = FLASH;
    const give = this.stats(i).knockback;
    this.ks[i] += (kx * this.tx[i] + kz * this.tz[i]) * give;
    this.kl[i] += (-kx * this.tz[i] + kz * this.tx[i]) * give;
    if (this.hp[i] <= 0) this.kill(i, kx, kz);
  }

  /** What a hit by this weapon is multiplied by. */
  vulnerability(i: number, weapon: Weapon): number {
    return (CONFIG.taken[KINDS[this.kind[i]]][weapon] ?? 1) * (this.buffed[i] ? CONFIG.boss.aura.damageTaken : 1);
  }

  kill(i: number, kx = 0, kz = 0): void {
    const kind = KINDS[this.kind[i]];
    const { split } = this.stats(i);
    this.alive[i] = 0;
    this.count--;
    this.free.push(i);
    this.events.push({ type: 'death', kind, x: this.x[i], z: this.z[i], vx: kx, vz: kz, scale: this.scaleOf(i) });
    if (!split) return;
    const { s, lat, goal } = { s: this.s[i], lat: this.lat[i], goal: this.goal[i] };
    for (let n = 0; n < split.count; n++) {
      const child = this.spawn(split.into, s, lat + (n - (split.count - 1) / 2) * 0.4, goal);
      if (child === NONE) return;
      this.summoned[child] = 0;
      this.ks[child] = -1 + this.rng() * 4;
      this.kl[child] = (n - (split.count - 1) / 2) * 7;
    }
  }

  /** Units around a unit, itself included: what a mortar looks for. */
  crowdAt(i: number): number {
    const c = this.cellOf(i);
    let n = 0;
    for (let r = -2; r <= 2; r++) {
      for (let q = -2; q <= 2; q++) {
        const k = c + r * COLS + q;
        if (k >= 0 && k < this.cellCount.length) n += this.cellCount[k];
      }
    }
    return n;
  }

  /** Moves everyone one step. `wall` is the s nobody may pass. */
  move(dt: number, wall: number, targets: Target[]): void {
    this.markBuffed();
    this.latchOn(targets);
    for (let i = 0; i < this.top; i++) {
      if (!this.alive[i]) continue;
      const v = this.speedOf(i);
      this.age[i] += dt;
      this.slow[i] = Math.max(0, this.slow[i] - dt);
      this.flash[i] = Math.max(-FLASH_REST, this.flash[i] - dt);
      if (this.latch[i] !== NONE) this.gather(i, v * dt, targets[this.latch[i]]);
      else {
        this.s[i] += v * dt;
        this.lat[i] += Math.sin(this.age[i] * 1.7 + this.phase[i] * 40) * 0.35 * dt;
      }
      this.s[i] += this.ks[i] * dt;
      this.lat[i] += this.kl[i] * dt;
      const damp = Math.max(0, 1 - KNOCKBACK_DAMPING * dt);
      this.ks[i] *= damp;
      this.kl[i] *= damp;
    }
    this.fillGrid();
    this.separate();
    for (let i = 0; i < this.top; i++) {
      if (this.alive[i]) this.confine(i, this.stats(i).flies ? LANE_LENGTH : wall, dt);
    }
  }

  private gather(i: number, step: number, target: Target): void {
    const angle = this.phase[i] * Math.PI * 2;
    const [inner, outer] = target.ring;
    const r = inner + (outer - inner) * ((this.phase[i] * 97) % 1);
    const ds = target.s + Math.cos(angle) * r - this.s[i];
    const dl = target.lat + Math.sin(angle) * r - this.lat[i];
    const d = Math.hypot(ds, dl);
    if (d < 0.05) return;
    const k = Math.min(1, step / d);
    this.s[i] += ds * k;
    this.lat[i] += dl * k;
  }

  private latchOn(targets: Target[]): void {
    for (const t of targets) t.attackers = 0;
    for (let i = 0; i < this.top; i++) {
      if (!this.alive[i]) continue;
      if (this.goal[i] >= 0 && !targets[this.goal[i]].standing) this.goal[i] = NONE;
      const at = this.latch[i];
      if (at === NONE) continue;
      if (targets[at].standing) targets[at].attackers++;
      else this.latch[i] = NONE;
    }
    for (let i = 0; i < this.top; i++) {
      if (!this.alive[i] || this.latch[i] !== NONE || this.goal[i] === WALL) continue;
      const goal = this.goal[i];
      if (goal >= 0) {
        // Anyone who has overshot, or whose wagon has rolled past, turns back for it.
        if (this.s[i] > targets[goal].s - LUNGE_DISTANCE) this.latch[i] = goal;
        continue;
      }
      const n = targets.findIndex((t) => this.isLured(i, t));
      if (n < 0) continue;
      this.latch[i] = n;
      targets[n].attackers++;
    }
  }

  private isLured(i: number, t: Target): boolean {
    if (!t.standing || t.lures === 'nobody') return false;
    const distance = Math.abs(this.s[i] - t.s);
    if (t.lures === 'robbers') return !!this.stats(i).robs && distance < ROBBER_SIGHT;
    return this.stats(i).attacksTowers && distance < LUNGE_DISTANCE
      && this.lat[i] * t.lat >= 0 && t.attackers < CONFIG.maxPassersPerTower;
  }

  private markBuffed(): void {
    this.buffed.fill(0, 0, this.top);
    const r = CONFIG.boss.aura.radius;
    for (let b = 0; b < this.top; b++) {
      if (!this.alive[b] || this.kind[b] !== BOSS) continue;
      for (let i = 0; i < this.top; i++) {
        if (this.kind[i] !== BOSS && (this.x[i] - this.x[b]) ** 2 + (this.z[i] - this.z[b]) ** 2 < r * r) this.buffed[i] = 1;
      }
    }
  }

  private cellOf(i: number): number {
    const row = Math.max(0, Math.min(ROWS - 1, Math.floor(this.s[i] / CELL)));
    const col = Math.max(0, Math.min(COLS - 1, Math.floor((this.lat[i] + LAT_SPAN) / CELL)));
    return row * COLS + col;
  }

  private fillGrid(): void {
    this.cellHead.fill(-1);
    this.cellCount.fill(0);
    for (let i = 0; i < this.top; i++) {
      if (!this.alive[i] || this.kind[i] === BOSS) continue;
      const c = this.cellOf(i);
      this.cellNext[i] = this.cellHead[c];
      this.cellHead[c] = i;
      this.cellCount[c]++;
    }
  }

  private separate(): void {
    for (let c = 0; c < this.cellHead.length; c++) {
      for (let i = this.cellHead[c]; i !== -1; i = this.cellNext[i]) {
        for (let j = this.cellNext[i]; j !== -1; j = this.cellNext[j]) this.push(i, j);
        // Half of the neighbours: the other half finds this cell from its own side.
        const col = c % COLS;
        if (col + 1 < COLS) this.pushCell(i, c + 1);
        if (col > 0) this.pushCell(i, c + COLS - 1);
        this.pushCell(i, c + COLS);
        if (col + 1 < COLS) this.pushCell(i, c + COLS + 1);
      }
    }
    for (let b = 0; b < this.top; b++) {
      if (!this.alive[b] || this.kind[b] !== BOSS) continue;
      for (let i = 0; i < this.top; i++) if (i !== b && this.alive[i]) this.push(b, i);
    }
  }

  private pushCell(i: number, c: number): void {
    if (c >= this.cellHead.length) return;
    for (let j = this.cellHead[c]; j !== -1; j = this.cellNext[j]) this.push(i, j);
  }

  private push(i: number, j: number): void {
    const ds = this.s[j] - this.s[i];
    const dl = this.lat[j] - this.lat[i];
    const reach = STATS[this.kind[i]].radius + STATS[this.kind[j]].radius;
    const d2 = ds * ds + dl * dl;
    if (d2 >= reach * reach) return;
    const d = Math.sqrt(d2) + 1e-4;
    const amount = Math.min(MAX_PUSH, (reach - d) * 0.45);
    // The heavier one gives way less.
    const mi = STATS[this.kind[i]].radius ** 2;
    const mj = STATS[this.kind[j]].radius ** 2;
    const wi = mj / (mi + mj);
    // Two units on the very same spot part sideways.
    const us = d2 < 1e-6 ? 0 : ds / d;
    const ul = d2 < 1e-6 ? 1 : dl / d;
    this.s[i] -= us * amount * wi;
    this.lat[i] -= ul * amount * wi;
    this.s[j] += us * amount * (1 - wi);
    this.lat[j] += ul * amount * (1 - wi);
  }

  private confine(i: number, wall: number, dt: number): void {
    const { radius } = this.stats(i);
    this.s[i] = Math.max(0, Math.min(wall - radius, this.s[i]));
    if (this.latch[i] === NONE) {
      const edge = CONFIG.lane.halfWidth - radius;
      const inside = Math.max(-edge, Math.min(edge, this.lat[i]));
      const back = RETURN_SPEED * dt;
      this.lat[i] += Math.max(-back, Math.min(back, inside - this.lat[i]));
    }
    this.place(i);
  }

  private place(i: number): void {
    const p = laneAt(this.s[i], this.lat[i], this.p);
    this.x[i] = p.x;
    this.z[i] = p.z;
    this.tx[i] = p.tx;
    this.tz[i] = p.tz;
  }
}
