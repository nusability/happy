import { CONFIG, type CardKind } from '../config.ts';
import { shuffle, type Rng } from './rng.ts';

export interface Slot {
  card: CardKind;
  /** Seconds until playable. */
  wait: number;
}

/** The conveyor: three slots and a preview, dealt from a shuffled bag. */
export class Hand {
  readonly slots: Slot[];
  next: CardKind;
  private bag: CardKind[] = [];
  private readonly rng: Rng;

  constructor(rng: Rng) {
    this.rng = rng;
    this.slots = Array.from({ length: CONFIG.hand.slots }, () => ({ card: this.draw(), wait: 0 }));
    this.next = this.draw();
  }

  step(dt: number): void {
    for (const slot of this.slots) slot.wait = Math.max(0, slot.wait - dt);
  }

  /** Takes the card and cycles the next one in. Null while the slot is still refilling. */
  play(index: number): CardKind | null {
    const slot = this.slots[index];
    if (slot.wait > 0) return null;
    const played = slot.card;
    slot.card = this.next;
    slot.wait = CONFIG.hand.refill;
    this.next = this.draw();
    return played;
  }

  private draw(): CardKind {
    if (this.bag.length === 0) this.bag = shuffle([...CONFIG.hand.bag], this.rng);
    return this.bag.pop()!;
  }
}
