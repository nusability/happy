import type { CardKind, TowerKind, Tech } from './config.ts';

/** Things a player can do for the first time. A tip waits for one of them. */
export type Feat = 'send' | 'fieldSend' | 'towerDown' | 'forage' | 'buy' | 'gateDown' | 'rob' | 'boss' | 'castleHit';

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
    intro: 'Goblins swamp archers: they can only shoot one at a time.',
    duration: 90, castleHp: 8000, gateHp: 0, guard: 0.15,
    owned: ['goblin'], shop: [], boss: false, gold: 0, groves: [], towers: { 0: 'archer', 2: 'archer' }, kingdom: null,
    tips: [
      { text: 'Tap the card beside the tower to send goblins at it', until: 'fieldSend', points: 'field' },
      { text: 'Good. Tear it down!', until: 'towerDown' },
      { text: 'Now keep them coming, all the way to the castle', until: 'castleHit', points: 'field' },
    ],
  },
  {
    name: 'Boom',
    intro: 'Mortars flatten goblins. Brutes just shrug.',
    duration: 90, castleHp: 18000, gateHp: 0, guard: 0.3,
    owned: ['goblin', 'brute'], shop: [], boss: false, gold: 0, groves: [], towers: { 0: 'archer', 1: 'mortar', 4: 'mortar' }, kingdom: null,
    tips: [
      { text: 'Every target shows the monster it fears most', until: 'fieldSend', points: 'field' },
      { text: 'Red rings are mortar shells. Send brutes at the mortars', until: 'towerDown', points: 'field' },
    ],
  },
  {
    name: 'Shiny',
    intro: 'Gold buys new monsters. It grows on trees, and falls out of towers.',
    duration: 110, castleHp: 60000, gateHp: 0, guard: 0.5,
    owned: ['goblin', 'brute'], shop: ['bat', 'jelly'], boss: false, gold: 0, groves: [0, 1], towers: { 0: 'archer', 1: 'frost', 2: 'archer' }, kingdom: null,
    tips: [
      { text: 'Send goblins into the golden woods', until: 'forage', points: 'field' },
      { text: 'Enough gold? Tap a locked card to buy it', until: 'buy', points: 'shop' },
    ],
  },
  {
    name: 'Tax season',
    intro: 'The kingdom has gold too. Watch what it saves for, and rob the wagons.',
    duration: 120, castleHp: 78000, gateHp: 20000, guard: 0.6,
    owned: ['goblin', 'brute', 'thief'], shop: ['imp', 'jelly'], boss: false, gold: 30, groves: [0, 1],
    towers: { 0: 'archer', 1: 'mortar' },
    kingdom: { gold: 60, tax: 8, taxGrowth: 0.02, knows: ['gunpowder'], learns: [], pads: [2, 3, 4, 5] },
    tips: [
      { text: 'Up there: the kingdom’s purse, and what it wants next', until: 'send', points: 'purse' },
      { text: 'Every purchase rolls out on a wagon. Send thieves!', until: 'rob', points: 'field' },
      { text: 'Sappers crack the gate', until: 'gateDown', points: 'shop' },
    ],
  },
  {
    name: 'Down with the crown',
    intro: 'Everything they have against everything you can afford.',
    duration: 150, castleHp: 130000, gateHp: 26000, guard: 1,
    owned: ['goblin', 'brute'], shop: ['thief', 'imp', 'bat', 'jelly'], boss: true, gold: 20, groves: [0, 1, 2],
    towers: { 0: 'archer', 1: 'mortar', 2: 'archer' },
    kingdom: { gold: 60, tax: 10, taxGrowth: 0.05, knows: ['gunpowder'], learns: ['frostcraft', 'masonry'], pads: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
    tips: [],
  },
];
