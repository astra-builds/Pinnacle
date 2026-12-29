import { motion } from 'motion/react';
import { useMemo, useRef, useState } from 'react';
import { brandBy, categoryName, colourBy, COLOURS, styleBy, STYLES } from '../domain/catalogue.ts';
import { lasts, money, num, plural } from '../domain/format.ts';
import { WEEKS } from '../domain/generate.ts';
import { matches } from '../domain/lens.ts';
import { demandOver } from '../domain/stock.ts';
import { sum } from '../domain/summary.ts';
import type { SkuModel, SkuRecord, Style } from '../domain/types.ts';
import { go } from '../lib/router.ts';
import { useInView, useModel, useStore } from '../state/store.ts';
import { Segmented, Swatch } from '../components/ui.tsx';

type Show = 'stock' | 'sold' | 'expected' | 'lasts';

const SHOW: { value: Show; label: string; note: string }[] = [
  { value: 'stock', label: 'In stock', note: 'Units on the shelf today.' },
  { value: 'sold', label: 'Sold', note: 'Units sold in the last 12 weeks.' },
  { value: 'expected', label: 'Expected', note: 'Units expected to sell in the next 4 weeks.' },
  { value: 'lasts', label: 'Lasts', note: 'How long current stock will last.' },
];

function cellValue(s: SkuModel, show: Show): string {
  if (show === 'stock') return num(s.onHand);
  if (show === 'sold') return num(sum(s.history.slice(-12)));
  if (show === 'expected') return num(demandOver(s.forecast, 28));
  if (s.isNew) return 'new';
  if (s.runoutDays >= 365) return '1y+';
  return s.runoutDays < 70 ? `${Math.round(s.runoutDays / 7)}w` : `${Math.round(s.runoutDays / 30.4)}m`;
}

export function Products({ param }: { param?: string }) {
  const inView = useInView();
  const lens = useStore((s) => s.lens);
  const styles = STYLES.filter((st) => inView.some((s) => s.style === st.code));
  const selected = styles.find((s) => s.code === (lens.style ?? param)) ?? styles[0];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>
            {plural(styles.length, 'style')}, {plural(inView.length, 'SKU')}
          </h1>
          <p>
            Every colour and size has its own code, built from brand, style, colour and size. Sales are recorded against
            that code, which is how Pinnacle knows what each attribute is worth.
          </p>
        </div>
      </div>

      <div className="catalogue">
        <nav className="style-list" aria-label="Styles">
          {styles.map((st) => {
            const mine = inView.filter((s) => s.style === st.code);
            const short = mine.filter((s) => s.state === 'short').length;
            const heavy = mine.filter((s) => s.state === 'heavy').length;
            const on = st.code === selected?.code;
            return (
              <button key={st.code} type="button" aria-current={on ? 'true' : undefined} onClick={() => go('products', st.code)}>
                {on && <motion.span className="style-mark" layoutId="style-mark" transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} />}
                <span className="style-name">
                  <strong>{st.name}</strong>
                  <span className="muted">
                    {brandBy.get(st.brand)!.name}, {money(st.price)}
                  </span>
                </span>
                <span className="style-flags">
                  {short > 0 && <span className="state state-short">{short}</span>}
                  {heavy > 0 && <span className="state state-heavy">{heavy}</span>}
                </span>
              </button>
            );
          })}
        </nav>

        {selected && <StyleDetail key={selected.code} style={selected} />}
      </div>
    </div>
  );
}

