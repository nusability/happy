/**
 * Every tunable of the game. Distances are world units (a goblin is ~0.6 tall, the lane is
 * ~56 long), times are seconds, speeds are units per second.
 *
 * What each level hands out is in levels.ts. After changing a number, `npm run balance` shows what it does to win rate and match length.
 */

export type CardKind = 'goblin' | 'brute' | 'imp' | 'jelly' | 'bat' | 'thief';
export type UnitKind = CardKind | 'jellyling' | 'boss';
export type TowerKind = 'archer' | 'mortar' | 'frost';
/** Anything a batch can be sent at. */
export type TargetKind = TowerKind | 'gate' | 'castle' | 'wagon' | 'grove';
export type Weapon = 'arrow' | 'shell' | 'frost';
export type Tech = 'gunpowder' | 'frostcraft' | 'masonry';

export interface UnitStats {
  hp: number;
  speed: number;
  /** Damage per second against whatever structure it is hitting. */
  dps: number;
  /** Body radius for crowd separation. */
  radius: number;
  /** Visual scale of the model. */
  scale: number;
  /** 0 = immovable, 1 = flies away. */
  knockback: number;
  /** Stops to tear down towers beside the lane. Those that don't run straight for the walls. */
  attacksTowers: boolean;
  /** Dies on contact with a gate or the castle, dealing this much to it. */
  detonate?: { damage: number };
  /** Flies over the wall, out of reach of shells and frost. */
  flies?: boolean;
  /** Goes for passing gold wagons, and empties the castle's purse at this much gold per second. */
  robs?: number;
  /** What it breaks into when killed. */
  split?: { into: UnitKind; count: number };
}

