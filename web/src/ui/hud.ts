import { CONFIG, type CardKind, type Tech } from '../config.ts';
import { LEVELS, type Level } from '../levels.ts';
import type { SimEvent } from '../sim/events.ts';
import type { FieldTarget, Match } from '../sim/match.ts';
import type { Portraits } from '../view/portraits.ts';
import type { Insets } from '../view/stage.ts';
import { FieldCards, type Locate } from './fieldCards.ts';
import { coin, press, Watcher } from './dom.ts';

export interface HudActions {
  /** Sends the class, up the road or at a target; buys it first if it isn't owned yet. */
  play(kind: CardKind, target?: FieldTarget): void;
  playBoss(): void;
  buyBossTier(): void;
  restart(): void;
  chooseLevel(index: number): void;
}

const BANNER_TIME = 1300;
/** The castle gets to fall before the result covers it. */
const RESULT_DELAY = { won: 1500, lost: 350 };
const TECH_ART: Record<Tech, keyof Portraits> = { gunpowder: 'mortar', frostcraft: 'frost', masonry: 'masonry' };
const TOWER_NAMES = { archer: 'Archers', mortar: 'Mortar', frost: 'Frost' };

const TEMPLATE = `
<header>
  <div class="castle" role="img" aria-label="Castle health">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 7l5 4 5-7 5 7 5-4-2 12H4z"/></svg>
    <div class="track"><i data-castle-lag></i><i data-castle></i><b data-castle-text></b></div>
  </div>
  <div class="timer" data-timer></div>
</header>
<div class="count"><b data-count></b><span>in the field</span></div>
<aside class="kingdom" data-kingdom aria-label="The kingdom’s plans">
  <div class="kingdom-gold">${coin}<b data-kingdom-gold></b></div>
  <div class="plan" data-plan><img data-plan-art alt=""><div><span data-plan-text></span><div class="track"><i data-plan-fill></i></div></div></div>
  <div class="techs" data-techs></div>
</aside>
<div data-field></div>
<p class="banner" data-banner role="status"></p>
<section class="intro" data-intro>
  <h2 data-intro-title></h2><p data-intro-text></p><nav class="levels" data-levels aria-label="Levels"></nav>
</section>
<footer data-footer>
  <div class="ledge"><div class="purse" data-purse>${coin}<b data-gold></b></div><p class="tip" data-tip role="status"></p></div>
  <div class="deck" data-deck></div>
</footer>
<section class="result" data-result hidden>
  <h1 data-result-title></h1>
  <p data-result-text></p>
  <div class="choices">
    <button id="result_next_button" data-next>Next level</button>
    <button id="result_restart_button" data-restart>Restart</button>
  </div>
  <nav class="levels" data-levels aria-label="Levels"></nav>
</section>`;

/** The DOM layer. Reads the match every frame, and touches the DOM only where something changed. */
export class Hud {
  private readonly root: HTMLElement;
  private readonly portraits: Portraits;
  private readonly actions: HudActions;
  private readonly field: FieldCards;
  private readonly watch = new Watcher();
  private match!: Match;
  private bannerTimer = 0;
  private resultTimer = 0;

  constructor(root: HTMLElement, portraits: Portraits, actions: HudActions, locate: Locate) {
    this.root = root;
    this.portraits = portraits;
    this.actions = actions;
    root.innerHTML = TEMPLATE;
    this.field = new FieldCards(this.el('field'), portraits, actions.play, locate);
    press(this.el('restart'), actions.restart);
    press(this.el('next'), () => actions.chooseLevel(LEVELS.indexOf(this.match.level) + 1));
    for (const nav of root.querySelectorAll('[data-levels]')) {
      LEVELS.forEach((level, i) => {
        const button = document.createElement('button');
        button.textContent = String(i + 1);
        button.setAttribute('aria-label', `Level ${i + 1}: ${level.name}`);
        press(button, () => actions.chooseLevel(i));
        nav.append(button);
      });
    }
    addEventListener('keydown', (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const kind = this.match.roster.cards[Number(e.key) - 1];
      if (kind) actions.play(kind);
      else if (e.key === 'b') actions.playBoss();
      else if (e.key === 'u') actions.buyBossTier();
      else if (e.key === 'r') actions.restart();
    });
  }

  insets(): Insets {
    return {
      top: this.root.querySelector('header')!.getBoundingClientRect().bottom / innerHeight,
      bottom: 1 - this.el('footer').getBoundingClientRect().top / innerHeight,
    };
  }

  /** Where flying coins land. */
  purse(): { x: number; y: number } {
    const box = this.el('purse').getBoundingClientRect();
    return { x: box.left + 16, y: box.top + box.height / 2 };
  }

