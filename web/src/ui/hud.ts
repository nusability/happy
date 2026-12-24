import { CONFIG, type CardKind } from '../config.ts';
import type { SimEvent } from '../sim/events.ts';
import type { Match } from '../sim/match.ts';
import type { Insets } from '../view/stage.ts';

export interface HudActions {
  play(slot: number): void;
  deployBoss(): void;
  upgradeBoss(): void;
  restart(): void;
}

const BANNER_TIME = 1300;
/** The castle gets to fall before the result covers it. */
const RESULT_DELAY = { won: 1500, lost: 350 };

const TEMPLATE = (portraits: Record<CardKind | 'boss', string>) => `
<header>
  <div class="castle" role="img" aria-label="Castle health">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 7l5 4 5-7 5 7 5-4-2 12H4z"/></svg>
    <div class="track"><i data-castle-lag></i><i data-castle></i><b data-castle-text></b></div>
  </div>
  <div class="timer" data-timer></div>
</header>
<div class="count"><b data-count></b><span>in the field</span></div>
<p class="banner" data-banner role="status"></p>
<p class="hint" data-hint>Tap a card to unleash the horde!</p>
<footer data-footer>
  <div class="pressure" data-pressure>
    <div class="track"><i data-pressure-fill></i><u style="left:${CONFIG.pressure.rallyAt * 100}%"></u><u style="left:${CONFIG.pressure.frenzyAt * 100}%"></u><b data-pressure-text></b></div>
  </div>
  <div class="deck">
    <div class="boss" data-boss>
      <button id="boss_upgrade_button" data-upgrade><span data-upgrade-text></span></button>
      <button id="boss_deploy_button" data-deploy>
        <i class="charge" data-charge></i>
        <img src="${portraits.boss}" alt="">
        <span class="stars" data-stars></span>
        <strong data-boss-text></strong>
      </button>
    </div>
    ${Array.from({ length: CONFIG.hand.slots }, (_, i) => `
    <button class="card" id="hand_card_${i + 1}_button" data-card>
      <em></em><img alt=""><strong></strong><small></small><i class="wait"></i>
    </button>`).join('')}
    <div class="next"><span>Next</span><img data-next alt=""></div>
  </div>
</footer>
<section class="result" data-result hidden>
  <h1 data-result-title></h1>
  <p data-result-text></p>
  <button id="result_restart_button" data-restart>Restart</button>
</section>`;

/** The DOM layer. Reads the match every frame, and touches the DOM only where something changed. */
export class Hud {
  private readonly root: HTMLElement;
  private readonly portraits: Record<CardKind | 'boss', string>;
  private readonly cards: HTMLButtonElement[];
  private readonly last = new Map<string, string | number | boolean>();
  private bannerTimer = 0;
  private resultTimer = 0;

  constructor(root: HTMLElement, portraits: Record<CardKind | 'boss', string>, actions: HudActions) {
    this.root = root;
    this.portraits = portraits;
    root.innerHTML = TEMPLATE(portraits);
    this.cards = [...root.querySelectorAll<HTMLButtonElement>('[data-card]')];
    this.cards.forEach((card, i) => press(card, () => actions.play(i)));
    press(this.el('deploy'), actions.deployBoss);
    press(this.el('upgrade'), actions.upgradeBoss);
    press(this.el('restart'), actions.restart);
    addEventListener('keydown', (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const slot = Number(e.key) - 1;
      if (slot >= 0 && slot < CONFIG.hand.slots) actions.play(slot);
      else if (e.key === 'b') actions.deployBoss();
      else if (e.key === 'u') actions.upgradeBoss();
      else if (e.key === 'r') actions.restart();
    });
  }

  insets(): Insets {
    return {
      top: this.root.querySelector('header')!.getBoundingClientRect().bottom / innerHeight,
      bottom: 1 - this.el('footer').getBoundingClientRect().top / innerHeight,
    };
  }

  reset(): void {
    clearTimeout(this.resultTimer);
    clearTimeout(this.bannerTimer);
    this.el('result').hidden = true;
    this.el('banner').className = 'banner';
  }

