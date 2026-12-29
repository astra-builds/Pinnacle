/**
 * Deterministic sample data. The forecast never reads anything from here except
 * the sales history, stock and open deliveries, as a real system would.
 */
import { BRANDS, STYLES } from './catalogue.ts';
import type { CategoryId, SkuRecord, Style } from './types.ts';

export const WEEKS = 104;
const WEEK_MS = 7 * 86400000;

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(mean: number, rand: () => number): number {
  if (mean <= 0) return 0;
  if (mean > 30) {
    const g = Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
    return Math.max(0, Math.round(mean + g * Math.sqrt(mean)));
  }
  const limit = Math.exp(-mean);
  let k = 0;
  let p = rand();
  while (p > limit) {
    k++;
    p *= rand();
  }
  return k;
}

/** [peak week of year, swing] */
const SEASON: Record<CategoryId, [number, number]> = {
  trail: [18, 0.45],
  boots: [42, 0.55],
  shells: [43, 0.35],
  insulation: [49, 0.82],
  layers: [52, 0.55],
  knitwear: [50, 0.62],
  tees: [26, 0.72],
  shorts: [27, 0.85],
};

/** Weekly units across the whole style in an average week. */
const BASE: Record<string, number> = {
  RDG: 34, TRN: 17, SCR: 19, STW: 23, HLF: 17, SKY: 10,
  MRC: 48, FEL: 20, DRF: 27, FTE: 62, CMP: 21, TSH: 32,
};

const STYLE_TREND: Record<string, number> = { RDG: 0.24, TRN: -0.24, SKY: -0.18, FEL: 0.1, DRF: 0.19 };
const COLOUR_TREND: Record<string, number> = {
  MOS: 0.34, GLC: 0.27, INK: 0.04, SLT: -0.06, SND: 0.11, EMB: -0.3, CHK: -0.12, PLM: 0.14,
};

const APPAREL_CURVE = [0.08, 0.17, 0.28, 0.25, 0.15, 0.07];
const FOOT_CURVE = [0.05, 0.09, 0.14, 0.21, 0.2, 0.16, 0.1, 0.05];

const weeks = new Map<number, number>();

/** ISO-ish week of year (1..52) for a timestamp. Cached: the forecast asks often. */
export function weekOfYear(ms: number): number {
  let week = weeks.get(ms);
  if (week === undefined) {
    const start = Date.UTC(new Date(ms).getUTCFullYear(), 0, 1);
    weeks.set(ms, (week = Math.min(52, Math.floor((ms - start) / WEEK_MS) + 1)));
  }
  return week;
}

function seasonAt(category: CategoryId, woy: number): number {
  const [peak, amp] = SEASON[category];
  let s = 1 + amp * Math.cos((2 * Math.PI * (woy - peak)) / 52);
  if (woy === 47 || woy === 48) s *= 1.55;
  else if (woy === 50 || woy === 51) s *= 1.3;
  else if (woy === 1 || woy === 2) s *= 1.12;
  return s;
}

export function weekStart(index: number, asOf: number): number {
  return asOf - (WEEKS - index) * WEEK_MS;
}

export function generate(asOf: number): SkuRecord[] {
  const rand = mulberry32(20261228);
  const out: SkuRecord[] = [];

  for (const style of STYLES) {
    const brand = BRANDS.find((b) => b.code === style.brand)!;
    const curve = style.sizes.length === 8 ? FOOT_CURVE : APPAREL_CURVE;
    const weights = style.colours.map((_, i) => [0.36, 0.28, 0.22, 0.14][i] ?? 0.1);
    style.colours.forEach((colour, ci) => {
      style.sizes.forEach((size, si) => {
        out.push(makeSku(style, brand.leadDays, brand.pack, colour, size, weights[ci] * curve[si], asOf, rand));
      });
    });
  }
  return out;
}

function makeSku(
  style: Style,
  leadDays: number,
  pack: number,
  colour: string,
  size: string,
  share: number,
  asOf: number,
  rand: () => number,
): SkuRecord {
  const growth = 0.05 + (STYLE_TREND[style.code] ?? 0) + (COLOUR_TREND[colour] ?? 0);
  const base = BASE[style.code] * share;
  const expected = (i: number) => {
    const t = weekStart(i, asOf);
    const years = (i - (WEEKS - 26)) / 52;
    return base * seasonAt(style.category, weekOfYear(t)) * Math.pow(1 + growth, years);
  };
  const history = Array.from({ length: WEEKS }, (_, i) => poisson(expected(i) * (0.85 + rand() * 0.3), rand));

  // Stock position: deliberately uneven, the way real buying goes wrong.
  let ahead = 0;
  for (let h = 0; h < 8; h++) ahead += expected(WEEKS + h);
  const perWeek = ahead / 8;
  const leadWeeks = leadDays / 7;
  const hot = (colour === 'MOS' || colour === 'GLC' || style.code === 'RDG') && !['XS', 'XXL', '39', '46'].includes(size);
  const cold = colour === 'EMB' || colour === 'CHK' || ['XXL', '46'].includes(size) || style.code === 'TRN' || style.code === 'SKY';
  const pShort = hot ? 0.45 : cold ? 0.05 : 0.14;
  const pHeavy = cold ? 0.26 : hot ? 0.02 : 0.05;
  const r = rand();
  let coverWeeks: number;
  if (r < pShort) coverWeeks = 0.3 + rand() * leadWeeks * 0.85;
  else if (r < pShort + pHeavy) coverWeeks = 28 + rand() * 30;
  else coverWeeks = leadWeeks + 3 + rand() * 9;
  const onHand = Math.max(0, Math.round(perWeek * coverWeeks));

  let incoming: SkuRecord['incoming'] = null;
  if (rand() < (r < pShort ? 0.14 : 0.06) && perWeek > 0.8) {
    incoming = { qty: Math.max(pack, Math.round((perWeek * 4) / pack) * pack), days: 5 + Math.floor(rand() * leadDays * 0.8) };
  }

  return {
    code: `${style.brand}-${style.code}-${colour}-${size}`,
    brand: style.brand,
    style: style.code,
    colour,
    size,
    price: style.price,
    cost: style.cost,
    history,
    onHand,
    incoming,
  };
}
