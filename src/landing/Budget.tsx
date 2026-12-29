import { useMemo, useState } from 'react';
import { money } from '../domain/format.ts';
import type { Model } from '../domain/model.ts';
import { planDraft } from '../domain/plan.ts';
import { useStore } from '../state/store.ts';
import { openApp } from './open.ts';

/** The app's own order logic, with one control. */
export function Budget({ model }: { model: Model }) {
  const base = useMemo(() => planDraft(model, {}, null), [model]);
  const [budget, setBudget] = useState(base.suggested);
  const plan = useMemo(() => planDraft(model, {}, budget), [model, budget]);
  const setStored = useStore((s) => s.setBudget);

  // Most urgent first, so the grid fills from the top as money is added.
  const tiles = useMemo(
    () =>
      [...model.skus].sort((a, b) => {
        const rank = (s: typeof a) => (s.state === 'heavy' ? -1 : (s.rec?.score ?? 0));
        return rank(b) - rank(a);
      }),
    [model],
  );
  const short = tiles.filter((s) => s.state === 'short');
  const covered = short.filter((s) => plan.qty[s.code] > 0).length;
  const share = budget / base.full;

  return (
    <section id="try" className="lp-section try">
      <header className="lp-head">
        <h2>Set the budget. See what it buys.</h2>
        <p>This is the app's own order logic running here, on the sample shelf. Best value for money goes in first.</p>
      </header>
      <div className="try-body">
        <div className="try-control">
          <label htmlFor="lp-budget">Budget</label>
          <output htmlFor="lp-budget" className="try-budget">
            {money(budget)}
          </output>
          <input
            id="lp-budget"
            type="range"
            min={0}
            max={base.full}
            step={500}
            value={budget}
            onChange={(e) => setBudget(Number(e.target.value))}
            aria-valuetext={`${money(budget)}, ${plan.lines.length} products`}
            style={{ '--fill': `${share * 100}%` } as React.CSSProperties}
          />
          <dl className="try-figures">
            <div>
              <dt>Margin protected</dt>
              <dd>{money(plan.protectedValue)}</dd>
            </div>
            <div>
              <dt>Products in the order</dt>
              <dd>{plan.lines.length}</dd>
            </div>
            <div>
              <dt>Sell-outs covered</dt>
              <dd>
                {covered} of {short.length}
              </dd>
            </div>
          </dl>
          <a
            className="lp-btn"
            href="#/buy"
            onClick={(e) => {
              setStored(budget);
              openApp('#/buy')(e);
            }}
          >
            Take this budget into the demo
          </a>
        </div>
        <figure className="try-shelf">
          <div className="tiles" role="img" aria-label={`${plan.lines.length} of ${model.skus.length} products are in the order`}>
            {tiles.map((s, i) => (
              <span
                key={s.code}
                className={`tile is-${s.state}${plan.qty[s.code] > 0 ? ' is-in' : ''}`}
                style={{ transitionDelay: `${(i % 26) * 8}ms` }}
              />
            ))}
          </div>
          <figcaption>
            <span className="lp-key lp-key-in-short">Running out, ordered</span>
            <span className="lp-key lp-key-out-short">Running out, not covered</span>
            <span className="lp-key lp-key-in">Top-up, ordered</span>
            <span className="lp-key lp-key-heavy">Sitting, do not buy</span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