  update(match: Match): void {
    for (const event of match.events) this.announce(event, match);
    const { defense, hand, boss, horde, pressure } = match;
    const castle = defense.castleHp / CONFIG.castle.hp;
    this.set('castle', Math.ceil(castle * 500) / 500, (v) => {
      this.el('castle').style.transform = this.el('castle-lag').style.transform = `scaleX(${v})`;
    });
    this.set('castleText', Math.ceil(defense.castleHp / 100), (v) => { this.el('castle-text').textContent = (Number(v) * 100).toLocaleString('en'); });
    const seconds = Math.ceil(match.timeLeft);
    this.set('timer', seconds, () => {
      this.el('timer').textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      this.el('timer').classList.toggle('final', seconds <= CONFIG.match.finalSeconds);
    });
    this.set('count', horde.count, (v) => { this.el('count').textContent = `x${v}`; });
    this.set('hint', match.phase === 'ready', (v) => { this.el('hint').hidden = !v; });

    this.set('pressure', Math.round(pressure * 200) / 200, (v) => { this.el('pressure-fill').style.transform = `scaleX(${v})`; });
    this.set('mood', match.frenzy ? 'frenzy' : match.rallying ? 'rally' : '', (v) => {
      this.el('pressure').className = `pressure ${v}`;
      this.el('pressure-text').textContent = v === 'frenzy' ? 'FRENZY! Faster and stronger' : v === 'rally' ? 'The kingdom rallies! Send more!' : 'Pressure';
    });

    hand.slots.forEach((slot, i) => {
      const card = this.cards[i];
      this.set(`card${i}`, slot.card, () => {
        const { name, role, count } = CONFIG.cards[slot.card];
        card.dataset.kind = slot.card;
        card.querySelector('em')!.textContent = `x${count}`;
        card.querySelector('img')!.src = this.portraits[slot.card];
        card.querySelector('strong')!.textContent = name;
        card.querySelector('small')!.textContent = role;
      });
      this.set(`ready${i}`, slot.wait === 0, (ready) => {
        card.classList.toggle('waiting', !ready);
        card.setAttribute('aria-disabled', String(!ready));
      });
      this.set(`wait${i}`, Math.round((slot.wait / CONFIG.hand.refill) * 100) / 100, (v) => {
        card.querySelector<HTMLElement>('.wait')!.style.transform = `scaleY(${v})`;
      });
    });
    this.set('next', hand.next, () => { this.el<HTMLImageElement>('next').src = this.portraits[hand.next]; });

    const { maxTier } = CONFIG.boss;
    this.set('charge', Math.round(boss.charge * 100) / 100, (v) => { this.el('charge').style.transform = `scaleY(${v})`; });
    this.set('tier', boss.tier, () => {
      this.el('stars').textContent = '★'.repeat(boss.tier) + '☆'.repeat(maxTier - boss.tier);
      this.el('boss').dataset.tier = String(boss.tier);
    });
    this.set('bossText', boss.ready ? 'DEPLOY' : `${Math.ceil(boss.secondsLeft)}s`, (v) => { this.el('boss-text').textContent = String(v); });
    this.set('bossReady', boss.ready, (ready) => {
      this.el('boss').classList.toggle('ready', Boolean(ready));
      this.el('deploy').setAttribute('aria-disabled', String(!ready));
      this.el('deploy').setAttribute('aria-label', 'Deploy boss');
    });
    this.set('upgrade', `${boss.canUpgrade}${boss.tier}`, () => {
      this.el('upgrade').setAttribute('aria-disabled', String(!boss.canUpgrade));
      this.el('upgrade-text').textContent = boss.tier === maxTier ? 'MAX' : `+1 Tier\n${CONFIG.boss.chargeTime}s more`;
    });
  }

  private announce(e: SimEvent, match: Match): void {
    if (e.type === 'frenzy') this.banner('FRENZY!', 'hot');
    else if (e.type === 'rally') this.banner('Kingdom rallies!', 'cold');
    else if (e.type === 'gateDown') this.banner('Gate smashed!', 'hot');
    else if (e.type === 'spawn' && e.kind === 'boss') this.banner('Boss unleashed!', 'hot');
    else if (e.type === 'over') this.result(e.won, match);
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

  private result(won: boolean, match: Match): void {
    const left = Math.ceil((match.defense.castleHp / CONFIG.castle.hp) * 100);
    this.el('result').className = `result ${won ? 'won' : 'lost'}`;
    this.el('result-title').textContent = won ? 'Down with the crown!' : 'The kingdom stands';
    this.el('result-text').textContent = won
      ? `Castle flattened with ${Math.ceil(match.timeLeft)}s to spare by a horde of ${match.deployed}.`
      : `Out of time with ${left}% of the castle left. ${match.deployed} monsters gave it a go.`;
    this.resultTimer = window.setTimeout(() => { this.el('result').hidden = false; }, won ? RESULT_DELAY.won : RESULT_DELAY.lost);
  }

  private el<T extends HTMLElement = HTMLElement>(name: string): T {
    return this.root.querySelector<T>(`[data-${name}]`)!;
  }

  private set(key: string, value: string | number | boolean, apply: (value: string | number | boolean) => void): void {
    if (this.last.get(key) === value) return;
    this.last.set(key, value);
    apply(value);
  }
}

/** Acts on touch-down, not on release. A click with no pointer behind it is the keyboard's. */
function press(button: HTMLElement, action: () => void): void {
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (button.getAttribute('aria-disabled') === 'true') return;
    button.classList.remove('pressed');
    void button.offsetWidth;
    button.classList.add('pressed');
    action();
  });
  button.addEventListener('click', (e) => { if (e.detail === 0) action(); });
}
