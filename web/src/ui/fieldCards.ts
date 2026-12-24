import { CONFIG, type CardKind, type TargetKind } from '../config.ts';
import type { FieldTarget, Match } from '../sim/match.ts';
import type { Portraits } from '../view/portraits.ts';
import { coin, press, Watcher } from './dom.ts';

export type Locate = (x: number, y: number, z: number) => { x: number; y: number };

const SIZE = { w: 50, h: 58 };
const MARGIN = 6;
/** Where a card hangs, in card widths from what it is about, so it never covers it. */
const HANG: Record<TargetKind, [number, number]> = {
  archer: [1, -0.2], mortar: [1, -0.2], frost: [1, -0.2], gate: [-1.5, 0.35], castle: [-2.3, 0], wagon: [0, -1.05], grove: [0, -0.15],
};
const NAMES: Record<TargetKind, string> = {
  archer: 'the archers', mortar: 'the mortar', frost: 'the frost tower', gate: 'the gate', castle: 'the castle', wagon: 'the gold wagon', grove: 'the golden woods',
};

interface Shown { button: HTMLButtonElement; target: FieldTarget; watch: Watcher }

/** The small cards beside whatever can be attacked, each showing the class that target fears most. */
export class FieldCards {
  private readonly root: HTMLElement;
  private readonly portraits: Portraits;
  private readonly play: (kind: CardKind, target: FieldTarget) => void;
  private readonly locate: Locate;
  private readonly shown = new Map<string, Shown>();

  constructor(root: HTMLElement, portraits: Portraits, play: (kind: CardKind, target: FieldTarget) => void, locate: Locate) {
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
    const targets = match.over ? [] : match.fieldTargets();
    for (const [key, { button, target }] of this.shown) {
      // A pad can come back as a different tower, which wants a different card.
      if (targets.some((t) => t.key === key && t.kind === target.kind)) continue;
      button.remove();
      this.shown.delete(key);
    }
    const placed: { x: number; y: number }[] = [];
    for (const target of targets) {
      let card = this.shown.get(target.key);
      if (!card) this.shown.set(target.key, card = this.create(target));
      card.target = target;
      const at = this.spot(target, placed);
      placed.push(at);
      const { button, watch } = card;
      watch.on('at', `${Math.round(at.x)}px ${Math.round(at.y)}px`, (v) => { button.style.translate = v; });
      const { roster } = match;
      const owned = roster.owns(target.card);
      const affordable = !owned && roster.gold >= CONFIG.cards[target.card].price;
      watch.on('state', `${owned ? 'owned' : 'locked'} ${affordable ? 'affordable' : ''} ${roster.ready(target.card) ? 'ready' : ''}`, (v) => {
        button.className = `card mini ${v}`;
        button.setAttribute('aria-disabled', String(!roster.ready(target.card) && !affordable));
      });
      watch.on('wait', Math.round(roster.waitShare(target.card) * 50) / 50, (v) => {
        button.querySelector<HTMLElement>('.wait')!.style.transform = `scaleY(${v})`;
      });
    }
  }

  private spot(target: FieldTarget, placed: { x: number; y: number }[]): { x: number; y: number } {
    const p = this.locate(target.x, 1.6, target.z);
    const [dx, dy] = HANG[target.kind];
    // Towers hang their card on the side away from the middle of the screen, off the road.
    const side = target.kind in CONFIG.towers && p.x < innerWidth / 2 ? -1 : 1;
    const at = { x: p.x + (dx * side - 0.5) * SIZE.w, y: p.y + (dy - 0.5) * SIZE.h };
    at.x = Math.max(MARGIN, Math.min(innerWidth - SIZE.w - MARGIN, at.x));
    for (const other of placed) {
      if (Math.abs(other.x - at.x) < SIZE.w + 4 && Math.abs(other.y - at.y) < SIZE.h + 4) at.y = other.y + (at.y < other.y ? -1 : 1) * (SIZE.h + 4);
    }
    return at;
  }

  private create(target: FieldTarget): Shown {
    const { name, price } = CONFIG.cards[target.card];
    const button = document.createElement('button');
    button.id = `field_${target.key}_button`;
    button.dataset.kind = target.card;
    button.setAttribute('aria-label', `${name} at ${NAMES[target.kind]}`);
    button.innerHTML = `<img src="${this.portraits[target.card]}" alt=""><i class="wait"></i><span class="price">${coin}${price}</span>`;
    this.root.append(button);
    const shown: Shown = { button, target, watch: new Watcher() };
    press(button, () => this.play(shown.target.card, shown.target));
    return shown;
  }
}
