// broadcast.corridor(): raking light along a file, rank or diagonal.
//
// A soft pool of warm light rakes from `from` to `to`. Each square it passes
// heats like a plate of metal: it glows ember, flares to a pale-gold peak as
// the light is fully on it, then cools to a held warmth. A faint lane of
// light stays along the line, with dust hanging in it.
//
//   underlay — the heated plates and the held lane (under the pieces)
//   host     — the travelling rake of light (it falls on the pieces too),
//              the last square's sparks and the engraved plaque

import type { CorridorHandle, CorridorOptions, Square } from '../../types';
import { divEl, docOf, fileRank, isSquare, squareAt, squareColRow, SQ, type BroadcastContext } from '../context';
import { EASE_SINE, alpha, at, centerOf, createLife, effectRoot, round, unitBox } from './zones-kit';
import {
  cubicBezier,
  dustMotes,
  lightOf,
  makePlaque,
  metalFor,
  plaqueIn,
  plaqueOut,
  sparkBurst,
  timeAt,
  type Metal,
  type Plaque,
} from './gilt';

const RAKE_EASE_CSS = 'cubic-bezier(0.5, 0.05, 0.25, 1)';
const RAKE_EASE = cubicBezier(0.5, 0.05, 0.25, 1);

/** Squares from → to inclusive along the shared line (Bresenham fallback). */
export function corridorSquares(from: Square, to: Square): Square[] {
  const [ff, fr] = fileRank(from);
  const [tf, tr] = fileRank(to);
  const n = Math.max(Math.abs(tf - ff), Math.abs(tr - fr));
  const out: Square[] = [];
  const seen = new Set<string>();
  for (let i = 0; i <= n; i++) {
    const f = n === 0 ? ff : Math.round(ff + ((tf - ff) * i) / n);
    const r = n === 0 ? fr : Math.round(fr + ((tr - fr) * i) / n);
    const sq = squareAt(f, r);
    if (sq && !seen.has(sq)) {
      seen.add(sq);
      out.push(sq);
    }
  }
  return out;
}

