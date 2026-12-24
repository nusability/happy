/**
 * Shows how much of each batch gets past each tower, then plays every level headless with bots that
 * play well, badly and not at all. `npm run balance [matches] [level]`. What must hold: every tower's
 * counter gets past it best, and in the last level `counters` wins while `random` and `one class` lose.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { CONFIG, type CardKind, type TowerKind } from '../src/config.ts';
import { LEVELS } from '../src/levels.ts';
import { KINDS } from '../src/sim/horde.ts';
import { Match } from '../src/sim/match.ts';

const MATCHES = Number(process.argv[2] ?? 8);
const ONLY = process.argv[3] ? Number(process.argv[3]) - 1 : null;
const WORKERS = 4;

type Bot = (m: Match, pick: (n: number) => number) => void;

/** The class each hint on the field asks for, and how loudly. The wall counts for more: it has to fall. */
function votes(m: Match): Map<CardKind, number> {
  const loud = { wagon: 2, gate: 2, castle: 2, archer: 1, mortar: 1, frost: 1 };
  const sum = new Map<CardKind, number>();
  for (const h of m.hints()) sum.set(h.card, (sum.get(h.card) ?? 0) + loud[h.kind]);
  return sum;
}
/** Sends what the badges ask for, in proportion, and buys what they ask for most. */
const counters: Bot = (m) => {
  const asked = votes(m);
  const rank = (k: CardKind) => asked.get(k) ?? 0;
  const want = m.roster.cards.filter((k) => !m.roster.owns(k)).sort((a, b) => rank(b) - rank(a))[0];
  if (want && (rank(want) > 0 || m.roster.bossTier > 1)) m.buy(want);
  else m.buyBossTier();
  m.sendBoss();
  let sent = credit.get(m);
  if (!sent) credit.set(m, sent = new Map());
  const able = m.roster.cards.filter((k) => m.roster.ready(k));
  if (!able.length) return;
  for (const k of able) sent.set(k, (sent.get(k) ?? 0) + rank(k));
  const next = able.sort((a, b) => sent.get(b)! - sent.get(a)!)[0];
  sent.set(next, sent.get(next)! - able.reduce((n, k) => n + rank(k), 0));
  m.send(next);
};
const credit = new WeakMap<Match, Map<CardKind, number>>();
/** Taps any one thing that can be tapped. */
const random: Bot = (m, pick) => {
  const taps: (() => void)[] = [];
  for (const k of m.roster.cards) {
    if (m.roster.ready(k)) taps.push(() => m.send(k));
    else if (!m.roster.owns(k) && m.roster.gold >= CONFIG.cards[k].price) taps.push(() => m.buy(k));
  }
  if (m.roster.ready('boss')) taps.push(() => m.sendBoss());
  if (m.roster.sellsBoss && m.roster.bossPrice !== null && m.roster.gold >= m.roster.bossPrice) taps.push(() => m.buyBossTier());
  if (taps.length) taps[pick(taps.length)]();
};
/** Reads the badges two times out of three. */
const sloppy: Bot = (m, pick) => (pick(3) ? counters : random)(m, pick);
/** Found one card and sticks with it. */
const oneClass: Bot = (m) => {
  m.send(m.roster.cards[0]);
  if (!m.sendBoss()) m.buyBossTier();
};
const BOTS: { name: string; act: Bot; every: number }[] = [
  { name: 'counters', act: counters, every: 1.2 },
  { name: 'sloppy', act: sloppy, every: 1.5 },
  { name: 'random', act: random, every: 1.5 },
  { name: 'one class', act: oneClass, every: 0.3 },
];

/** Percentage of a lone batch that gets past one lone tower. */
function passage(kind: CardKind, tower: TowerKind, level: number): number {
  const at = 1;
  const m = new Match({ ...LEVELS[0], owned: [kind], towers: { [at]: tower }, guard: 0, castleHp: 1e9 }, 1);
  const pad = m.defense.pads[at];
  pad.tower!.level = level;
  m.send(kind);
  let past = 0;
  const seen = new Set<string>();
  while (!m.over && m.elapsed < 30) {
    m.step();
    m.events.length = 0;
    for (let i = 0; i < m.horde.top; i++) {
      const id = `${i}.${m.horde.gen[i]}`;
      if (!m.horde.alive[i] || m.horde.s[i] < pad.s + CLEAR || seen.has(id)) continue;
      seen.add(id);
      past += KINDS[m.horde.kind[i]] === 'jellyling' ? 0.5 : 1;
    }
  }
  return Math.round((past / CONFIG.cards[kind].count) * 100);
}
/** Beyond the reach of every tower. */
const CLEAR = 14;

