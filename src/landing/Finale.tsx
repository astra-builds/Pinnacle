import { motion, useScroll, useTransform } from 'motion/react';
import { useRef } from 'react';
import { useReducedMotion } from '../lib/hooks.ts';
import { openApp } from './open.ts';

const BARS = [30, 52, 100, 68, 40];

export function Finale() {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end end'] });
  const stretch = useTransform(scrollYProgress, [0.15, 1], reduced ? ['125%', '125%'] : ['62%', '125%']);

  return (
    <section ref={ref} className="finale">
      <div className="finale-bars" aria-hidden="true">
        {BARS.map((h, i) => (
          <motion.span
            key={i}
            style={{ height: `${h}%` }}
            initial={{ scaleY: 0 }}
            whileInView={{ scaleY: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.9, delay: i * 0.09, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
      </div>
      <h2>Buy what will sell.</h2>
      <a className="lp-btn" href="#/today" onClick={openApp('#/today')}>
        Open the live demo
      </a>
      <motion.p className="wordmark" style={{ fontStretch: stretch }} aria-hidden="true">
        Pinnacle
      </motion.p>
      <p className="finale-note">
        A frontend demonstration. Every product, sale and supplier shown is invented sample data.
      </p>
    </section>
  );
}
