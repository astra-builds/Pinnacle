import { flushSync } from 'react-dom';
import type { MouseEvent } from 'react';

/** Go into the app, revealing it in a circle from where the click happened. */
export function openApp(hash: string) {
  return (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    const enter = () => {
      history.pushState(null, '', hash);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      window.scrollTo(0, 0);
    };
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return enter();

    const root = document.documentElement;
    const at = event.currentTarget.getBoundingClientRect();
    // Keyboard activation has no pointer position, so grow from the control itself.
    root.style.setProperty('--reveal-x', `${event.clientX || at.left + at.width / 2}px`);
    root.style.setProperty('--reveal-y', `${event.clientY || at.top + at.height / 2}px`);
    root.classList.add('is-revealing');
    document.startViewTransition(() => flushSync(enter)).finished.finally(() => root.classList.remove('is-revealing'));
  };
}

export const scrollToY = (top: number) =>
  window.scrollTo({ top, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