export const CONFIG = {
  match: {
    /** Fixed simulation step. */
    step: 1 / 60,
    /** The clock turns red and pulses below this. */
    finalSeconds: 15,
  },

  units: {
    goblin: { hp: 16, speed: 4.9, dps: 5, radius: 0.24, scale: 0.8, knockback: 1, attacksTowers: true },
    brute: { hp: 200, speed: 2.8, dps: 16, radius: 0.43, scale: 1.15, knockback: 0.25, attacksTowers: true },
    imp: { hp: 26, speed: 6.2, dps: 0, radius: 0.25, scale: 0.85, knockback: 0.9, attacksTowers: false, detonate: { damage: 70 } },
    jelly: { hp: 52, speed: 3.7, dps: 7, radius: 0.34, scale: 1, knockback: 0.7, attacksTowers: true, split: { into: 'jellyling', count: 2 } },
    jellyling: { hp: 24, speed: 4.1, dps: 5, radius: 0.23, scale: 0.62, knockback: 1, attacksTowers: true },
    bat: { hp: 60, speed: 5.4, dps: 11, radius: 0.3, scale: 0.95, knockback: 0.6, attacksTowers: true, flies: true },
    thief: { hp: 34, speed: 6.4, dps: 6, radius: 0.24, scale: 0.85, knockback: 0.9, attacksTowers: false, robs: 0.35 },
    boss: { hp: 5200, speed: 2.5, dps: 0, radius: 1.3, scale: 2.7, knockback: 0, attacksTowers: false },
  } satisfies Record<UnitKind, UnitStats> as Record<UnitKind, UnitStats>,

  /** Which class each target is weak to. Its field card sends exactly this one. */
  counters: {
    archer: 'goblin', mortar: 'brute', frost: 'bat', gate: 'imp', castle: 'jelly', wagon: 'thief', grove: 'goblin',
  } satisfies Record<TargetKind, CardKind> as Record<TargetKind, CardKind>,

  /** What makes those counters true. Damage a class takes from a weapon, 1 where not listed. */
  taken: {
    goblin: { frost: 1.5 },
    brute: { arrow: 2.2, shell: 0.12, frost: 3 },
    imp: { frost: 1.2 },
    jelly: { arrow: 0.8, frost: 1.6 },
    jellyling: { arrow: 0.8, frost: 1.6 },
    bat: { arrow: 1.8 },
    thief: {},
    boss: { shell: 0.8 },
  } satisfies Record<UnitKind, Partial<Record<Weapon, number>>> as Record<UnitKind, Partial<Record<Weapon, number>>>,
  /** And the damage it deals to a structure, 1 where not listed. */
  dealt: {
    goblin: { archer: 1.6, mortar: 0.4, frost: 0.4, gate: 0.25, castle: 0.25 },
    brute: { archer: 0.4, mortar: 2, frost: 0.4, gate: 0.4, castle: 0.3 },
    imp: { gate: 2.2, castle: 0.6 },
    jelly: { archer: 0.5, mortar: 0.4, frost: 0.4, gate: 0.3, castle: 2.8 },
    jellyling: { archer: 0.5, mortar: 0.4, frost: 0.4, gate: 0.3, castle: 2.8 },
    bat: { archer: 0.4, mortar: 0.8, frost: 2.4, castle: 0.3 },
    thief: { castle: 0.3, gate: 0.3 },
    boss: {},
  } satisfies Record<UnitKind, Partial<Record<TargetKind, number>>> as Record<UnitKind, Partial<Record<TargetKind, number>>>,

  /** Hard ceiling on living units. A batch that would pass it is clipped. */
  maxUnits: 1600,

  /** `recharge` is per class, shared by its card at the bottom and its cards on the field. */
  cards: {
    goblin: { name: 'Goblins', count: 100, recharge: 7, price: 60 },
    brute: { name: 'Brutes', count: 35, recharge: 9, price: 80 },
    imp: { name: 'Sappers', count: 45, recharge: 10, price: 90 },
    jelly: { name: 'Splitters', count: 50, recharge: 9, price: 130 },
    bat: { name: 'Bats', count: 40, recharge: 10, price: 110 },
    thief: { name: 'Thieves', count: 30, recharge: 9, price: 80 },
  } satisfies Record<CardKind, { name: string; count: number; recharge: number; price: number }>,

  boss: {
    recharge: 26,
    /** Tier 1 buys the boss, the rest upgrade every boss sent from then on. */
    priceByTier: [160, 130, 180, 240],
    hpByTier: [1, 1.6, 2.4, 3.5],
    speedByTier: [1, 1.1, 1.2, 1.35],
    scaleByTier: [1, 1.22, 1.45, 1.75],
    slam: { interval: 1.5, reach: 4.2, damageByTier: [700, 1100, 1600, 2300] },
    /** Horde units this close to a boss move faster and take less damage. */
    aura: { radius: 5.5, speed: 1.35, damageTaken: 0.6 },
  },

  /** One gold for both sides. The horde only spends it on lasting things: classes and boss tiers. */
  gold: {
    /** Share of everything invested in a tower that falls out when it is torn down. */
    towerLoot: 0.5,
    /** A grove's worth, and how fast each forager picks. */
    grove: 60,
    foragePerUnit: 0.055,
  },

  castle: {
    /** Archers on the battlements. */
    guard: { damage: 24, interval: 0.05, range: 10 },
  },

  towers: {
    archer: { cost: 100, hp: 4200, range: 9, damage: 24, interval: 0.13, flight: 0.22 },
    mortar: { cost: 140, hp: 5000, range: 13, damage: 95, interval: 2.2, flight: 1.15, radius: 2.7, knockback: 9 },
    frost: { cost: 130, hp: 4600, range: 5.8, damage: 15, interval: 2.4, slow: 0.45, slowTime: 1.7 },
  },
  towerLevels: {
    /** Indexed by level - 1. The price is a share of the tower's cost. */
    price: [1, 0.8, 1.2],
    hp: [1, 1.5, 2.2],
    damage: [1, 1.5, 2.1],
    interval: [1, 0.82, 0.68],
  },
  /** How many passers-by stop at one tower. A batch sent at it comes whole. */
  maxPassersPerTower: 7,

  /** The enemy commander: it saves for one thing at a time, in the open, and reacts to what you send. */
  commander: {
    techs: {
      gunpowder: { name: 'Gunpowder', price: 110, gives: 'mortar' },
      frostcraft: { name: 'Frostcraft', price: 110, gives: 'frost' },
      /** Without it no tower goes past level 2. */
      masonry: { name: 'Masonry', price: 150, gives: null },
    } satisfies Record<Tech, { name: string; price: number; gives: TowerKind | null }> as Record<Tech, { name: string; price: number; gives: TowerKind | null }>,
    /** Which towers it wants more of, per class it has recently faced. */
    fears: {
      goblin: { mortar: 1, frost: 0.6 }, brute: { frost: 1, archer: 0.8 }, imp: { archer: 0.7, frost: 0.5 },
      jelly: { mortar: 1, frost: 0.4 }, bat: { archer: 1.4 }, thief: { archer: 0.6, mortar: 0.3 },
    } satisfies Record<CardKind, Partial<Record<TowerKind, number>>> as Record<CardKind, Partial<Record<TowerKind, number>>>,
    /** Seconds after which a batch has half slipped its mind. */
    memory: 20,
    /** A free pad is this much more tempting than an upgrade. */
    expansion: 1.5,
    /** Seconds it thinks before it settles on the next plan. */
    pause: 1.5,
    buildTime: 2.6,
    wagon: { hp: 700, speed: 3.4 },
  },

  lane: {
    halfWidth: 2.9,
    /** Where on the lane the wall and its gate stand. */
    gateAt: 42.5,
    /**
     * The rift in the road the horde is summoned through: a disc this wide around this point of
     * the lane. The surge is how hard a batch bursts out of it.
     */
    rift: { at: 2.8, radius: 2.6, surge: 9 },
    /** x, z. The first point is just behind the rift; the last is the castle door. */
    points: [
      [-4, 25], [-5, 19.5], [-1, 14.5], [4.6, 10.5], [5, 4.8], [0, 0.6],
      [-4.8, -3.8], [-4.6, -10], [-0.8, -14.5], [0, -20],
    ] as [number, number][],
  },

  /** Woods worth foraging, off the road: distance along the lane, and side. */
  groves: [{ at: 9, side: 8 }, { at: 12, side: -8 }, { at: 27, side: 7 }],

  /** Fixed tower pads: distance along the lane, and side (positive = right of travel). */
  pads: [
    { at: 13.5, side: 4.6 },
    { at: 26.5, side: -4.6 },
    { at: 35.4, side: 4.6 },
    { at: 20.5, side: 4.6 },
    { at: 31.5, side: 4.6 },
    { at: 8.0, side: -4.6 },
    { at: 37.2, side: -4.6 },
    { at: 48.5, side: -4.6 },
    { at: 50.5, side: 4.6 },
  ],
};
