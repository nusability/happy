import { CONFIG, type CardKind, type Tech, type TowerKind } from '../config.ts';
import type { Level } from '../levels.ts';
import type { Defense } from './defense.ts';
import type { SimEvent } from './events.ts';
import type { Target } from './horde.ts';
import { LANE_LENGTH, lanePoint } from './lane.ts';
import type { Rng } from './rng.ts';

export type Plan =
  | { type: 'tower'; pad: number; kind: TowerKind; level: number; cost: number }
  | { type: 'research'; tech: Tech; cost: number };
type TowerPlan = Extract<Plan, { type: 'tower' }>;

export interface Wagon extends Target { hp: number; x: number; z: number; tx: number; tz: number; job: TowerPlan | null }

const WAGONS = 3;
const ROADSIDE = 3.7;
/** It hugs the middle where the gate is narrow. */
const GATE_LANE = { lat: 1.8, reach: 5 };
const MAX_LEVEL = CONFIG.towerLevels.hp.length;
const TECHS = Object.keys(CONFIG.commander.techs) as Tech[];
/** It never fears nothing at all, so an early plan is still varied. */
const BASE_FEAR = 0.6;

/**
 * The kingdom's side of the economy. It taxes, settles on one plan, saves for it in plain sight,
 * then sends the gold out by wagon. Which plan depends on what the horde has been sending.
 */
export class Commander {
  gold = 0;
  plan: Plan | null = null;
  readonly known: Set<Tech>;
  readonly wagons: Wagon[];
  private readonly learns: Tech[];
  private readonly economy: Level['kingdom'];
  private readonly faced = new Map<CardKind, number>();
  private thinking = CONFIG.commander.pause;
  private readonly defense: Defense;
  private readonly rng: Rng;
  private readonly events: SimEvent[];

  constructor(level: Level, defense: Defense, rng: Rng, events: SimEvent[]) {
    this.economy = level.kingdom;
    this.gold = level.kingdom?.gold ?? 0;
    this.known = new Set(level.kingdom?.knows ?? []);
    this.learns = level.kingdom?.learns ?? [];
    this.defense = defense;
    this.rng = rng;
    this.events = events;
    this.wagons = Array.from({ length: WAGONS }, () => ({
      s: 0, lat: 0, standing: false, attackers: 0, ring: [0.8, 1.8], lures: 'robbers',
      hp: 0, x: 0, z: 0, tx: 0, tz: 0, job: null,
    }));
  }

  /** The techs of this level, whether known yet or not. */
  get tree(): Tech[] { return TECHS.filter((t) => this.known.has(t) || this.learns.includes(t)); }
  get active(): boolean { return this.economy !== null; }

  noteBatch(kind: CardKind): void { this.faced.set(kind, (this.faced.get(kind) ?? 0) + 1); }

  step(dt: number, elapsed: number): void {
    if (!this.economy) return;
    const fade = 0.5 ** (dt / CONFIG.commander.memory);
    for (const [kind, n] of this.faced) this.faced.set(kind, n * fade);
    this.gold += (this.economy.tax + this.economy.taxGrowth * elapsed) * dt;
    this.roll(dt);
    if (this.plan && !this.stillSound(this.plan)) this.plan = null;
    if (!this.plan) {
      this.thinking -= dt;
      if (this.thinking <= 0) this.plan = this.decide(this.economy.pads);
    } else if (this.gold >= this.plan.cost) this.pay(this.plan);
  }

  /** Damage from robbers. Returns the gold that spills out when the wagon gives in. */
  hitWagon(wagon: Wagon, amount: number): number {
    if (!wagon.job) return 0;
    wagon.hp -= amount;
    if (wagon.hp > 0) return 0;
    const { cost } = wagon.job;
    wagon.job = null;
    wagon.standing = false;
    this.events.push({ type: 'wagonRobbed', x: wagon.x, z: wagon.z });
    return cost;
  }

  /** Takes up to this much straight out of the purse. */
  pilfer(amount: number): number {
    const taken = Math.min(this.gold, amount);
    this.gold -= taken;
    return taken;
  }

