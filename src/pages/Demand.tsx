import { useEffect, useMemo, useState } from 'react';
import { BUSINESS, colourBy, styleBy } from '../domain/catalogue.ts';
import { addDays, date, num, pct } from '../domain/format.ts';
import { BACKTEST_WEEKS } from '../domain/model.ts';
import { demandOver } from '../domain/stock.ts';
import { groupBy, outlook, series, sum } from '../domain/summary.ts';
import type { SkuModel } from '../domain/types.ts';
import { useInView, useModel, useStore } from '../state/store.ts';
import { Swatch } from '../components/ui.tsx';
import { WhenNear } from '../components/WhenNear.tsx';
import { DemandModel } from '../components/viz/DemandModel.tsx';
import { ForecastChart } from '../components/viz/ForecastChart.tsx';
import { Ranges, type Range } from '../components/viz/Ranges.tsx';

const LAST_WEEK = 12;

/** Change between the next 12 weeks and the same 12 weeks a year ago. */
function ahead(skus: SkuModel[]) {
  const { actual, forecast } = series(skus);
  const next = sum(forecast.slice(0, 12));
  const then = sum(actual.slice(-52, -40));
  return { actual, forecast, next, change: then ? next / then - 1 : 0 };
}

export function Demand() {
  const model = useModel();
  const skus = useInView();
  const setLens = useStore((s) => s.setLens);
  const total = useMemo(() => ahead(skus), [skus]);
  const units = useMemo(() => outlook(model, skus), [model, skus]);
  const ranges = useMemo<Range[]>(
    () =>
      [...groupBy(skus, (s) => s.style)]
        .map(([style, list]) => ({ style, ...ahead(list) }))
        .sort((a, b) => b.change - a.change),
    [skus],
  );

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>
            About {num(total.next)} units should sell in the next 12 weeks, {pct(total.change)} on last year
          </h1>
          <p>
            Each forecast combines how fast something has sold lately, the usual shape of its season, and whether its style
            and colour are gaining or losing ground.
          </p>
        </div>
        <aside className="accuracy">
          <strong>{Math.round(units.error * 100)}%</strong>
          <p>
            Typical weekly miss when the same method forecast the last {BACKTEST_WEEKS} weeks without seeing them.{' '}
            {Math.abs(units.bias) < 0.03
              ? 'Over the whole period it was close to the true total.'
              : `Over the whole period it ran ${pct(Math.abs(units.bias)).replace('+', '')} ${units.bias > 0 ? 'high' : 'low'}.`}
          </p>
        </aside>
      </div>

      <ForecastChart
        label="Weekly units sold and expected"
        actual={units.actual}
        forecast={units.forecast}
        lo={units.lo}
        hi={units.hi}
        back={units.back}
        format={(v) => `${num(v)} units`}
        height={320}
        ahead={LAST_WEEK}
      />
      <ul className="legend chart-legend">
        <li>
          <i className="key key-line" /> Sold
        </li>
        <li>
          <i className="key key-dotted" /> Expected
        </li>
        <li>
          <i className="key key-band" /> Likely range
        </li>
        <li>
          <i className="key key-back" /> What was forecast {BACKTEST_WEEKS} weeks ago
        </li>
      </ul>

      <WeekByWeek skus={skus} />

      <section className="section">
        <div className="section-head">
          <div>
            <h2>Each style’s year</h2>
            <p>
              Sorted from fastest rising to fastest fading. Every range is scaled to its own peak, so compare shapes rather
              than heights. Select one to focus on it.
            </p>
          </div>
        </div>
        <WhenNear height={780}>
          <Ranges ranges={ranges} onPick={(style) => setLens({ style })} />
        </WhenNear>
      </section>

      <Momentum skus={skus} />
    </div>
  );
}

function WeekByWeek({ skus }: { skus: SkuModel[] }) {
  const [week, setWeek] = useState(4);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    if (week >= LAST_WEEK) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setWeek((w) => w + 1), 700);
    return () => clearTimeout(t);
  }, [playing, week]);

  const gone = useMemo(() => skus.filter((s) => s.runoutDays <= week * 7 && s.weekly > 0.25).length, [skus, week]);

  return (
    <section className="section">
      <div className="section-head">
        <div>
          <h2>Watch demand break through your stock</h2>
          <p>
            Move forward a week at a time. Orange appears where buyers will arrive and find nothing, if you order nothing
            new.
          </p>
        </div>
      </div>
      <div className="panel timeline">
        <div className="scrub">
          <button
            type="button"
            className="btn btn-solid"
            onClick={() => {
              if (playing) return setPlaying(false);
              if (week >= LAST_WEEK) setWeek(1);
              setPlaying(true);
            }}
          >
            {playing ? 'Pause' : 'Play 12 weeks'}
          </button>
          <label>
            <span className="sr-only">Weeks ahead</span>
            <input
              type="range"
              min={1}
              max={LAST_WEEK}
              value={week}
              onChange={(e) => {
                setPlaying(false);
                setWeek(Number(e.target.value));
              }}
              aria-valuetext={`${week} weeks ahead, to ${date(addDays(BUSINESS.asOf, week * 7))}`}
            />
          </label>
          <p>
            <strong>By {date(addDays(BUSINESS.asOf, week * 7))}</strong>
            <span className={gone ? 'short-text' : 'muted'}>
              {gone ? `${num(gone)} SKUs would be sold out` : 'nothing would be sold out'}
            </span>
          </p>
        </div>
        <div className="timeline-model">
          <WhenNear height={520}>
            <DemandModel skus={skus} weeks={week} maxWeeks={LAST_WEEK} />
          </WhenNear>
        </div>
      </div>
    </section>
  );
}

function Momentum({ skus }: { skus: SkuModel[] }) {
  const setLens = useStore((s) => s.setLens);
  const rows = useMemo(
    () =>
      [...groupBy(skus, (s) => `${s.style}-${s.colour}`)]
        .map(([key, list]) => ({
          key,
          style: list[0].style,
          colour: list[0].colour,
          growth: list[0].growth,
          next: list.reduce((a, s) => a + demandOver(s.forecast, 84), 0),
        }))
        .filter((r) => r.next > 8)
        .sort((a, b) => b.growth - a.growth),
    [skus],
  );
  if (rows.length < 4) return null;

  const list = (title: string, note: string, items: typeof rows) => (
    <section>
      <h2>{title}</h2>
      <p className="muted">{note}</p>
      <ul className="momentum">
        {items.map((r) => (
          <li key={r.key}>
            <button type="button" onClick={() => setLens({ style: r.style, colour: r.colour })}>
              <Swatch colour={r.colour} />
              <span>
                {styleBy.get(r.style)!.name} in {colourBy.get(r.colour)!.name}
              </span>
              <span className="muted">{num(r.next)} expected</span>
              <strong>{pct(r.growth)}</strong>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="section split split-even">
      {list('Gaining ground', 'Year-on-year demand. Buy these with more confidence.', rows.filter((r) => r.growth > 0).slice(0, 6))}
      {list('Losing ground', 'Buy lighter, or not at all.', rows.filter((r) => r.growth < 0).slice(-6).reverse())}
    </div>
  );
}
