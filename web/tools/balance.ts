/**
 * Plays every level headless with bots that play well, badly and not at all.
 * `npm run balance [matches] [level]`. What must hold: `counters` wins, `random` and `masher` lose the last level.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { CONFIG, type CardKind } from '../src/config.ts';
import { LEVELS } from '../src/levels.ts';
import { Match, type FieldTarget } from '../src/sim/match.ts';

const MATCHES = Number(process.argv[2] ?? 8);
const ONLY = process.argv[3] ? Number(process.argv[3]) - 1 : null;
const WORKERS = 4;

type Bot = (m: Match, pick: (n: number) => number) => void;

const BUY_ORDER: CardKind[] = ['thief', 'imp', 'jelly', 'bat'];

/** Forages early, answers what is in front of it, buys as it goes. */
const counters: Bot = (m) => {
  const targets = m.fieldTargets();
  const want = BUY_ORDER.find((k) => m.roster.has(k) && !m.roster.owns(k));
  if (want) m.buy(want);
  else if (m.roster.bossTier < 2) m.buyBossTier();
  if (m.sendBoss()) return;
  const rank = (t: FieldTarget) => ['wagon', 'archer', 'mortar', 'frost', 'grove', 'gate', 'castle'].indexOf(t.kind);
  const early = m.elapsed < 20;
  const next = targets.filter((t) => m.roster.ready(t.card)).sort((a, b) => (early && a.kind === 'grove' ? -1 : early && b.kind === 'grove' ? 1 : rank(a) - rank(b)))[0];
  if (next) m.send(next.card, next.goal);
  else {
    // Nothing on the field wants what is left, so it goes up the road.
    const spare = m.roster.cards.find((k) => m.roster.ready(k) && !targets.some((t) => t.card === k));
    if (spare && spare !== 'thief') m.send(spare);
  }
};
/** Taps any one thing that can be tapped. */
const random: Bot = (m, pick) => {
  const taps: (() => void)[] = [];
  for (const k of m.roster.cards) {
    if (m.roster.ready(k)) taps.push(() => m.send(k));
    else if (!m.roster.owns(k) && m.roster.gold >= CONFIG.cards[k].price) taps.push(() => m.buy(k));
  }
  if (m.roster.ready('boss')) taps.push(() => m.sendBoss());
  if (m.roster.sellsBoss && m.roster.bossPrice !== null && m.roster.gold >= m.roster.bossPrice) taps.push(() => m.buyBossTier());
  for (const t of m.fieldTargets()) if (m.roster.ready(t.card)) taps.push(() => m.send(t.card, t.goal));
  if (taps.length) taps[pick(taps.length)]();
};
/** Hits every ready card at the bottom and never looks at the field. */
const masher: Bot = (m) => {
  for (const k of m.roster.cards) if (!m.send(k)) m.buy(k);
  if (!m.sendBoss()) m.buyBossTier();
};
const BOTS: { name: string; act: Bot; every: number }[] = [
  { name: 'counters', act: counters, every: 1.2 },
  { name: 'counters, slow', act: counters, every: 2.5 },
  { name: 'random', act: random, every: 1.5 },
  { name: 'masher', act: masher, every: 0.3 },
];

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
  console.table(rows);
} else {
  jobs.forEach(({ level, bot }, n) => { if (n % WORKERS === workerData) parentPort!.postMessage({ n, result: row(level, bot) }); });
}