  private pay(plan: Plan): void {
    if (plan.type === 'research') {
      this.known.add(plan.tech);
      this.events.push({ type: 'research', tech: plan.tech });
    } else {
      const wagon = this.wagons.find((w) => !w.standing);
      if (!wagon) return;
      Object.assign(wagon, { job: plan, hp: CONFIG.commander.wagon.hp, s: LANE_LENGTH - 0.5, lat: 0, standing: true });
      this.place(wagon);
      this.events.push({ type: 'wagonOut' });
    }
    this.gold -= plan.cost;
    this.plan = null;
    this.thinking = CONFIG.commander.pause;
  }

  private roll(dt: number): void {
    for (const wagon of this.wagons) {
      if (!wagon.job) continue;
      const pad = this.defense.pads[wagon.job.pad];
      wagon.s -= CONFIG.commander.wagon.speed * dt;
      const side = Math.sign(pad.lat);
      const nearGate = Math.abs(wagon.s - CONFIG.lane.gateAt) < GATE_LANE.reach;
      wagon.lat += (side * (nearGate ? GATE_LANE.lat : ROADSIDE) - wagon.lat) * Math.min(1, 1.6 * dt);
      this.place(wagon);
      if (wagon.s > pad.s) continue;
      // Gold for a tower that fell meanwhile goes home again.
      if (this.stillSound(wagon.job)) this.defense.startJob(wagon.job.pad, wagon.job.kind, wagon.job.level, wagon.job.cost);
      else this.gold += wagon.job.cost;
      wagon.job = null;
      wagon.standing = false;
    }
  }

  private place(wagon: Wagon): void {
    const p = lanePoint(wagon.s, wagon.lat);
    Object.assign(wagon, { x: p.x, z: p.z, tx: -p.tx, tz: -p.tz });
  }

  private stillSound(plan: Plan): boolean {
    if (plan.type === 'research') return true;
    const { tower } = this.defense.pads[plan.pad];
    return plan.level === 1 ? !tower : !!tower && !tower.build && tower.kind === plan.kind && tower.level === plan.level - 1;
  }

  /** Draws one of all possible plans, each weighted by how much it answers what the horde sends. */
  private decide(pads: number[]): Plan | null {
    const options: { plan: Plan; weight: number }[] = [];
    const taken = new Set(this.wagons.flatMap((w) => (w.job ? [w.job.pad] : [])));
    const kinds = (Object.keys(CONFIG.towers) as TowerKind[]).filter((kind) => kind === 'archer' || [...this.known].some((t) => CONFIG.commander.techs[t].gives === kind));
    for (const pad of pads) {
      if (taken.has(pad)) continue;
      const { tower } = this.defense.pads[pad];
      if (!tower) {
        for (const kind of kinds) options.push({ plan: { type: 'tower', pad, kind, level: 1, cost: CONFIG.towers[kind].cost }, weight: this.want(kind) * CONFIG.commander.expansion });
      } else if (!tower.build && tower.level < (this.known.has('masonry') ? MAX_LEVEL : MAX_LEVEL - 1)) {
        const cost = Math.round(CONFIG.towers[tower.kind].cost * CONFIG.towerLevels.price[tower.level]);
        options.push({ plan: { type: 'tower', pad, kind: tower.kind, level: tower.level + 1, cost }, weight: this.want(tower.kind) });
      }
    }
    for (const tech of this.learns) {
      if (this.known.has(tech)) continue;
      const { price, gives } = CONFIG.commander.techs[tech];
      options.push({ plan: { type: 'research', tech, cost: price }, weight: (gives ? this.want(gives) : 1) * 2 });
    }
    let draw = this.rng() * options.reduce((sum, o) => sum + o.weight, 0);
    return options.find((o) => (draw -= o.weight) <= 0)?.plan ?? null;
  }

  private want(kind: TowerKind): number {
    let fear = BASE_FEAR;
    for (const [faced, n] of this.faced) fear += n * (CONFIG.commander.fears[faced][kind] ?? 0);
    return fear;
  }
}
