import { motion, useScroll, useTransform } from 'motion/react';
import { useRef, useState, type CSSProperties } from 'react';
import { useReducedMotion } from '../lib/hooks.ts';
import { openApp } from './open.ts';

// Today sits in the middle so the deck opens evenly to both sides.
const SCREENS = [
  { id: 'sales', name: 'Sales', says: 'Follow a sale from brand to style to colour to size.' },
  { id: 'demand', name: 'Demand', says: 'Twelve weeks ahead, with the likely range drawn in.' },
  { id: 'today', name: 'Today', says: 'The few things that need a decision this week.' },
  { id: 'stock', name: 'Stock', says: 'Every product placed by how long it will last.' },
  { id: 'buy', name: 'Buy', says: 'Drag the budget and the order rebuilds itself.' },
];

export function Tour() {
  const [active, setActive] = useState(2);
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'center center'] });
  const tilt = useTransform(scrollYProgress, [0, 1], [reduced ? 0 : 34, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [reduced ? 1 : 0.86, 1]);
  const screen = SCREENS[active];

  return (
    <section ref={ref} id="screens" className="lp-section tour">
      <header className="lp-head">
        <h2>Step through the screens.</h2>
        <p>The code you pick on one screen follows you to all the others.</p>
      </header>
      <div className="tour-stage">
        <motion.div className="tour-deck" style={{ rotateX: tilt, scale }}>
          {SCREENS.map((s, i) => {
            const off = i - active;
            return (
              <button
                key={s.id}
                type="button"
                className="tour-card"
                aria-label={`Show the ${s.name} screen`}
                aria-hidden={off === 0}
                tabIndex={-1}
                onClick={() => setActive(i)}
                style={{
                  transform: `translateX(${off * 27}%) translateZ(${-Math.abs(off) * 230}px) rotateY(${-Math.sign(off) * 26}deg)`,
                  zIndex: SCREENS.length - Math.abs(off),
                  '--fade': Math.abs(off) * 0.34,
                } as CSSProperties}
              >
                <img src={`/shots/${s.id}.webp`} alt="" width={1440} height={900} loading="lazy" decoding="async" />
              </button>
            );
          })}
        </motion.div>
      </div>
      <div className="tour-bar">
        <div className="tour-tabs" role="group" aria-label="Screens">
          {SCREENS.map((s, i) => (
            <button key={s.id} type="button" aria-pressed={i === active} onClick={() => setActive(i)}>
              {s.name}
            </button>
          ))}
        </div>
        <p aria-live="polite">{screen.says}</p>
        <a className="lp-link" href={`#/${screen.id}`} onClick={openApp(`#/${screen.id}`)}>
          Open {screen.name}
        </a>
      </div>
    </section>
  );
}
