import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { BUSINESS, styleBy } from '../domain/catalogue.ts';
import { addDays, date, lasts, money, moneyShort, num } from '../domain/format.ts';
import { groupBy, stockValue, sum } from '../domain/summary.ts';
import type { SkuModel, StockState } from '../domain/types.ts';
import { go } from '../lib/router.ts';
import { useDraft, useInView, useStore } from '../state/store.ts';
import { SkuLink, STATE_LABEL } from '../components/ui.tsx';
import { Runway } from '../components/viz/Runway.tsx';
import { WhenNear } from '../components/WhenNear.tsx';

const STATES: StockState[] = ['short', 'heavy', 'ok'];

export function Stock({ param }: { param?: string }) {
  const skus = useInView();
  const state: StockState = STATES.includes(param as StockState) ? (param as StockState) : 'short';
  const [spotlight, setSpotlight] = useState(false);
  const stock = stockValue(skus);
  const incoming = skus.filter((s) => s.incoming).sort((a, b) => a.incoming!.days - b.incoming!.days);

  const pick = (s: StockState) => {
    setSpotlight(!(spotlight && s === state));
    go('stock', s);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>
            {num(stock.count.short)} running out, {num(stock.count.heavy)} sitting too long
          </h1>
          <p>
            Each dot is one SKU, placed by how long its stock will last. Larger dots earn more each week. The dark line in
            each lane is that supplier’s delivery time plus a week. A grey dot in a shaded area holds or sells too
            little to matter.
          </p>
        </div>
        <div className="state-tabs" role="group" aria-label="Highlight">
          {STATES.map((s) => (
            <button key={s} type="button" aria-pressed={state === s} onClick={() => pick(s)}>
              <span className={`state state-${s}`}>{STATE_LABEL[s]}</span>
              <strong>{num(stock.count[s])}</strong>
              <span className="muted">{moneyShort(stock.value[s])} at cost</span>
            </button>
          ))}
        </div>
      </div>

      <Runway skus={skus} active={spotlight || param ? state : null} />

      <WhenNear height={720}>
        <StockList key={state} skus={skus} state={state} />
      </WhenNear>

      <div className="section split split-even">
        <Sitting skus={skus} />
        <section>
          <h2>Already on the way</h2>
          <p className="muted">Open deliveries, soonest first.</p>
          {incoming.length ? (
            <ul className="movers">
              {incoming.slice(0, 8).map((s) => (
                <li key={s.code}>
                  <SkuLink sku={s} />
                  <span>
                    <strong>{s.incoming!.qty}</strong> on {date(addDays(BUSINESS.asOf, s.incoming!.days))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Nothing is on order for what you are looking at.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function StockList({ skus, state }: { skus: SkuModel[]; state: StockState }) {
  const [all, setAll] = useState(false);
  const { qty } = useDraft();
  const setQty = useStore((s) => s.setQty);
  const rows = useMemo(() => {
    const mine = skus.filter((s) => s.state === state);
    if (state === 'short') return mine.sort((a, b) => a.runoutDays - b.runoutDays || b.weekly * b.price - a.weekly * a.price);
    if (state === 'heavy') return mine.sort((a, b) => b.onHand * b.cost - a.onHand * a.cost);
    return mine.sort((a, b) => a.runoutDays - b.runoutDays);
  }, [skus, state]);
  const shown = all ? rows : rows.slice(0, 10);

  return (
    <section className="section">
      <div className="section-head">
        <div>
          <h2>{STATE_LABEL[state]}</h2>
          <p>
            {state === 'short' && 'Soonest to run out first.'}
            {state === 'heavy' && 'Most cash tied up first. Do not reorder these.'}
            {state === 'ok' && 'Closest to needing an order first.'}
          </p>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="empty">Nothing in view is {STATE_LABEL[state].toLowerCase()}.</p>
      ) : (
        <div className="table-scroll">
          <table className="rows">
            <thead>
              <tr>
                <th>Product</th>
                <th className="num">In stock</th>
                <th className="num">Sells a week</th>
                <th>Lasts</th>
                <th className="num">Delivery</th>
                <th className="num">{state === 'heavy' ? 'Cash tied up' : 'Stock at cost'}</th>
                <th className="num">Order</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.code}>
                  <td>
                    <SkuLink sku={s} />
                  </td>
                  <td className="num">{num(s.onHand)}</td>
                  <td className="num">{s.weekly < 10 ? s.weekly.toFixed(1) : num(s.weekly)}</td>
                  <td className={state === 'short' ? 'short-text' : state === 'heavy' ? 'heavy-text' : undefined}>
                    {lasts(s.runoutDays)}
                  </td>
                  <td className="num">{s.leadDays} days</td>
                  <td className="num">{money(s.onHand * s.cost)}</td>
                  <td className="num">
                    {s.rec ? (
                      <button
                        type="button"
                        className="btn btn-small"
                        aria-pressed={(qty[s.code] ?? 0) > 0}
                        onClick={() => setQty(s.code, qty[s.code] ? 0 : s.rec!.qty)}
                      >
                        {qty[s.code] ? `Ordering ${qty[s.code]}` : `Add ${s.rec.qty}`}
                      </button>
                    ) : (
                      <span className="muted">none needed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 10 && (
        <button type="button" className="btn btn-small more" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
    </section>
  );
}

function Sitting({ skus }: { skus: SkuModel[] }) {
  const setLens = useStore((s) => s.setLens);
  const rows = [...groupBy(skus.filter((s) => s.state === 'heavy'), (s) => s.style)]
    .map(([style, list]) => ({ style, cash: sum(list.map((s) => s.onHand * s.cost)), n: list.length }))
    .sort((a, b) => b.cash - a.cash)
    .slice(0, 8);
  const max = Math.max(1, ...rows.map((r) => r.cash));

  return (
    <section>
      <h2>Where cash is sitting still</h2>
      <p className="muted">Stock that needs more than six months to sell, by style.</p>
      {rows.length ? (
        <ul className="cash">
          {rows.map((r) => (
            <li key={r.style}>
              <button type="button" onClick={() => setLens({ style: r.style })}>
                <span>{styleBy.get(r.style)!.name}</span>
                <span className="cash-track">
                  <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: r.cash / max }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }} />
                </span>
                <strong>{moneyShort(r.cash)}</strong>
                <span className="muted">{r.n} SKUs</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">No slow stock in view.</p>
      )}
    </section>
  );
}
