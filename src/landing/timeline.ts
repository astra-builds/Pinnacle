/**
 * Scroll position, measured in viewport heights, to what the story shows.
 * Each chapter holds still for a while, then moves into the next.
 */
const HOLDS: [number, number][] = [
  [0, 0.5], // alert
  [1, 1.95], // code: narrows from every product to one
  [2.5, 3.0], // sales
  [3.5, 5.15], // look ahead
  [5.75, 6.35], // three piles
  [6.9, 7.6], // the order
];

export const LENGTH = 7.6;
export const CHAPTERS = HOLDS.length;
/** The look-ahead chapter counts forward this many weeks while it holds. */
export const WEEKS = 12;
const WEEK_SPAN: [number, number] = [3.6, 4.95];
/** While this much of the opening is on screen, the hero is live. */
export const HERO_END = 0.5;
const FOCUS_SPAN: [number, number] = [1.05, 1.8];

export interface Moment {
  a: number;
  b: number;
  /** 0 = frame a, 1 = frame b. */
  t: number;
  week: number;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const ease = (v: number) => v * v * v * (v * (v * 6 - 15) + 10);

export function timeline(u: number): Moment {
  const week = clamp((u - WEEK_SPAN[0]) / (WEEK_SPAN[1] - WEEK_SPAN[0])) * WEEKS;
  for (let i = 0; i < HOLDS.length; i++) {
    const [start, end] = HOLDS[i];
    if (u <= end) {
      if (u >= start || i === 0) return { a: i, b: i, t: 0, week };
      const from = HOLDS[i - 1][1];
      return { a: i - 1, b: i, t: ease(clamp((u - from) / (start - from))), week };
    }
  }
  return { a: HOLDS.length - 1, b: HOLDS.length - 1, t: 0, week };
}

/** 0 to 4: how far the product code has narrowed (brand, style, colour, size). */
export const focusAt = (u: number) => clamp((u - FOCUS_SPAN[0]) / (FOCUS_SPAN[1] - FOCUS_SPAN[0])) * 4;

/** The scroll position at which a chapter is settled and readable. */
export const restingAt = (i: number) =>
  i === 0 ? 0 : i === 1 ? HOLDS[1][0] : i === 3 ? WEEK_SPAN[1] : (HOLDS[i][0] + HOLDS[i][1]) / 2;

/** How visible a chapter's text is. The outgoing one is gone before the next arrives. */
export function chapterAlpha(m: Moment, i: number): number {
  if (m.a === m.b) return m.a === i ? 1 : 0;
  if (m.a === i) return clamp(1 - m.t / 0.3);
  if (m.b === i) return clamp((m.t - 0.7) / 0.3);
  return 0;
}
