import { motion } from 'motion/react';
import { useCallback, useMemo, useState } from 'react';
import { DIMENSIONS, type DimensionId } from '../domain/dimensions.ts';
import { money, moneyShort, num, pct } from '../domain/format.ts';
import { groupBy, sum, type Metric } from '../domain/summary.ts';
import type { SkuModel } from '../domain/types.ts';
import { useInView, useStore } from '../state/store.ts';
import { Segmented, SkuLink, Sparkline, Swatch } from '../components/ui.tsx';
import { FlowDiagram } from '../components/viz/FlowDiagram.tsx';
import { WhenNear } from '../components/WhenNear.tsx';

type Weeks = 4 | 12 | 52;

/** Value in the last `weeks`, and in the same weeks a year earlier. */
function period(skus: SkuModel[], weeks: number, metric: Metric) {
  let now = 0;
  let then = 0;
  for (const s of skus) {
    const k = metric === 'revenue' ? s.price : 1;
    now += sum(s.history.slice(-weeks)) * k;
    then += sum(s.history.slice(-weeks - 52, -52)) * k;
  }
  return { now, change: then ? now / then - 1 : null };
}

const Change = ({ value }: { value: number | null }) =>
  value === null ? <span className="muted">new</span> : <span>{pct(value)}</span>;

export function Sales() {
  const skus = useInView();
  const [weeks, setWeeks] = useState<Weeks>(12);
  const [metric, setMetric] = useState<Metric>('units');
  const format = metric === 'revenue' ? moneyShort : (v: number) => `${num(v)} units`;
  const valueOf = useCallback(
    (s: SkuModel) => sum(s.history.slice(-weeks)) * (metric === 'revenue' ? s.price : 1),
    [weeks, metric],
  );
  const total = period(skus, weeks, metric);
  const periodName = weeks === 52 ? 'year' : `${weeks} weeks`;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>
            {format(total.now)} sold in the last {periodName}
            {total.change !== null && `, ${pct(total.change)} on a year ago`}
          </h1>
          <p>
            Follow sales from brand to style to colour to size, the four parts of every SKU code. Select any part to focus
            the whole of Pinnacle on it.
          </p>
        </div>
        <div className="controls">
          <Segmented
            label="Period"
            value={weeks}
            options={[
              { value: 4, label: '4 weeks' },
              { value: 12, label: '12 weeks' },
              { value: 52, label: 'Year' },
            ]}
            onChange={setWeeks}
          />
          <Segmented
            label="Measure"
            value={metric}
            options={[
              { value: 'units', label: 'Units' },
              { value: 'revenue', label: 'Revenue' },
            ]}
            onChange={setMetric}
          />
        </div>
      </div>

      <FlowDiagram skus={skus} valueOf={valueOf} format={format} />

      <WhenNear height={900}>
        <div className="section split split-even">
          <Ranking skus={skus} weeks={weeks} metric={metric} />
          <Cross skus={skus} weeks={weeks} metric={metric} />
        </div>

        <Movers skus={skus} weeks={weeks} />
      </WhenNear>
    </div>
  );
}

