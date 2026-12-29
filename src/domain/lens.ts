import type { Lens, Sku } from './types.ts';

export const SEGMENTS = ['brand', 'style', 'colour', 'size'] as const;
export type Segment = (typeof SEGMENTS)[number];

export function matches(sku: Sku, lens: Lens): boolean {
  return SEGMENTS.every((k) => !lens[k] || sku[k] === lens[k]);
}

/** Apply a change to the lens, keeping it pointed at something that exists. */
export function applyLens(lens: Lens, patch: Lens, skus: Sku[]): Lens {
  const next: Lens = { ...lens, ...patch };
  if (patch.style) next.brand = skus.find((s) => s.style === patch.style)?.brand ?? next.brand;
  else if ('brand' in patch && next.style) {
    const owner = skus.find((s) => s.style === next.style)?.brand;
    if (owner !== next.brand) delete next.style;
  }
  for (const k of SEGMENTS) if (!next[k]) delete next[k];

  for (const k of ['size', 'colour', 'style', 'brand'] as const) {
    if (skus.some((s) => matches(s, next))) break;
    if (!(k in patch)) delete next[k];
  }
  return next;
}
