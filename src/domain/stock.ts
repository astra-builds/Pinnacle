import type { Recommendation, StockState } from './types.ts';

export const MAX_RUNOUT = 365;
/** Weeks of demand an order should cover after it arrives. */
export const COVER_WEEKS = 6;
const HEAVY_DAYS = 168;

type Incoming = { qty: number; days: number } | null;

/** Demand by day number, holding the last four forecast weeks beyond the horizon. */
function daily(forecast: number[]): (day: number) => number {
  const tail = forecast.slice(-4);
  const after = tail.reduce((a, b) => a + b, 0) / tail.length / 7;
  return (day) => {
    const week = (day / 7) | 0;
    return week < forecast.length ? forecast[week] / 7 : after;
  };
}

export function demandOver(forecast: number[], days: number): number {
  const on = daily(forecast);
  let total = 0;
  for (let d = 0; d < days; d++) total += on(d);
  return total;
}

export function runoutDays(onHand: number, forecast: number[], incoming: Incoming): number {
  const on = daily(forecast);
  let stock = onHand;
  for (let d = 0; d < MAX_RUNOUT; d++) {
    if (incoming && incoming.days === d) stock += incoming.qty;
    const need = on(d);
    if (stock < need - 1e-9 || (stock <= 1e-9 && need > 0)) return d;
    stock -= need;
  }
  return MAX_RUNOUT;
}

export function classify(x: { runout: number; leadDays: number; weekly: number; onHand: number }): StockState {
  if (x.weekly > 0.25 && x.runout < x.leadDays + 7) return 'short';
  if (x.runout > HEAVY_DAYS && x.onHand > 6) return 'heavy';
  return 'ok';
}

export function recommend(x: {
  forecast: number[];
  sigma: number;
  leadDays: number;
  onHand: number;
  incoming: Incoming;
  pack: number;
  price: number;
  cost: number;
}): Recommendation | null {
  const horizon = x.leadDays + COVER_WEEKS * 7;
  const demand = demandOver(x.forecast, horizon);
  const safety = 1.28 * x.sigma * Math.sqrt(x.leadDays / 7);
  const supply = x.onHand + (x.incoming && x.incoming.days <= horizon ? x.incoming.qty : 0);
  const need = demand + safety - supply;
  // Less than half a unit of need is noise, not an order.
  if (need < 0.5) return null;

  const qty = Math.ceil((need - 1e-6) / x.pack) * x.pack;
  const beforeArrival = demandOver(x.forecast, x.leadDays);
  const protectedUnits = Math.round(Math.min(qty, Math.max(0, demand - Math.max(supply, beforeArrival))));
  const cost = qty * x.cost;
  const protectedValue = protectedUnits * (x.price - x.cost);
  return {
    qty,
    cost,
    protectedUnits,
    protectedValue,
    late: runoutDays(x.onHand, x.forecast, x.incoming) < x.leadDays,
    score: protectedValue / cost,
  };
}

export interface OrderCandidate {
  code: string;
  unitCost: number;
  qty: number;
  score: number;
}

/**
 * The draft order: best value first until the budget is spent, then the owner's
 * edits on top (0 = leave it out). Edits change only the line they touch.
 */
export function draftOrder(
  items: OrderCandidate[],
  budget: number,
  overrides: Record<string, number>,
): Record<string, number> {
  const order: Record<string, number> = {};
  let left = budget;
  for (const item of [...items].sort((a, b) => b.score - a.score)) {
    const cost = item.qty * item.unitCost;
    if (item.qty > 0 && cost <= left) {
      order[item.code] = item.qty;
      left -= cost;
    }
  }
  for (const [code, qty] of Object.entries(overrides)) {
    if (qty > 0) order[code] = qty;
    else delete order[code];
  }
  return order;
}
