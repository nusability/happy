/** Plays whole matches headless with bots of different diligence. `npm run balance` */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { CONFIG } from '../src/config.ts';
import { LANE_LENGTH } from '../src/sim/lane.ts';
import { Match } from '../src/sim/match.ts';

const MATCHES = Number(process.argv[2] ?? 16);

interface Bot { name: string; tapEvery: number; 
  /** Saves up to this tier before deploying. 0 never deploys. */
  bossTier: number;
}
const BOTS: Bot[] = [
  { name: 'spams, boss at once', tapEvery: 0.2, bossTier: 1 },
  { name: 'spams, saves to tier 2', tapEvery: 0.2, bossTier: 2 },
  { name: 'spams, saves to tier 4', tapEvery: 0.2, bossTier: 4 },
  { name: 'spams, no boss', tapEvery: 0.2, bossTier: 0 },
  { name: 'a card every 2 s', tapEvery: 2, bossTier: 1 },
  { name: 'a card every 2.4 s', tapEvery: 2.4, bossTier: 1 },
  { name: 'a card every 3 s', tapEvery: 3, bossTier: 1 },
  { name: 'a card every 6 s', tapEvery: 6, bossTier: 1 },
];

function play(bot: Bot, seed: number) {
  const m = new Match(seed);
  let peak = 0;
  let sum = 0;
  let steps = 0;
  let gateAt = NaN;
  let nextTap = 0;
  while (!m.over) {
    if (m.elapsed >= nextTap) {
      const slot = m.hand.slots.findIndex((s) => s.wait === 0);
      if (slot >= 0) { m.playCard(slot); nextTap = m.elapsed + bot.tapEvery; }
    }
    if (bot.bossTier > 0 && m.boss.ready && !(m.boss.tier < bot.bossTier && m.upgradeBoss())) m.deployBoss();
    m.step();
    if (m.events.some((e) => e.type === 'gateDown')) gateAt = m.elapsed;
    m.events.length = 0;
    peak = Math.max(peak, m.horde.count);
    sum += m.horde.count;
    steps++;
  }
  return { won: m.phase === 'won', time: m.elapsed, castle: m.defense.castleHp / CONFIG.castle.hp, peak, mean: sum / steps, gateAt };
}

const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

function row(bot: Bot) {
  const t0 = performance.now();
  const runs = Array.from({ length: MATCHES }, (_, seed) => play(bot, seed + 1));
  const wins = runs.filter((r) => r.won);
  return {
    bot: bot.name,
    'win %': Math.round((wins.length / MATCHES) * 100),
    'win at s': wins.length ? Math.round(avg(wins.map((r) => r.time))) : '-',
    'castle left %': Math.round(avg(runs.map((r) => r.castle)) * 100),
    'gate falls s': Math.round(avg(runs.map((r) => r.gateAt).filter((g) => !Number.isNaN(g)))),
    'mean units': Math.round(avg(runs.map((r) => r.mean))),
    'peak units': Math.max(...runs.map((r) => r.peak)),
    'ms / step': +((performance.now() - t0) / runs.reduce((a, r) => a + r.time / CONFIG.match.step, 0)).toFixed(3),
  };
}

// One worker per bot.
if (isMainThread) {
  console.log(`lane ${LANE_LENGTH.toFixed(1)} · ${MATCHES} matches per bot`);
  console.table(await Promise.all(BOTS.map((_, n) => new Promise((resolve, reject) => {
    new Worker(new URL(import.meta.url), { workerData: n, argv: [String(MATCHES)] }).on('message', resolve).on('error', reject);
  }))));
} else parentPort!.postMessage(row(BOTS[workerData as number]));