function Ranking({ skus, weeks, metric }: { skus: SkuModel[]; weeks: Weeks; metric: Metric }) {
  const [by, setBy] = useState<DimensionId>('style');
  const setLens = useStore((s) => s.setLens);
  const dim = DIMENSIONS[by];
  const rows = useMemo(
    () =>
      [...groupBy(skus, dim.of)]
        .map(([code, list]) => {
          const spark = Array<number>(26).fill(0);
          for (const s of list) s.history.slice(-26).forEach((v, i) => (spark[i] += v));
          return { code, ...period(list, weeks, metric), spark };
        })
        .sort((a, b) => b.now - a.now),
    [skus, dim, weeks, metric],
  );
  const max = Math.max(1, ...rows.map((r) => r.now));

  return (
    <section>
      <div className="section-head">
        <div>
          <h2>Best sellers</h2>
          <p>Change compares with the same weeks a year ago.</p>
        </div>
        <Segmented
          label="Rank by"
          value={by}
          options={(['style', 'category', 'colour', 'size', 'brand'] as DimensionId[]).map((d) => ({
            value: d,
            label: DIMENSIONS[d].label,
          }))}
          onChange={setBy}
        />
      </div>
      <div className="table-scroll">
        <table className="rows">
          <thead>
            <tr>
              <th>{dim.label}</th>
              <th className="bar-col">
                <span className="sr-only">Share</span>
              </th>
              <th className="num">{metric === 'revenue' ? 'Revenue' : 'Units'}</th>
              <th className="num">Change</th>
              <th>Last 26 weeks</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${by}-${r.code}`}>
                <td>
                  {dim.lens ? (
                    <button type="button" className="text-btn" onClick={() => setLens(dim.lens!(r.code))}>
                      {by === 'colour' && <Swatch colour={r.code} />} {dim.name(r.code)}
                    </button>
                  ) : (
                    dim.name(r.code)
                  )}
                </td>
                <td className="bar-col">
                  <motion.i className="bar" initial={{ scaleX: 0 }} animate={{ scaleX: r.now / max }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }} />
                </td>
                <td className="num">{metric === 'revenue' ? money(r.now) : num(r.now)}</td>
                <td className="num">
                  <Change value={r.change} />
                </td>
                <td>
                  <Sparkline values={r.spark} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const CROSSABLE: DimensionId[] = ['brand', 'style', 'category', 'colour', 'size'];

function Cross({ skus, weeks, metric }: { skus: SkuModel[]; weeks: Weeks; metric: Metric }) {
  const [rowId, setRow] = useState<DimensionId>('category');
  const [colId, setCol] = useState<DimensionId>('colour');
  const setLens = useStore((s) => s.setLens);
  const row = DIMENSIONS[rowId];
  const col = DIMENSIONS[colId];

  const { rows, cols, cells, max } = useMemo(() => {
    const groups = groupBy(skus, (s) => `${row.of(s)}|${col.of(s)}`);
    const cells = new Map([...groups].map(([k, list]) => [k, period(list, weeks, metric)]));
    return {
      rows: row.order.filter((c) => skus.some((s) => row.of(s) === c)),
      cols: col.order.filter((c) => skus.some((s) => col.of(s) === c)),
      cells,
      max: Math.max(1, ...[...cells.values()].map((c) => c.now)),
    };
  }, [skus, row, col, weeks, metric]);

  const picker = (label: string, value: DimensionId, set: (d: DimensionId) => void, other: DimensionId) => (
    <label className="picker">
      {label}
      <select value={value} onChange={(e) => set(e.target.value as DimensionId)}>
        {CROSSABLE.filter((d) => d !== other).map((d) => (
          <option key={d} value={d}>
            {DIMENSIONS[d].label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section>
      <div className="section-head">
        <div>
          <h2>Cross two attributes</h2>
          <p>Bigger squares sold more. Empty spaces are combinations you do not carry.</p>
        </div>
        <div className="controls">
          {picker('Down', rowId, setRow, colId)}
          {picker('Across', colId, setCol, rowId)}
        </div>
      </div>
      <div className="table-scroll">
        <table className="cross">
          <thead>
            <tr>
              <th>
                <span className="sr-only">{row.label}</span>
              </th>
              {cols.map((c) => (
                <th key={c} scope="col" title={col.name(c)}>
                  {colId === 'colour' && <Swatch colour={c} />}
                  <span>{col.name(c)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r}>
                <th scope="row">{row.name(r)}</th>
                {cols.map((c) => {
                  const cell = cells.get(`${r}|${c}`);
                  if (!cell) return <td key={c} />;
                  const side = Math.max(4, Math.sqrt(cell.now / max) * 34);
                  const text = `${row.name(r)} and ${col.name(c)}: ${metric === 'revenue' ? money(cell.now) : `${num(cell.now)} units`}${cell.change === null ? '' : `, ${pct(cell.change)} on a year ago`}`;
                  return (
                    <td key={c}>
                      <button
                        type="button"
                        title={text}
                        aria-label={text}
                        onClick={() => setLens({ ...row.lens?.(r), ...col.lens?.(c) })}
                      >
                        <motion.i initial={false} animate={{ width: side, height: side }} />
                        <span>{metric === 'revenue' ? moneyShort(cell.now) : num(cell.now)}</span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Movers({ skus, weeks }: { skus: SkuModel[]; weeks: Weeks }) {
  const ranked = useMemo(
    () => skus.map((s) => ({ s, units: sum(s.history.slice(-weeks)) })).sort((a, b) => b.units - a.units),
    [skus, weeks],
  );
  const list = (title: string, note: string, rows: typeof ranked) => (
    <section>
      <h2>{title}</h2>
      <p className="muted">{note}</p>
      <ul className="movers">
        {rows.map(({ s, units }) => (
          <li key={s.code}>
            <SkuLink sku={s} />
            <span>
              <strong>{num(units)}</strong> sold
            </span>
          </li>
        ))}
      </ul>
    </section>
  );

  if (ranked.length < 10) return null;
  return (
    <div className="section split split-even">
      {list('Fastest SKUs', 'Never let these run out.', ranked.slice(0, 6))}
      {list('Slowest SKUs', 'Question these before reordering.', ranked.slice(-6).reverse())}
    </div>
  );
}
