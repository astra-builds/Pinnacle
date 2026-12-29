/**
 * The landing page story. One block per product in the sample data; each frame
 * arranges the same blocks to answer one question.
 */
import { BRANDS, brandBy, colourBy, styleBy, STYLES } from '../domain/catalogue.ts';
import { moneyShort as money } from '../domain/format.ts';
import type { Model } from '../domain/model.ts';
import { planDraft } from '../domain/plan.ts';
import { series, stockValue, sum, yearOnYear } from '../domain/summary.ts';
import type { SkuModel, SkuRecord, StockState } from '../domain/types.ts';

export type Tone = 'idle' | 'near' | 'short' | 'ok' | 'sitting' | 'pick' | 'faint';

/** Centre of the footprint, base height, and height. Footprint is 1 x 1. */
export interface Block {
  x: number;
  y: number;
  z: number;
  h: number;
  tone: Tone;
  /** Footprint scale; 0 takes the block off the stage. */
  s?: number;
  /** 0 to 1: how close to sold out. Tints the block and, with `beam`, lights it. */
  heat?: number;
  /** 0 to 1: a column of light rising from the top of the block. */
  beam?: number;
  /** The beam is white rather than orange. */
  white?: boolean;
  /** 0 to 1: how far into the narrowing code this block is still in play. */
  shade?: number;
}

export interface Label {
  text: string;
  sub?: string;
  x: number;
  y: number;
  z: number;
  /** Sit above the point instead of below it. */
  above?: boolean;
}

export interface View {
  az: number;
  el: number;
  /** Vertical field of view in degrees. */
  fov?: number;
  /** How thick the haze is, relative to the camera's distance. */
  fog?: number;
  /** Part of the screen the blocks should fill, as fractions of its size. */
  rect: [number, number, number, number];
}

export interface Frame {
  blocks: Block[];
  labels: Label[];
  /** Labels that belong to this frame alone. */
  extras?: Label[];
  view: View;
  /** 0 = dark stockroom, 1 = daylight. */
  light: number;
}

/** Spacing of the opening's stockroom floor; the scene draws its grid at the same pitch. */
export const HERO_PITCH = 1.95;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

type Stocked = Pick<SkuRecord, 'onHand' | 'incoming'> & { forecast: number[] };

/** Units on the shelf after `weeks` of forecast demand, counting deliveries due. */
export function stockAfter(sku: Stocked, weeks: number): number {
  let stock = sku.onHand;
  for (let w = 0; w < weeks; w++) {
    const due = sku.incoming?.days;
    if (due !== undefined && due > w * 7 && due <= (w + 1) * 7) stock += sku.incoming!.qty;
    stock = Math.max(0, stock - (sku.forecast[w] ?? 0));
  }
  return stock;
}

/** The same, part-way through a week. */
export function stockAtWeek(sku: Stocked, week: number): number {
  const low = Math.floor(week);
  const a = stockAfter(sku, low);
  const b = stockAfter(sku, low + 1);
  return a + (b - a) * (week - low);
}

export const soldOut = (stock: number) => stock < 0.5;
/** 0 with comfortable stock, 1 once sold out. */
const depletion = (stock: number) => clamp01((2.5 - stock) / 2);

const toneOf: Record<StockState, Tone> = { short: 'short', ok: 'ok', heavy: 'sitting' };

