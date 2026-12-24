import type { Tech, TowerKind, UnitKind } from '../config.ts';

/** What happened in the simulation, for the view to make a fuss about. It never flows back. */
export type SimEvent =
  | { type: 'spawn'; kind: UnitKind }
  | { type: 'hit'; x: number; z: number; amount: number }
  | { type: 'death'; kind: UnitKind; x: number; z: number; vx: number; vz: number; scale: number }
  | { type: 'explosion'; source: 'mortar' | 'imp'; x: number; z: number; radius: number; amount: number }
  | { type: 'slam'; x: number; z: number; radius: number }
  | { type: 'shot'; pad: number }
  | { type: 'frost'; x: number; z: number; radius: number; pad: number }
  | { type: 'buildStart'; pad: number }
  | { type: 'buildDone'; pad: number; kind: TowerKind; level: number }
  | { type: 'towerDown'; x: number; z: number }
  | { type: 'gateDown' }
  | { type: 'research'; tech: Tech }
  | { type: 'wagonOut' }
  | { type: 'wagonRobbed'; x: number; z: number }
  /** Gold for the horde. */
  | { type: 'loot'; x: number; z: number; amount: number }
  | { type: 'bought'; what: UnitKind }
  | { type: 'over'; won: boolean };
