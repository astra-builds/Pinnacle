/** Roll-ups over whichever SKUs are in view. */
import { BACKTEST_WEEKS, type Model } from './model.ts';
import type { SkuModel, StockState } from './types.ts';

export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

export type Metric = 'units' | 'revenue';

export function series(skus: SkuModel[], metric: Metric = 'units'): { actual: number[]; forecast: number[] } {
  const actual = Array<number>(skus[0]?.history.length ?? 104).fill(0);
  const forecast = Array<number>(skus[0]?.forecast.length ?? 20).fill(0);
  for (const s of skus) {
    const k = metric === 'revenue' ? s.price : 1;
    for (let i = 0; i < s.history.length; i++) actual[i] += s.history[i] * k;
    for (let i = 0; i < s.forecast.length; i++) forecast[i] += s.forecast[i] * k;
  }
  return { actual, forecast };
}

/** Forecast with an 80% range and an honest look back at recent accuracy. */
export function outlook(model: Model, skus: SkuModel[], metric: Metric = 'units') {
  const { actual, forecast } = series(skus, metric);
  const fitted = Array<number>(26).fill(0);
  const back = Array<number>(BACKTEST_WEEKS).fill(0);
  for (const s of skus) {
    const k = metric === 'revenue' ? s.price : 1;
    model.fitted.get(s.code)?.forEach((v, i) => (fitted[i] += v * k));
    model.backtest.get(s.code)?.forEach((v, i) => (back[i] += v * k));
  }
  const recent = actual.slice(-26);
  const rmse = Math.sqrt(sum(recent.map((v, i) => (v - fitted[i]) ** 2)) / recent.length);
  const lo = forecast.map((v, h) => Math.max(0, v - 1.28 * rmse * Math.sqrt(1 + h / 8)));
  const hi = forecast.map((v, h) => v + 1.28 * rmse * Math.sqrt(1 + h / 8));
  const held = actual.slice(-BACKTEST_WEEKS);
  const total = sum(held);
  const error = total ? sum(held.map((v, i) => Math.abs(v - back[i]))) / total : 0;
  const bias = total ? sum(back) / total - 1 : 0;
  return { actual, forecast, lo, hi, back, error, bias };
}

/** Change on the same number of weeks a year earlier. */
export function yearOnYear(actual: number[], weeks: number): number {
  const now = sum(actual.slice(-weeks));
  const then = sum(actual.slice(-weeks - 52, -52));
  return then ? now / then - 1 : 0;
}

export function stockValue(skus: SkuModel[]) {
  const value: Record<StockState, number> = { short: 0, ok: 0, heavy: 0 };
  const count: Record<StockState, number> = { short: 0, ok: 0, heavy: 0 };
  for (const s of skus) {
    value[s.state] += s.onHand * s.cost;
    count[s.state]++;
  }
  return { value, count, total: value.short + value.ok + value.heavy };
}

export function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = out.get(k);
    if (list) list.push(item);
    else out.set(k, [item]);
  }
  return out;
}
