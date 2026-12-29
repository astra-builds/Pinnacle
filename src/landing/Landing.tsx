import { MotionConfig } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { loadRecords } from '../data/repository.ts';
import { buildModel } from '../domain/model.ts';
import { Accuracy } from './Accuracy.tsx';
import { Budget } from './Budget.tsx';
import { Finale } from './Finale.tsx';
import { openApp, scrollToY } from './open.ts';
import { Story } from './Story.tsx';
import { buildStory } from './story.ts';
import { Tour } from './Tour.tsx';
import './landing.css';

const LINKS = [
  { id: 'story', name: 'The story' },
  { id: 'screens', name: 'Screens' },
  { id: 'try', name: 'Try it' },
  { id: 'accuracy', name: 'Accuracy' },
];

export default function Landing() {
  const model = useMemo(() => buildModel(loadRecords()), []);
  const story = useMemo(() => buildStory(model), [model]);
  const header = useRef<HTMLElement>(null);
  const storyDark = useRef(true);

  useEffect(() => {
    document.title = 'Pinnacle | Know what sells out before it does';
    window.scrollTo(0, 0);
  }, []);

  /** The header is pale over dark ground and dark over daylight. */
  const paint = useCallback(() => {
    const el = header.current;
    if (!el) return;
    const under = (selector: string) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      return !!box && box.top <= 32 && box.bottom > 32;
    };
    const dark = under('.finale') || (under('.story') && storyDark.current);
    el.dataset.tone = dark ? 'dark' : 'light';
    el.dataset.scrolled = String(window.scrollY > 8 && !under('.story'));
  }, []);

  const onTone = useCallback(
    (dark: boolean) => {
      storyDark.current = dark;
      paint();
    },
    [paint],
  );

  useEffect(() => {
    window.addEventListener('scroll', paint, { passive: true });
    paint();
    return () => window.removeEventListener('scroll', paint);
  }, [paint]);

  const jump = (id: string) => {
    const el = document.getElementById(id);
    if (el) scrollToY(el.getBoundingClientRect().top + window.scrollY);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="lp">
        <header ref={header} className="lp-header" data-tone="dark">
          <button type="button" className="lp-brand" onClick={() => scrollToY(0)}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor">
              <path d="M1 14h3v8H1zM6 9h3v13H6zM11 2h3v20h-3zM16 7h2v15h-2zM20 13h3v9h-3z" />
            </svg>
            Pinnacle
          </button>
          <nav aria-label="On this page">
            {LINKS.map((l) => (
              <button key={l.id} type="button" onClick={() => jump(l.id)}>
                {l.name}
              </button>
            ))}
          </nav>
          <a className="lp-btn lp-btn-small" href="#/today" onClick={openApp('#/today')}>
            Open demo
          </a>
        </header>
        <main>
          <Story story={story} onTone={onTone} />
          <Tour />
          <Budget model={model} />
          <Accuracy model={model} />
          <Finale />
        </main>
      </div>
    </MotionConfig>
  );
}