const inert = (squares: Square[]): CorridorHandle => ({
  ready: Promise.resolve(),
  squares,
  replay: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

/** The heat ramp of a tone: dull glow, hot body, white-hot peak, held warmth. */
function heatRamp(m: Metal, tone: CorridorOptions['tone'], custom: boolean): { glow: string; body: string; peak: string } {
  if (!custom && (tone === undefined || tone === 'gold')) {
    return { glow: 'rgba(168, 38, 28, 0.85)', body: 'rgba(224, 102, 47, 0.9)', peak: 'rgba(255, 236, 186, 0.95)' };
  }
  return { glow: alpha(m.deep, 0.85), body: alpha(m.base, 0.9), peak: alpha(m.spec, 0.95) };
}

export function corridor(ctx: BroadcastContext, from: Square, to: Square, options: CorridorOptions = {}): CorridorHandle {
  if (!isSquare(from) || !isSquare(to)) return inert([]);
  const squares = corridorSquares(from, to);
  const doc = docOf(ctx);
  const host = ctx.host();
  const under = ctx.underlay() ?? host;
  if (!doc || !host || !under) return inert(squares);

  const life = createLife(ctx);
  const { scope } = life;
  const reduced = ctx.reduced(options.force);
  const m = metalFor(options.tone, options.color);
  const heat = heatRamp(m, options.tone, !!options.color);
  const pulse = options.pulse !== false && !reduced;
  const hold = Math.max(0, Math.min(1, options.hold ?? 0.55));
  const D = Math.max(160, options.durationMs ?? 360 + 110 * squares.length);
  const asWhite = ctx.asWhite();

  const pts = squares.map((s) => centerOf(s, asWhite));
  const first = pts[0];
  const last = pts[pts.length - 1];
  const span = Math.hypot(last.x - first.x, last.y - first.y);
  const ux = span > 0 ? (last.x - first.x) / span : 0;
  const uy = span > 0 ? (last.y - first.y) / span : -1;
  const angle = (Math.atan2(uy, ux) * 180) / Math.PI;
  // The rake overruns both ends so the first and last squares heat fully.
  const lead = 110;

  const hostRoot = effectRoot(doc, 'corridor');
  hostRoot.style.overflow = 'hidden';
  scope.mount(host, hostRoot);
  const underRoot = effectRoot(doc, 'corridor-heat');
  scope.mount(under, underRoot);

  // ── The held lane (underlay) ───────────────────────────────────────

  // A long box in the line's own frame: origin at the first square's
  // centre, +x toward `to`.
  const laneFrame = unitBox(doc, { transform: `${at(first.x, first.y)} rotate(${round(angle)}deg)`, transformOrigin: '0 0' });
  const lane = divEl(doc, {
    position: 'absolute',
    left: '-60%',
    top: '-62%',
    width: `${round(span + 120)}%`,
    height: '124%',
    background: `linear-gradient(180deg, ${lightOf(m, 0)} 0%, ${lightOf(m, 0.16)} 32%, ${lightOf(m, 0.24)} 50%, ${lightOf(m, 0.16)} 68%, ${lightOf(m, 0)} 100%)`,
    maskImage: 'linear-gradient(90deg, transparent 0%, black 9%, black 91%, transparent 100%)',
    opacity: '0',
  } as Partial<CSSStyleDeclaration>);
  (lane.style as unknown as Record<string, string>).webkitMaskImage = lane.style.maskImage;
  laneFrame.appendChild(lane);
  underRoot.appendChild(laneFrame);

  // ── Heated plates (underlay) ───────────────────────────────────────

  interface Cell { wrap: HTMLDivElement; glow: HTMLDivElement; peak: HTMLDivElement; warm: HTMLDivElement }
  const plate = (bg: string): HTMLDivElement => divEl(doc, {
    position: 'absolute',
    inset: '5%',
    borderRadius: '9%',
    background: bg,
    opacity: '0',
  });
  const cells: Cell[] = squares.map((sq) => {
    const [c, r] = squareColRow(sq, asWhite);
    const wrap = unitBox(doc, { transform: at(c * SQ, r * SQ) });
    wrap.setAttribute('data-corridor-cell', sq);
    const glow = plate(`radial-gradient(circle closest-side, ${heat.body} 0%, ${alpha(heat.body, 0.8)} 35%, ${heat.glow} 75%, ${alpha(heat.glow, 0.35)} 100%)`);
    const peak = plate(`radial-gradient(circle closest-side, ${heat.peak} 0%, ${alpha(heat.peak, 0.6)} 38%, ${alpha(heat.body, 0.35)} 72%, ${alpha(heat.body, 0)} 100%)`);
    const warm = plate(`radial-gradient(circle closest-side, ${lightOf(m, 0.55)} 0%, ${lightOf(m, 0.38)} 55%, ${lightOf(m, 0.12)} 100%)`);
    // The plate's edge: a fine umber seam so it reads as a seated tile.
    warm.style.boxShadow = 'inset 0 0 0 0.12cqw rgba(28, 18, 8, 0.22)';
    wrap.append(warm, glow, peak);
    underRoot.appendChild(wrap);
    return { wrap, glow, peak, warm };
  });

  // ── The rake of light (host) ───────────────────────────────────────

  const rakeFrame = unitBox(doc, { transform: `${at(first.x, first.y)} rotate(${round(angle)}deg)`, transformOrigin: '0 0' });
  const makeRake = (strength: number): HTMLDivElement => {
    const rk = divEl(doc, {
      position: 'absolute',
      left: '-150%',
      top: '-85%',
      width: '300%',
      height: '170%',
      borderRadius: '50%',
      background: `radial-gradient(ellipse closest-side, ${alpha(m.spec, 0.34 * strength)} 0%, ${lightOf(m, 0.22 * strength)} 40%, ${lightOf(m, 0.08 * strength)} 75%, ${lightOf(m, 0)} 100%)`,
      opacity: '0',
      willChange: 'transform, opacity',
    });
    rakeFrame.appendChild(rk);
    return rk;
  };
  hostRoot.appendChild(rakeFrame);

  // When does the rake's centre pass square i?
  const passAt = (i: number, duration: number): number => {
    const p = pts[i];
    const along = (p.x - first.x) * ux + (p.y - first.y) * uy + lead;
    return timeAt(RAKE_EASE, along / (span + 2 * lead)) * duration;
  };

  const rake = (start: number, duration: number, strength: number, heatCells: boolean): Promise<void> => {
    const rk = makeRake(strength);
    const x0 = round(-lead);
    const x1 = round(span + lead);
    const jobs: Promise<void>[] = [
      scope.animate(rk, [
        { transform: `translateX(${x0 / 3}%)`, opacity: 0 },
        { opacity: 1, offset: 0.12 },
        { opacity: 1, offset: 0.85 },
        { transform: `translateX(${x1 / 3}%)`, opacity: 0 },
      ], { duration, delay: start, easing: RAKE_EASE_CSS, fill: 'both' }).then(() => rk.remove()),
    ];
    if (heatCells) {
      cells.forEach((cell, i) => {
        const t = start + passAt(i, duration);
        const early = 140;
        // Heats as the light arrives, flares, then cools to a held warmth.
        jobs.push(scope.animate(cell.glow, [
          { opacity: 0 },
          { opacity: 0.85, offset: 0.25, easing: 'cubic-bezier(0.2, 0, 0.4, 1)' },
          { opacity: 0.5, offset: 0.55 },
          { opacity: round(0.18 * hold) },
        ], { duration: 1300, delay: Math.max(0, t - early), fill: 'both' }));
        jobs.push(scope.animate(cell.peak, [
          { opacity: 0, transform: 'scale(0.9)' },
          { opacity: 1, transform: 'scale(1.02)', offset: 0.32, easing: 'cubic-bezier(0.2, 0, 0.5, 1)' },
          { opacity: 0, transform: 'scale(1)' },
        ], { duration: 820, delay: Math.max(0, t - early * 0.6), fill: 'both' }));
        jobs.push(scope.animate(cell.warm, [
          { opacity: 0 },
          { opacity: round(hold), offset: 0.6 },
          { opacity: round(hold) },
        ], { duration: 1200, delay: Math.max(0, t), easing: 'ease-out', fill: 'both' }));
      });
      const end = pts[pts.length - 1];
      void sparkBurst(scope, doc, hostRoot, end.x, end.y, metalFor('ember'), { count: 6, spread: 30, size: 0.34, delay: start + passAt(cells.length - 1, duration) + 60, heading: (angle * Math.PI) / 180, cone: 1.2 });
    } else {
      // A replay pass: re-warm each plate briefly.
      cells.forEach((cell, i) => {
        const t = start + passAt(i, duration);
        void scope.animate(cell.glow, [
          { opacity: round(0.18 * hold) },
          { opacity: round(0.6 * strength), offset: 0.3 },
          { opacity: round(0.18 * hold) },
        ], { duration: 1000, delay: Math.max(0, t - 120), easing: 'ease-in-out' });
      });
    }
    return Promise.all(jobs).then(() => undefined);
  };

  // ── Plaque ─────────────────────────────────────────────────────────

  let plaque: Plaque | null = null;
  const showPlaque = (delay: number): Promise<void> => {
    if (!options.label) return Promise.resolve();
    // Beside the far square, on whichever side has room.
    const end = pts[pts.length - 1];
    const below = end.y + 60 <= 760;
    plaque = makePlaque(doc, m, below ? 'below' : 'above', 1.6);
    plaque.set(options.label);
    const x = Math.max(90, Math.min(710, end.x));
    plaque.wrap.style.transform = at(x, below ? end.y + 50 : end.y - 50);
    hostRoot.appendChild(plaque.wrap);
    return plaqueIn(scope, plaque, delay, reduced, below ? -1 : 1);
  };

  let cleared = false;
  const enter = (): Promise<void> => {
    if (reduced) {
      for (const cell of cells) cell.warm.style.opacity = String(round(hold));
      lane.style.opacity = '1';
      void scope.animate(underRoot, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, fill: 'backwards' });
      return Promise.all([showPlaque(0), scope.wait(180)]).then(() => undefined);
    }
    const swept = rake(0, D, 1, true);
    void scope.animate(lane, [{ opacity: 0 }, { opacity: round(0.5 + hold * 0.5) }], { duration: Math.round(D * 0.9), delay: Math.round(D * 0.35), easing: 'ease-out', fill: 'forwards' });
    if (pulse) {
      if (options.motes !== false) {
        const box = dustMotes(scope, doc, laneFrame, { x: -40, y: -36, w: span + 80, h: 72 }, m, { count: Math.min(22, 6 + squares.length * 2), delay: Math.round(D * 0.6), seed: squares.length * 31, size: 0.28, drift: 12 });
        box.style.opacity = '0.9';
      }
      // Now and then a faint light re-rakes the lane.
      const loop = () => {
        if (cleared || life.dead()) return;
        void rake(0, Math.round(D * 1.25), 0.45, false).then(() => {
          scope.timeout(loop, 4200);
        });
      };
      scope.timeout(loop, D + 3800);
      // Heat shimmer: held warmth breathes very slightly.
      cells.forEach((cell, i) => {
        scope.start(cell.warm, [{ opacity: round(hold) }, { opacity: round(hold * 0.82) }], {
          duration: 2600 + (i % 3) * 500, delay: D + 900 + i * 120, iterations: Infinity, direction: 'alternate', easing: EASE_SINE,
        });
      });
    }
    return Promise.all([swept, showPlaque(Math.round(D * 0.8))]).then(() => undefined);
  };

  let ready = enter();

  return {
    get ready() { return ready; },
    squares,
    replay: () => {
      if (cleared || life.dead()) return Promise.resolve();
      if (reduced) return Promise.resolve();
      ready = rake(0, D, 1, true);
      return ready;
    },
    clear: (durationMs?: number) => {
      if (cleared) return Promise.resolve();
      cleared = true;
      if (life.dead()) return Promise.resolve();
      const ms = Math.max(0, durationMs ?? 520);
      if (ms === 0) {
        life.dispose();
        return Promise.resolve();
      }
      const t = reduced ? Math.min(ms, 200) : ms;
      const jobs = [
        scope.animate(underRoot, [{ opacity: 1 }, { opacity: 0 }], { duration: t, easing: 'cubic-bezier(0.4, 0, 0.7, 0.4)', fill: 'forwards' }),
        scope.animate(hostRoot, [{ opacity: 1 }, { opacity: 0 }], { duration: t, fill: 'forwards' }),
      ];
      if (plaque && !reduced) jobs.push(plaqueOut(scope, plaque, Math.round(t * 0.6)));
      return Promise.all(jobs).then(() => life.dispose());
    },
  };
}
