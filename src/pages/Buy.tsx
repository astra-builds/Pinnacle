import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { placeOrder } from '../data/repository.ts';
import { BRANDS, brandBy, BUSINESS, colourBy, styleBy } from '../domain/catalogue.ts';
import { addDays, date, lasts, money, moneyShort, num, pct, plural } from '../domain/format.ts';
import { matches } from '../domain/lens.ts';
import { groupBy, sum } from '../domain/summary.ts';
import type { Brand, SkuModel } from '../domain/types.ts';
import { useDraft, useInView, useModel, useStore, type DraftLine } from '../state/store.ts';
import { Num, SkuLink, skuName, Stepper, Swatch } from '../components/ui.tsx';
import { Frontier } from '../components/viz/Frontier.tsx';
import { WhenNear } from '../components/WhenNear.tsx';

function reason(s: SkuModel): string {
  if (!s.rec) return 'Added by you';
  const rate = `${s.weekly < 10 ? s.weekly.toFixed(1) : num(s.weekly)} a week`;
  const rising = s.growth > 0.15 ? ` and rising ${pct(s.growth)}` : '';
  if (s.rec.late) return `Sells ${rate}${rising}. ${s.onHand ? `Gone in ${lasts(s.runoutDays)}` : 'Sold out now'}.`;
  return `Sells ${rate}${rising}. ${num(s.onHand)} held lasts ${lasts(s.runoutDays)}.`;
}

