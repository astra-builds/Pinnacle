import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRecords } from '../data/repository.ts';
import { buildModel } from '../domain/model.ts';
import { LENGTH, timeline, chapterAlpha, focusAt, restingAt } from './timeline.ts';
import { buildStory, stockAfter, stockAtWeek } from './story.ts';

const story = buildStory(buildModel(loadRecords()));

test('the timeline holds on each chapter and ends on the last', () => {
  assert.deepEqual(timeline(0), { a: 0, b: 0, t: 0, week: 0 });
  assert.equal(timeline(LENGTH).a, story.frames.length - 1);
  assert.equal(timeline(LENGTH + 5).a, story.frames.length - 1);
  const mid = timeline(0.75);
  assert.equal(mid.a, 0);
  assert.equal(mid.b, 1);
  assert.ok(mid.t > 0 && mid.t < 1);
});

test('weeks run from 0 to 12 while the look-ahead chapter is on screen', () => {
  assert.equal(timeline(3.5).week, 0);
  assert.equal(timeline(restingAt(3)).week, 12);
});

test('only the chapters being moved between are visible', () => {
  for (let u = 0; u <= LENGTH; u += 0.05) {
    const lit = story.frames.filter((_, i) => chapterAlpha(timeline(u), i) > 0);
    assert.ok(lit.length <= 1, `two chapter texts at once at ${u.toFixed(2)}`);
  }
});

test('every frame places every product, and no two blocks share a space', () => {
  for (const [f, frame] of story.frames.entries()) {
    assert.equal(frame.blocks.length, story.skus.length);
    const seen = new Set<string>();
    for (const b of frame.blocks) {
      const key = `${b.x.toFixed(2)}|${b.y.toFixed(2)}|${b.z.toFixed(2)}`;
      assert.ok(!seen.has(key), `frame ${f}: two blocks at ${key}`);
      seen.add(key);
    }
  }
});

test('shelf stock falls with forecast demand and counts deliveries when they land', () => {
  const sku = { onHand: 10, forecast: [4, 4, 4, 4], incoming: { qty: 6, days: 14 } };
  assert.equal(stockAfter(sku, 0), 10);
  assert.equal(stockAfter(sku, 1), 6);
  assert.equal(stockAfter(sku, 2), 8);
  assert.equal(stockAfter(sku, 4), 0);
});

test('the headline numbers agree with the app', () => {
  assert.equal(story.facts.products, 312);
  assert.equal(story.facts.short + story.facts.fine + story.facts.sitting, 312);
  assert.equal(story.frames[0].blocks.filter((b) => b.tone === 'short').length, story.facts.short);
  assert.ok(story.facts.orderCost <= story.facts.budget);
});

test('the hero is the shelf as it stands, and time passing empties it', () => {
  const now = story.hero(0);
  assert.equal(now.length, story.skus.length);
  assert.equal(now.filter((b) => b.tone === 'short').length, story.facts.short);
  assert.ok(now.every((b) => b.h > 0 && (b.heat ?? 0) >= 0 && (b.heat ?? 0) <= 1));
  // Taller means more on the shelf.
  const stock = story.skus.map((s) => s.onHand);
  const most = stock.indexOf(Math.max(...stock));
  const least = stock.indexOf(Math.min(...stock));
  assert.ok(now[most].h > now[least].h);
  for (const week of [1, 4, 8, 12]) {
    const hot = story.hero(week).filter((b) => (b.heat ?? 0) >= 0.999).length;
    assert.equal(hot, story.facts.soldOutAt(week), `week ${week}`);
  }
  assert.ok(story.facts.soldOutAt(12) > story.facts.soldOutAt(4));
  // A product never gets taller as the weeks pass unless a delivery lands.
  const later = story.hero(2);
  const shrunk = later.filter((b, i) => b.h <= now[i].h + 1e-9).length;
  assert.ok(shrunk > story.skus.length * 0.8);
});

test('narrowing the code: at each stage exactly the matching products are at full brightness', () => {
  const counts = story.facts.scope.counts;
  assert.equal(counts[0], story.skus.length);
  assert.equal(counts[4], 1);
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i] < counts[i - 1], `stage ${i}`);
  const brightest = (f: number) => story.focused(f).filter((b) => (b.shade ?? 0) >= f / 4 - 1e-9).length;
  for (let stage = 0; stage <= 4; stage++) assert.equal(brightest(stage), counts[stage], `stage ${stage}`);
  // Products narrowed out earlier stay dimly lit rather than going dark.
  const mid = story.focused(2);
  assert.ok(mid.some((b) => (b.shade ?? 0) > 0 && (b.shade ?? 0) < 0.5));
  const done = story.focused(4);
  assert.equal(done.filter((b) => b.tone === 'pick').length, 1);
  assert.equal(done.filter((b) => b.beam && b.white).length, 1);
  assert.equal(focusAt(0), 0);
  assert.equal(focusAt(5), 4);
});

test('fractional weeks sit between the whole ones', () => {
  const sku = { onHand: 10, forecast: [4, 4, 4, 4], incoming: null };
  assert.equal(stockAtWeek(sku, 0.5), 8);
  assert.equal(stockAtWeek(sku, 1), 6);
});
