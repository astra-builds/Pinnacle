/**
 * A small, explainable forecast: recent level x the category's season x the
 * year-on-year trend of the style and colour.
 */
import { styleBy } from './catalogue.ts';
import { weekOfYear, weekStart } from './generate.ts';
import type { CategoryId, SkuRecord } from './types.ts';

export const HORIZON = 20;
const LEVEL_WINDOW = 16;

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Relative demand by week of year for each category, using history[0..length). */
export function seasonIndex(skus: SkuRecord[], length: number, asOf: number): Map<CategoryId, number[]> {
  const byCat = new Map<CategoryId, { total: number[]; n: number[] }>();
  const weekly = new Map<CategoryId, number[]>();
  for (const s of skus) {
    const cat = styleBy.get(s.style)!.category;
    let w = weekly.get(cat);
    if (!w) weekly.set(cat, (w = Array<number>(length).fill(0)));
    for (let i = 0; i < Math.min(length, s.history.length); i++) w[i] += s.history[i];
  }
  for (const [cat, w] of weekly) {
    const total = Array<number>(52).fill(0);
    const n = Array<number>(52).fill(0);
    w.forEach((v, i) => {
      const k = weekOfYear(weekStart(i, asOf)) - 1;
      total[k] += v;
      n[k]++;
    });
    byCat.set(cat, { total, n });
  }
  const out = new Map<CategoryId, number[]>();
  for (const [cat, { total, n }] of byCat) {
    const avg = total.map((t, k) => (n[k] ? t / n[k] : NaN));
    const known = avg.filter((v) => !Number.isNaN(v));
    const mean = sum(known) / known.length || 1;
    out.set(
      cat,
      avg.map((_, k) => {
        const near = [avg[(k + 51) % 52], avg[k], avg[k], avg[(k + 1) % 52]].filter((v) => !Number.isNaN(v));
        return clamp((near.length ? sum(near) / near.length : mean) / mean, 0.1, 2.8);
      }),
    );
  }
  return out;
}

export interface Fit {
  forecast: number[];
  /** What the model says recent weeks should have looked like. */
  fitted: number[];
  sigma: number;
  growth: number;
}

/** Forecast every SKU from history[0..length). */
export function fitAll(skus: SkuRecord[], length: number, asOf: number): Fit[] {
  const season = seasonIndex(skus, length, asOf);
  const idxFor = (cat: CategoryId, i: number) => season.get(cat)?.[weekOfYear(weekStart(i, asOf)) - 1] ?? 1;

  // Year-on-year change for each style + colour, comparing like weeks with like.
  const groups = new Map<string, { now: number; then: number }>();
  for (const s of skus) {
    const key = `${s.style}-${s.colour}`;
    const g = groups.get(key) ?? { now: 0, then: 0 };
    const h = s.history.slice(0, length);
    const span = Math.min(40, h.length - 52);
    if (span > 0) {
      g.now += sum(h.slice(-span));
      g.then += sum(h.slice(-span - 52, -52));
    }
    groups.set(key, g);
  }

  return skus.map((s) => {
    const cat = styleBy.get(s.style)!.category;
    const g = groups.get(`${s.style}-${s.colour}`)!;
    const growth = g.then > 4 ? clamp(g.now / g.then - 1, -0.45, 0.55) : 0;
    const h = s.history.slice(0, length);
    if (h.length === 0) return { forecast: Array<number>(HORIZON).fill(0), fitted: [], sigma: 0, growth: 0 };

    let level = 0;
    let weight = 0;
    for (let i = Math.max(0, h.length - LEVEL_WINDOW); i < h.length; i++) {
      const at = (i - (h.length - 1)) / 52;
      level += h[i] / Math.pow(1 + growth, at);
      weight += idxFor(cat, i);
    }
    level = weight ? level / weight : 0;

    const model = (i: number) => level * idxFor(cat, i) * Math.pow(1 + growth * 0.7, (i - (h.length - 1)) / 52);
    const fitted = h.map((_, i) => (i >= h.length - 26 ? model(i) : 0)).slice(-26);
    const recent = h.slice(-LEVEL_WINDOW);
    const resid = recent.map((v, k) => v - fitted[fitted.length - recent.length + k]);
    const sigma = Math.sqrt(sum(resid.map((r) => r * r)) / Math.max(1, resid.length - 1));
    const forecast = Array.from({ length: HORIZON }, (_, k) => model(h.length + k));
    return { forecast, fitted, sigma, growth };
  });
}
