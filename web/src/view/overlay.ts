import { CONFIG, type TowerKind } from '../config.ts';
import { lanePoint } from '../sim/lane.ts';
import type { Match } from '../sim/match.ts';
import { BOSS } from '../sim/horde.ts';
import { Kingdom, progress } from './kingdom.ts';
import type { Stage } from './stage.ts';

const COIN_TIME = 0.75;
const GOLD_PER_COIN = 5;
const MAX_COINS_PER_LOOT = 16;
const GLYPHS = '0123456789-+x!';
const GLYPH_SIZE = 64;
const MAX_NUMBERS = 70;
const NUMBER_LIFE = 0.85;
/** Damage to structures and bosses is dealt a sliver per step; it is shown summed up over this long. */
const TALLY_INTERVAL = 0.4;

interface Floating { text: string; x: number; y: number; z: number; drift: number; size: number; color: string; life: number }
interface Coin { fromX: number; fromY: number; midX: number; midY: number; life: number }
interface Atlas { image: HTMLCanvasElement; advance: number[]; cell: number }

/** The 2D layer over the scene: floating numbers, health bars and construction rings. */
export class Overlay {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly atlases = new Map<string, Atlas>();
  private numbers: Floating[] = [];
  private coins: Coin[] = [];
  /** Null until the first look at a match: there is nothing to compare with yet. */
  private tally: { in: number; castle: number; gate: number } | null = null;
  private purse = { x: 0, y: 0 };
  /** Each boss's health at the last tally, by slot and generation. */
  private readonly bossHp = new Map<number, number>();
  private ratio = 1;
  private readonly stage: Stage;
  private readonly portraits: Record<TowerKind, HTMLImageElement>;
  private readonly kingdom: Kingdom;

  constructor(canvas: HTMLCanvasElement, stage: Stage, kingdom: Kingdom, portraits: Record<TowerKind, HTMLImageElement>) {
    this.portraits = portraits;
    this.ctx = canvas.getContext('2d')!;
    this.stage = stage;
    this.kingdom = kingdom;
  }

  /** `purse` is where on screen the horde keeps its gold. */
  resize(purse: { x: number; y: number }): void {
    this.purse = purse;
    const { canvas } = this.ctx;
    this.ratio = Math.min(2, devicePixelRatio);
    canvas.width = this.stage.width * this.ratio;
    canvas.height = this.stage.height * this.ratio;
  }

  reset(): void {
    this.numbers = [];
    this.bossHp.clear();
    this.coins = [];
    this.tally = null;
  }

