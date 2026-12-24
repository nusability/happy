import { CONFIG, type CardKind, type TargetKind } from '../config.ts';
import type { Hint, Match } from '../sim/match.ts';
import type { Portraits } from '../view/portraits.ts';
import { press, Watcher } from './dom.ts';

export type Locate = (x: number, y: number, z: number) => { x: number; y: number };

/** Half a badge, in pixels, plus a little air to the edge of the screen. */
const INSET = 17;
/** The tappable area over what the badge is about: its size, and how far up from the ground its middle is. */
const TAP = { w: 46, h: 56, up: 1.3 };
const NAMES: Record<TargetKind, string> = {
  archer: 'gets past archers best', mortar: 'gets past mortars best', frost: 'gets past frost towers best',
  gate: 'breaks the gate best', castle: 'hurts the castle most', wagon: 'robs gold wagons',
};

interface Shown { badge: HTMLElement; tap: HTMLButtonElement; kind: TargetKind; watch: Watcher }

/**
 * The small badges on the field: a face at the foot of each tower, wagon and wall saying who handles it
 * best. A hint, not an order: tapping one, or the thing it belongs to, plays that class's card.
 */
export class Badges {
  private readonly root: HTMLElement;
  private readonly portraits: Portraits;
  private readonly play: (kind: CardKind) => void;
  private readonly locate: Locate;
  private readonly shown = new Map<string, Shown>();

  constructor(root: HTMLElement, portraits: Portraits, play: (kind: CardKind) => void, locate: Locate) {
    this.root = root;
    this.portraits = portraits;
    this.play = play;
    this.locate = locate;
  }

  clear(): void {
    this.shown.clear();
    this.root.replaceChildren();
  }

  update(match: Match): void {
    const hints = match.over ? [] : match.hints();
    for (const [key, { badge, tap, kind }] of this.shown) {
      // A pad can come back as a different tower, which wants a different badge.
      if (hints.some((h) => h.key === key && h.kind === kind)) continue;
      badge.remove();
      tap.remove();
      this.shown.delete(key);
    }
    for (const hint of hints) {
      let entry = this.shown.get(hint.key);
      if (!entry) this.shown.set(hint.key, entry = this.create(hint));
      const { badge, tap, watch } = entry;
      const at = this.locate(hint.badge.x, 0, hint.badge.z);
      const x = Math.max(INSET, Math.min(innerWidth - INSET, at.x));
      watch.on('at', `${Math.round(x)}px ${Math.round(at.y)}px`, (v) => { badge.style.translate = v; });
      const over = this.locate(hint.x, TAP.up, hint.z);
      watch.on('tap', `${Math.round(over.x - TAP.w / 2)}px ${Math.round(over.y - TAP.h / 2)}px`, (v) => { tap.style.translate = v; });
      watch.on('owned', match.roster.owns(hint.card), (v) => { badge.classList.toggle('locked', !v); });
    }
  }

  private create(hint: Hint): Shown {
    const tap = document.createElement('button');
    tap.className = 'tap';
    tap.style.width = `${TAP.w}px`;
    tap.style.height = `${TAP.h}px`;
    tap.setAttribute('aria-label', `${CONFIG.cards[hint.card].name}: ${NAMES[hint.kind]}`);
    const badge = document.createElement('div');
    badge.className = 'badge';
    badge.id = `badge_${hint.key}`;
    badge.dataset.kind = hint.card;
    badge.innerHTML = `<img src="${this.portraits[hint.card]}" alt="">`;
    for (const part of [tap, badge]) press(part, () => this.play(hint.card));
    this.root.append(tap, badge);
    return { badge, tap, kind: hint.kind, watch: new Watcher() };
  }
}
