import '@fontsource/lilita-one/latin-400.css';
import './style.css';
import { CONFIG, type TowerKind } from './config.ts';
import { LEVELS } from './levels.ts';
import { Match } from './sim/match.ts';
import { Hud } from './ui/hud.ts';
import { takePortraits } from './view/portraits.ts';
import { Theatre } from './view/theatre.ts';

/** After a stall the game skips time rather than racing to catch up. */
const MAX_STEPS_PER_FRAME = 6;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** The level is in the address, #level-5, so a link can open on it. */
const levelInHash = () => {
  const index = Number(/^#level-(\d+)$/.exec(location.hash)?.[1] ?? 1) - 1;
  return index < LEVELS.length ? Math.max(0, index) : 0;
};
const newMatch = (level: number) => new Match(LEVELS[level], Math.floor(Math.random() * 2 ** 32));

// The overlay bakes its digits from this font, so it has to be there first.
await document.fonts.load('32px "Lilita One"');

const portraits = takePortraits();
const image = (kind: TowerKind) => Object.assign(new Image(), { src: portraits[kind] });
let level = levelInHash();
let match = newMatch(level);
const theatre = new Theatre(
  $<HTMLCanvasElement>('scene'), $<HTMLCanvasElement>('overlay'), match.commander.wagons.length,
  { archer: image('archer'), mortar: image('mortar'), frost: image('frost') },
);

const hud = new Hud($('hud'), portraits, {
  play: (kind, target) => {
    if (!match.roster.owns(kind) && !match.buy(kind)) return;
    match.send(kind, target?.goal);
  },
  playBoss: () => {
    if (match.roster.bossTier === 0) match.buyBossTier();
    match.sendBoss();
  },
  buyBossTier: () => match.buyBossTier(),
  restart: () => start(level),
  chooseLevel: (index) => start(index),
}, (x, y, z) => theatre.locate(x, y, z));

const fit = () => theatre.resize(innerWidth, innerHeight, hud.insets(), hud.purse());

function start(index: number): void {
  level = index;
  match = newMatch(level);
  location.hash = `level-${level + 1}`;
  theatre.reset();
  hud.reset(match);
  hud.update();
  // The deck, and with it the room for the battlefield, differs from level to level.
  fit();
}

addEventListener('resize', fit);
addEventListener('hashchange', () => { if (levelInHash() !== level) start(levelInHash()); });
hud.reset(match);
hud.update();
fit();

let previous = performance.now();
let owed = 0;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - previous) / 1000);
  previous = now;
  owed = Math.min(owed + dt, MAX_STEPS_PER_FRAME * CONFIG.match.step);
  for (; owed >= CONFIG.match.step; owed -= CONFIG.match.step) match.step();
  hud.update();
  theatre.draw(match, dt);
  match.events.length = 0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
