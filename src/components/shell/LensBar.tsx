/**
 * The SKU code as the app-wide filter: brand, style, colour, size. Whatever is
 * set here scopes every screen.
 */
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { BRANDS, brandBy, colourBy, STYLES, styleBy } from '../../domain/catalogue.ts';
import { num } from '../../domain/format.ts';
import { matches, SEGMENTS, type Segment } from '../../domain/lens.ts';
import { useInView, useModel, useStore } from '../../state/store.ts';
import { Swatch } from '../ui.tsx';

const TITLE: Record<Segment, string> = { brand: 'Brand', style: 'Style', colour: 'Colour', size: 'Size' };
const ANY: Record<Segment, string> = { brand: 'Any brand', style: 'Any style', colour: 'Any colour', size: 'Any size' };

function nameOf(segment: Segment, code: string): string {
  if (segment === 'brand') return brandBy.get(code)!.name;
  if (segment === 'style') return styleBy.get(code)!.name;
  if (segment === 'colour') return colourBy.get(code)!.name;
  return '';
}

export function LensBar() {
  const model = useModel();
  const inView = useInView();
  const lens = useStore((s) => s.lens);
  const clear = useStore((s) => s.clearLens);
  const active = Object.keys(lens).length > 0;

  return (
    <div className="lens">
      <span className="lens-label" id="lens-label">
        Looking at
      </span>
      <div className="lens-code" role="group" aria-labelledby="lens-label">
        {SEGMENTS.map((segment, i) => (
          <span key={segment} className="lens-part">
            {i > 0 && (
              <span className="lens-dash" aria-hidden="true">
                -
              </span>
            )}
            <Slot segment={segment} />
          </span>
        ))}
      </div>
      <div className="lens-end">
        <span className="muted">
          {active ? `${num(inView.length)} of ${num(model.skus.length)} SKUs` : `All ${num(model.skus.length)} SKUs`}
        </span>
        <AnimatePresence>
          {active && (
            <motion.button
              type="button"
              className="btn btn-small"
              onClick={clear}
              initial={{ opacity: 0, x: 6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 6 }}
            >
              Show everything
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Slot({ segment }: { segment: Segment }) {
  const model = useModel();
  const lens = useStore((s) => s.lens);
  const setLens = useStore((s) => s.setLens);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const value = lens[segment];

  const options = useMemo(() => {
    const order: string[] =
      segment === 'brand'
        ? BRANDS.map((b) => b.code)
        : segment === 'style'
          ? STYLES.map((s) => s.code)
          : [...new Set(model.skus.map((s) => s[segment]))];
    // Count what each choice would show given the other segments.
    const others = { ...lens, [segment]: undefined };
    if (segment === 'brand') delete others.style;
    return [
      { code: '', count: model.skus.filter((s) => matches(s, others)).length },
      ...order
        .map((code) => ({ code, count: model.skus.filter((s) => s[segment] === code && matches(s, others)).length }))
        .filter((o) => o.count > 0),
    ];
  }, [model, lens, segment]);

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, at]);

  const show = () => {
    setAt(Math.max(0, options.findIndex((o) => o.code === (value ?? ''))));
    setOpen(true);
  };
  const pick = (code: string) => {
    setLens({ [segment]: code || undefined });
    setOpen(false);
    button.current?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') setAt((i) => Math.min(options.length - 1, i + 1));
    else if (e.key === 'ArrowUp') setAt((i) => Math.max(0, i - 1));
    else if (e.key === 'Home') setAt(0);
    else if (e.key === 'End') setAt(options.length - 1);
    else if (e.key === 'Enter' || e.key === ' ') pick(options[at].code);
    else if (e.key === 'Escape') {
      setOpen(false);
      button.current?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
      return;
    } else return;
    e.preventDefault();
  };

  return (
    <div className="slot" ref={root}>
      <button
        ref={button}
        type="button"
        className={`slot-btn${value ? ' is-set' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${TITLE[segment]}: ${value ? nameOf(segment, value) || value : 'any'}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            show();
          }
        }}
      >
        {value ? (
          <>
            {segment === 'colour' && <Swatch colour={value} />}
            <span className="code">{value}</span>
            <span className="slot-name">{nameOf(segment, value)}</span>
          </>
        ) : (
          <span className="slot-any">{ANY[segment]}</span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            ref={list}
            className="slot-list"
            role="listbox"
            tabIndex={-1}
            aria-label={TITLE[segment]}
            aria-activedescendant={`opt-${segment}-${at}`}
            onKeyDown={onKey}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.1 } }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            {options.map((o, i) => (
              <li
                key={o.code || 'any'}
                id={`opt-${segment}-${i}`}
                data-i={i}
                role="option"
                aria-selected={o.code === (value ?? '')}
                className={i === at ? 'at' : undefined}
                onPointerMove={() => setAt(i)}
                onClick={() => pick(o.code)}
              >
                {segment === 'colour' && o.code && <Swatch colour={o.code} />}
                {o.code ? (
                  <>
                    <span className="code">{o.code}</span>
                    <span>{nameOf(segment, o.code)}</span>
                  </>
                ) : (
                  <span>{ANY[segment]}</span>
                )}
                <span className="slot-count">{o.count}</span>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
