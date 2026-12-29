/**
 * The only place the app gets data from. It serves generated sample data; to
 * connect a real backend, replace `loadRecords` and `placeOrder`.
 */
import { BUSINESS } from '../domain/catalogue.ts';
import { generate } from '../domain/generate.ts';
import type { SkuRecord } from '../domain/types.ts';

let cache: SkuRecord[] | null = null;

export function loadRecords(): SkuRecord[] {
  cache ??= generate(BUSINESS.asOf);
  return cache;
}

export interface OrderLine {
  code: string;
  qty: number;
  unitCost: number;
  supplier: string;
}

/** Sample mode: nothing is sent anywhere; the draft gets a reference number. */
export function placeOrder(lines: OrderLine[]): { reference: string } {
  const n = lines.reduce((a, l) => a + l.qty, 0);
  return { reference: `PO-2612-${String(1000 + (n % 9000)).padStart(4, '0')}` };
}
