import { animate, motion } from 'motion/react';
import { useEffect, useId, useRef } from 'react';
import { brandBy, colourBy, styleBy } from '../domain/catalogue.ts';
import type { Sku, StockState } from '../domain/types.ts';
import { useReducedMotion } from '../lib/hooks.ts';
import { useStore } from '../state/store.ts';

export const STATE_LABEL: Record<StockState, string> = {
  short: 'Running out',
  ok: 'Healthy',
  heavy: 'Sitting too long',
};

export function State({ state }: { state: StockState }) {
  return <span className={`state state-${state}`}>{STATE_LABEL[state]}</span>;
}

export function Swatch({ colour }: { colour: string }) {
  return <span className="swatch" style={{ background: colourBy.get(colour)?.hex }} aria-hidden="true" />;
}

export const skuName = (s: Sku) =>
  `${styleBy.get(s.style)!.name}, ${colourBy.get(s.colour)!.name}, ${s.size}`;

export const skuMaker = (s: Sku) => brandBy.get(s.brand)!.maker;

/** A SKU that opens its side panel. */
export function SkuLink({ sku }: { sku: Sku }) {
  const open = useStore((s) => s.openSku);
  return (
    <button type="button" className="sku-link" onClick={() => open(sku.code)}>
      <Swatch colour={sku.colour} />
      <span>
        <strong>{skuName(sku)}</strong>
        <span className="code">{sku.code}</span>
      </span>
    </button>
  );
}

/** Counts from the old value to the new one. */
export function Num({ value, format }: { value: number; format: (v: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(value);
  const reduced = useReducedMotion();

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (reduced || from.current === value) {
      from.current = value;
      node.textContent = format(value);
      return;
    }
    const controls = animate(from.current, value, {
      duration: 0.6,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        from.current = v;
        node.textContent = format(v);
      },
    });
    return () => controls.stop();
  }, [value, format, reduced]);

  return <span ref={ref}>{format(from.current)}</span>;
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.value === value && (
            <motion.span className="seg-thumb" layoutId={id} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} />
          )}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Sparkline({
  values,
  width = 92,
  height = 26,
}: {
  values: number[];
  width?: number;
  height?: number;
}) {
  const max = Math.max(1, ...values);
  const d = values
    .map((v, i) => `${i ? 'L' : 'M'}${(i / (values.length - 1)) * width},${height - 2 - (v / max) * (height - 4)}`)
    .join('');
  return (
    <svg width={width} height={height} aria-hidden="true">
      <path d={`${d}L${width},${height}L0,${height}Z`} fill="var(--sunk)" />
      <path d={d} fill="none" stroke="var(--ink)" strokeWidth="1.4" />
    </svg>
  );
}

export function Stepper({ value, step, label, onChange }: { value: number; step: number; label: string; onChange: (v: number) => void }) {
  return (
    <span className="stepper">
      <button type="button" aria-label={`Fewer ${label}`} onClick={() => onChange(value - step)} disabled={value <= 0}>
        −
      </button>
      <input
        type="number"
        min={0}
        step={step}
        value={value}
        aria-label={`Quantity of ${label}`}
        onChange={(e) => onChange(Math.round(Number(e.target.value) || 0))}
      />
      <button type="button" aria-label={`More ${label}`} onClick={() => onChange(value + step)}>
        +
      </button>
    </span>
  );
}
