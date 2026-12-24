import { CONFIG, type CardKind, type TargetKind, type UnitKind } from '../config.ts';
import type { Feat, Level } from '../levels.ts';
import { Commander } from './commander.ts';
import { Defense } from './defense.ts';
import type { SimEvent } from './events.ts';
import { BOSS, Horde, KINDS, NONE } from './horde.ts';
import { LANE_LENGTH, lanePoint } from './lane.ts';
import { createRng, type Rng } from './rng.ts';
import { Roster } from './roster.ts';

/** Units this deep in the crowd still reach the wall: spears, ladders, enthusiasm. */
const SIEGE_REACH = 1.9;
/** Along the road, how close a thief passes a wagon to get its hands in. */
const ROB_REACH = 1.6;
/** How far beside a tower, a wagon or a wall its badge lies: clear of it, on the side away from the road. */
const BADGE = { tower: 1.9, wagon: 1.7, gateAt: -5.4, castleAt: -7.4 };
/** This far beyond a tower counts as past it. */
const PAST = 2;
const IMP_BLAST_RADIUS = 1.1;
/** Loot that trickles is banked in handfuls of this. */
const HANDFUL = 10;

/** What part of a batch one unit is. The halves of a splitter are worth half. */
const SHARE = KINDS.map((kind) => {
  if (kind === 'boss') return 0;
  if (kind !== 'jellyling') return 1 / CONFIG.cards[kind].count;
  return 1 / CONFIG.cards.jelly.count / CONFIG.units.jelly.split!.count;
});

export type Phase = 'ready' | 'playing' | 'won' | 'lost';

/** Woods that hold gold. A few foragers pick it, all by themselves. */
export interface Grove { x: number; z: number; gold: number }

/** Something on the field with a badge beside it: which class handles it best. */
export interface Hint { key: string; kind: TargetKind; card: CardKind; x: number; z: number; badge: { x: number; z: number } }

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
      return { x, z, gold: level.groves.includes(i) ? CONFIG.gold.grove : 0 };
    });
  }

  get timeLeft(): number { return Math.max(0, this.level.duration - this.elapsed); }
  get over(): boolean { return this.phase === 'won' || this.phase === 'lost'; }

  /** What has a badge right now: every tower, every wagon, and the wall that is next. */
  hints(): Hint[] {
    const { defense: d, commander } = this;
    const list: Hint[] = [];
    const add = (key: string, kind: TargetKind, at: { x: number; z: number }, badge: { x: number; z: number }) => {
      const card = CONFIG.counters[kind];
      if (this.roster.has(card)) list.push({ key, kind, card, x: at.x, z: at.z, badge });
    };
    commander.wagons.forEach((w, i) => {
      if (w.job) add(`wagon${i}`, 'wagon', w, lanePoint(w.s, w.lat + Math.sign(d.pads[w.job.pad].lat) * BADGE.wagon));
    });
    d.pads.forEach((pad, i) => {
      if (pad.tower) add(`pad${i}`, pad.tower.kind, pad, lanePoint(pad.s, pad.lat + Math.sign(pad.lat) * BADGE.tower));
    });
    if (d.gateHp > 0) add('gate', 'gate', lanePoint(d.wall), lanePoint(d.wall, BADGE.gateAt));
    else add('castle', 'castle', lanePoint(d.wall), lanePoint(d.wall, BADGE.castleAt));
    return list;
  }

  /** Pours a batch out of the rift. From there on it marches, and nobody tells it where. */
  send(kind: CardKind): boolean {
    if (this.over || !this.roster.ready(kind)) return false;
    this.roster.spend(kind);
    this.phase = 'playing';
    const { at, radius, surge } = CONFIG.lane.rift;
    for (let n = 0; n < CONFIG.cards[kind].count; n++) {
      const angle = this.rng() * Math.PI * 2;
      const r = Math.sqrt(this.rng()) * radius;
      const i = this.horde.spawn(kind, at + Math.cos(angle) * r, Math.sin(angle) * r);
      if (i === NONE) break;
      this.horde.ks[i] = this.rng() * surge;
      this.deployed++;
    }
    this.commander.noteBatch(kind);
    this.feats.add('send');
    this.events.push({ type: 'spawn', kind });
    return true;
  }

  sendBoss(): boolean {
    if (this.over || !this.roster.ready('boss')) return false;
    this.roster.spend('boss');
    this.phase = 'playing';
    if (this.horde.spawn('boss', CONFIG.lane.rift.at, 0, this.roster.bossTier) !== NONE) this.deployed++;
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
    this.forage(dt);
    this.horde.move(dt, this.defense.wall);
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
    if (amount <= 0 || !this.roster.sells) return;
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

  private forage(dt: number): void {
    for (const grove of this.groves) {
      const amount = Math.min(grove.gold, CONFIG.gold.foragePerSecond * dt);
      grove.gold -= amount;
      this.pick(amount, grove);
    }
  }

  /** Everyone at the wall hits it. On the way there, all they do is get past things. */
  private fight(dt: number): void {
    const h = this.horde;
    for (let i = 0; i < h.top; i++) {
      if (!h.alive[i]) continue;
      h.attacking[i] = 0;
      if (h.kind[i] === BOSS) { this.bossSlam(i, dt); continue; }
      this.payPassage(i);
      if (h.stats(i).robs) this.rob(i, dt);
      if (h.s[i] > this.wallFor(i) - SIEGE_REACH) this.siege(i, dt);
    }
  }

  private wallFor(i: number): number { return this.horde.stats(i).flies ? LANE_LENGTH : this.defense.wall; }

  /** The horde is paid for progress: every tower a unit survives is worth its share of the batch. */
  private payPassage(i: number): void {
    const h = this.horde;
    const before = h.front[i];
    if (h.s[i] <= before) return;
    h.front[i] = h.s[i];
    for (const pad of this.defense.pads) {
      const line = pad.s + PAST;
      if (!pad.tower?.level || line <= before || line > h.s[i]) continue;
      this.feats.add('pass');
      this.pick(CONFIG.gold.batchPast * SHARE[h.kind[i]], pad);
    }
  }

  private rob(i: number, dt: number): void {
    const h = this.horde;
    for (const wagon of this.commander.wagons) {
      if (!wagon.standing || Math.abs(wagon.s - h.s[i]) > ROB_REACH) continue;
      h.attacking[i] = 1;
      const spill = this.commander.hitWagon(wagon, h.stats(i).robs!.wagon * dt);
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
    if (stats.robs && atCastle) this.pick(this.commander.pilfer(stats.robs.purse * dt), { x: h.x[i], z: h.z[i] });
  }

  private might(i: number, target: 'gate' | 'castle'): number { return CONFIG.dealt[KINDS[this.horde.kind[i]]][target] ?? 1; }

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
    for (const pad of pads) {
      const loot = this.defense.hitPad(pad, damage);
      if (loot > 0) this.feats.add('towerDown');
      this.earn(loot, pad);
    }
    if (atWall) this.batter(this.defense.gateHp <= 0, damage);
    this.events.push({ type: 'slam', x: h.x[i], z: h.z[i], radius: reach });
  }
}
