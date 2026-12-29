/** The draft order with its totals, for the app and the landing page alike. */
import type { Model } from './model.ts';
import { draftOrder } from './stock.ts';
import type { SkuModel } from './types.ts';

export interface DraftLine {
  sku: SkuModel;
  qty: number;
  cost: number;
}

/** `stored` is the owner's budget, or null to use the suggested one. */
export function planDraft(model: Model, overrides: Record<string, number>, stored: number | null) {
  const worth = model.skus.filter((s) => s.rec && s.rec.protectedUnits > 0);
  const full = Math.ceil(worth.reduce((a, s) => a + s.rec!.cost, 0) / 500) * 500;
  const suggested = Math.round((full * 0.75) / 500) * 500;
  const budget = stored ?? suggested;
  const candidates = model.skus.filter((s) => s.rec || overrides[s.code] > 0);
  const qty = draftOrder(
    candidates.map((s) => ({ code: s.code, unitCost: s.cost, qty: s.rec?.qty ?? 0, score: s.rec?.score ?? 0 })),
    budget,
    overrides,
  );
  const lines: DraftLine[] = candidates
    .filter((s) => qty[s.code] > 0)
    .map((s) => ({ sku: s, qty: qty[s.code], cost: qty[s.code] * s.cost }))
    .sort((a, b) => (b.sku.rec?.score ?? 0) - (a.sku.rec?.score ?? 0));

  const protectedOf = (l: DraftLine) => {
    const rec = l.sku.rec;
    return rec ? rec.protectedValue * Math.min(1, l.qty / rec.qty) : 0;
  };
  return {
    lines,
    qty,
    budget,
    full,
    suggested,
    worth,
    total: lines.reduce((a, l) => a + l.cost, 0),
    units: lines.reduce((a, l) => a + l.qty, 0),
    protectedValue: lines.reduce((a, l) => a + protectedOf(l), 0),
    atRisk: worth.reduce((a, s) => a + s.rec!.protectedValue, 0),
  };
}