  reset(match: Match): void {
    this.match = match;
    clearTimeout(this.resultTimer);
    clearTimeout(this.bannerTimer);
    this.watch.clear();
    this.field.clear();
    this.el('result').hidden = true;
    this.el('banner').className = 'banner';
    this.layDeck(match);
    const { level, commander } = match;
    const index = LEVELS.indexOf(level);
    this.el('intro-title').textContent = `${index + 1}. ${level.name}`;
    this.el('intro-text').textContent = level.intro;
    for (const nav of this.root.querySelectorAll('[data-levels]')) {
      [...nav.children].forEach((b, i) => (i === index ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
    }
    this.el('kingdom').hidden = !commander.active;
    // Makes room for the kingdom's panel, which hangs over its corner.
    this.el('intro').classList.toggle('beside', commander.active);
    this.el('purse').hidden = !level.shop.length && !level.boss;
    this.el('techs').innerHTML = commander.tree.map((t) => `<img src="${this.portraits[TECH_ART[t]]}" alt="${CONFIG.commander.techs[t].name}" data-tech="${t}">`).join('');
  }

  update(): void {
    const { match, watch } = this;
    for (const event of match.events) this.announce(event);
    const { defense, horde, level, roster } = match;
    watch.on('castle', Math.ceil((defense.castleHp / level.castleHp) * 500) / 500, (v) => {
      this.el('castle').style.transform = this.el('castle-lag').style.transform = `scaleX(${v})`;
    });
    watch.on('castleText', Math.ceil(defense.castleHp / 100), (v) => { this.el('castle-text').textContent = (v * 100).toLocaleString('en'); });
    watch.on('timer', Math.ceil(match.timeLeft), (s) => {
      this.el('timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      this.el('timer').classList.toggle('final', s <= CONFIG.match.finalSeconds);
    });
    watch.on('count', horde.count, (v) => { this.el('count').textContent = `x${v}`; });
    watch.on('intro', match.phase === 'ready', (v) => { this.el('intro').hidden = !v; this.el('count').parentElement!.hidden = v; });
    watch.on('gold', Math.floor(roster.gold), (v) => { this.el('gold').textContent = String(v); });
    this.updateTip();
    this.updateKingdom();
    this.updateDeck();
    this.field.update(match);
  }

  private updateTip(): void {
    const { match } = this;
    // Tips come in order: a later one waits even if the player is ahead of it.
    const tip = match.over ? undefined : match.level.tips.find((t) => !match.feats.has(t.until));
    this.watch.on('tip', tip?.text ?? '', (text) => {
      this.el('tip').textContent = text;
      this.root.dataset.points = tip?.points ?? '';
    });
  }

  private updateKingdom(): void {
    const { commander: c } = this.match;
    if (!c.active) return;
    this.watch.on('kingdomGold', Math.floor(c.gold), (v) => { this.el('kingdom-gold').textContent = String(v); });
    const { plan } = c;
    const text = !plan ? 'Thinking…' : plan.type === 'research' ? CONFIG.commander.techs[plan.tech].name : plan.level === 1 ? TOWER_NAMES[plan.kind] : `${TOWER_NAMES[plan.kind]} ${'★'.repeat(plan.level)}`;
    this.watch.on('plan', text, (v) => {
      this.el('plan-text').textContent = v;
      this.el('plan-art').hidden = !plan;
      if (plan) this.el<HTMLImageElement>('plan-art').src = this.portraits[plan.type === 'research' ? TECH_ART[plan.tech] : plan.kind];
    });
    this.watch.on('planFill', plan ? Math.round(Math.min(1, c.gold / plan.cost) * 50) / 50 : 0, (v) => { this.el('plan-fill').style.transform = `scaleX(${v})`; });
    this.watch.on('techs', c.known.size, () => {
      for (const img of this.el('techs').children as HTMLCollectionOf<HTMLElement>) img.classList.toggle('known', c.known.has(img.dataset.tech as Tech));
    });
  }

  private layDeck({ roster }: Match): void {
    const deck = this.el('deck');
    deck.innerHTML = roster.cards.map((kind, i) => {
      const { name, count, price } = CONFIG.cards[kind];
      return `<button class="card" id="hand_${kind}_button" data-kind="${kind}" aria-label="${name}, key ${i + 1}">
        <img src="${this.portraits[kind]}" alt=""><em>x${count}</em><strong>${name}</strong><i class="wait"></i><span class="price">${coin}${price}</span></button>`;
    }).join('') + (roster.sellsBoss ? `<div class="boss">
        <button id="boss_upgrade_button" data-boss-buy><span class="price">${coin}<span data-boss-price></span></span></button>
        <button class="card" id="hand_boss_button" data-kind="boss" aria-label="Boss, key B">
          <img src="${this.portraits.boss}" alt=""><strong data-boss-name></strong><i class="wait"></i></button></div>` : '');
    for (const kind of roster.cards) press(deck.querySelector(`#hand_${kind}_button`)!, () => this.actions.play(kind));
    if (!roster.sellsBoss) return;
    press(this.el('boss-buy'), this.actions.buyBossTier);
    press(deck.querySelector('#hand_boss_button')!, this.actions.playBoss);
  }

  private updateDeck(): void {
    const { roster } = this.match;
    for (const kind of [...roster.cards, ...(roster.sellsBoss ? (['boss'] as const) : [])]) {
      const card = () => this.root.querySelector<HTMLElement>(`#hand_${kind}_button`)!;
      const owned = kind === 'boss' ? roster.bossTier > 0 : roster.owns(kind);
      const affordable = kind !== 'boss' && !owned && roster.gold >= CONFIG.cards[kind].price;
      this.watch.on(`state-${kind}`, `${owned ? 'owned' : 'locked'} ${affordable ? 'affordable' : ''} ${roster.ready(kind) ? 'ready' : ''}`, (v) => {
        card().className = `card ${v}`;
        card().setAttribute('aria-disabled', String(!roster.ready(kind) && !affordable));
      });
      this.watch.on(`wait-${kind}`, Math.round(roster.waitShare(kind) * 50) / 50, (v) => {
        card().querySelector<HTMLElement>('.wait')!.style.transform = `scaleY(${v})`;
      });
    }
    if (!roster.sellsBoss) return;
    this.watch.on('bossTier', roster.bossTier, (tier) => {
      this.el('boss-name').textContent = tier ? '★'.repeat(tier) : 'Boss';
      this.el('boss-price').textContent = roster.bossPrice === null ? 'Max' : String(roster.bossPrice);
      this.el('boss-buy').setAttribute('aria-label', tier ? `Upgrade boss to tier ${tier + 1}` : 'Buy the boss');
    });
    this.watch.on('bossAffordable', roster.bossPrice !== null && roster.gold >= roster.bossPrice, (v) => {
      this.el('boss-buy').classList.toggle('affordable', v);
      this.el('boss-buy').setAttribute('aria-disabled', String(!v));
    });
  }

  private announce(e: SimEvent): void {
    if (e.type === 'gateDown') this.banner('Gate smashed!', 'hot');
    else if (e.type === 'spawn' && e.kind === 'boss') this.banner('Boss unleashed!', 'hot');
    else if (e.type === 'wagonRobbed') this.banner('Robbed!', 'gold');
    else if (e.type === 'research') this.banner(`They learned ${CONFIG.commander.techs[e.tech].name}`, 'cold');
    else if (e.type === 'over') this.result(e.won);
  }

  private banner(text: string, tone: string): void {
    const banner = this.el('banner');
    clearTimeout(this.bannerTimer);
    banner.className = 'banner';
    void banner.offsetWidth; // restarts the animation
    banner.textContent = text;
    banner.className = `banner show ${tone}`;
    this.bannerTimer = window.setTimeout(() => { banner.className = 'banner'; }, BANNER_TIME);
  }

  private result(won: boolean): void {
    const { match } = this;
    const last = LEVELS.indexOf(match.level) === LEVELS.length - 1;
    const left = Math.ceil((match.defense.castleHp / match.level.castleHp) * 100);
    this.el('result').className = `result ${won ? 'won' : 'lost'}`;
    this.el('result-title').textContent = won ? (last ? 'Down with the crown!' : 'Castle flattened!') : 'The kingdom stands';
    this.el('result-text').textContent = won
      ? `${Math.ceil(match.timeLeft)}s to spare, by a horde of ${match.deployed}.`
      : `Out of time with ${left}% of the castle left. ${this.advice(match.level)}`;
    this.el('next').hidden = !won || last;
    this.resultTimer = window.setTimeout(() => { this.el('result').hidden = false; }, won ? RESULT_DELAY.won : RESULT_DELAY.lost);
  }

  /** The most useful thing the player didn't do. */
  private advice(level: Level): string {
    const { feats } = this.match;
    if (!feats.has('fieldSend')) return 'Try the cards beside the towers: each shows what beats it.';
    if (level.groves.length && !feats.has('forage')) return 'The golden woods are full of money.';
    if (level.shop.length && !feats.has('buy')) return 'Your gold buys new monsters.';
    if (level.gateHp && !feats.has('gateDown')) return 'Sappers make short work of a gate.';
    if (level.shop.includes('jelly')) return 'Splitters do the most damage to a castle.';
    return 'Never let a card sit ready: send the next batch.';
  }

  private el<T extends HTMLElement = HTMLElement>(name: string): T {
    return this.root.querySelector<T>(`[data-${name}]`)!;
  }
}
