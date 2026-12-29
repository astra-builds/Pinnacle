import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { APPAREL_SIZES, colourBy, FOOTWEAR_SIZES } from '../../domain/catalogue.ts';
import { num } from '../../domain/format.ts';
import { demandOver } from '../../domain/stock.ts';
import type { SkuModel } from '../../domain/types.ts';
import { useReducedMotion } from '../../lib/hooks.ts';
import { useStore } from '../../state/store.ts';
import { Segmented, SkuLink, Swatch } from '../ui.tsx';
import type { DemandScene, SceneData } from './demandScene.ts';

type Family = 'clothing' | 'footwear';

interface Cell {
  key: string;
  colour: string;
  size: string;
  demand: number;
  covered: number;
  short: number;
  stock: number;
  heavy: boolean;
  skus: { sku: SkuModel; demand: number; stock: number }[];
}

const familyOf = (s: SkuModel): Family => (FOOTWEAR_SIZES.includes(s.size) ? 'footwear' : 'clothing');

/** Stock and demand per colour and size over the next `weeks`, netted SKU by SKU. */
function cellsFor(skus: SkuModel[], weeks: number): Map<string, Cell> {
  const days = weeks * 7;
  const out = new Map<string, Cell>();
  for (const sku of skus) {
    const key = `${sku.colour}|${sku.size}`;
    let c = out.get(key);
    if (!c)
      out.set(key, (c = { key, colour: sku.colour, size: sku.size, demand: 0, covered: 0, short: 0, stock: 0, heavy: false, skus: [] }));
    const demand = demandOver(sku.forecast, days);
    const stock = sku.onHand + (sku.incoming && sku.incoming.days <= days ? sku.incoming.qty : 0);
    c.demand += demand;
    c.stock += stock;
    c.covered += Math.min(demand, stock);
    c.short += Math.max(0, demand - stock);
    c.skus.push({ sku, demand, stock });
  }
  for (const c of out.values()) c.heavy = c.skus.filter((x) => x.sku.state === 'heavy').length * 2 >= c.skus.length;
  return out;
}

