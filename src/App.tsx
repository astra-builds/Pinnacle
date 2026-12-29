import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useEffect, type ReactNode } from 'react';
import { CommandPalette } from './components/shell/CommandPalette.tsx';
import { Header } from './components/shell/Header.tsx';
import { LensBar } from './components/shell/LensBar.tsx';
import { SkuDrawer } from './components/shell/SkuDrawer.tsx';
import { PAGES, useRoute, type PageId } from './lib/router.ts';
import { Buy } from './pages/Buy.tsx';
import { Demand } from './pages/Demand.tsx';
import { Products } from './pages/Products.tsx';
import { Sales } from './pages/Sales.tsx';
import { Stock } from './pages/Stock.tsx';
import { Today } from './pages/Today.tsx';

function screen(page: PageId, param?: string): ReactNode {
  switch (page) {
    case 'today':
      return <Today />;
    case 'products':
      return <Products param={param} />;
    case 'sales':
      return <Sales />;
    case 'demand':
      return <Demand />;
    case 'stock':
      return <Stock param={param} />;
    case 'buy':
      return <Buy />;
  }
}

export function App() {
  const { page, param } = useRoute();

  useEffect(() => {
    document.title = `${PAGES.find((p) => p.id === page)!.label} | Pinnacle`;
  }, [page]);

  return (
    <MotionConfig reducedMotion="user">
      <button type="button" className="skip" onClick={() => document.getElementById('main')?.focus()}>
        Skip to content
      </button>
      <Header page={page} />
      <LensBar />
      <main id="main" tabIndex={-1}>
        <AnimatePresence mode="wait" initial={false} onExitComplete={() => window.scrollTo(0, 0)}>
          <motion.div
            key={page}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.34, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.14, ease: 'easeIn' } }}
          >
            {screen(page, param)}
          </motion.div>
        </AnimatePresence>
      </main>
      <SkuDrawer />
      <CommandPalette />
    </MotionConfig>
  );
}
