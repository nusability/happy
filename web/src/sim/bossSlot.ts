import { CONFIG } from '../config.ts';

/** The boss button: charge it, then either cash it in or spend the charge on the next tier. */
export class BossSlot {
  tier = 1;
  /** 0..1. At 1 the current tier can be deployed. */
  charge = 0;

  get ready(): boolean { return this.charge >= 1; }
  get canUpgrade(): boolean { return this.ready && this.tier < CONFIG.boss.maxTier; }
  get secondsLeft(): number { return (1 - this.charge) * CONFIG.boss.chargeTime; }

  step(dt: number): void {
    this.charge = Math.min(1, this.charge + dt / CONFIG.boss.chargeTime);
  }

  /** The tier to spawn, or null while charging. */
  deploy(): number | null {
    if (!this.ready) return null;
    const { tier } = this;
    this.tier = 1;
    this.charge = 0;
    return tier;
  }

  upgrade(): boolean {
    if (!this.canUpgrade) return false;
    this.tier++;
    this.charge = 0;
    return true;
  }
}