export function DemandModel({ skus, weeks, maxWeeks = weeks }: { skus: SkuModel[]; weeks: number; maxWeeks?: number }) {
  const families = useMemo(() => [...new Set(skus.map(familyOf))].sort(), [skus]);
  const [chosen, setFamily] = useState<Family>('clothing');
  const family = families.includes(chosen) ? chosen : (families[0] ?? 'clothing');
  const [view, setView] = useState<'model' | 'table'>('model');
  const [picked, setPicked] = useState<string | null>(null);
  const [tip, setTip] = useState<{ key: string; x: number; y: number } | null>(null);
  const [ready, setReady] = useState(0);
  const [broken, setBroken] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<DemandScene | null>(null);
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const shown = useMemo(() => skus.filter((s) => familyOf(s) === family), [skus, family]);
  const cells = useMemo(() => cellsFor(shown, weeks), [shown, weeks]);

  const axes = useMemo(() => {
    const full = cellsFor(shown, maxWeeks);
    const totals = new Map<string, number>();
    let max = 1;
    for (const c of full.values()) {
      totals.set(c.colour, (totals.get(c.colour) ?? 0) + c.demand);
      max = Math.max(max, c.demand);
    }
    // Biggest sellers go to the back so nothing tall hides what is behind it.
    const colours = [...totals.keys()].sort((a, b) => totals.get(b)! - totals.get(a)!);
    const sizes = (family === 'footwear' ? FOOTWEAR_SIZES : APPAREL_SIZES).filter((s) => shown.some((k) => k.size === s));
    return { colours, sizes, max: max * 1.08 };
  }, [shown, maxWeeks, family]);

  const data = useMemo<SceneData>(
    () => ({
      shape: `${axes.colours.join()}/${axes.sizes.join()}`,
      rows: axes.colours.map((c) => ({ label: colourBy.get(c)!.name, hex: colourBy.get(c)!.hex })),
      cols: axes.sizes,
      max: axes.max,
      cells: axes.colours.flatMap((colour, row) =>
        axes.sizes.map((size, col) => {
          const c = cells.get(`${colour}|${size}`);
          return {
            key: `${colour}|${size}`,
            row,
            col,
            demand: c?.demand ?? 0,
            covered: c?.covered ?? 0,
            stock: c?.stock ?? 0,
            heavy: c?.heavy ?? false,
          };
        }),
      ),
    }),
    [axes, cells],
  );

  useEffect(() => {
    if (view !== 'model' || broken) return;
    let dead = false;
    let made: DemandScene | null = null;
    import('./demandScene.ts')
      .then(({ createDemandScene }) => {
        if (dead || !host.current) return;
        made = createDemandScene(
          host.current,
          {
            hover: (key, x, y) => setTip(key ? { key, x, y } : null),
            pick: (key) => setPicked((p) => (p === key ? null : key)),
          },
          () => reducedRef.current,
        );
        scene.current = made;
        setReady((n) => n + 1);
      })
      .catch(() => !dead && setBroken(true));
    return () => {
      dead = true;
      made?.dispose();
      scene.current = null;
      setTip(null);
    };
  }, [view, broken]);

  useEffect(() => {
    scene.current?.setData(data);
  }, [data, ready]);

  const openSku = useStore((s) => s.openSku);
  const setLens = useStore((s) => s.setLens);
  const hoverCell = tip && cells.get(tip.key);
  const pickedCell = picked ? cells.get(picked) : undefined;
  const short = [...cells.values()].reduce((a, c) => a + c.short, 0);
  const demand = [...cells.values()].reduce((a, c) => a + c.demand, 0);
  const summary = `Over the next ${weeks} week${weeks === 1 ? '' : 's'}: about ${num(demand)} units will sell, and ${num(short)} of them are not in stock.`;
  const asTable = view === 'table' || broken;

  return (
    <div className="model">
      <div className="model-tools">
        {families.length > 1 && (
          <Segmented
            label="Product family"
            value={family}
            options={[
              { value: 'clothing', label: 'Clothing' },
              { value: 'footwear', label: 'Footwear' },
            ]}
            onChange={(v) => {
              setFamily(v);
              setPicked(null);
            }}
          />
        )}
        <Segmented
          label="Show as"
          value={view}
          options={[
            { value: 'model', label: 'Model' },
            { value: 'table', label: 'Table' },
          ]}
          onChange={setView}
        />
      </div>

      <p className="sr-only" aria-live="polite">
        {summary}
      </p>

      {asTable ? (
        <div key="table" className="model-table table-scroll">
          {broken && <p className="muted">3D is not available in this browser, so here are the same numbers.</p>}
          <table>
            <caption>Units expected to sell, over units in stock</caption>
            <thead>
              <tr>
                <th>Colour</th>
                {axes.sizes.map((s) => (
                  <th key={s} className="num">
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {axes.colours.map((colour) => (
                <tr key={colour}>
                  <th scope="row">
                    <Swatch colour={colour} /> {colourBy.get(colour)!.name}
                  </th>
                  {axes.sizes.map((size) => {
                    const c = cells.get(`${colour}|${size}`);
                    if (!c) return <td key={size} />;
                    const tone = c.short >= 1 ? 'short' : c.heavy ? 'heavy' : 'ok';
                    return (
                      <td key={size} className={`cell-${tone}`}>
                        <button type="button" onClick={() => setPicked(c.key)}>
                          <strong>{num(c.demand)}</strong>
                          <span>{num(c.stock)} in stock</span>
                          {c.short >= 1 && <em>{num(c.short)} short</em>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          key="canvas"
          ref={host}
          className="model-canvas"
          role="group"
          tabIndex={0}
          aria-label={`3D model of demand by colour and size. ${summary} Arrow keys turn the model; the Table view lists every number.`}
          onKeyDown={(e) => {
            const step: Record<string, [number, number]> = {
              ArrowLeft: [-0.12, 0],
              ArrowRight: [0.12, 0],
              ArrowUp: [0, 0.1],
              ArrowDown: [0, -0.1],
            };
            const s = step[e.key];
            if (s) {
              e.preventDefault();
              scene.current?.turn(...s);
            }
          }}
        />
      )}

      {hoverCell && tip && !asTable && (
        <div className="tip model-tip" style={{ left: tip.x + 16, top: tip.y - 10 }}>
          <strong>
            {colourBy.get(hoverCell.colour)!.name}, size {hoverCell.size}
          </strong>
          <span>
            {num(hoverCell.demand)} will sell, {num(hoverCell.stock)} in stock
          </span>
          {hoverCell.short >= 1 && <span className="short-text">{num(hoverCell.short)} short</span>}
          {hoverCell.heavy && <span className="heavy-text">Mostly slow stock</span>}
        </div>
      )}

      <div className="model-foot">
        <ul className="legend">
          <li>
            <i className="key key-solid" /> Will sell
          </li>
          <li>
            <i className="key key-glass" /> In stock
          </li>
          <li>
            <i className="key key-short" /> Short
          </li>
          <li>
            <i className="key key-heavy" /> Sitting
          </li>
        </ul>
        {!asTable && <span className="muted">Drag to turn. Select a block to see what is inside.</span>}
      </div>

      <AnimatePresence>
        {pickedCell && (
          <motion.div
            className="inspector"
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          >
            <header>
              <h3>
                {colourBy.get(pickedCell.colour)!.name}, size {pickedCell.size}
              </h3>
              <button type="button" className="btn btn-small" onClick={() => setPicked(null)}>
                Close
              </button>
            </header>
            <ul>
              {[...pickedCell.skus]
                .sort((a, b) => b.demand - a.demand)
                .map(({ sku, demand: d, stock }) => (
                  <li key={sku.code}>
                    <SkuLink sku={sku} />
                    <span className={d - stock >= 1 ? 'short-text' : sku.state === 'heavy' ? 'heavy-text' : 'muted'}>
                      {num(d)} to sell, {num(stock)} held
                    </span>
                  </li>
                ))}
            </ul>
            <button
              type="button"
              className="btn btn-solid"
              onClick={() => {
                if (pickedCell.skus.length === 1) openSku(pickedCell.skus[0].sku.code);
                else setLens({ colour: pickedCell.colour, size: pickedCell.size });
                setPicked(null);
              }}
            >
              {pickedCell.skus.length === 1 ? 'Open this SKU' : 'Focus Pinnacle on these'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