function StyleDetail({ style }: { style: Style }) {
  const model = useModel();
  const lens = useStore((s) => s.lens);
  const open = useStore((s) => s.openSku);
  const [show, setShow] = useState<Show>('stock');
  const [point, setPoint] = useState<SkuModel | null>(null);

  const mine = useMemo(() => model.skus.filter((s) => s.style === style.code), [model, style]);
  const colours = [...new Set(mine.map((s) => s.colour))];
  const brand = brandBy.get(style.brand)!;
  const parts: [string, string, string][] = [
    ['Brand', style.brand, brand.name],
    ['Style', style.code, style.name],
    ['Colour', point?.colour ?? '•••', point ? colourBy.get(point.colour)!.name : 'pick a cell'],
    ['Size', point?.size ?? '••', point ? point.size : 'pick a cell'],
  ];

  return (
    <motion.section
      className="style-detail"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
      <header className="section-head">
        <div>
          <h2>{style.name}</h2>
          <p>
            {categoryName.get(style.category)} by {brand.maker}. {money(style.price)} retail, {money(style.cost)} cost,{' '}
            {brand.leadDays} day delivery, ordered in {brand.pack}s.
          </p>
        </div>
        <AddColourway style={style} have={colours} />
      </header>

      <div className="anatomy" aria-live="polite">
        {parts.map(([label, code, name], i) => (
          <div key={label} className={code.startsWith('•') ? 'is-empty' : undefined}>
            <motion.span key={code} className="code" initial={{ opacity: 0.3, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
              {code}
            </motion.span>
            <span>
              <b>{label}</b> {name}
            </span>
            {i < 3 && <em aria-hidden="true">-</em>}
          </div>
        ))}
      </div>

      <div className="matrix-tools">
        <Segmented label="Show in each cell" value={show} options={SHOW} onChange={setShow} />
        <span className="muted">{SHOW.find((s) => s.value === show)!.note}</span>
      </div>

      <div className="table-scroll">
        <table className="matrix" onPointerLeave={() => setPoint(null)}>
          <thead>
            <tr>
              <th>
                <span className="sr-only">Colour</span>
              </th>
              {style.sizes.map((s) => (
                <th key={s} scope="col">
                  {s}
                </th>
              ))}
              <th scope="col" className="num">
                Sold in a year
              </th>
            </tr>
          </thead>
          <tbody>
            {colours.map((colour) => (
              <tr key={colour}>
                <th scope="row">
                  <Swatch colour={colour} /> {colourBy.get(colour)!.name}
                </th>
                {style.sizes.map((size) => {
                  const s = mine.find((x) => x.colour === colour && x.size === size);
                  if (!s) return <td key={size} />;
                  return (
                    <td key={size}>
                      <button
                        type="button"
                        className={`cell cell-${s.state}${s.isNew ? ' is-new' : ''}${matches(s, lens) ? '' : ' is-out'}`}
                        aria-label={`${s.code}: ${s.onHand} in stock, ${s.isNew ? 'new' : `lasts ${lasts(s.runoutDays)}`}`}
                        onPointerEnter={() => setPoint(s)}
                        onFocus={() => setPoint(s)}
                        onClick={() => open(s.code)}
                      >
                        {cellValue(s, show)}
                      </button>
                    </td>
                  );
                })}
                <td className="num">{num(sum(mine.filter((s) => s.colour === colour).map((s) => sum(s.history.slice(-52)))))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="legend">
        <li>
          <i className="key key-cell-short" /> Running out
        </li>
        <li>
          <i className="key key-cell-ok" /> Healthy
        </li>
        <li>
          <i className="key key-cell-heavy" /> Sitting too long
        </li>
      </ul>
    </motion.section>
  );
}

function AddColourway({ style, have }: { style: Style; have: string[] }) {
  const add = useStore((s) => s.addColourway);
  const dialog = useRef<HTMLDialogElement>(null);
  const free = COLOURS.filter((c) => !have.includes(c.code));
  const [choice, setChoice] = useState('');
  const colour = free.find((c) => c.code === choice)?.code ?? free[0]?.code;
  if (!colour) return null;

  const codes = style.sizes.map((size) => ({ size, code: `${style.brand}-${style.code}-${colour}-${size}` }));
  const save = () => {
    const records: SkuRecord[] = codes.map(({ size, code }) => ({
      code,
      size,
      colour,
      brand: style.brand,
      style: style.code,
      price: style.price,
      cost: style.cost,
      history: Array<number>(WEEKS).fill(0),
      onHand: 0,
      incoming: null,
      isNew: true,
    }));
    add(records);
    dialog.current?.close();
  };

  return (
    <>
      <button type="button" className="btn btn-line" onClick={() => dialog.current?.showModal()}>
        Add a colourway
      </button>
      <dialog ref={dialog} className="modal" aria-labelledby="add-title">
        <h2 id="add-title">New colour for {styleBy.get(style.code)!.name}</h2>
        <div className="colour-pick" role="radiogroup" aria-label="Colour">
          {free.map((c) => (
            <label key={c.code}>
              <input type="radio" name="colour" value={c.code} checked={colour === c.code} onChange={() => setChoice(c.code)} />
              <Swatch colour={c.code} />
              {c.name}
            </label>
          ))}
        </div>
        <p className="muted">These {codes.length} SKU codes will be created:</p>
        <ul className="new-codes">
          {codes.map((c) => (
            <li key={c.code} className="code">
              {c.code}
            </li>
          ))}
        </ul>
        <div className="modal-actions">
          <button type="button" className="btn btn-solid" onClick={save}>
            Add colourway
          </button>
          <button type="button" className="btn btn-line" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </div>
      </dialog>
    </>
  );
}
