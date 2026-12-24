import { CONFIG, type CardKind, type TargetKind, type UnitKind } from '../config.ts';
import type { Feat, Level } from '../levels.ts';
import { Commander } from './commander.ts';
import { Defense } from './defense.ts';
import type { SimEvent } from './events.ts';
import { BOSS, Horde, KINDS, NONE, WALL, type Target } from './horde.ts';
import { LANE_LENGTH, lanePoint } from './lane.ts';
import { createRng, type Rng } from './rng.ts';
import { Roster } from './roster.ts';

/** Units this deep in the crowd still reach the wall: spears, ladders, enthusiasm. */
const SIEGE_REACH = 1.9;
/** On top of a target's own size. */
const ARM_REACH = 0.5;
const IMP_BLAST_RADIUS = 1.1;
/** Loot that trickles is banked in handfuls of this. */
const HANDFUL = 10;

export type Phase = 'ready' | 'playing' | 'won' | 'lost';

/** Woods that hold gold until enough goblins have been through them. */
export interface Grove extends Target { x: number; z: number; gold: number }

/** Something on the field with a card beside it. */
export interface FieldTarget { key: string; goal: number; kind: TargetKind; card: CardKind; x: number; z: number }

/** One match. Same level, seed and inputs at the same steps, same match. It knows nothing of the view. */
export class Match {
  /** `ready` until the first deployment: the clock starts with the player. */
  phase: Phase = 'ready';
  elapsed = 0;
  deployed = 0;
  readonly level: Level;
  readonly events: SimEvent[] = [];
  readonly feats = new Set<Feat>();
  readonly roster: Roster;
  readonly horde: Horde;
  readonly defense: Defense;
  readonly commander: Commander;
  readonly groves: Grove[];
  /** Pads, then groves, then wagons: what a unit's goal and latch index into. */
  private readonly targets: Target[];
  private readonly rng: Rng;
  private trickle = 0;

  constructor(level: Level, seed: number) {
    this.level = level;
    this.rng = createRng(seed);
    this.roster = new Roster(level);
    this.horde = new Horde(this.rng, this.events);
    this.defense = new Defense(level, this.horde, this.rng, this.events);
    this.commander = new Commander(level, this.defense, this.rng, this.events);
    this.groves = CONFIG.groves.map(({ at, side }, i) => {
      const { x, z } = lanePoint(at, side);
      const standing = level.groves.includes(i);
      return { s: at, lat: side, x, z, attackers: 0, standing, ring: [0.2, 2.2], lures: 'nobody', gold: standing ? CONFIG.gold.grove : 0 };
    });
    this.targets = [...this.defense.pads, ...this.groves, ...this.commander.wagons];
  }

  get timeLeft(): number { return Math.max(0, this.level.duration - this.elapsed); }
  get over(): boolean { return this.phase === 'won' || this.phase === 'lost'; }

  /** What gets a card right now: the wagon, the nearest woods, the two foremost towers and the wall. */
  fieldTargets(): FieldTarget[] {
    const { defense: d, commander, groves } = this;
    const list: FieldTarget[] = [];
    const add = (key: string, goal: number, kind: TargetKind, at: { x: number; z: number }) => {
      const card = CONFIG.counters[kind];
      if (this.roster.has(card)) list.push({ key, goal, kind, card, x: at.x, z: at.z });
    };
    commander.wagons.forEach((w, i) => { if (w.standing) add(`wagon${i}`, d.pads.length + groves.length + i, 'wagon', w); });
    const grove = groves.findIndex((g) => g.standing);
    if (grove >= 0) add(`grove${grove}`, d.pads.length + grove, 'grove', groves[grove]);
    d.pads
      .map((pad, i) => ({ pad, i }))
      .filter(({ pad }) => pad.tower && (pad.s < d.wall || CONFIG.units[CONFIG.counters[pad.tower.kind]].flies))
      .sort((a, b) => a.pad.s - b.pad.s)
      .slice(0, 2)
      .forEach(({ pad, i }) => add(`pad${i}`, i, pad.tower!.kind, pad));
    const wall = d.gateHp > 0 ? 'gate' : 'castle';
    const { x, z } = lanePoint(d.wall);
    // The wall is the goal of the match, so it has a card even in a level without its best class.
    const card = this.roster.has(CONFIG.counters[wall]) ? CONFIG.counters[wall] : this.roster.cards[0];
    list.push({ key: wall, goal: WALL, kind: wall, card, x, z });
    return list;
  }

  /** Sends a batch up the road, or at a field target. */
  send(kind: CardKind, goal = NONE): boolean {
    if (this.over || !this.roster.ready(kind)) return false;
    this.roster.spend(kind);
    this.phase = 'playing';
    const { at, radius, surge } = CONFIG.lane.rift;
    for (let n = 0; n < CONFIG.cards[kind].count; n++) {
      const angle = this.rng() * Math.PI * 2;
      const r = Math.sqrt(this.rng()) * radius;
      const i = this.horde.spawn(kind, at + Math.cos(angle) * r, Math.sin(angle) * r, goal);
      if (i === NONE) break;
      this.horde.ks[i] = this.rng() * surge;
      this.deployed++;
    }
    this.commander.noteBatch(kind);
    this.feats.add('send');
    if (goal !== NONE) this.feats.add('fieldSend');
    this.events.push({ type: 'spawn', kind });
    return true;
  }

  sendBoss(): boolean {
    if (this.over || !this.roster.ready('boss')) return false;
    this.roster.spend('boss');
    this.phase = 'playing';
    if (this.horde.spawn('boss', CONFIG.lane.rift.at, 0, NONE, this.roster.bossTier) !== NONE) this.deployed++;
    this.feats.add('boss');
    this.events.push({ type: 'spawn', kind: 'boss' });
    return true;
  }

