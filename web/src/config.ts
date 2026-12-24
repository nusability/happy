/**
 * Every tunable of the game. Distances are world units (a goblin is ~0.6 tall, the lane is
 * ~56 long), times are seconds, speeds are units per second.
 *
 * After changing a number, `npm run balance` shows what it does to win rate and match length.
 */

export type UnitKind = 'goblin' | 'brute' | 'imp' | 'jelly' | 'jellyling' | 'boss';
export type CardKind = 'goblin' | 'brute' | 'imp' | 'jelly';
export type TowerKind = 'archer' | 'mortar' | 'frost';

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
  /** What it breaks into when killed. */
  split?: { into: UnitKind; count: number };
}

export const CONFIG = {
  match: {
    duration: 90,
    /** Fixed simulation step. */
    step: 1 / 60,
    /** The clock turns red and pulses below this. */
    finalSeconds: 15,
  },

  units: {
    goblin: { hp: 16, speed: 4.9, dps: 5, radius: 0.24, scale: 0.8, knockback: 1, attacksTowers: true },
    brute: { hp: 190, speed: 2.5, dps: 15, radius: 0.43, scale: 1.15, knockback: 0.25, attacksTowers: true },
    imp: { hp: 26, speed: 6.4, dps: 0, radius: 0.25, scale: 0.85, knockback: 0.9, attacksTowers: false, detonate: { damage: 75 } },
    jelly: { hp: 48, speed: 3.5, dps: 7, radius: 0.34, scale: 1, knockback: 0.7, attacksTowers: true, split: { into: 'jellyling', count: 2 } },
    jellyling: { hp: 18, speed: 4.1, dps: 4, radius: 0.23, scale: 0.62, knockback: 1, attacksTowers: true },
    boss: { hp: 4200, speed: 2.5, dps: 0, radius: 1.3, scale: 2.7, knockback: 0, attacksTowers: false },
  } satisfies Record<UnitKind, UnitStats> as Record<UnitKind, UnitStats>,

  /** Hard ceiling on living units. A batch that would pass it is clipped. */
  maxUnits: 1600,

  cards: {
    goblin: { name: 'Goblins', role: 'Overwhelm', count: 100 },
    brute: { name: 'Brutes', role: 'Soak', count: 35 },
    imp: { name: 'Sappers', role: 'Breach', count: 45 },
    jelly: { name: 'Splitters', role: 'Multiply', count: 50 },
  } satisfies Record<CardKind, { name: string; role: string; count: number }>,

  hand: {
    slots: 3,
    /** One shuffled bag. It is emptied before it is refilled, so no class stays away for long. */
    bag: ['goblin', 'brute', 'imp', 'jelly'] as CardKind[],
    /** How long a slot's next card takes to become playable. */
    refill: 5,
  },

  /** The pressure bar: deploying fills it, idling drains it. */
  pressure: {
    start: 0.4,
    perCard: 0.2,
    perBoss: 0.35,
    drainPerSecond: 0.095,
    /** Above this the horde is in FRENZY. */
    frenzyAt: 0.7,
    frenzySpeed: 1.25,
    frenzyDamage: 1.3,
    /** Below this the kingdom RALLIES: it repairs the castle and builds faster. */
    rallyAt: 0.2,
    rallyRepairPerSecond: 180,
    rallyBuildSpeed: 2,
  },

  boss: {
    /** Seconds to charge tier 1. Each upgrade spends the charge and starts the next one. */
    chargeTime: 13,
    maxTier: 4,
    /** Indexed by tier - 1. */
    hpByTier: [1, 2.6, 5, 9],
    speedByTier: [1, 1.15, 1.3, 1.5],
    scaleByTier: [1, 1.22, 1.45, 1.75],
    slam: { interval: 1.5, reach: 4.2, damageByTier: [1400, 4200, 9500, 19000] },
    /** Horde units this close to a boss move faster and take less damage. */
    aura: { radius: 5.5, speed: 1.35, damageTaken: 0.6 },
  },

  gate: { hp: 26000 },
  castle: {
    hp: 250000,
    /** Archers on the battlements. */
    guard: { damage: 26, interval: 0.035, range: 10 },
  },

  towers: {
    archer: { hp: 1500, range: 9, damage: 24, interval: 0.13, flight: 0.22 },
    mortar: { hp: 1900, range: 13, damage: 95, interval: 2.2, flight: 1.15, radius: 2.7, knockback: 9 },
    frost: { hp: 1700, range: 5.8, damage: 9, interval: 2.4, slow: 0.45, slowTime: 1.7 },
  },
  towerLevels: {
    /** Indexed by level - 1. */
    hp: [1, 1.5, 2.2],
    damage: [1, 1.5, 2.1],
    interval: [1, 0.82, 0.68],
  },
  /** How many units may stop at one tower. The rest stream past it. */
  maxAttackersPerTower: 14,

  /** The enemy commander. */
  builder: {
    interval: 12,
    buildTime: 2.6,
    /** From these match times on, it starts this many jobs per interval. */
    jobs: [
      { from: 0, count: 1 },
      { from: 36, count: 2 },
      { from: 66, count: 3 },
    ],
    /** Chance to use a free pad rather than upgrade, when both are possible. */
    newTowerChance: 0.62,
    weights: { archer: 1, mortar: 0.9, frost: 0.75 } satisfies Record<TowerKind, number>,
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

  /** Fixed tower pads: distance along the lane, and side (positive = right of travel). */
  pads: [
    { at: 13.5, side: 4.6, start: 'archer' },
    { at: 26.5, side: -4.6, start: 'mortar' },
    { at: 35.4, side: 4.6, start: 'archer' },
    { at: 20.5, side: 4.6 },
    { at: 31.5, side: 4.6 },
    { at: 8.0, side: -4.6 },
    { at: 37.2, side: -4.6 },
    { at: 48.5, side: -4.6 },
    { at: 50.5, side: 4.6 },
  ] as { at: number; side: number; start?: TowerKind }[],
};
