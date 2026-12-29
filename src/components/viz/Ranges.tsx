/**
 * Each style's year as a mountain range: 52 weeks sold, then the weeks ahead.
 * Every range is scaled to its own peak, so shapes can be compared.
 */
import { motion } from 'motion/react';
import { useState } from 'react';
import { BUSINESS, styleBy } from '../../domain/catalogue.ts';
import { monthName, num, pct } from '../../domain/format.ts';
import { WEEKS, weekStart } from '../../domain/generate.ts';
import { useWidth } from '../../lib/hooks.ts';

export interface Range {
  style: string;
  actual: number[];
  forecast: number[];
  next: number;
  change: number;
}

const ROW = 58;
const RISE = 76;
const AHEAD = 16;

export function Ranges({ ranges, onPick }: { ranges: Range[]; onPick: (style: string) => void }) {
  const [ref, measured] = useWidth<HTMLDivElement>();
  const width = measured && Math.max(640, measured);
  const [over, setOver] = useState<string | null>(null);
  const left = 160;
  const right = 120;
  const n = 52 + AHEAD;
  const x = (i: number) => left + (i / (n - 1)) * (width - left - right);
  const height = RISE + ranges.length * ROW + 4;
  const today = x(51);

  const months: number[] = [];
  for (let i = 1; i < n; i++)
    if (monthName(weekStart(WEEKS - 52 + i, BUSINESS.asOf)) !== monthName(weekStart(WEEKS - 53 + i, BUSINESS.asOf)))
      months.push(i);

  return (
    <div ref={ref} className="flow-scroll" style={{ minHeight: height + 22 }}>
      {width > 0 && (
      <svg width={width} height={height + 22} role="group" aria-label="Weekly sales by style, past year and weeks ahead">
        <text x={width} y={16} textAnchor="end" className="axis axis-strong">
          Next 12 weeks
        </text>
        {ranges.map((r, row) => {
          const base = RISE + row * ROW;
          const all = [...r.actual.slice(-52), ...r.forecast.slice(0, AHEAD)];
          const max = Math.max(1, ...all);
          const y = (v: number) => base - (v / max) * (RISE - 14);
          const path = (from: number, to: number) =>
            all
              .slice(from, to)
              .map((v, i) => `${i ? 'L' : 'M'}${x(from + i).toFixed(1)},${y(v).toFixed(1)}`)
              .join('');
          const style = styleBy.get(r.style)!;
          const hot = over === r.style;
          return (
            <motion.g
              key={r.style}
              className="range"
              role="button"
              tabIndex={0}
              aria-label={`${style.name}: about ${num(r.next)} units in the next 12 weeks, ${pct(r.change)} on the same weeks last year. Focus Pinnacle on this style.`}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: row * 0.035, ease: [0.22, 1, 0.36, 1] }}
              onPointerEnter={() => setOver(r.style)}
              onPointerLeave={() => setOver(null)}
              onFocus={() => setOver(r.style)}
              onBlur={() => setOver(null)}
              onClick={() => onPick(r.style)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPick(r.style);
                }
              }}
            >
              <path d={`${path(0, n)}L${x(n - 1)},${base}L${x(0)},${base}Z`} fill={hot ? 'var(--surface)' : 'var(--ground)'} />
              <path d={`${path(0, 52)}L${today},${base}L${x(0)},${base}Z`} fill="var(--ink)" fillOpacity={hot ? 0.14 : 0.06} />
              <path d={path(0, 52)} fill="none" stroke="var(--ink)" strokeWidth={hot ? 2.2 : 1.4} strokeLinejoin="round" />
              <path d={path(51, n)} fill="none" stroke="var(--ink)" strokeWidth={hot ? 2.2 : 1.4} strokeDasharray="2 3.5" strokeLinecap="round" />
              <line x1={x(0)} x2={x(n - 1)} y1={base} y2={base} stroke="var(--line)" />
              <text x={0} y={base - 4} className="range-name">
                {style.name}
              </text>
              <text x={width} y={base - 4} textAnchor="end" className="range-figure">
                {num(r.next)} units, {pct(r.change)}
              </text>
            </motion.g>
          );
        })}
        <line x1={today} x2={today} y1={6} y2={height} stroke="var(--ink)" />
        <text x={today - 6} y={16} textAnchor="end" className="axis axis-strong">
          Today
        </text>
        {months
          .filter((_, i) => width > 800 || i % 2 === 0)
          .map((i) => (
            <text key={i} x={x(i)} y={height + 16} className="axis">
              {monthName(weekStart(WEEKS - 52 + i, BUSINESS.asOf))}
            </text>
          ))}
      </svg>
      )}
    </div>
  );
}
