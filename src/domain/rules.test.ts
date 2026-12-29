import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CODE39, code39Bars } from './barcode.ts';
import { applyLens, matches } from './lens.ts';
import { classify, draftOrder, recommend, runoutDays } from './stock.ts';
import type { Sku } from './types.ts';

const sku = (code: string): Sku => {
  const [brand, style, colour, size] = code.split('-');
  return { code, brand, style, colour, size, price: 100, cost: 40 };
};
const skus = ['KES-RDG-MOS-42', 'KES-RDG-INK-43', 'ODD-STW-INK-M', 'ODD-STW-MOS-L'].map(sku);

test('every code 39 character has exactly three wide elements out of nine', () => {
  for (const [char, pattern] of Object.entries(CODE39)) {
    assert.equal(pattern.length, 9, char);
    assert.equal([...pattern].filter((e) => e === 'w').length, 3, char);
  }
  assert.equal(new Set(Object.values(CODE39)).size, Object.keys(CODE39).length);
});

test('barcode wraps the value in start and stop characters', () => {
  const { bars, width } = code39Bars('A-1');
  assert.equal(bars.length, 5 * 5);
  assert.equal(width, 5 * 15 + 4);
});

test('lens matches only the segments that are set', () => {
  assert.equal(matches(skus[0], {}), true);
  assert.equal(matches(skus[0], { colour: 'MOS' }), true);
  assert.equal(matches(skus[0], { colour: 'MOS', brand: 'ODD' }), false);
});

test('choosing a style also sets its brand', () => {
  assert.deepEqual(applyLens({}, { style: 'STW' }, skus), { brand: 'ODD', style: 'STW' });
});

test('a new segment drops older ones that would leave nothing in view', () => {
  // Size 42 only exists on footwear, so switching to Oddå must clear it.
  assert.deepEqual(applyLens({ size: '42' }, { brand: 'ODD' }, skus), { brand: 'ODD' });
  // A compatible colour survives.
  assert.deepEqual(applyLens({ colour: 'INK' }, { brand: 'ODD' }, skus), { brand: 'ODD', colour: 'INK' });
});

test('clearing the brand also clears the style', () => {
  assert.deepEqual(applyLens({ brand: 'ODD', style: 'STW' }, { brand: undefined }, skus), {});
});

test('runout counts days until forecast demand uses up stock', () => {
  assert.equal(runoutDays(14, [7, 7, 7, 7], null), 14);
  assert.equal(runoutDays(0, [7, 7], null), 0);
  assert.equal(runoutDays(100, [0, 0, 0, 0], null), 365);
});

test('an incoming delivery extends the runout only if it arrives in time', () => {
  assert.equal(runoutDays(14, [7, 7, 7, 7, 7, 7], { qty: 14, days: 7 }), 28);
  assert.equal(runoutDays(7, [7, 7, 7, 7], { qty: 70, days: 20 }), 7);
});

test('stock state follows runout against supplier lead time', () => {
  assert.equal(classify({ runout: 10, leadDays: 30, weekly: 5, onHand: 7 }), 'short');
  assert.equal(classify({ runout: 80, leadDays: 30, weekly: 5, onHand: 60 }), 'ok');
  assert.equal(classify({ runout: 300, leadDays: 30, weekly: 1, onHand: 45 }), 'heavy');
  // Barely selling and barely stocked is not worth an alarm either way.
  assert.equal(classify({ runout: 5, leadDays: 30, weekly: 0.1, onHand: 0 }), 'ok');
});

test('order quantity covers lead time plus six weeks, rounded up to the pack', () => {
  const forecast = Array<number>(20).fill(10);
  const rec = recommend({ forecast, sigma: 0, leadDays: 14, onHand: 20, incoming: null, pack: 6, price: 100, cost: 40 });
  // (2 + 6 weeks) x 10 = 80, minus 20 on hand = 60.
  assert.ok(rec);
  assert.equal(rec.qty, 60);
  assert.equal(rec.cost, 2400);
  assert.equal(rec.late, false);
  assert.equal(rec.protectedUnits, 60);
  assert.equal(rec.protectedValue, 3600);
});

test('nothing is recommended when stock already covers the window', () => {
  const forecast = Array<number>(20).fill(10);
  assert.equal(recommend({ forecast, sigma: 0, leadDays: 14, onHand: 500, incoming: null, pack: 6, price: 100, cost: 40 }), null);
});

test('an order that cannot arrive in time is flagged late and only protects what it can', () => {
  const forecast = Array<number>(20).fill(10);
  const rec = recommend({ forecast, sigma: 0, leadDays: 28, onHand: 0, incoming: null, pack: 5, price: 100, cost: 40 });
  assert.ok(rec);
  assert.equal(rec.late, true);
  assert.equal(rec.qty, 100);
  assert.equal(rec.protectedUnits, 60);
});

test('draft order fills the budget by value, then honours manual edits', () => {
  const items = [
    { code: 'a', unitCost: 10, qty: 10, score: 3 },
    { code: 'b', unitCost: 10, qty: 30, score: 2 },
    { code: 'c', unitCost: 10, qty: 5, score: 1 },
  ];
  assert.deepEqual(draftOrder(items, 160, {}), { a: 10, c: 5 });
  assert.deepEqual(draftOrder(items, 160, { a: 0, b: 2 }), { b: 2, c: 5 });
});

test('removing a line never pulls other products into the order', () => {
  const items = [
    { code: 'a', unitCost: 10, qty: 10, score: 3 },
    { code: 'c', unitCost: 10, qty: 5, score: 1 },
  ];
  assert.deepEqual(draftOrder(items, 100, {}), { a: 10 });
  assert.deepEqual(draftOrder(items, 100, { a: 0 }), {});
});
