/**
 * What each extra dollar protects. The curve climbs steeply, then flattens:
 * drag along it to choose where to stop.
 */
import { motion } from 'motion/react';
import { useMemo, type PointerEvent } from 'react';
import { money, moneyShort } from '../../domain/format.ts';
import { useWidth } from '../../lib/hooks.ts';

interface Props {
  items: { cost: number; value: number; score: number }[];
  budget: number;
  max: number;
  onBudget: (v: number) => void;
}

const HEIGHT = 300;
const STEP = 500;

export function Frontier({ items, budget, max, onBudget }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const points = useMemo(() => {
    let cost = 0;
    let value = 0;
    return [
      [0, 0],
      ...[...items].sort((a, b) => b.score - a.score).map((i) => [(cost += i.cost), (value += i.value)]),
    ];
  }, [items]);
  const total = points[points.length - 1][1] || 1;
  const pad = { l: 4, r: 4, t: 26, b: 4 };
  const x = (c: number) => pad.l + (Math.min(c, max) / (max || 1)) * (width - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / total) * (HEIGHT - pad.t - pad.b);
  const d = points.map(([c, v], i) => `${i ? 'L' : 'M'}${x(c).toFixed(1)},${y(v).toFixed(1)}`).join('');

  // Protected value at the chosen budget, read off the curve.
  let at = 0;
  for (const [c, v] of points) if (c <= budget) at = v;

  const drag = (e: PointerEvent<SVGSVGElement>) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = e.currentTarget.getBoundingClientRect();
    const share = (e.clientX - box.left - pad.l) / (width - pad.l - pad.r);
    onBudget(Math.round((Math.max(0, Math.min(1, share)) * max) / STEP) * STEP);
  };

  return (
    <div ref={ref} className="frontier">
      {width === 0 ? <div style={{ height: HEIGHT }} /> : (
      <svg width={width} height={HEIGHT} aria-hidden="true" onPointerDown={drag} onPointerMove={drag}>
        <defs>
          <clipPath id="spent">
            <motion.rect x="0" y="0" height={HEIGHT} initial={false} animate={{ width: x(budget) }} transition={{ duration: 0.2 }} />
          </clipPath>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((s) => (
          <g key={s}>
            <line x1={0} x2={width} y1={y(total * s)} y2={y(total * s)} stroke="var(--line)" />
            <text x={2} y={y(total * s) - 5} className="axis">
              {s === 1 ? `All ${moneyShort(total)} at risk` : moneyShort(total * s)}
            </text>
          </g>
        ))}
        <path d={`${d}L${x(max)},${y(0)}L${x(0)},${y(0)}Z`} fill="var(--sunk)" />
        <path d={`${d}L${x(max)},${y(0)}L${x(0)},${y(0)}Z`} fill="var(--ink)" fillOpacity="0.9" clipPath="url(#spent)" />
        <path d={d} fill="none" stroke="var(--ink)" strokeWidth="2" />
        <motion.g initial={false} animate={{ x: x(budget) }} transition={{ duration: 0.2 }}>
          <line y1={y(at)} y2={HEIGHT} stroke="var(--short)" strokeWidth="2" />
          <motion.circle initial={false} animate={{ cy: y(at) }} r="9" fill="var(--short)" stroke="#fff" strokeWidth="3" />
        </motion.g>
      </svg>
      )}
      <label className="frontier-range">
        <span className="sr-only">Budget</span>
        <input
          type="range"
          min={0}
          max={max}
          step={STEP}
          value={Math.min(budget, max)}
          onChange={(e) => onBudget(Number(e.target.value))}
          aria-valuetext={`${money(budget)}, protects ${money(at)} of ${money(total)}`}
        />
      </label>
      <div className="frontier-ends muted">
        <span>Spend nothing</span>
        <span>Spend {money(max)}</span>
      </div>
    </div>
  );
}
