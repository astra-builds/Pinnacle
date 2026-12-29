import { useMotionValueEvent, useScroll } from 'motion/react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { colourBy, styleBy } from '../domain/catalogue.ts';
import { money, moneyShort, pct } from '../domain/format.ts';
import { useReducedMotion } from '../lib/hooks.ts';
import type { createBlockScene, SceneState } from './blockScene.ts';
import { openApp, scrollToY } from './open.ts';
import { soldOut, stockAfter, type Story as StoryData } from './story.ts';
import { chapterAlpha, CHAPTERS, LENGTH, restingAt, WEEKS } from './timeline.ts';

const NAMES = ['The alert', 'The code', 'Sales', 'Look ahead', 'Three piles', 'The order'];
type Scene = ReturnType<typeof createBlockScene>;

const delay = (seconds: number) => ({ '--d': `${seconds}s` }) as CSSProperties;
const put = (el: HTMLElement | null, text: string) => {
  if (el && el.textContent !== text) el.textContent = text;
};

export function Story({ story, onTone }: { story: StoryData; onTone: (dark: boolean) => void }) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const chapters = useRef<(HTMLElement | null)[]>([]);
  const heroUi = useRef<HTMLDivElement>(null);
  const num = useRef<HTMLSpanElement>(null);
  const tail = useRef<HTMLSpanElement>(null);
  const hudRead = useRef<HTMLElement>(null);
  const hudHot = useRef<HTMLElement>(null);
  const hudHotLabel = useRef<HTMLElement>(null);
  const hudWeek = useRef<HTMLElement>(null);
  const ring = useRef<SVGCircleElement>(null);
  const holdNote = useRef<HTMLElement>(null);
  const holdLive = useRef<HTMLParagraphElement>(null);
  const scopeNum = useRef<HTMLElement>(null);
  const scopeText = useRef<HTMLSpanElement>(null);
  const week = useRef<HTMLElement>(null);
  const gone = useRef<HTMLElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const dots = useRef<(HTMLButtonElement | null)[]>([]);
  const scene = useRef<Scene | null>(null);
  const memo = useRef({ stage: -1, fx: -1, scrim: -1, boot: false, held: false, furthest: 0 });
  const reduced = useReducedMotion();
  const [flat, setFlat] = useState(false);
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });
  const facts = story.facts;

  useMotionValueEvent(scrollYProgress, 'change', (p) => scene.current?.setProgress(p * LENGTH));

  useEffect(() => {
    let cancelled = false;
    const state = memo.current;
    const boot = () => {
      if (state.boot || !stage.current) return;
      state.boot = true;
      stage.current.dataset.boot = 'on';
    };
    // If the scene is slow to start, the words should still appear.
    const fallback = window.setTimeout(boot, 5000);

    const apply = (s: SceneState) => {
      const root = stage.current;
      if (!root) return;
      if (s.live) boot();
      const { moment } = s;
      root.style.backgroundColor = s.background;
      root.dataset.lit = String(s.light > 0.5);
      onTone(s.light < 0.5);
      const fx = Math.round((1 - s.light) * 40) / 40;
      if (fx !== state.fx) {
        state.fx = fx;
        root.style.setProperty('--fx', String(fx));
      }
      // A soft dark edge behind the words: full over the opening, lighter while a chapter explains.
      const scrim = Math.round((1 - s.light) * (moment.a === 0 ? 1 - 0.5 * moment.t : 0.5) * 40) / 40;
      if (scrim !== state.scrim) {
        state.scrim = scrim;
        root.style.setProperty('--scrim', String(scrim));
      }

      chapters.current.forEach((el, i) => {
        if (!el) return;
        const alpha = chapterAlpha(moment, i);
        el.style.opacity = String(alpha);
        el.style.visibility = alpha > 0 ? 'visible' : 'hidden';
        el.style.translate = `0 ${(1 - alpha) * (moment.a === i ? -28 : 28)}px`;
      });
      const ui = heroUi.current;
      if (ui) {
        const alpha = chapterAlpha(moment, 0);
        ui.style.opacity = String(alpha);
        ui.style.visibility = alpha > 0 ? 'visible' : 'hidden';
      }
      const active = moment.t > 0.5 ? moment.b : moment.a;
      dots.current.forEach((d, i) => d?.setAttribute('aria-current', String(i === active)));

      // The opening: the headline is the live count of what is lit.
      const w = s.week;
      const passing = w >= 0.5;
      const rounded = Math.round(w);
      const value = passing ? facts.soldOutAt(rounded) : s.hot;
      put(num.current, String(value));
      put(tail.current, passing ? `have sold out by week ${rounded}.` : 'are about to run out.');
      put(hudRead.current, `${s.read} / ${facts.products}`);
      put(hudHot.current, String(value));
      put(hudHotLabel.current, passing ? 'Sold out' : 'Running out');
      put(hudWeek.current, `${rounded} / ${WEEKS}`);
      put(holdNote.current, passing ? `Week ${rounded} of ${WEEKS}` : 'Then watch the shelves empty.');
      ring.current?.style.setProperty('stroke-dashoffset', String(1 - w / WEEKS));
      state.furthest = Math.max(state.furthest, w);

      // The code narrowing from every product to one.
      const narrowed = Math.min(4, Math.floor(s.focus + 0.02));
      if (narrowed !== state.stage) {
        state.stage = narrowed;
        const el = chapters.current[1];
        if (el) el.dataset.stage = String(narrowed);
        put(scopeNum.current, String(facts.scope.counts[narrowed]));
        put(scopeText.current, facts.scope.labels[narrowed]);
      }

      const wk = Math.round(moment.week);
      put(week.current, String(wk));
      put(gone.current, String(facts.soldOutAt(wk)));
    };

    import('./blockScene.ts')
      .then(({ createBlockScene }) => {
        if (cancelled) return;
        scene.current = createBlockScene({ host: canvas.current!, labels: labels.current!, story, reduced, onFrame: apply });
        scene.current.setProgress(scrollYProgress.get() * LENGTH);
      })
      // Without WebGL the chapters are still there to read, one after another.
      .catch(() => setFlat(true));
    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [story, reduced, scrollYProgress, facts, onTone]);

  const hover = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    scene.current?.setPointer(((e.clientX - box.left) / box.width) * 2 - 1, ((e.clientY - box.top) / box.height) * 2 - 1);
    const el = tip.current!;
    const overText = (e.target as HTMLElement).closest('a, button, .chapter > *, .hero-ui > *');
    const i = e.pointerType === 'mouse' && !overText ? (scene.current?.pick(e.clientX, e.clientY) ?? null) : null;
    if (i === null) {
      el.style.opacity = '0';
      return;
    }
    const s = story.skus[i];
    const w = Math.round(Number(week.current?.textContent ?? 0));
    const ahead = chapters.current[3]?.style.visibility === 'visible';
    const units = ahead ? Math.round(stockAfter(s, w)) : s.onHand;
    el.children[0].textContent = `${styleBy.get(s.style)!.name}, ${colourBy.get(s.colour)!.name}, ${s.size}`;
    el.children[1].textContent = s.code;
    el.children[2].textContent =
      ahead && soldOut(stockAfter(s, w)) ? `Sold out by week ${w}` : `${units} on the shelf, ${story.sold[i]} sold in 12 weeks`;
    el.style.opacity = '1';
    el.style.transform = `translate(${Math.min(e.clientX - box.left + 16, box.width - 250)}px, ${e.clientY - box.top + 16}px)`;
  };

  // Hold to let the weeks pass; let go to rewind.
  const hold = (on: boolean) => {
    const state = memo.current;
    if (state.held === on) return;
    state.held = on;
    scene.current?.setHold(on);
    if (on) {
      state.furthest = 0;
      if (holdLive.current) holdLive.current.textContent = '';
    } else if (state.furthest >= 1 && holdLive.current) {
      const weeks = Math.round(state.furthest);
      holdLive.current.textContent = `After ${weeks} weeks, ${facts.soldOutAt(weeks)} of ${facts.products} products would be sold out.`;
    }
  };
  const holdKey = (down: boolean) => (e: KeyboardEvent) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    hold(down);
  };

  const jump = (i: number) => scrollToY(section.current!.offsetTop + restingAt(i) * stage.current!.offsetHeight);

  const chapter = (i: number, children: ReactNode) => (
    <article
      className={`chapter chapter-${i}`}
      ref={(el) => {
        chapters.current[i] = el;
      }}
    >
      {children}
    </article>
  );

  return (
    <section
      ref={section}
      id="story"
      className={flat ? 'story is-flat' : 'story'}
      style={{ height: flat ? undefined : `${(LENGTH + 1) * 100}svh` }}
      aria-label="How Pinnacle reads your stock"
    >
      <div
        ref={stage}
        className="stage-pin"
        data-lit="false"
        data-boot={reduced ? 'on' : 'off'}
        onPointerMove={hover}
        onPointerLeave={() => {
          tip.current!.style.opacity = '0';
          scene.current?.setPointer(0, 0);
        }}
      >
        <div className="stage-sky" aria-hidden="true" />
        <div ref={canvas} className="story-canvas" aria-hidden="true" />
        <div ref={labels} className="story-labels" aria-hidden="true" />
        <div className="stage-fx" aria-hidden="true" />

        {chapter(
          0,
          <>
            <h1 aria-label={`Of your ${facts.products} products, ${facts.short} are about to run out.`}>
              <span className="mask hero-lead" aria-hidden="true">
                <span className="slide" style={delay(0.55)}>
                  Of your {facts.products} products,
                </span>
              </span>
              <span className="hero-row" aria-hidden="true">
                <span ref={num} className="hero-num reveal" style={delay(1.9)}>
                  {facts.short}
                </span>
                <span className="mask hero-tail">
                  <span ref={tail} className="slide" style={delay(2.3)}>
                    are about to run out.
                  </span>
                </span>
              </span>
            </h1>
            <p className="hero-copy reveal" style={delay(3.1)}>
              Pinnacle reads every colour and size you sell, forecasts what moves next, and writes the order before the shelf is
              empty.
            </p>
            <div className="lp-actions reveal" style={delay(3.4)}>
              <a className="lp-btn" href="#/today" onClick={openApp('#/today')}>
                Open the live demo
              </a>
              <button type="button" className="lp-btn lp-btn-quiet" onClick={() => jump(1)}>
                See how it finds them
              </button>
            </div>
          </>,
        )}

        {chapter(
          1,
          <>
            <h2>Every product has an address.</h2>
            <p>
              Brand, style, colour, size. Sales land on the exact code, so Pinnacle can tell that {facts.rising.name} is up{' '}
              {pct(facts.rising.change).replace('+', '')} on a year ago while {facts.falling.name} is down{' '}
              {pct(facts.falling.change).replace('−', '')}.
            </p>
            <ol className="address" aria-label={`Example code ${facts.pick.parts.join('-')}`}>
              {facts.pick.parts.map((part, i) => (
                <li key={i}>
                  <span className="code">{part}</span>
                  <small>{facts.pick.names[i]}</small>
                </li>
              ))}
            </ol>
            <p className="scope" aria-live="off">
              <b ref={scopeNum}>{facts.scope.counts[0]}</b> <span ref={scopeText}>{facts.scope.labels[0]}</span>
            </p>
          </>,
        )}

        {chapter(
          2,
          <>
            <h2>Height is what sold.</h2>
            <p>
              {facts.sold12.toLocaleString('en-US')} units in twelve weeks, one column for each colour and size. A few
              products carry the shelf. Some have not sold one.
            </p>
          </>,
        )}

        {chapter(
          3,
          <>
            <h2>Now let twelve weeks pass.</h2>
            <p>Each column is what the forecast leaves on the shelf if you order nothing new. Orange has sold out.</p>
            <dl className="tally">
              <div>
                <dt>Week</dt>
                <dd ref={week}>0</dd>
              </div>
              <div className="is-short">
                <dt>Sold out</dt>
                <dd ref={gone}>0</dd>
              </div>
            </dl>
          </>,
        )}

        {chapter(
          4,
          <>
            <h2>Three piles. That is the decision.</h2>
            <p>
              Restock the orange. Leave the grey. Stop buying the blue: {moneyShort(facts.sittingValue)} of it is already
              sitting still.
            </p>
          </>,
        )}

        {chapter(
          5,
          <>
            <h2>Then the order writes itself.</h2>
            <p>
              {money(facts.orderCost)} buys {facts.orderUnits} units across {facts.orderLines} products and protects about{' '}
              {money(facts.protectedValue)} in margin.
            </p>
            <div className="lp-actions">
              <a className="lp-btn" href="#/buy" onClick={openApp('#/buy')}>
                Review the order
              </a>
            </div>
          </>,
        )}

        <div ref={heroUi} className="hero-ui">
          <dl className="hud reveal" style={delay(0.3)} aria-hidden="true">
            <div>
              <dt>Products read</dt>
              <dd ref={hudRead}>0 / {facts.products}</dd>
            </div>
            <div>
              <dt ref={hudHotLabel}>Running out</dt>
              <dd ref={hudHot}>0</dd>
            </div>
            <div>
              <dt>Weeks ahead</dt>
              <dd ref={hudWeek}>0 / {WEEKS}</dd>
            </div>
          </dl>
          <div className="hold-wrap reveal" style={delay(3.9)}>
            <button
              type="button"
              className="hold"
              aria-label={`Hold to let ${WEEKS} weeks pass`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                hold(true);
              }}
              onPointerUp={() => hold(false)}
              onPointerCancel={() => hold(false)}
              onKeyDown={(e) => !e.repeat && holdKey(true)(e)}
              onKeyUp={holdKey(false)}
              onBlur={() => hold(false)}
              onContextMenu={(e) => e.preventDefault()}
            >
              <svg viewBox="0 0 48 48" aria-hidden="true">
                <circle className="hold-track" cx="24" cy="24" r="21" />
                <circle ref={ring} className="hold-ring" cx="24" cy="24" r="21" pathLength="1" />
              </svg>
              <span className="hold-dot" />
            </button>
            <span className="hold-text">
              <b>Hold to let {WEEKS} weeks pass</b>
              <i ref={holdNote}>Then watch the shelves empty.</i>
            </span>
          </div>
          <p ref={holdLive} className="sr-only" aria-live="polite" />
        </div>

        <nav className="rail" aria-label="Story steps">
          {NAMES.slice(0, CHAPTERS).map((name, i) => (
            <button
              key={name}
              type="button"
              ref={(el) => {
                dots.current[i] = el;
              }}
              onClick={() => jump(i)}
            >
              <span>{name}</span>
            </button>
          ))}
        </nav>
        <div ref={tip} className="story-tip" role="presentation">
          <b />
          <span className="code" />
          <i />
        </div>
      </div>
    </section>
  );
}
