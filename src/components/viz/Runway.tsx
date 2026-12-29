/**
 * Every SKU placed by how many days its stock will last, one lane per category.
 * Left of the line it runs out before a new order could arrive.
 */
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { CATEGORIES, styleBy } from '../../domain/catalogue.ts';
import { lasts, num } from '../../domain/format.ts';
import { MAX_RUNOUT } from '../../domain/stock.ts';
import type { SkuModel, StockState } from '../../domain/types.ts';
import { useWidth } from '../../lib/hooks.ts';
import { useStore } from '../../state/store.ts';
import { skuName } from '../ui.tsx';

const FILL: Record<StockState, string> = { short: 'var(--short)', ok: 'var(--steady)', heavy: 'var(--heavy)' };
const LANE = 78;
const TOP = 34;
const TICKS: [number, string][] = [
  [0, 'Today'],
  [14, '2 weeks'],
  [42, '6 weeks'],
  [90, '3 months'],
  [180, '6 months'],
  [365, 'A year or more'],
];

interface Dot {
  sku: SkuModel;
  x: number;
  y: number;
  r: number;
}

/** Pack dots around the lane's centre line, nudging sideways only when it is full. */
function swarm(items: { sku: SkuModel; x: number; r: number }[], half: number, min: number, max: number): Dot[] {
  const placed: Dot[] = [];
  for (const item of [...items].sort((a, b) => b.r - a.r)) {
    let spot: Dot | null = null;
    search: for (let shift = 0; shift < 200; shift += 2.5) {
      for (const dir of shift ? [-1, 1] : [1]) {
        const x = item.x + dir * shift;
        if (x < min || x > max) continue;
        for (let off = 0; off <= half - item.r; off += 2) {
          for (const side of off ? [-1, 1] : [1]) {
            const y = off * side;
            if (placed.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 >= (p.r + item.r + 0.8) ** 2)) {
              spot = { sku: item.sku, x, y, r: item.r };
              break search;
            }
          }
        }
      }
    }
    placed.push(spot ?? { sku: item.sku, x: item.x, y: 0, r: item.r });
  }
  return placed;
}

export function Runway({ skus, active }: { skus: SkuModel[]; active: StockState | null }) {
  const [ref, measured] = useWidth<HTMLDivElement>();
  const width = measured && Math.max(720, measured);
  const open = useStore((s) => s.openSku);
  const [over, setOver] = useState<Dot | null>(null);
  const left = 128;
  const right = 16;
  const x = (days: number) => left + Math.sqrt(Math.min(days, MAX_RUNOUT) / MAX_RUNOUT) * (width - left - right);

  const lanes = useMemo(() => {
    const top = Math.max(1, ...skus.map((s) => s.weekly * s.price));
    const scale = (d: number) => left + Math.sqrt(Math.min(d, MAX_RUNOUT) / MAX_RUNOUT) * (width - left - right);
    return CATEGORIES.map((c) => {
      const mine = skus.filter((s) => styleBy.get(s.style)!.category === c.id);
      if (!mine.length) return null;
      return {
        ...c,
        lead: mine[0].leadDays,
        dots: swarm(
          mine.map((sku) => ({ sku, x: scale(sku.runoutDays), r: 2.6 + Math.sqrt((sku.weekly * sku.price) / top) * 6.5 })),
          LANE / 2 - 4,
          left,
          width - 6,
        ),
      };
    }).filter((l) => l !== null);
  }, [skus, width]);

  const height = TOP + lanes.length * LANE + 8;

  return (
    <div ref={ref} className="runway">
      <div className="flow-scroll" style={{ minHeight: height }}>
        {width > 0 && (
        <svg width={width} height={height} aria-hidden="true" onPointerLeave={() => setOver(null)}>
          {TICKS.map(([d, label]) => (
            <g key={d}>
              <line x1={x(d)} x2={x(d)} y1={TOP - 8} y2={height} stroke="var(--line)" />
              <text x={x(d)} y={14} textAnchor={d === 0 ? 'start' : d === 365 ? 'end' : 'middle'} className="axis">
                {label}
              </text>
            </g>
          ))}
          {lanes.map((lane, i) => {
            const mid = TOP + i * LANE + LANE / 2;
            const line = x(lane.lead + 7);
            return (
              <g key={lane.id}>
                <rect x={left} y={mid - LANE / 2 + 3} width={line - left} height={LANE - 6} fill="var(--short-wash)" opacity="0.75" />
                <rect x={x(168)} y={mid - LANE / 2 + 3} width={width - right - x(168)} height={LANE - 6} fill="var(--heavy-wash)" opacity="0.7" />
                <line x1={line} x2={line} y1={mid - LANE / 2 + 3} y2={mid + LANE / 2 - 3} stroke="var(--ink)" strokeWidth="1.5" />
                <text x={0} y={mid - 1} className="range-name">
                  {lane.name}
                </text>
                <text x={0} y={mid + 15} className="axis">
                  {lane.lead} day delivery
                </text>
                {lane.dots.map((d) => {
                  const dim = active && d.sku.state !== active;
                  return (
                    <motion.circle
                      key={d.sku.code}
                      initial={{ cx: left, cy: mid, r: 0 }}
                      animate={{ cx: d.x, cy: mid + d.y, r: d.r, opacity: dim ? 0.18 : 1 }}
                      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      fill={FILL[d.sku.state]}
                      stroke={over?.sku.code === d.sku.code ? 'var(--ink)' : 'none'}
                      strokeWidth="2"
                      style={{ cursor: 'pointer' }}
                      onPointerEnter={() => setOver({ ...d, y: mid + d.y })}
                      onClick={() => open(d.sku.code)}
                    />
                  );
                })}
              </g>
            );
          })}
        </svg>
        )}
        {over && (
          <div className="tip" style={{ left: Math.min(over.x + 14, width - 230), top: over.y - 8 }}>
            <strong>{skuName(over.sku)}</strong>
            <span>
              {num(over.sku.onHand)} in stock, lasts {lasts(over.sku.runoutDays)}
            </span>
            <span className="muted">sells about {over.sku.weekly.toFixed(1)} a week</span>
          </div>
        )}
      </div>
    </div>
  );
}
