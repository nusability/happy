import type { CardKind, TowerKind, Tech } from './config.ts';

/** Things a player can do for the first time. A tip waits for one of them. */
export type Feat = 'send' | 'pass' | 'towerDown' | 'buy' | 'gateDown' | 'rob' | 'boss' | 'castleHit';

export interface Tip {
  text: string;
  /** Shown until the player has done this. */
  until: Feat;
  /** What pulses meanwhile. */
  points?: 'field' | 'hand' | 'shop' | 'purse';
}

export interface Level {
  name: string;
  intro: string;
  duration: number;
  castleHp: number;
  /** 0: the gate stands open. */
  gateHp: number;
  /** Strength of the archers on the castle, 1 = full. */
  guard: number;
  owned: CardKind[];
  shop: CardKind[];
  boss: boolean;
  /** Your gold at the start. */
  gold: number;
  /** Indices into CONFIG.groves. */
  groves: number[];
  /** Towers standing at the start, by index into CONFIG.pads. */
  towers: Record<number, TowerKind>;
  /** The kingdom's economy. Null: it only defends what it has. */
  kingdom: null | {
    gold: number;
    /** Gold per second at the start, and how much that rises per second. */
    tax: number;
    taxGrowth: number;
    knows: Tech[];
    learns: Tech[];
    /** Pads it may build on. */
    pads: number[];
  };
  tips: Tip[];
}

export const LEVELS: Level[] = [
  {
    name: 'Knock knock',
    intro: 'Archers shoot one at a time. So send a hundred goblins.',
    duration: 75, castleHp: 10000, gateHp: 0, guard: 0.15,
    owned: ['goblin'], shop: [], boss: false, gold: 0, groves: [], towers: { 0: 'archer', 2: 'archer' }, kingdom: null,
    tips: [
      { text: 'Tap the goblins. They pour up the road all by themselves', until: 'send', points: 'hand' },
      { text: 'Some fall, most get past. Send more than they can shoot!', until: 'castleHit', points: 'hand' },
    ],
  },
  {
    name: 'Boom',
    intro: 'Mortars flatten goblins. Brutes just shrug.',
    duration: 90, castleHp: 18000, gateHp: 0, guard: 0.3,
    owned: ['goblin', 'brute'], shop: [], boss: false, gold: 0, groves: [], towers: { 0: 'archer', 1: 'mortar', 4: 'mortar' }, kingdom: null,
    tips: [
      { text: 'The badge by a tower shows who gets past it best', until: 'pass', points: 'field' },
      { text: 'Shells hit whoever is in front. Lead with brutes, then pour in goblins', until: 'castleHit' },
    ],
  },
  {
    name: 'Shiny',
    intro: 'Gold buys new monsters. You earn it by getting past towers.',
    duration: 110, castleHp: 40000, gateHp: 0, guard: 0.3,
    owned: ['goblin', 'brute'], shop: ['bat', 'jelly'], boss: false, gold: 0, groves: [0, 1], towers: { 0: 'archer', 1: 'frost' }, kingdom: null,
    tips: [
      { text: 'Every monster that gets past a tower earns you gold', until: 'buy', points: 'shop' },
      { text: 'Bats fly over frost, splitters wreck the castle', until: 'castleHit', points: 'field' },
    ],
  },
  {
    name: 'Tax season',
    intro: 'The kingdom has gold too. Watch what it saves for, and rob the wagons.',
    duration: 120, castleHp: 12000, gateHp: 14000, guard: 0.2,
    owned: ['goblin', 'brute', 'thief'], shop: ['imp', 'jelly'], boss: false, gold: 30, groves: [0, 1],
    towers: { 0: 'archer', 1: 'mortar' },
    kingdom: { gold: 60, tax: 4, taxGrowth: 0.02, knows: ['gunpowder'], learns: [], pads: [2] },
    tips: [
      { text: 'Up there: the kingdom’s purse, and what it wants next', until: 'send', points: 'purse' },
      { text: 'Each purchase rolls down the road by wagon. Thieves rob it in passing!', until: 'rob', points: 'field' },
      { text: 'Sappers crack the gate', until: 'gateDown', points: 'shop' },
    ],
  },
  {
    name: 'Down with the crown',
    intro: 'Everything at once. And only your boss can smash towers.',
    duration: 150, castleHp: 78000, gateHp: 24000, guard: 1,
    owned: ['goblin', 'brute'], shop: ['thief', 'imp', 'bat', 'jelly'], boss: true, gold: 20, groves: [0, 1, 2],
    towers: { 0: 'archer', 1: 'mortar', 2: 'archer' },
    kingdom: { gold: 60, tax: 10, taxGrowth: 0.05, knows: ['gunpowder'], learns: ['frostcraft', 'masonry'], pads: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
    tips: [],
  },
];
