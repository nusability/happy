import { CONFIG, type UnitKind } from '../config.ts';
import { BossSlot } from './bossSlot.ts';
import { Defense } from './defense.ts';
import type { SimEvent } from './events.ts';
import { Hand } from './hand.ts';
import { BOSS, Horde, NONE } from './horde.ts';
import { createRng, type Rng } from './rng.ts';

/** Units this deep in the crowd still reach the wall: spears, ladders, enthusiasm. */
const SIEGE_REACH = 1.9;
const TOWER_REACH = 2.3;
const IMP_BLAST_RADIUS = 1.1;

export type Phase = 'ready' | 'playing' | 'won' | 'lost';

/** One match. Same seed and same inputs at the same steps, same match. It knows nothing of the view. */
export class Match {
  /** `ready` until the first deployment: the clock starts with the player. */
  phase: Phase = 'ready';
  elapsed = 0;
  pressure = CONFIG.pressure.start;
  deployed = 0;
  readonly events: SimEvent[] = [];
  readonly hand: Hand;
  readonly boss = new BossSlot();
  readonly horde: Horde;
  readonly defense: Defense;
  private readonly rng: Rng;

  constructor(seed: number) {
    this.rng = createRng(seed);
    this.hand = new Hand(this.rng);
    this.horde = new Horde(this.rng, this.events);
    this.defense = new Defense(this.horde, this.rng, this.events);
  }

  get timeLeft(): number { return Math.max(0, CONFIG.match.duration - this.elapsed); }
  get frenzy(): boolean { return this.pressure >= CONFIG.pressure.frenzyAt; }
  get rallying(): boolean { return this.pressure <= CONFIG.pressure.rallyAt; }
  get over(): boolean { return this.phase === 'won' || this.phase === 'lost'; }

  playCard(slot: number): boolean {
    if (this.over) return false;
    const card = this.hand.play(slot);
    if (!card) return false;
    this.phase = 'playing';
    this.spawnBatch(card, CONFIG.cards[card].count);
    this.press(CONFIG.pressure.perCard);
    return true;
  }

  deployBoss(): boolean {
    if (this.over) return false;
    const tier = this.boss.deploy();
    if (tier === null) return false;
    const i = this.horde.spawn('boss', CONFIG.lane.rift.at, 0, tier);
    if (i !== NONE) this.deployed++;
    this.events.push({ type: 'spawn', kind: 'boss' });
    this.press(CONFIG.pressure.perBoss);
    return true;
  }

  upgradeBoss(): boolean { return !this.over && this.boss.upgrade(); }

  step(): void {
    if (this.phase !== 'playing') return;
    const dt = CONFIG.match.step;
    this.elapsed += dt;
    this.hand.step(dt);
    this.boss.step(dt);
    this.press(-CONFIG.pressure.drainPerSecond * dt);
    this.horde.move(dt, this.frenzy, this.defense.wall, this.defense.pads);
    this.siege(dt);
    this.defense.step(dt, this.elapsed, this.rallying);
    if (this.defense.castleHp <= 0) this.finish('won');
    else if (this.elapsed >= CONFIG.match.duration) this.finish('lost');
  }

  private finish(phase: 'won' | 'lost'): void {
    this.phase = phase;
    this.events.push({ type: 'over', won: phase === 'won' });
  }

  private press(delta: number): void {
    const before = { frenzy: this.frenzy, rallying: this.rallying };
    this.pressure = Math.max(0, Math.min(1, this.pressure + delta));
    if (this.frenzy && !before.frenzy) this.events.push({ type: 'frenzy' });
    if (this.rallying && !before.rallying) this.events.push({ type: 'rally' });
  }

  private spawnBatch(kind: UnitKind, count: number): void {
    const { at, radius, surge } = CONFIG.lane.rift;
    for (let n = 0; n < count; n++) {
      const angle = this.rng() * Math.PI * 2;
      const r = Math.sqrt(this.rng()) * radius;
      const i = this.horde.spawn(kind, at + Math.cos(angle) * r, Math.sin(angle) * r);
      if (i === NONE) break;
      this.horde.ks[i] = this.rng() * surge;
      this.deployed++;
    }
    this.events.push({ type: 'spawn', kind });
  }

  /** Everyone in reach of a structure hits it. */
  private siege(dt: number): void {
    const h = this.horde;
    const { defense } = this;
    const rage = this.frenzy ? CONFIG.pressure.frenzyDamage : 1;
    const { wall } = defense;
    for (let i = 0; i < h.top; i++) {
      if (!h.alive[i]) continue;
      h.attacking[i] = 0;
      if (h.kind[i] === BOSS) { this.bossSlam(i, dt, rage); continue; }
      const stats = h.stats(i);
      if (h.latch[i] !== NONE) {
        const pad = defense.pads[h.latch[i]];
        if (Math.hypot(h.s[i] - pad.s, h.lat[i] - pad.lat) > TOWER_REACH) continue;
        h.attacking[i] = 1;
        defense.hitPad(pad, stats.dps * rage * dt);
      } else if (h.s[i] > wall - SIEGE_REACH) {
        if (stats.detonate) {
          if (h.s[i] < wall - stats.radius - 0.35) continue;
          const amount = stats.detonate.damage * rage;
          this.events.push({ type: 'explosion', source: 'imp', x: h.x[i], z: h.z[i], radius: IMP_BLAST_RADIUS, amount: Math.round(amount) });
          defense.hitWall(amount);
          h.kill(i);
        } else {
          h.attacking[i] = 1;
          defense.hitWall(stats.dps * rage * dt);
        }
      }
    }
  }

  private bossSlam(i: number, dt: number, rage: number): void {
    const h = this.horde;
    h.slamIn[i] -= dt;
    if (h.slamIn[i] > 0) return;
    const { reach, interval, damageByTier } = CONFIG.boss.slam;
    const damage = damageByTier[h.tier[i] - 1] * rage;
    const pads = this.defense.pads.filter((p) => p.tower && Math.hypot(p.x - h.x[i], p.z - h.z[i]) < reach + 1);
    const atWall = h.s[i] > this.defense.wall - reach;
    if (!pads.length && !atWall) return;
    h.slamIn[i] = interval;
    h.attacking[i] = 1;
    for (const pad of pads) this.defense.hitPad(pad, damage);
    if (atWall) this.defense.hitWall(damage);
    this.events.push({ type: 'slam', x: h.x[i], z: h.z[i], radius: reach });
  }
}

