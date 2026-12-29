/**
 * The SKU code unrolled: brand to style to colour to size. Ribbon thickness is
 * sales; ribbon colour is the product colour.
 */
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { colourBy } from '../../domain/catalogue.ts';
import { DIMENSIONS, type Dimension } from '../../domain/dimensions.ts';
import { sum } from '../../domain/summary.ts';
import type { SkuModel } from '../../domain/types.ts';
import { useWidth } from '../../lib/hooks.ts';
import { useStore } from '../../state/store.ts';

const COLUMNS: Dimension[] = [DIMENSIONS.brand, DIMENSIONS.style, DIMENSIONS.colour, DIMENSIONS.size];
const HEIGHT = 580;
const TOP = 30;
const NODE = 11;
const GAP = 6;
const SLOT = 14;

interface Node {
  col: number;
  code: string;
  value: number;
  y: number;
  h: number;
}

interface Ribbon {
  key: string;
  col: number;
  from: string;
  to: string;
  colour: string;
  value: number;
  y0: number;
  y1: number;
}

function layout(skus: SkuModel[], valueOf: (s: SkuModel) => number) {
  const total = sum(skus.map(valueOf));
  const present = COLUMNS.map((d) => d.order.filter((code) => skus.some((s) => d.of(s) === code)));
  const room = HEIGHT - TOP;
  const values = present.map((codes, col) =>
    codes.map((code) => sum(skus.filter((s) => COLUMNS[col].of(s) === code).map(valueOf))),
  );
  // Each node takes at least SLOT pixels so neighbouring labels never collide.
  const used = (col: number[], k: number) => col.reduce((a, v) => a + Math.max(v * k + GAP, SLOT), -GAP);
  let k = Math.min(...present.map((codes) => (room - GAP * (codes.length - 1)) / (total || 1)));
  while (k > 0 && values.some((col) => used(col, k) > room)) k *= 0.985;

  const nodes: Node[] = [];
  const byKey = new Map<string, Node>();
  present.forEach((codes, col) => {
    let y = TOP + (room - used(values[col], k)) / 2;
    codes.forEach((code, i) => {
      const value = values[col][i];
      const node = { col, code, value, y, h: value * k };
      nodes.push(node);
      byKey.set(`${col}:${code}`, node);
      y += Math.max(node.h + GAP, SLOT);
    });
  });

  const ribbons: Ribbon[] = [];
  for (let col = 0; col < COLUMNS.length - 1; col++) {
    const a = COLUMNS[col];
    const b = COLUMNS[col + 1];
    const found = new Map<string, Ribbon>();
    for (const s of skus) {
      const key = `${col}|${a.of(s)}|${b.of(s)}|${s.colour}`;
      let r = found.get(key);
      if (!r) found.set(key, (r = { key, col, from: a.of(s), to: b.of(s), colour: s.colour, value: 0, y0: 0, y1: 0 }));
      r.value += valueOf(s);
    }
    const list = [...found.values()];
    const rank = (d: Dimension, c: string) => d.order.indexOf(c);
    const tone = (c: string) => DIMENSIONS.colour.order.indexOf(c);
    const stack = (side: 'from' | 'to') => {
      const own = side === 'from' ? a : b;
      const other = side === 'from' ? b : a;
      const at = new Map<string, number>();
      list
        .sort(
          (p, q) =>
            rank(own, p[side]) - rank(own, q[side]) ||
            rank(other, p[side === 'from' ? 'to' : 'from']) - rank(other, q[side === 'from' ? 'to' : 'from']) ||
            tone(p.colour) - tone(q.colour),
        )
        .forEach((r) => {
          const node = byKey.get(`${side === 'from' ? col : col + 1}:${r[side]}`)!;
          const y = at.get(node.code) ?? node.y;
          if (side === 'from') r.y0 = y;
          else r.y1 = y;
          at.set(node.code, y + r.value * k);
        });
    };
    stack('from');
    stack('to');
    ribbons.push(...list);
  }
  return { nodes, ribbons, k, total };
}

