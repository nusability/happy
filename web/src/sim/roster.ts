import { CONFIG, type CardKind } from '../config.ts';
import type { Level } from '../levels.ts';

/** The horde's side of the economy: what it owns, what that costs, and what is recharged. */
export class Roster {
  gold: number;
  /** 0: not bought yet. */
  bossTier = 0;
  /** Every class of the level, in the order its cards are laid out. */
  readonly cards: CardKind[];
  readonly sellsBoss: boolean;
  /** Whether gold is of any use in this level. */
  readonly sells: boolean;
  private readonly owned: Set<CardKind>;
  /** What the rift has in store, shared by all classes. The fraction is the charge being filled. */
  charges = CONFIG.rift.charges;
  private bossWait = 0;

  constructor(level: Level) {
    this.gold = level.gold;
    this.cards = [...level.owned, ...level.shop];
    this.owned = new Set(level.owned);
    this.sellsBoss = level.boss;
    this.sells = level.boss || level.shop.length > 0;
  }

  step(dt: number): void {
    this.bossWait = Math.max(0, this.bossWait - dt);
    this.charges = Math.min(CONFIG.rift.charges, this.charges + dt / CONFIG.rift.refill);
  }

  owns(kind: CardKind): boolean { return this.owned.has(kind); }
  has(kind: CardKind): boolean { return this.cards.includes(kind); }

  /** 0 = ready, 1 = just used. */
  waitShare(key: CardKind | 'boss'): number {
    return key === 'boss' ? this.bossWait / CONFIG.boss.recharge : Math.max(0, 1 - this.charges);
  }
  ready(key: CardKind | 'boss'): boolean {
    return (key === 'boss' ? this.bossTier > 0 : this.owned.has(key)) && this.waitShare(key) === 0;
  }

  /** Price of the next boss tier, or null at the top. */
  get bossPrice(): number | null { return CONFIG.boss.priceByTier[this.bossTier] ?? null; }

  spend(key: CardKind | 'boss'): void {
    if (key === 'boss') this.bossWait = CONFIG.boss.recharge;
    else this.charges--;
  }

  buy(kind: CardKind): boolean {
    const { price } = CONFIG.cards[kind];
    if (this.owned.has(kind) || !this.has(kind) || this.gold < price) return false;
    this.gold -= price;
    this.owned.add(kind);
    return true;
  }

  buyBossTier(): boolean {
    const price = this.bossPrice;
    if (!this.sellsBoss || price === null || this.gold < price) return false;
    this.gold -= price;
    this.bossTier++;
    return true;
  }
}
