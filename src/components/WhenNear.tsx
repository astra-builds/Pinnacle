import { useCallback, useState, type ReactNode } from 'react';

/**
 * Builds its children only once they are close to the screen, so changing
 * screens stays quick. Holds the given height until then.
 */
export function WhenNear({ height, children }: { height: number; children: ReactNode }) {
  const [near, setNear] = useState(false);
  const ref = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '240px 0px' });
    io.observe(node);
    return () => io.disconnect();
  }, []);

  return near ? <>{children}</> : <div ref={ref} style={{ minHeight: height }} />;
}
