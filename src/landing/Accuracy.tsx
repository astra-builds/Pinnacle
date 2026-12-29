import { motion } from 'motion/react';
import { useMemo } from 'react';
import { BACKTEST_WEEKS, type Model } from '../domain/model.ts';
import { outlook } from '../domain/summary.ts';

const PAST = 40;
const NEXT = 12;
const W = 1200;
const H = 380;

export function Accuracy({ model }: { model: Model }) {
  const o = useMemo(() => outlook(model, model.skus), [model]);
  const past = o.actual.slice(-PAST);
  const next = o.forecast.slice(0, NEXT);
  const top = Math.max(...past, ...o.hi.slice(0, NEXT)) * 1.08;
  const x = (i: number) => (i / (PAST + NEXT - 1)) * W;
  const y = (v: number) => H - (v / top) * H;
  const line = (values: number[], from: number) => values.map((v, i) => `${i ? 'L' : 'M'}${x(from + i)},${y(v)}`).join('');
  const range =
    line(o.hi.slice(0, NEXT), PAST) +
    o.lo
      .slice(0, NEXT)
      .map((v, i) => `L${x(PAST + i)},${y(v)}`)
      .reverse()
      .join('') +
    'Z';
  const held = PAST - BACKTEST_WEEKS;

  const draw = {
    initial: { pathLength: 0 },
    whileInView: { pathLength: 1 },
    viewport: { once: true, amount: 0.6 },
  };

  return (
    <section id="accuracy" className="lp-section lp-accuracy">
      <header className="lp-head">
        <h2>It shows you where it was wrong.</h2>
        <p>
          Eight weeks of sales were hidden from the model, then it was asked to predict them. The blue line is what it said.
          The black line is what happened.
        </p>
      </header>
      <p className="lp-accuracy-figure">
        <strong>{(o.error * 100).toFixed(1)}%</strong>
        <span>average weekly miss on the hidden weeks, on this sample data</span>
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weekly units sold, the earlier forecast for the last eight weeks, and the next twelve weeks" preserveAspectRatio="none">
        <rect x={x(held)} y={0} width={x(PAST - 1) - x(held)} height={H} className="acc-held" />
        <path d={range} className="acc-range" />
        <motion.path d={line(past, 0)} className="acc-actual" {...draw} transition={{ duration: 1.6, ease: 'easeInOut' }} />
        <motion.path d={line(o.back, held)} className="acc-back" {...draw} transition={{ duration: 0.9, delay: 1.3 }} />
        <path d={line([past[PAST - 1], ...next], PAST - 1)} className="acc-next" />
      </svg>
      <p className="lp-accuracy-axis">
        <span>{PAST} weeks of sales</span>
        <span>Next {NEXT} weeks</span>
      </p>
    </section>
  );
}