function play(level: number, bot: (typeof BOTS)[number], seed: number) {
  const m = new Match(LEVELS[level], seed);
  let state = seed;
  const pick = (n: number) => { state = (state * 48271) % 2147483647; return state % n; };
  let nextAct = 0;
  let waiting = 0;
  let peak = 0;
  let sum = 0;
  let steps = 0;
  let loot = 0;
  let towers = 0;
  let robbed = 0;
  let built = 0;
  let gateAt = NaN;
  while (!m.over) {
    if (m.elapsed >= nextAct) {
      bot.act(m, pick);
      nextAct = m.elapsed + bot.every;
      // Before the clock starts nothing recharges, so a bot that won't open is stuck.
      if (m.phase === 'ready' && ++waiting > 50) throw new Error(`${bot.name} never starts level ${level + 1}`);
    }
    m.step();
    for (const e of m.events) {
      if (e.type === 'loot') loot += e.amount;
      if (e.type === 'towerDown') towers++;
      if (e.type === 'wagonRobbed') robbed++;
      if (e.type === 'buildDone') built++;
      if (e.type === 'gateDown') gateAt = m.elapsed;
    }
    m.events.length = 0;
    peak = Math.max(peak, m.horde.count);
    sum += m.horde.count;
    steps++;
  }
  return { won: m.phase === 'won', time: m.elapsed, castle: m.defense.castleHp / m.level.castleHp, peak, mean: sum / steps, loot, towers, robbed, built, gateAt, classes: m.roster.cards.filter((k) => m.roster.owns(k)).length, boss: m.roster.bossTier };
}

const avg = (v: number[]) => (v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : '-');

function row(level: number, bot: (typeof BOTS)[number]) {
  const runs = Array.from({ length: MATCHES }, (_, seed) => play(level, bot, seed + 1));
  const wins = runs.filter((r) => r.won);
  const mean = (key: 'loot' | 'towers' | 'robbed' | 'built' | 'mean' | 'classes' | 'boss') => avg(runs.map((r) => r[key]));
  return {
    level: level + 1, bot: bot.name,
    'win %': Math.round((wins.length / MATCHES) * 100),
    'win at s': `${avg(wins.map((r) => r.time))}/${LEVELS[level].duration}`,
    'castle left %': avg(runs.map((r) => r.castle * 100)),
    'gate s': avg(runs.map((r) => r.gateAt).filter((g) => !Number.isNaN(g))),
    loot: mean('loot'), classes: mean('classes'), boss: mean('boss'),
    'towers down': mean('towers'), built: mean('built'), robbed: mean('robbed'),
    units: mean('mean'), peak: Math.max(...runs.map((r) => r.peak)),
  };
}

const jobs = LEVELS.flatMap((_, level) => (ONLY === null || ONLY === level ? BOTS.map((bot) => ({ level, bot })) : []));
if (isMainThread) {
  const rows: unknown[] = [];
  await Promise.all(Array.from({ length: WORKERS }, (_, w) => new Promise<void>((resolve, reject) => {
    new Worker(new URL(import.meta.url), { workerData: w, argv: process.argv.slice(2) })
      .on('message', ({ n, result }) => { rows[n] = result; })
      .on('error', reject)
      .on('exit', () => resolve());
  })));
  const kinds = Object.keys(CONFIG.cards) as CardKind[];
  console.table(Object.fromEntries((Object.keys(CONFIG.towers) as TowerKind[]).flatMap((tower) => [1, 2, 3].map((level) => [`% past ${tower} ${level}`, Object.fromEntries(kinds.map((k) => [k, passage(k, tower, level)]))]))));
  console.table(rows);
} else {
  jobs.forEach(({ level, bot }, n) => { if (n % WORKERS === workerData) parentPort!.postMessage({ n, result: row(level, bot) }); });
}