  buy(kind: CardKind): boolean { return this.bought(kind, !this.over && this.roster.buy(kind)); }
  buyBossTier(): boolean { return this.bought('boss', !this.over && this.roster.buyBossTier()); }

  step(): void {
    if (this.phase !== 'playing') return;
    const dt = CONFIG.match.step;
    this.elapsed += dt;
    this.roster.step(dt);
    this.commander.step(dt, this.elapsed);
    this.horde.move(dt, this.defense.wall, this.targets);
    this.fight(dt);
    this.defense.step(dt);
    if (this.defense.castleHp <= 0) this.finish('won');
    else if (this.elapsed >= this.level.duration) this.finish('lost');
  }

  private bought(what: UnitKind, done: boolean): boolean {
    if (done) {
      this.feats.add('buy');
      this.events.push({ type: 'bought', what });
    }
    return done;
  }

  private finish(phase: 'won' | 'lost'): void {
    this.phase = phase;
    this.events.push({ type: 'over', won: phase === 'won' });
  }

  private earn(amount: number, at: { x: number; z: number }): void {
    if (amount <= 0) return;
    this.roster.gold += amount;
    this.events.push({ type: 'loot', x: at.x, z: at.z, amount });
  }

  /** Gold that comes in crumbs is banked by the handful, so each one is worth a coin flying in. */
  private pick(amount: number, at: { x: number; z: number }): void {
    this.trickle += amount;
    if (this.trickle < HANDFUL) return;
    const handful = Math.floor(this.trickle);
    this.trickle -= handful;
    this.earn(handful, at);
  }

  /** Everyone in reach of something hits it, picks it or robs it. */
  private fight(dt: number): void {
    const h = this.horde;
    for (let i = 0; i < h.top; i++) {
      if (!h.alive[i]) continue;
      h.attacking[i] = 0;
      if (h.kind[i] === BOSS) this.bossSlam(i, dt);
      else if (h.latch[i] !== NONE) this.work(i, h.latch[i], dt);
      else if (h.s[i] > this.wallFor(i) - SIEGE_REACH) this.siege(i, dt);
    }
  }

  private wallFor(i: number): number { return this.horde.stats(i).flies ? LANE_LENGTH : this.defense.wall; }

  private work(i: number, latch: number, dt: number): void {
    const h = this.horde;
    const target = this.targets[latch];
    if (!target.standing || Math.hypot(h.s[i] - target.s, h.lat[i] - target.lat) > target.ring[1] + ARM_REACH) return;
    h.attacking[i] = 1;
    const { pads } = this.defense;
    const { dps } = h.stats(i);
    if (latch < pads.length) {
      const pad = pads[latch];
      this.topple(pad, dps * this.might(i, pad.tower!.kind) * dt);
    } else if (latch < pads.length + this.groves.length) {
      const grove = this.groves[latch - pads.length];
      const amount = Math.min(grove.gold, CONFIG.gold.foragePerUnit * dt);
      grove.gold -= amount;
      grove.standing = grove.gold > 0;
      this.feats.add('forage');
      this.pick(amount, grove);
    } else {
      const wagon = this.commander.wagons[latch - pads.length - this.groves.length];
      const spill = this.commander.hitWagon(wagon, dps * dt);
      if (spill > 0) this.feats.add('rob');
      this.earn(spill, wagon);
    }
  }

  private siege(i: number, dt: number): void {
    const h = this.horde;
    const stats = h.stats(i);
    const atCastle = this.defense.gateHp <= 0 || !!stats.flies;
    const might = this.might(i, atCastle ? 'castle' : 'gate');
    if (stats.detonate) {
      if (h.s[i] < this.defense.wall - stats.radius - 0.35) return;
      const amount = stats.detonate.damage * might;
      this.events.push({ type: 'explosion', source: 'imp', x: h.x[i], z: h.z[i], radius: IMP_BLAST_RADIUS, amount: Math.round(amount) });
      this.batter(atCastle, amount);
      h.kill(i);
      return;
    }
    h.attacking[i] = 1;
    this.batter(atCastle, stats.dps * might * dt);
    if (stats.robs && atCastle) this.pick(this.commander.pilfer(stats.robs * dt), { x: h.x[i], z: h.z[i] });
  }

  private might(i: number, target: TargetKind): number { return CONFIG.dealt[KINDS[this.horde.kind[i]]][target] ?? 1; }

  private topple(pad: Defense['pads'][number], damage: number): void {
    const loot = this.defense.hitPad(pad, damage);
    if (loot > 0) this.feats.add('towerDown');
    this.earn(loot, pad);
  }

  private batter(castle: boolean, damage: number): void {
    if (castle) {
      this.defense.hitCastle(damage);
      this.feats.add('castleHit');
    } else {
      this.defense.hitGate(damage);
      if (this.defense.gateHp <= 0) this.feats.add('gateDown');
    }
  }

  private bossSlam(i: number, dt: number): void {
    const h = this.horde;
    h.slamIn[i] -= dt;
    if (h.slamIn[i] > 0) return;
    const { reach, interval, damageByTier } = CONFIG.boss.slam;
    const damage = damageByTier[h.tier[i] - 1];
    const pads = this.defense.pads.filter((p) => p.tower && Math.hypot(p.x - h.x[i], p.z - h.z[i]) < reach + 1);
    const atWall = h.s[i] > this.defense.wall - reach;
    if (!pads.length && !atWall) return;
    h.slamIn[i] = interval;
    h.attacking[i] = 1;
    for (const pad of pads) this.topple(pad, damage);
    if (atWall) this.batter(this.defense.gateHp <= 0, damage);
    this.events.push({ type: 'slam', x: h.x[i], z: h.z[i], radius: reach });
  }
}
