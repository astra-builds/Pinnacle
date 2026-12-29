/** Everything about one SKU, reachable from anywhere. */
import { useEffect, useRef, useState } from 'react';
import { brandBy, BUSINESS, colourBy, styleBy } from '../../domain/catalogue.ts';
import { addDays, date, lasts, money, num, pct } from '../../domain/format.ts';
import { demandOver } from '../../domain/stock.ts';
import { outlook, sum } from '../../domain/summary.ts';
import type { SkuModel } from '../../domain/types.ts';
import { go } from '../../lib/router.ts';
import { useDraft, useModel, useStore } from '../../state/store.ts';
import { State, Stepper, Swatch } from '../ui.tsx';
import { Barcode } from '../viz/Barcode.tsx';
import { ForecastChart } from '../viz/ForecastChart.tsx';

export function SkuDrawer() {
  const code = useStore((s) => s.drawer);
  const close = useStore((s) => s.openSku);
  const model = useModel();
  const dialog = useRef<HTMLDialogElement>(null);
  // Keep the last SKU rendered while the panel slides away.
  const [shown, setShown] = useState<string | null>(null);
  if (code && code !== shown) setShown(code);
  const sku = shown ? model.byCode.get(shown) : undefined;

  useEffect(() => {
    const d = dialog.current!;
    if (code && !d.open) d.showModal();
    else if (!code && d.open) d.close();
  }, [code]);

  return (
    <dialog
      ref={dialog}
      className="drawer"
      aria-labelledby="drawer-title"
      onClose={() => close(null)}
      onClick={(e) => e.target === dialog.current && close(null)}
    >
      {sku && <Body key={sku.code} sku={sku} onClose={() => close(null)} />}
    </dialog>
  );
}

function verdict(sku: SkuModel): string {
  if (sku.isNew) return 'New colourway with no sales yet. Order a small first run and Pinnacle will start learning from it.';
  if (sku.state === 'heavy')
    return `Don’t reorder. You hold ${lasts(sku.runoutDays)} of stock at the expected rate.`;
  if (!sku.rec) return 'No order needed. Stock covers the next delivery cycle.';
  const due = date(addDays(BUSINESS.asOf, sku.leadDays));
  if (sku.rec.late)
    return `Order now. Stock runs out ${sku.runoutDays ? `in ${lasts(sku.runoutDays)}` : 'today'}, and a new delivery would land around ${due}.`;
  return `Order ${sku.rec.qty} to stay covered for six weeks after delivery on about ${due}.`;
}

function Body({ sku, onClose }: { sku: SkuModel; onClose: () => void }) {
  const model = useModel();
  const { qty } = useDraft();
  const setQty = useStore((s) => s.setQty);
  const setLens = useStore((s) => s.setLens);
  const style = styleBy.get(sku.style)!;
  const brand = brandBy.get(sku.brand)!;
  const o = outlook(model, [sku]);
  const inOrder = qty[sku.code] ?? 0;
  const next6 = demandOver(sku.forecast, 42);

  const facts: [string, string][] = [
    ['In stock', num(sku.onHand)],
    ['On the way', sku.incoming ? `${sku.incoming.qty} on ${date(addDays(BUSINESS.asOf, sku.incoming.days))}` : 'nothing'],
    ['Stock lasts', sku.isNew ? 'no sales yet' : lasts(sku.runoutDays)],
    ['Expected, next 6 weeks', num(next6)],
    ['Sold, last 12 months', num(sum(sku.history.slice(-52)))],
    ['Demand, year on year', pct(sku.growth)],
    ['Price and cost', `${money(sku.price)} / ${money(sku.cost)}`],
    ['Supplier lead time', `${brand.leadDays} days`],
  ];

  return (
    <div className="drawer-body">
      <header className="drawer-head">
        <div>
          <h2 id="drawer-title">{style.name}</h2>
          <p className="muted">
            <Swatch colour={sku.colour} /> {colourBy.get(sku.colour)!.name}, size {sku.size}, by {brand.maker}
          </p>
        </div>
        <button type="button" className="btn btn-small" onClick={onClose}>
          Close
        </button>
      </header>

      <div className="tag">
        <div className="tag-parts">
          {(
            [
              ['Brand', sku.brand, brand.name, { brand: sku.brand }],
              ['Style', sku.style, style.name, { style: sku.style }],
              ['Colour', sku.colour, colourBy.get(sku.colour)!.name, { colour: sku.colour }],
              ['Size', sku.size, sku.size, { size: sku.size }],
            ] as const
          ).map(([part, value, name, patch]) => (
            <button
              key={part}
              type="button"
              title={`Show everything with this ${part.toLowerCase()}`}
              onClick={() => {
                setLens(patch);
                onClose();
              }}
            >
              <span className="code">{value}</span>
              <span>{part === 'Size' ? 'Size' : name}</span>
            </button>
          ))}
        </div>
        <Barcode value={sku.code} />
      </div>

      <div className={`verdict verdict-${sku.state}`}>
        <State state={sku.state} />
        <p>{verdict(sku)}</p>
        <div className="verdict-act">
          <Stepper
            value={inOrder}
            step={brand.pack}
            label={sku.code}
            onChange={(v) => setQty(sku.code, v)}
          />
          {inOrder === 0 ? (
            <button type="button" className="btn btn-solid" onClick={() => setQty(sku.code, sku.rec?.qty ?? brand.pack)}>
              Add {sku.rec?.qty ?? brand.pack} to order
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-line"
              onClick={() => {
                onClose();
                go('buy');
              }}
            >
              {money(inOrder * sku.cost)} in draft order
            </button>
          )}
        </div>
      </div>

      <dl className="facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <h3>Weekly units</h3>
      <ForecastChart
        label={`Weekly units for ${sku.code}`}
        actual={o.actual}
        forecast={o.forecast}
        lo={o.lo}
        hi={o.hi}
        format={(v) => `${v < 10 ? v.toFixed(1).replace(/\.0$/, '') : num(v)} units`}
        height={210}
        past={40}
      />
    </div>
  );
}
