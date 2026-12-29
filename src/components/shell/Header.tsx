import { AnimatePresence, motion } from 'motion/react';
import { BUSINESS } from '../../domain/catalogue.ts';
import { num } from '../../domain/format.ts';
import { href, PAGES, type PageId } from '../../lib/router.ts';
import { useDraft, useStore } from '../../state/store.ts';

export function Logo() {
  return (
    <svg width="24" height="22" viewBox="0 0 24 22" aria-hidden="true" fill="currentColor">
      <rect x="0" y="13" width="3" height="9" />
      <rect x="5" y="8" width="3" height="14" />
      <rect x="10" y="0" width="4" height="22" />
      <rect x="16" y="6" width="2" height="16" />
      <rect x="21" y="12" width="3" height="10" />
    </svg>
  );
}

export function Header({ page }: { page: PageId }) {
  const { lines } = useDraft();
  const setPalette = useStore((s) => s.setPalette);

  return (
    <header className="header">
      <a className="brand" href="#" aria-label="Pinnacle home page">
        <Logo />
        <span className="brand-name">Pinnacle</span>
        <span className="brand-shop">{BUSINESS.name}</span>
      </a>

      <nav aria-label="Main">
        {PAGES.map((p) => (
          <a key={p.id} href={href(p.id)} aria-current={p.id === page ? 'page' : undefined}>
            {p.label}
            {p.id === page && (
              <motion.span
                className="nav-mark"
                layoutId="nav-mark"
                transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              />
            )}
          </a>
        ))}
      </nav>

      <div className="header-end">
        <button type="button" className="search-btn" onClick={() => setPalette(true)}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="m9.5 9.5 3 3" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <span>Find anything</span>
          <kbd>Ctrl K</kbd>
        </button>
        <a className="order-btn" href={href('buy')}>
          <span>Draft order</span>
          <span className="order-count">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={lines.length}
                initial={{ y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -10, opacity: 0 }}
                transition={{ duration: 0.22 }}
              >
                {num(lines.length)}
              </motion.span>
            </AnimatePresence>
          </span>
        </a>
      </div>
    </header>
  );
}