export function buildStory(model: Model) {
  const skus = model.skus;
  const n = skus.length;
  const draft = planDraft(model, {}, null);
  const stock = stockValue(skus);
  const sold = skus.map((s) => sum(s.history.slice(-12)));
  const maxSold = Math.max(...sold);
  const pick = draft.lines[0].sku;

  const caps = skus.map((s) => s.onHand).sort((a, b) => a - b);
  const cap = caps[Math.floor(n * 0.95)] || 1;

  // ---- 1. the alert: every product standing at the height of its stock ----
  const COLS = 24;
  const ROWS = Math.ceil(n / COLS);
  const spot = skus.map((_, i) => {
    const at = (i * 97) % n; // scatter neighbours; 97 shares no factor with 312
    return {
      x: ((at % COLS) - (COLS - 1) / 2) * HERO_PITCH,
      z: (Math.floor(at / COLS) - (ROWS - 1) / 2) * HERO_PITCH,
    };
  });
  const hero = (week: number): Block[] =>
    skus.map((s, i) => {
      const units = stockAtWeek(s, week);
      const flagged = s.state === 'short';
      const ramp = clamp01(week / 0.5);
      const heat = Math.max(flagged ? mix(1, 0.6, clamp01(week)) : 0, depletion(units) * ramp);
      const gone = week > 0 ? soldOut(units) : flagged;
      return {
        ...spot[i],
        y: 0,
        h: 0.14 + Math.sqrt(Math.min(units, cap) / cap) * 6.4,
        tone: gone ? 'short' : 'idle',
        heat,
        beam: heat,
      };
    });
  const field = hero(0);

  // ---- 2 to 4: brand, style, then colour by size ----
  const place = new Map<string, { x: number; z: number }>();
  const brandLabels: Label[] = [];
  const stylesOf = BRANDS.map((b) => STYLES.filter((s) => s.brand === b.code));
  const PITCH = 1.15;
  const widths = stylesOf.map((list) => Math.max(...list.map((s) => s.sizes.length)) * PITCH);
  const depths = stylesOf.map((list) => sum(list.map((s) => s.colours.length * PITCH + 1.6)) - 1.6);
  const total = sum(widths) + 3 * (BRANDS.length - 1);
  const deepest = Math.max(...depths);
  let x0 = -total / 2;
  BRANDS.forEach((brand, b) => {
    let z0 = -deepest / 2;
    for (const style of stylesOf[b]) {
      style.colours.forEach((colour, row) => {
        style.sizes.forEach((size, col) => {
          place.set(`${brand.code}-${style.code}-${colour}-${size}`, {
            x: x0 + col * PITCH + PITCH / 2,
            z: z0 + row * PITCH,
          });
        });
      });
      z0 += style.colours.length * PITCH + 1.6;
    }
    brandLabels.push({ text: brand.name, x: x0 + widths[b] / 2, y: 0, z: deepest / 2 + 1.4 });
    x0 += widths[b] + 3;
  });
  const at = (s: SkuModel) => place.get(s.code)!;

  // The address, narrowing: brand, then style, then colour, then the one size.
  const rankOf = (s: SkuModel) => {
    if (s === pick) return 0;
    if (s.brand !== pick.brand) return 4;
    if (s.style !== pick.style) return 3;
    return s.colour === pick.colour ? 1 : 2;
  };
  const ranks = skus.map(rankOf);
  const count = (test: (s: SkuModel) => boolean) => skus.filter(test).length;
  const scope = {
    counts: [
      n,
      count((s) => s.brand === pick.brand),
      count((s) => s.brand === pick.brand && s.style === pick.style),
      count((s) => s.brand === pick.brand && s.style === pick.style && s.colour === pick.colour),
      1,
    ],
    labels: [
      'products in the shop',
      `${brandBy.get(pick.brand)!.name} products`,
      `${styleBy.get(pick.style)!.name} products`,
      `in ${colourBy.get(pick.colour)!.name}`,
      `Size ${pick.size}. Just this one.`,
    ],
  };
  /** The narrowing at `f` stages in, 0 to 4. */
  const focused = (f: number): Block[] =>
    skus.map((s, i) => {
      const r = ranks[i];
      const depth = Math.max(0, Math.min(f, 4 - r));
      const lift = r === 0 ? clamp01(f - 3) : 0;
      return {
        ...at(s),
        y: lift * 4.6,
        h: 0.45 + depth * 0.34 + lift * 0.6,
        tone: r === 0 ? 'pick' : 'idle',
        shade: depth / 4,
        beam: r === 0 ? clamp01(f - 3.1) / 0.9 : 0,
        white: r === 0,
      };
    });
  const code = focused(4);
  const pickLabel: Label = { text: pick.code, x: at(pick).x, y: 8.2, z: at(pick).z };

  // The best sellers, chosen to stand well apart so their tags do not collide.
  const topSellers: number[] = [];
  for (const i of [...skus.keys()].sort((p, q) => sold[q] - sold[p])) {
    const near = topSellers.some((j) => Math.hypot(at(skus[i]).x - at(skus[j]).x, at(skus[i]).z - at(skus[j]).z) < 7);
    if (!near) topSellers.push(i);
    if (topSellers.length === 3) break;
  }
  const sales: Block[] = skus.map((s, i) => ({
    ...at(s),
    y: 0,
    h: 0.12 + (sold[i] / maxSold) * 8,
    tone: 'idle',
    shade: Math.pow(sold[i] / maxSold, 0.7),
    beam: topSellers.includes(i) ? 0.8 : 0,
    white: true,
  }));
  const tops: Label[] = topSellers.map((i) => ({
    text: `${styleBy.get(skus[i].style)!.name}, ${colourBy.get(skus[i].colour)!.name}, ${skus[i].size}`,
    sub: `${sold[i]} sold`,
    x: at(skus[i]).x,
    y: sales[i].h + 0.5,
    z: at(skus[i]).z,
    above: true,
  }));

  const shelf = (s: SkuModel, week: number): Block => {
    const units = stockAtWeek(s, week);
    const gone = soldOut(units);
    const heat = depletion(units);
    return {
      ...at(s),
      y: 0,
      h: gone ? 0.14 : 0.3 + (Math.min(units, cap) / cap) * 5,
      tone: gone ? 'short' : 'idle',
      heat,
      beam: heat * 0.5,
    };
  };
  /** The look-ahead frame changes with the week being shown. */
  const ahead = (week: number): Block[] => skus.map((s) => shelf(s, week));

  // ---- 5. three piles ----
  const piles: Block[] = new Array(n);
  const pileLabels: Label[] = [];
  const groups: { state: StockState; cols: number; h: number; name: string }[] = [
    { state: 'short', cols: 5, h: 1.8, name: 'Running out' },
    { state: 'ok', cols: 13, h: 0.7, name: 'Healthy' },
    { state: 'heavy', cols: 8, h: 1.2, name: 'Sitting too long' },
  ];
  const P = 1.3;
  const GAP = 4;
  const pileWidth = sum(groups.map((g) => g.cols * P)) + GAP * 2;
  const pileDepth = Math.max(...groups.map((g) => Math.ceil(stock.count[g.state] / g.cols))) * P;
  let px = -pileWidth / 2;
  for (const g of groups) {
    let k = 0;
    skus.forEach((s, i) => {
      if (s.state !== g.state) return;
      piles[i] = {
        x: px + (k % g.cols) * P + P / 2,
        y: 0,
        z: pileDepth / 2 - Math.floor(k / g.cols) * P,
        h: g.h,
        tone: toneOf[s.state],
      };
      k++;
    });
    pileLabels.push({
      text: `${stock.count[g.state]} ${g.name.toLowerCase()}`,
      sub: money(stock.value[g.state]),
      x: px + (g.cols * P) / 2,
      y: 0,
      z: pileDepth / 2 + 2.6,
    });
    px += g.cols * P + GAP;
  }

  // ---- 6. the order: one stack per supplier ----
  const order: Block[] = new Array(n);
  const orderLabels: Label[] = [];
  const ordered = new Set(draft.lines.map((l) => l.sku.code));
  const suppliers = BRANDS.filter((b) => draft.lines.some((l) => l.sku.brand === b.code));
  const CRATE = 5.2;
  suppliers.forEach((brand, c) => {
    const lines = draft.lines.filter((l) => l.sku.brand === brand.code);
    const cx = (c - (suppliers.length - 1) / 2) * CRATE;
    lines.forEach((l, k) => {
      const i = skus.indexOf(l.sku);
      order[i] = {
        x: cx + ((k % 3) - 1) * 1.1,
        y: Math.floor(k / 6) * 1.1,
        z: (Math.floor(k / 3) % 2) * 1.1 + 1,
        h: 1,
        tone: l.sku.state === 'short' ? 'short' : 'ok',
      };
    });
    orderLabels.push({
      text: brandBy.get(brand.code)!.maker,
      sub: money(sum(lines.map((l) => l.cost))),
      x: cx,
      y: 0,
      z: 4.6,
    });
  });
  let rest = 0;
  skus.forEach((s, i) => {
    if (ordered.has(s.code)) return;
    order[i] = {
      x: ((rest % 30) - 14.5) * 1.05,
      y: 0,
      z: -7 - Math.floor(rest / 30) * 1.05,
      h: 0.08,
      tone: 'faint',
      s: 0,
    };
    rest++;
  });

  const frames: Frame[] = [
    { blocks: field, labels: [], view: { az: -0.2, el: 0.24, fov: 42, fog: 1.15, rect: [-0.12, 0.3, 1.12, 1.12] }, light: 0 },
    { blocks: code, labels: brandLabels, extras: [pickLabel], view: { az: -0.3, el: 0.8, rect: [0.32, 0.1, 1.02, 0.94] }, light: 0 },
    { blocks: sales, labels: brandLabels, extras: tops, view: { az: -0.5, el: 0.42, rect: [0.3, 0.1, 1.02, 0.92] }, light: 0 },
    { blocks: ahead(0), labels: brandLabels, view: { az: -0.38, el: 0.7, rect: [0.32, 0.12, 1.02, 0.94] }, light: 0 },
    { blocks: piles, labels: pileLabels, view: { az: -0.1, el: 0.8, rect: [0.34, 0.2, 0.97, 0.86] }, light: 1 },
    { blocks: order, labels: orderLabels, view: { az: -0.36, el: 0.56, rect: [0.36, 0.22, 0.97, 0.9] }, light: 1 },
  ];

  // Colour momentum, the same comparison the app's Today screen makes.
  const colours = [...new Set(skus.map((s) => s.colour))]
    .map((c) => ({
      name: colourBy.get(c)!.name,
      change: yearOnYear(series(skus.filter((s) => s.colour === c)).actual, 26),
    }))
    .sort((a, b) => b.change - a.change);

  const facts = {
    products: n,
    styles: STYLES.length,
    short: stock.count.short,
    fine: stock.count.ok,
    sitting: stock.count.heavy,
    sittingValue: stock.value.heavy,
    sold12: sum(sold),
    rising: colours[0],
    falling: colours[colours.length - 1],
    pick: {
      parts: pick.code.split('-'),
      names: [brandBy.get(pick.brand)!.name, styleBy.get(pick.style)!.name, colourBy.get(pick.colour)!.name, `Size ${pick.size}`],
    },
    scope,
    soldOutAt: (week: number) => skus.reduce((a, s) => a + (soldOut(stockAfter(s, week)) ? 1 : 0), 0),
    budget: draft.budget,
    orderCost: draft.total,
    orderUnits: draft.units,
    orderLines: draft.lines.length,
    protectedValue: draft.protectedValue,
  };

  return { skus, frames, ahead, hero, focused, facts, sold };
}

export type Story = ReturnType<typeof buildStory>;
