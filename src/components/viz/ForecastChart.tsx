/** Past sales as a solid profile, the forecast and its range to the right. */
import { motion } from 'motion/react';
import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { BUSINESS } from '../../domain/catalogue.ts';
import { date, monthName } from '../../domain/format.ts';
import { WEEKS, weekStart } from '../../domain/generate.ts';
import { useWidth } from '../../lib/hooks.ts';

interface Props {
  label: string;
  actual: number[];
  forecast: number[];
  lo?: number[];
  hi?: number[];
  /** Forecast made earlier for the most recent weeks, to compare with what happened. */
  back?: number[];
  format: (v: number) => string;
  height?: number;
  past?: number;
  ahead?: number;
}

const ease = [0.22, 1, 0.36, 1] as const;

export function ForecastChart({ label, actual, forecast, lo, hi, back, format, height = 280, past = 52, ahead = 12 }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const shown = actual.slice(-past);
  const fc = forecast.slice(0, ahead);
  const n = shown.length + fc.length;
  const pad = { l: 4, r: 4, t: 34, b: 26 };
  const top = Math.max(1, ...shown, ...(hi ? hi.slice(0, ahead) : fc), ...(back ?? []));
  const x = (i: number) => pad.l + (i / (n - 1)) * (width - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / (top * 1.04)) * (height - pad.t - pad.b);
  const base = y(0);
  const line = (vals: number[], from: number) =>
    vals.map((v, i) => `${i ? 'L' : 'M'}${x(from + i).toFixed(1)},${y(v).toFixed(1)}`).join('');

  const last = shown.length - 1;
  const actualLine = line(shown, 0);
  const actualArea = `${actualLine}L${x(last).toFixed(1)},${base}L${x(0).toFixed(1)},${base}Z`;
  const fcLine = line([shown[last], ...fc], last);
  const lower = lo ? [shown[last], ...lo.slice(0, ahead)] : [];
  const band =
    lo && hi
      ? `${line([shown[last], ...hi.slice(0, ahead)], last)}${lower
          .map((v, i) => `L${x(last + i).toFixed(1)},${y(v).toFixed(1)}`)
          .reverse()
          .join('')}Z`
      : '';

  const peak = shown.indexOf(Math.max(...shown));
  const flat = (d: string) => d.replace(/,(-?[\d.]+)/g, `,${base}`);
  const at = (i: number) => weekStart(WEEKS - shown.length + i, BUSINESS.asOf);
  const value = (i: number) => (i <= last ? shown[i] : fc[i - shown.length]);

  const months: number[] = [];
  for (let i = 1; i < n; i++) if (monthName(at(i)) !== monthName(at(i - 1))) months.push(i);
  const step = width < 640 ? 3 : 1;

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - box.left - pad.l) / (width - pad.l - pad.r)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setHover((h) => Math.max(0, Math.min(n - 1, (h ?? last) + (e.key === 'ArrowLeft' ? -1 : 1))));
  };

  return (
    <div ref={ref} className="chart" style={{ minHeight: height }}>
      {width > 0 && (
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`${label}. Use left and right arrow keys to read each week.`}
        tabIndex={0}
        onPointerMove={move}
        onPointerLeave={() => setHover(null)}
        onKeyDown={key}
        onBlur={() => setHover(null)}
      >
        <defs>
          <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="5" stroke="#101b2d" strokeOpacity="0.16" strokeWidth="1.4" />
          </pattern>
          <linearGradient id="profile" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#101b2d" stopOpacity="0.13" />
            <stop offset="1" stopColor="#101b2d" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {months
          .filter((_, k) => k % step === 0)
          .map((i) => (
            <text key={i} x={x(i)} y={height - 8} className="axis">
              {monthName(at(i))}
            </text>
          ))}
        <line x1={pad.l} x2={width - pad.r} y1={base} y2={base} stroke="#b9c2cf" />

        <motion.path initial={{ d: flat(actualArea) }} animate={{ d: actualArea }} transition={{ duration: 0.8, ease }} fill="url(#profile)" />
        {band && (
          <motion.path initial={{ d: flat(band) }} animate={{ d: band }} transition={{ duration: 0.8, ease }} fill="url(#hatch)" />
        )}
        <motion.path
          initial={{ d: flat(actualLine) }}
          animate={{ d: actualLine }}
          transition={{ duration: 0.8, ease }}
          fill="none"
          stroke="#101b2d"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <motion.path
          initial={{ d: flat(fcLine) }}
          animate={{ d: fcLine }}
          transition={{ duration: 0.8, ease }}
          fill="none"
          stroke="#101b2d"
          strokeWidth="1.8"
          strokeDasharray="2 4"
          strokeLinecap="round"
        />
        {back && (
          <path d={line(back, shown.length - back.length)} fill="none" stroke="var(--heavy)" strokeWidth="1.6" />
        )}

        <line x1={x(last)} x2={x(last)} y1={16} y2={base} stroke="#101b2d" strokeWidth="1" />
        <text x={x(last) - 7} y={14} className="axis axis-strong" textAnchor="end">
          Sold
        </text>
        <text x={x(last) + 7} y={14} className="axis axis-strong">
          Expected
        </text>

        {shown[peak] > 0 && x(peak) < x(last) - 90 && (
          <g transform={`translate(${x(peak)},${y(shown[peak])})`}>
            <path d="M0,-4 L5,-12 L-5,-12 Z" fill="#101b2d" />
            <text y={-17} className="axis axis-strong" textAnchor={x(peak) < 90 ? 'start' : 'middle'}>
              Busiest week, {format(shown[peak])}
            </text>
          </g>
        )}

        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t - 6} y2={base} stroke="#101b2d" strokeOpacity="0.35" />
            <circle cx={x(hover)} cy={y(value(hover))} r="4.5" fill="#101b2d" stroke="#fff" strokeWidth="2" />
          </g>
        )}
      </svg>
      )}
      {hover !== null && (
        <div
          className="tip"
          style={{ left: Math.max(0, Math.min(width - 190, x(hover) + 12)), top: Math.max(0, y(value(hover)) - 30) }}
          role="status"
        >
          <span className="muted">Week of {date(at(hover))}</span>
          <strong>{format(value(hover))}</strong>
          {hover > last && lo && hi && (
            <span className="muted">
              likely {format(lo[hover - shown.length])} to {format(hi[hover - shown.length])}
            </span>
          )}
          {back && hover <= last && hover > last - back.length && (
            <span className="heavy-text">forecast then: {format(back[hover - (shown.length - back.length)])}</span>
          )}
        </div>
      )}
    </div>
  );
}
