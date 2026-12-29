import { useMemo } from 'react';
import { BUSINESS, COLOURS } from '../domain/catalogue.ts';
import { lasts, money, moneyShort, num, pct } from '../domain/format.ts';
import { outlook, stockValue, sum, yearOnYear } from '../domain/summary.ts';
import type { SkuModel, StockState } from '../domain/types.ts';
import { go, href } from '../lib/router.ts';
import { useDraft, useInView, useModel, useStore } from '../state/store.ts';
import { Num, SkuLink, Sparkline, STATE_LABEL, Swatch } from '../components/ui.tsx';
import { DemandModel } from '../components/viz/DemandModel.tsx';
import { ForecastChart } from '../components/viz/ForecastChart.tsx';

const today = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

export function Today() {
  const model = useModel();
  const skus = useInView();
  const draft = useDraft();
  const lensed = useStore((s) => Object.keys(s.lens).length > 0);

  const short = skus.filter((s) => s.state === 'short');
  const stock = stockValue(skus);
  const atRisk = sum(skus.map((s) => s.rec?.protectedValue ?? 0));
  const revenue = useMemo(() => outlook(model, skus, 'revenue'), [model, skus]);
  const yoy = yearOnYear(revenue.actual, 52);

  return (
    <>
      <section className="stage">
        <div className="stage-copy">
          <p className="muted">{today.format(BUSINESS.asOf)}</p>
          <h1>
            {short.length ? (
              <>
                <Num value={short.length} format={num} /> {short.length === 1 ? 'SKU' : 'SKUs'} will run out before you can
                restock.
              </>
            ) : (
              <>Nothing {lensed ? 'in view' : 'on your shelves'} is about to run out.</>
            )}
          </h1>
          <p className="stage-lead">
            {lensed ? 'Ordering what is short here protects about' : 'The draft order protects about'}{' '}
            <strong>{money(lensed ? atRisk : draft.protectedValue)}</strong> in margin. Meanwhile{' '}
            <a className="heavy-text" href={href('stock', 'heavy')}>
              <strong>{moneyShort(stock.value.heavy)}</strong> of stock
            </a>{' '}
            will take more than six months to sell.
          </p>
          <div className="stage-actions">
            <a className="btn btn-solid" href={href('buy')}>
              Review the order, {money(draft.total)}
            </a>
            <a className="btn btn-line" href={href('stock', 'short')}>
              See what is running out
            </a>
          </div>
        </div>
        <div className="stage-model">
          <DemandModel skus={skus} weeks={6} />
        </div>
      </section>

      <div className="page page-after-stage">
        <section>
          <div className="section-head">
            <div>
              <h2>
                {moneyShort(sum(revenue.actual.slice(-52)))} sold in the last year, {pct(yoy)} on the year before
              </h2>
              <p>
                Weekly revenue, with the next 12 weeks expected. The shaded range is where four weeks in five should land.
              </p>
            </div>
            <a className="btn btn-small" href={href('demand')}>
              Open the forecast
            </a>
          </div>
          <ForecastChart
            label="Weekly revenue, last 52 weeks and next 12"
            actual={revenue.actual}
            forecast={revenue.forecast}
            lo={revenue.lo}
            hi={revenue.hi}
            format={moneyShort}
          />
        </section>

        <div className="section split">
          <section>
            <div className="section-head">
              <div>
                <h2>Decide this week</h2>
                <p>The orders that protect the most margin.</p>
              </div>
              <a className="btn btn-small" href={href('buy')}>
                All {draft.lines.length} lines
              </a>
            </div>
            <Decisions skus={skus} />
          </section>

          <div className="stack">
            <section>
              <h2>Where your stock money is</h2>
              <p className="muted">{moneyShort(stock.total)} at cost. Select a band to see it.</p>
              <div className="spectrum">
                {(['short', 'ok', 'heavy'] as StockState[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`band band-${s}`}
                    aria-label={`${STATE_LABEL[s]}: ${money(stock.value[s])}`}
                    style={{ flexGrow: Math.max(stock.value[s] / (stock.total || 1), 0.012) }}
                    onClick={() => go('stock', s)}
                  />
                ))}
              </div>
              <dl className="spectrum-key">
                {(['short', 'ok', 'heavy'] as StockState[]).map((s) => (
                  <div key={s}>
                    <dt className={`state state-${s}`}>{STATE_LABEL[s]}</dt>
                    <dd>
                      <strong>{moneyShort(stock.value[s])}</strong> <span className="muted">{stock.count[s]} SKUs</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <section>
              <h2>What is changing</h2>
              <p className="muted">Units by colour, last 26 weeks against the same weeks a year ago.</p>
              <ColourMoves skus={skus} />
            </section>
          </div>
        </div>
      </div>
    </>
  );
}

function Decisions({ skus }: { skus: SkuModel[] }) {
  const { qty } = useDraft();
  const setQty = useStore((s) => s.setQty);
  const top = skus
    .filter((s) => s.rec && s.rec.protectedUnits > 0)
    .sort((a, b) => b.rec!.protectedValue - a.rec!.protectedValue)
    .slice(0, 7);

  if (!top.length)
    return <p className="empty">No orders are needed for what you are looking at. Widen the view to see others.</p>;

  return (
    <ul className="decisions">
      {top.map((s) => {
        const inOrder = qty[s.code] ?? 0;
        return (
          <li key={s.code}>
            <SkuLink sku={s} />
            <p>
              {num(s.onHand)} left, sells about {Math.max(1, Math.round(s.weekly))} a week.{' '}
              <span className={s.rec!.late ? 'short-text' : undefined}>
                {s.rec!.late
                  ? `Gone ${s.runoutDays ? `in ${lasts(s.runoutDays)}` : 'already'}; delivery takes ${s.leadDays} days.`
                  : `Lasts ${lasts(s.runoutDays)}.`}
              </span>
            </p>
            <button
              type="button"
              className="btn btn-small"
              aria-pressed={inOrder > 0}
              onClick={() => setQty(s.code, inOrder > 0 ? 0 : s.rec!.qty)}
            >
              {inOrder > 0 ? `Ordering ${inOrder}` : `Add ${s.rec!.qty}`}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ColourMoves({ skus }: { skus: SkuModel[] }) {
  const setLens = useStore((s) => s.setLens);
  const rows = useMemo(
    () =>
      COLOURS.map((c) => {
        const mine = skus.filter((s) => s.colour === c.code);
        if (!mine.length) return null;
        const weekly = Array<number>(104).fill(0);
        for (const s of mine) s.history.forEach((v, i) => (weekly[i] += v));
        const now = sum(weekly.slice(-26));
        const then = sum(weekly.slice(-78, -52));
        const smooth = weekly.slice(-52).map((_, i) => sum(weekly.slice(49 + i, 53 + i)) / 4);
        return then ? { colour: c, change: now / then - 1, smooth } : null;
      })
        .filter((r) => r !== null)
        .sort((a, b) => b.change - a.change),
    [skus],
  );

  if (!rows.length) return <p className="empty">Not enough sales history yet to compare.</p>;

  return (
    <ul className="moves">
      {rows.map((r) => (
        <li key={r.colour.code}>
          <button type="button" onClick={() => setLens({ colour: r.colour.code })}>
            <Swatch colour={r.colour.code} />
            <span>{r.colour.name}</span>
            <Sparkline values={r.smooth} />
            <strong>{pct(r.change)}</strong>
          </button>
        </li>
      ))}
    </ul>
  );
}