export function FlowDiagram({
  skus,
  valueOf,
  format,
}: {
  skus: SkuModel[];
  valueOf: (s: SkuModel) => number;
  format: (v: number) => string;
}) {
  const [ref, measured] = useWidth<HTMLDivElement>();
  const width = measured && Math.max(680, measured);
  const [focus, setFocus] = useState<{ col: number; code: string } | null>(null);
  const setLens = useStore((s) => s.setLens);
  const { nodes, ribbons, k, total } = useMemo(() => layout(skus, valueOf), [skus, valueOf]);

  const left = 64;
  const right = 40;
  const xOf = (col: number) => left + (col / (COLUMNS.length - 1)) * (width - left - right - NODE);

  // How much of each ribbon passes through the focused node.
  const lit = useMemo(() => {
    const out = new Map<string, number>();
    if (!focus) return out;
    for (const s of skus) {
      if (COLUMNS[focus.col].of(s) !== focus.code) continue;
      for (let col = 0; col < COLUMNS.length - 1; col++) {
        const key = `${col}|${COLUMNS[col].of(s)}|${COLUMNS[col + 1].of(s)}|${s.colour}`;
        out.set(key, (out.get(key) ?? 0) + valueOf(s));
      }
    }
    return out;
  }, [skus, focus, valueOf]);

  const band = (r: Ribbon, value: number) => {
    const x0 = xOf(r.col) + NODE;
    const x1 = xOf(r.col + 1);
    const mid = (x0 + x1) / 2;
    const h = value * k;
    return `M${x0},${r.y0}C${mid},${r.y0} ${mid},${r.y1} ${x1},${r.y1}L${x1},${r.y1 + h}C${mid},${r.y1 + h} ${mid},${r.y0 + h} ${x0},${r.y0 + h}Z`;
  };

  const focused = focus && nodes.find((n) => n.col === focus.col && n.code === focus.code);

  return (
    <div ref={ref} className="flow">
      <div className="flow-scroll" style={{ minHeight: HEIGHT }}>
        {width > 0 && (
        <svg width={width} height={HEIGHT} role="group" aria-label="Sales flowing from brand to style to colour to size">
          {COLUMNS.map((d, col) => (
            <text key={d.id} x={xOf(col) + (col === 0 ? NODE : 0)} y={13} textAnchor={col === 0 ? 'end' : 'start'} className="axis axis-strong">
              {d.label}
            </text>
          ))}

          <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6 }}>
            {ribbons.map((r) => {
              const d = band(r, r.value);
              return (
                <path
                  key={r.key}
                  className="ribbon"
                  d={d}
                  // The CSS property lets the browser morph the shape natively.
                  style={{ d: `path("${d}")`, opacity: focus ? 0.1 : 0.58 }}
                  fill={colourBy.get(r.colour)!.hex}
                />
              );
            })}
          </motion.g>
          {focus && (
            <g style={{ pointerEvents: 'none' }}>
              {ribbons.map((r) => {
                const v = lit.get(r.key);
                return v ? <path key={r.key} d={band(r, v)} fill={colourBy.get(r.colour)!.hex} fillOpacity="0.92" /> : null;
              })}
            </g>
          )}

          {nodes.map((n) => {
            const d = COLUMNS[n.col];
            const x = xOf(n.col);
            const name = d.name(n.code);
            const on = () => setFocus({ col: n.col, code: n.code });
            const pick = () => {
              setLens(d.lens!(n.code));
              setFocus(null);
            };
            return (
              <g
                key={`${n.col}:${n.code}`}
                className="flow-node"
                role="button"
                tabIndex={0}
                aria-label={`${d.label} ${name}: ${format(n.value)}. Focus Pinnacle on it.`}
                onPointerEnter={on}
                onPointerLeave={() => setFocus(null)}
                onFocus={on}
                onBlur={() => setFocus(null)}
                onClick={pick}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    pick();
                  }
                }}
              >
                <rect x={x - 6} y={n.y - 1} width={NODE + 70} height={Math.max(n.h, 8) + 2} fill="transparent" />
                <motion.rect x={x} width={NODE} initial={false} animate={{ y: n.y, height: Math.max(n.h, 1) }} fill="var(--ink)" />
                <motion.text
                  initial={false}
                  animate={{ y: n.y + n.h / 2 + 4 }}
                  x={n.col === 0 ? x - 8 : x + NODE + 7}
                  textAnchor={n.col === 0 ? 'end' : 'start'}
                  className="flow-label"
                >
                  {name}
                </motion.text>
              </g>
            );
          })}
        </svg>
        )}
      </div>
      <p className="flow-read" aria-live="polite">
        {focused ? (
          <>
            <strong>{COLUMNS[focused.col].name(focused.code)}</strong>: {format(focused.value)},{' '}
            {Math.round((focused.value / (total || 1)) * 100)}% of what is in view. Select to focus on it.
          </>
        ) : (
          'Point at any bar to trace where its sales go.'
        )}
      </p>
    </div>
  );
}