  /** Coins burst out of whatever paid, then fly home. */
  loot(amount: number, x: number, z: number): void {
    const from = this.stage.project(x, 1.5, z);
    const n = Math.min(MAX_COINS_PER_LOOT, Math.ceil(amount / GOLD_PER_COIN));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 20 + Math.random() * 45;
      this.coins.push({ fromX: from.x, fromY: from.y, midX: from.x + Math.cos(a) * r, midY: from.y + Math.sin(a) * r - 30, life: -i * 0.03 });
    }
  }

  number(amount: number, x: number, y: number, z: number, size: number, color: string): void {
    if (amount < 1) return;
    if (this.numbers.length >= MAX_NUMBERS) this.numbers.shift();
    this.numbers.push({ text: String(Math.round(amount)), x, y, z, size, color, life: 0, drift: (Math.random() - 0.5) * 34 });
  }

  draw(match: Match, dt: number): void {
    const { ctx } = this;
    const { defense: d, horde: h } = match;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.clearRect(0, 0, this.stage.width, this.stage.height);
    const unit = Math.max(0.8, Math.min(1.35, Math.min(this.stage.width, this.stage.height) / 480));

    for (const pad of d.pads) {
      const { tower } = pad;
      if (!tower) continue;
      const p = this.stage.project(pad.x, Kingdom.tipOf(tower.level), pad.z);
      if (tower.build) this.ring(p.x, p.y, 13 * unit, progress(tower));
      else {
        this.levelPips(p.x, p.y - 9 * unit, 4.5 * unit, tower.level);
        if (tower.hp < tower.maxHp) this.bar(p.x, p.y, 40 * unit, 6 * unit, tower.hp / tower.maxHp, '#38b6ff');
      }
    }
    this.charges(match, unit);
    this.plans(match, unit);
    if (d.gateHp > 0 && d.gateHp < match.level.gateHp) {
      const p = this.stage.project(this.kingdom.gateAt.x, 4, this.kingdom.gateAt.z);
      this.bar(p.x, p.y, 84 * unit, 9 * unit, d.gateHp / match.level.gateHp, '#38b6ff');
    }
    for (let i = 0; i < h.top; i++) {
      if (!h.alive[i] || h.kind[i] !== BOSS) continue;
      const p = this.stage.project(h.x[i], h.scaleOf(i) * 1.75, h.z[i]);
      if (this.tally && this.tally.in <= dt) {
        const before = this.bossHp.get(h.gen[i] * CONFIG.maxUnits + i) ?? h.maxHp[i];
        this.number(before - h.hp[i], h.x[i], h.scaleOf(i) * 1.4, h.z[i], 19, '#ffffff');
        this.bossHp.set(h.gen[i] * CONFIG.maxUnits + i, h.hp[i]);
      }
      this.bar(p.x, p.y, 62 * unit, 8 * unit, h.hp[i] / h.maxHp[i], '#ff2f6d');
    }

    this.count(match, dt);
    this.drawCoins(dt, unit);
    this.numbers = this.numbers.filter((n) => (n.life += dt) < NUMBER_LIFE);
    for (const n of this.numbers) {
      const t = n.life / NUMBER_LIFE;
      const p = this.stage.project(n.x, n.y, n.z);
      const pop = t < 0.15 ? 0.5 + (t / 0.15) * 0.8 : 1.3 - Math.min(0.3, (t - 0.15) * 1.6);
      this.text(n.text, p.x + n.drift * t, p.y - 46 * unit * (1 - (1 - t) ** 2), n.size * unit * pop, n.color, Math.min(1, (1 - t) * 3));
    }
  }

  private count({ defense: d }: Match, dt: number): void {
    this.tally ??= { in: TALLY_INTERVAL, castle: d.castleHp, gate: d.gateHp };
    this.tally.in -= dt;
    if (this.tally.in > 0) return;
    const spread = () => (Math.random() - 0.5) * 6;
    this.number(this.tally.castle - d.castleHp, this.kingdom.castleAt.x + spread(), 3.5, this.kingdom.castleAt.z, 25, '#ffd21f');
    this.number(this.tally.gate - d.gateHp, this.kingdom.gateAt.x + spread() / 2, 2.5, this.kingdom.gateAt.z, 22, '#ffd21f');
    this.tally = { in: TALLY_INTERVAL, castle: d.castleHp, gate: d.gateHp };
  }

  /** What the rift has in store, on the rift itself: a gem for each batch, the next one filling up. */
  private charges({ roster, over }: Match, unit: number): void {
    if (over) return;
    const { at, radius } = CONFIG.lane.rift;
    const { x, z } = lanePoint(at);
    const p = this.stage.project(x, 0, z);
    const below = this.stage.project(x, 0, z + radius).y - p.y;
    for (let i = 0; i < CONFIG.rift.charges; i++) {
      const cx = p.x + (i - (CONFIG.rift.charges - 1) / 2) * 24 * unit;
      const share = Math.max(0, Math.min(1, roster.charges - i));
      this.dial(cx, p.y + below + 16 * unit, 8 * unit, share, '#ff4fd8', share === 1 ? '#ff4fd8' : '#4a2d68');
    }
  }

  /** Where the kingdom means to build next: the tower it wants, ringed by how much of it is saved. */
  private plans({ commander: c, defense: d }: Match, unit: number): void {
    const mark = (pad: number, kind: TowerKind, share: number) => {
      const { x, z, tower } = d.pads[pad];
      const p = this.stage.project(x, tower ? Kingdom.tipOf(tower.level) + 2 : 0.8, z);
      const r = 15 * unit;
      this.dial(p.x, p.y, r, share, '#ffc928');
      this.ctx.drawImage(this.portraits[kind], p.x - r * 0.95, p.y - r * 1.05, r * 1.9, r * 1.9);
    };
    if (c.plan?.type === 'tower') mark(c.plan.pad, c.plan.kind, Math.min(1, c.gold / c.plan.cost));
    for (const { job } of c.wagons) if (job) mark(job.pad, job.kind, 1);
  }

  private levelPips(x: number, y: number, r: number, level: number): void {
    const { ctx } = this;
    for (let i = 0; i < level; i++) {
      const cx = x + (i - (level - 1) / 2) * r * 2.5;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        const d = k % 2 ? r * 0.55 : r * 1.25;
        ctx.lineTo(cx + Math.cos(a) * d, y + Math.sin(a) * d);
      }
      ctx.closePath();
      ctx.lineWidth = r * 0.7;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#1b1230';
      ctx.stroke();
      ctx.fillStyle = '#ffd21f';
      ctx.fill();
    }
  }

  private drawCoins(dt: number, unit: number): void {
    const { ctx, purse } = this;
    this.coins = this.coins.filter((c) => (c.life += dt) < COIN_TIME);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#1b1230';
    for (const c of this.coins) {
      if (c.life < 0) continue;
      const t = (c.life / COIN_TIME) ** 1.6;
      const u = 1 - t;
      const x = u * u * c.fromX + 2 * u * t * c.midX + t * t * purse.x;
      const y = u * u * c.fromY + 2 * u * t * c.midY + t * t * purse.y;
      ctx.beginPath();
      ctx.ellipse(x, y, 6 * unit * (0.35 + 0.65 * Math.abs(Math.cos(c.life * 14 + c.midX))), 6 * unit, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ffc928';
      ctx.fill();
      ctx.stroke();
    }
  }

  private bar(x: number, y: number, w: number, h: number, value: number, color: string): void {
    const { ctx } = this;
    const fill = (inset: number, width: number, style: string) => {
      ctx.fillStyle = style;
      ctx.beginPath();
      ctx.roundRect(x - w / 2 - inset, y - h / 2 - inset, Math.max(0, width) + inset * 2, h + inset * 2, h / 2 + inset);
      ctx.fill();
    };
    fill(2, w, '#1b1230');
    fill(0, w * Math.max(0.08, value), color);
  }

  private ring(x: number, y: number, r: number, value: number): void {
    const { ctx } = this;
    this.dial(x, y, r, value, '#38b6ff');
    // A hammer.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.7 + Math.sin(value * 40) * 0.35);
    ctx.fillStyle = '#a8693a';
    ctx.fillRect(-r * 0.08, -r * 0.3, r * 0.16, r * 0.85);
    ctx.fillStyle = '#3a4258';
    ctx.fillRect(-r * 0.36, -r * 0.5, r * 0.72, r * 0.32);
    ctx.restore();
  }

  private dial(x: number, y: number, r: number, value: number, color: string, face = '#ffffff'): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = face;
    ctx.fill();
    ctx.lineWidth = r * 0.42;
    ctx.strokeStyle = '#1b1230';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * value);
    ctx.lineWidth = r * 0.26;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  private text(text: string, x: number, y: number, size: number, color: string, alpha: number): void {
    const atlas = this.atlas(color);
    const k = size / GLYPH_SIZE;
    const glyphs = [...text].map((c) => GLYPHS.indexOf(c));
    let left = x - (glyphs.reduce((w, g) => w + atlas.advance[g], 0) * k) / 2;
    this.ctx.globalAlpha = alpha;
    for (const g of glyphs) {
      const pad = (atlas.cell - atlas.advance[g]) / 2;
      this.ctx.drawImage(atlas.image, g * atlas.cell, 0, atlas.cell, atlas.cell, left - pad * k, y - (atlas.cell * k) / 2, atlas.cell * k, atlas.cell * k);
      left += atlas.advance[g] * k;
    }
    this.ctx.globalAlpha = 1;
  }

  /** Outlined digits are slow to stroke, so each colour is drawn once and stamped from then on. */
  private atlas(color: string): Atlas {
    const known = this.atlases.get(color);
    if (known) return known;
    const cell = Math.ceil(GLYPH_SIZE * 1.4);
    const image = document.createElement('canvas');
    image.width = cell * GLYPHS.length;
    image.height = cell;
    const c = image.getContext('2d')!;
    c.font = `${GLYPH_SIZE}px "Lilita One"`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = 13;
    c.strokeStyle = '#1b1230';
    c.fillStyle = color;
    const advance = [...GLYPHS].map((glyph, i) => {
      c.strokeText(glyph, (i + 0.5) * cell, cell / 2);
      c.fillText(glyph, (i + 0.5) * cell, cell / 2);
      return c.measureText(glyph).width + 1;
    });
    const atlas = { image, advance, cell };
    this.atlases.set(color, atlas);
    return atlas;
  }
}
