import { useSyncExternalStore } from 'react';

export const PAGES = [
  { id: 'today', label: 'Today' },
  { id: 'products', label: 'Products' },
  { id: 'sales', label: 'Sales' },
  { id: 'demand', label: 'Demand' },
  { id: 'stock', label: 'Stock' },
  { id: 'buy', label: 'Buy' },
] as const;

export type PageId = (typeof PAGES)[number]['id'];

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

export function useRoute(): { page: PageId; param: string | undefined } {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const [, page, param] = hash.split('/');
  return { page: PAGES.find((p) => p.id === page)?.id ?? 'today', param };
}

export const href = (page: PageId, param?: string) => `#/${page}${param ? `/${param}` : ''}`;

export function go(page: PageId, param?: string) {
  window.location.hash = href(page, param);
}
