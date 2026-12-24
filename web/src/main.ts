import '@fontsource/lilita-one/latin-400.css';
import './style.css';
import { CONFIG, type CardKind } from './config.ts';
import { Match } from './sim/match.ts';
import { Hud } from './ui/hud.ts';
import { takePortraits } from './view/portraits.ts';
import { Theatre } from './view/theatre.ts';

/** After a stall the game skips time rather than racing to catch up. */
const MAX_STEPS_PER_FRAME = 6;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const newMatch = () => new Match(Math.floor(Math.random() * 2 ** 32));

// The overlay bakes its digits from this font, so it has to be there first.
await document.fonts.load('32px "Lilita One"');

const theatre = new Theatre($<HTMLCanvasElement>('scene'), $<HTMLCanvasElement>('overlay'));
let match = newMatch();

const hud = new Hud($('hud'), takePortraits([...(Object.keys(CONFIG.cards) as CardKind[]), 'boss']), {
  play: (slot) => match.playCard(slot),
  deployBoss: () => match.deployBoss(),
  upgradeBoss: () => match.upgradeBoss(),
  restart: () => {
    match = newMatch();
    theatre.reset();
    hud.reset();
  },
});

const fit = () => theatre.resize(innerWidth, innerHeight, hud.insets());
addEventListener('resize', fit);
hud.update(match);
fit();

let previous = performance.now();
let owed = 0;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - previous) / 1000);
  previous = now;
  owed = Math.min(owed + dt, MAX_STEPS_PER_FRAME * CONFIG.match.step);
  for (; owed >= CONFIG.match.step; owed -= CONFIG.match.step) match.step();
  hud.update(match);
  theatre.draw(match, dt);
  match.events.length = 0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
