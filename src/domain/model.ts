import { brandBy, BUSINESS } from './catalogue.ts';
import { fitAll } from './forecast.ts';
import { classify, demandOver, recommend, runoutDays } from './stock.ts';
import type { SkuModel, SkuRecord } from './types.ts';

export const BACKTEST_WEEKS = 8;

export interface Model {
  skus: SkuModel[];
  byCode: Map<string, SkuModel>;
  /** Model fit for the last 26 weeks, per SKU code. */
  fitted: Map<string, number[]>;
  /** What a forecast made BACKTEST_WEEKS ago predicted, per SKU code. */
  backtest: Map<string, number[]>;
}

export function buildModel(records: SkuRecord[]): Model {
  const length = records.reduce((n, r) => Math.max(n, r.history.length), 0);
  const fits = fitAll(records, length, BUSINESS.asOf);
  const past = fitAll(records, length - BACKTEST_WEEKS, BUSINESS.asOf);
  const fitted = new Map<string, number[]>();
  const backtest = new Map<string, number[]>();

  const skus = records.map((r, i): SkuModel => {
    const fit = fits[i];
    const brand = brandBy.get(r.brand)!;
    const runout = runoutDays(r.onHand, fit.forecast, r.incoming);
    const weekly = demandOver(fit.forecast, 28) / 4;
    const state = r.isNew ? 'ok' : classify({ runout, leadDays: brand.leadDays, weekly, onHand: r.onHand });
    const rec =
      state === 'heavy' || r.isNew
        ? null
        : recommend({
            forecast: fit.forecast,
            sigma: fit.sigma,
            leadDays: brand.leadDays,
            onHand: r.onHand,
            incoming: r.incoming,
            pack: brand.pack,
            price: r.price,
            cost: r.cost,
          });
    fitted.set(r.code, fit.fitted);
    backtest.set(r.code, past[i].forecast.slice(0, BACKTEST_WEEKS));
    return {
      ...r,
      forecast: fit.forecast,
      sigma: fit.sigma,
      growth: fit.growth,
      leadDays: brand.leadDays,
      weekly,
      runoutDays: runout,
      state,
      rec,
    };
  });

  return { skus, byCode: new Map(skus.map((s) => [s.code, s])), fitted, backtest };
}
