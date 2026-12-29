import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { brandBy, STYLES } from '../../domain/catalogue.ts';
import { go, PAGES } from '../../lib/router.ts';
import { useModel, useStore } from '../../state/store.ts';
import { skuName, Swatch } from '../ui.tsx';

interface Item {
  id: string;
  title: string;
  hint: string;
  words: string;
  colour?: string;
  run: () => void;
}

export function CommandPalette() {
  const open = useStore((s) => s.palette);
  const setOpen = useStore((s) => s.setPalette);
  const openSku = useStore((s) => s.openSku);
  const setLens = useStore((s) => s.setLens);
  const model = useModel();
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!useStore.getState().palette);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  useEffect(() => {
    const d = dialog.current!;
    if (open && !d.open) {
      setQ('');
      setAt(0);
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const pages: Item[] = PAGES.map((p) => ({
      id: p.id,
      title: p.label,
      hint: 'Screen',
      words: p.label,
      run: () => go(p.id),
    }));
    const styles: Item[] = STYLES.map((s) => ({
      id: s.code,
      title: s.name,
      hint: `Show only this style across Pinnacle`,
      words: `${s.name} ${s.code} ${brandBy.get(s.brand)!.name} style`,
      run: () => setLens({ style: s.code, colour: undefined, size: undefined }),
    }));
    const skus: Item[] = model.skus.map((s) => ({
      id: s.code,
      title: skuName(s),
      hint: s.code,
      words: `${s.code} ${skuName(s)} ${brandBy.get(s.brand)!.name}`,
      colour: s.colour,
      run: () => openSku(s.code),
    }));
    return [...pages, ...styles, ...skus];
  }, [model, openSku, setLens]);

  const found = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return items.slice(0, PAGES.length + 6);
    return items
      .filter((i) => {
        const hay = i.words.toLowerCase();
        const words = hay.split(/[\s,]+/);
        return terms.every((t) => (t.length === 1 ? words.includes(t) : hay.includes(t)));
      })
      .slice(0, 40);
  }, [items, q]);

  useEffect(() => {
    document.getElementById(`cmd-${at}`)?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const run = (item: Item) => {
    setOpen(false);
    item.run();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') setAt((i) => Math.min(found.length - 1, i + 1));
    else if (e.key === 'ArrowUp') setAt((i) => Math.max(0, i - 1));
    else if (e.key === 'Enter' && found[at]) run(found[at]);
    else return;
    e.preventDefault();
  };

  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Find anything"
      onClose={() => setOpen(false)}
      onClick={(e) => e.target === dialog.current && setOpen(false)}
    >
      <input
        autoFocus
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="cmd-list"
        aria-activedescendant={found[at] ? `cmd-${at}` : undefined}
        placeholder="Search a product, a SKU code, or a screen"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setAt(0);
        }}
        onKeyDown={onKey}
      />
      <ul id="cmd-list" role="listbox" aria-label="Results">
        {found.map((item, i) => (
          <li
            key={item.id}
            id={`cmd-${i}`}
            role="option"
            aria-selected={i === at}
            onPointerMove={() => setAt(i)}
            onClick={() => run(item)}
          >
            {item.colour ? <Swatch colour={item.colour} /> : <span className="swatch swatch-none" />}
            <span>{item.title}</span>
            <span className={item.colour ? 'code muted' : 'muted'}>{item.hint}</span>
          </li>
        ))}
      </ul>
      {!found.length && <p className="palette-empty">Nothing matches “{q}”. Try a style name such as Ridgeline, or part of a code.</p>}
    </dialog>
  );
}