function downloadCsv(lines: DraftLine[]) {
  const rows = [
    ['SKU', 'Product', 'Supplier', 'Quantity', 'Unit cost', 'Line cost'],
    ...lines.map((l) => [l.sku.code, skuName(l.sku), brandBy.get(l.sku.brand)!.maker, l.qty, l.sku.cost, l.cost]),
  ];
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'pinnacle-draft-order.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Buy() {
  const draft = useDraft();
  const lens = useStore((s) => s.lens);
  const setBudget = useStore((s) => s.setBudget);
  const setQty = useStore((s) => s.setQty);
  const reset = useStore((s) => s.resetOrder);
  const share = draft.atRisk ? Math.min(1, draft.protectedValue / draft.atRisk) : 0;
  const visible = draft.lines.filter((l) => matches(l.sku, lens));
  const left = draft.worth
    .filter((s) => !draft.qty[s.code] && matches(s, lens))
    .sort((a, b) => b.rec!.protectedValue - a.rec!.protectedValue);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>
            Spend <Num value={draft.total} format={money} /> to protect <Num value={draft.protectedValue} format={money} /> in
            margin
          </h1>
          <p>
            Pinnacle fills your budget with whatever protects the most margin per dollar. Drag the line to spend more or
            less, then adjust any quantity yourself.
          </p>
        </div>
        {draft.edited && (
          <button type="button" className="btn btn-line" onClick={reset}>
            Back to the suggestion
          </button>
        )}
      </div>

      <div className="buy-top">
        <section className="panel">
          <div className="buy-read">
            <p>
              <span className="muted">Budget</span>
              <strong>
                <Num value={draft.budget} format={money} />
              </strong>
            </p>
            <p>
              <span className="muted">Margin at risk you keep</span>
              <strong>
                <Num value={share * 100} format={(v) => `${Math.round(v)}%`} />
              </strong>
            </p>
          </div>
          <Frontier
            items={draft.worth.map((s) => ({ cost: s.rec!.cost, value: s.rec!.protectedValue, score: s.rec!.score }))}
            budget={draft.budget}
            max={draft.full}
            onBudget={setBudget}
          />
        </section>
        <Summary />
      </div>

      <WhenNear height={900}>
        <section className="section">
          <div className="section-head">
            <div>
              <h2>In the order</h2>
              <p>
                {plural(visible.length, 'line')}
                {visible.length !== draft.lines.length && `, filtered from ${draft.lines.length}. Totals above are for the whole order`}
              </p>
            </div>
          </div>
          {visible.length === 0 ? (
            <p className="empty">
              {draft.lines.length ? 'Nothing in the order matches what you are looking at.' : 'The order is empty. Raise the budget or add a product.'}
            </p>
          ) : (
            BRANDS.filter((b) => visible.some((l) => l.sku.brand === b.code)).map((b) => (
              <Supplier key={b.code} brand={b} lines={visible.filter((l) => l.sku.brand === b.code)} />
            ))
          )}
        </section>

        <div className="section split split-even">
          <section>
            <h2>Not in the order</h2>
            <p className="muted">Still worth buying if you can stretch.</p>
            {left.length ? (
              <ul className="movers">
                {left.slice(0, 7).map((s) => (
                  <li key={s.code}>
                    <SkuLink sku={s} />
                    <span>
                      <span className="muted">protects {money(s.rec!.protectedValue)}</span>
                      <button type="button" className="btn btn-small" onClick={() => setQty(s.code, s.rec!.qty)}>
                        Add {s.rec!.qty}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">Every worthwhile line is in the order.</p>
            )}
          </section>
          <Avoid />
        </div>
      </WhenNear>
    </div>
  );
}

const SHOWN = 5;

function Supplier({ brand: b, lines }: { brand: Brand; lines: DraftLine[] }) {
  const setQty = useStore((s) => s.setQty);
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, SHOWN);

  return (
    <div className="supplier">
      <header>
        <h3>{b.maker}</h3>
        <span className="muted">arrives about {date(addDays(BUSINESS.asOf, b.leadDays))}</span>
        <strong>{money(sum(lines.map((l) => l.cost)))}</strong>
      </header>
      <div className="table-scroll">
        <table className="rows order-table">
          <colgroup>
            <col style={{ width: '27%' }} />
            <col />
            <col style={{ width: 140 }} />
            <col style={{ width: 100 }} />
            <col style={{ width: 90 }} />
          </colgroup>
          <thead className="sr-only">
            <tr>
              <th>Product</th>
              <th>Why</th>
              <th>Quantity</th>
              <th>Cost</th>
              <th>Remove</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {shown.map((l) => (
                <motion.tr key={l.sku.code} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <td>
                    <SkuLink sku={l.sku} />
                  </td>
                  <td className={l.sku.rec?.late ? 'why short-text' : 'why'}>{reason(l.sku)}</td>
                  <td>
                    <Stepper value={l.qty} step={b.pack} label={l.sku.code} onChange={(v) => setQty(l.sku.code, v)} />
                  </td>
                  <td className="num">{money(l.cost)}</td>
                  <td className="num">
                    <button type="button" className="text-btn muted" onClick={() => setQty(l.sku.code, 0)}>
                      Remove
                    </button>
                  </td>
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
      </div>
      {lines.length > SHOWN && (
        <button type="button" className="btn btn-small more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${lines.length} lines`}
        </button>
      )}
    </div>
  );
}

function Summary() {
  const draft = useDraft();
  const placed = useStore((s) => s.placed);
  const setPlaced = useStore((s) => s.setPlaced);
  const [confirming, setConfirming] = useState(false);

  const place = () => {
    const { reference } = placeOrder(
      draft.lines.map((l) => ({ code: l.sku.code, qty: l.qty, unitCost: l.sku.cost, supplier: l.sku.brand })),
    );
    setPlaced({ reference, units: draft.units, total: draft.total });
    setConfirming(false);
  };

  return (
    <aside className="summary" aria-label="Order summary">
      <h2>Draft order</h2>
      <strong className="summary-total">
        <Num value={draft.total} format={money} />
      </strong>
      <dl>
        <div>
          <dt>Units</dt>
          <dd>{num(draft.units)}</dd>
        </div>
        <div>
          <dt>Products</dt>
          <dd>{num(draft.lines.length)}</dd>
        </div>
        <div>
          <dt>Suppliers</dt>
          <dd>{new Set(draft.lines.map((l) => l.sku.brand)).size}</dd>
        </div>
        <div>
          <dt>Margin protected</dt>
          <dd>{moneyShort(draft.protectedValue)}</dd>
        </div>
      </dl>

      <div aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {placed ? (
            <motion.div key="done" className="summary-done" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <strong>Order {placed.reference} saved</strong>
              <p>
                {num(placed.units)} units, {money(placed.total)}. This is sample data, so nothing was sent to a supplier.
              </p>
            </motion.div>
          ) : confirming ? (
            <motion.div key="confirm" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <p>
                Save {plural(draft.units, 'unit')} for {money(draft.total)} as an order?
              </p>
              <div className="summary-actions">
                <button type="button" className="btn btn-inverse" onClick={place}>
                  Yes, save it
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>
                  Keep editing
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div key="actions" className="summary-actions" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <button type="button" className="btn btn-inverse" disabled={!draft.lines.length} onClick={() => setConfirming(true)}>
                Save order
              </button>
              <button type="button" className="btn btn-ghost" disabled={!draft.lines.length} onClick={() => downloadCsv(draft.lines)}>
                Download spreadsheet
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </aside>
  );
}

function Avoid() {
  const skus = useInView();
  const model = useModel();
  const setLens = useStore((s) => s.setLens);
  const rows = [...groupBy(skus.filter((s) => s.state === 'heavy'), (s) => `${s.style}-${s.colour}`)]
    .map(([key, list]) => {
      const cash = sum(list.map((s) => s.onHand * s.cost));
      const { style, colour, growth } = list[0];
      const sizes = model.skus.filter((s) => s.style === style && s.colour === colour).length;
      const months = Math.round(sum(list.map((s) => Math.min(s.runoutDays, 365))) / list.length / 30.4);
      return { key, style, colour, growth, cash, months, n: list.length, sizes };
    })
    .sort((a, b) => b.cash - a.cash)
    .slice(0, 7);

  return (
    <section>
      <h2>Do not buy right now</h2>
      <p className="muted">You already hold more than you can sell soon.</p>
      {rows.length ? (
        <ul className="avoid">
          {rows.map((r) => (
            <li key={r.key}>
              <button type="button" onClick={() => setLens({ style: r.style, colour: r.colour })}>
                <Swatch colour={r.colour} />
                <span>
                  <strong>
                    {styleBy.get(r.style)!.name}, {colourBy.get(r.colour)!.name}
                  </strong>
                  <span>
                    {r.n} of {r.sizes} sizes hold about {r.months >= 12 ? 'a year or more' : `${r.months} months`}
                    {r.growth < -0.05 ? `, and demand is down ${pct(Math.abs(r.growth)).replace('+', '')}` : ''}.
                  </span>
                </span>
                <span className="heavy-text">{money(r.cash)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">Nothing in view is overstocked.</p>
      )}
    </section>
  );
}
