// broadcast.threatPulse — a heavy bass-drop shockwave through the board.
//
// Every cycle the threatened piece rises a touch (anticipation), drops and
// hits the board: a burst of ember sparks and a puff of dust leave the
// square, a crimson heat flares under it, and a wave rolls out through the
// board surface as if it were liquid — a dark trough chased by a bright
// crest, slowing as it spreads. As the crest passes, each square's surface
// swells (lit on the far side, shaded behind), dust lifts off it, and every
// piece it reaches bobs on the swell, less the farther away it stands.
// Between drops the heat smoulders and the piece keeps a crimson rim light.
//
// Looping: `repeat` is the number of cycles (default 1). `repeat: Infinity`
// loops until `handle.clear()`. The handle always exists; `handle.finished`
// resolves when a finite pulse has played out (or after clear()).
// Everything is one WAAPI loop per element — no per-frame JavaScript.

import type { Square, ThreatPulseHandle, ThreatPulseOptions } from '../../types';
import type { BroadcastContext } from '../context';
import { divEl, fileRank, isSquare, squareAt, squareCenter, squareColRow } from '../context';
import { cq, Fx, pct, squareBox, windowed } from './analysisKit';
import {
  CRIMSON, EMBER, GOLD_HI, GOLD_SPEC, IVORY,
  alpha, asWindow, ballistic, bezierTimeAt, boardTone, dustMote, emberSpark, glyphOf, rimPiece, rng, seedOf, smokePuff, umber,
} from './analysisLook';

/** Gap between the main wave and each echo, ms. */
const ECHO_MS = 260;
/** Anticipation: rise, then the drop. Impact lands at IMPACT ms into a cycle. */
const RISE_MS = 170;
const IMPACT = 250;
/** Wave expansion easing: fast out of the impact, slowing as it spreads. */
const WAVE_BEZ: [number, number, number, number] = [0.18, 0.6, 0.42, 1];
const WAVE_EASE = `cubic-bezier(${WAVE_BEZ.join(', ')})`;

function noopHandle(): ThreatPulseHandle {
  return { clear: () => Promise.resolve(), entered: Promise.resolve(), finished: Promise.resolve() };
}

export function threatPulse(
  ctx: BroadcastContext,
  square: Square,
  options: ThreatPulseOptions = {},
): ThreatPulseHandle {
  const fx = new Fx(ctx, 'host');
  if (fx.dead || !isSquare(square)) {
    fx.dispose();
    return noopHandle();
  }
  const doc = fx.doc;
  const asWhite = ctx.asWhite();
  const reduced = ctx.reduced(options.force);
  const tone = boardTone(ctx);
  const pieces = ctx.pieces();

  const color = options.color ?? CRIMSON;
  const ringCount = Math.min(4, Math.max(1, Math.round(options.rings ?? 3)));
  const radius = Math.min(8, Math.max(1, options.radius ?? 4));
  const expand = Math.max(400, options.expandMs ?? 1500);
  const gap = Math.max(0, options.gapMs ?? 450);
  const repeat = options.repeat === undefined ? 1 : Math.max(1, options.repeat);
  const infinite = repeat === Infinity;
  const showTiles = options.tiles !== false;
  const showDust = options.dust !== false;
  const bob = options.bob !== false;

  const cycle = IMPACT + expand + (ringCount - 1) * ECHO_MS + gap;
  const iterations = infinite ? Infinity : Math.round(repeat);
  const loopOpts = (extra: Partial<KeyframeAnimationOptions> = {}): KeyframeAnimationOptions => ({
    duration: cycle,
    iterations,
    easing: 'linear',
    ...extra,
  });

  const under = fx.layer(undefined, 'underlay');
  const over = fx.layer();
  if (!under || !over) {
    fx.dispose();
    return noopHandle();
  }
  under.style.overflow = 'hidden';
  over.style.overflow = 'hidden';

  const c = squareCenter(square, asWhite);
  const [f0, r0] = fileRank(square);
  const [tc, tr] = squareColRow(square, asWhite);
  const reach = radius + 0.6;
  /** Cycle time (ms) at which the main crest reaches `d` squares from the centre. */
  const hitAt = (d: number) => IMPACT + bezierTimeAt(...WAVE_BEZ, d / reach) * expand;

  // ── Underlay: smouldering heat under the target ──
  const heat = divEl(doc, {
    position: 'absolute',
    left: pct(c.x - 120),
    top: pct(c.y - 120),
    width: pct(240),
    height: pct(240),
    borderRadius: '50%',
    background: `radial-gradient(circle closest-side, ${alpha('#ffb066', 0.85)} 0%, ${alpha(EMBER, 0.7)} 18%, ${alpha(color, 0.5)} 40%, ${alpha(color, 0.16)} 68%, ${alpha(color, 0)} 100%)`,
    willChange: 'transform, opacity',
  });
  under.appendChild(heat);

  // ── Underlay: square swells (lit on the side away from the impact) ──
  const lightA = tone === 'light' ? 0.42 : tone === 'dark' ? 0.36 : 0.4;
  const shadowA = tone === 'light' ? 0.34 : tone === 'dark' ? 0.5 : 0.4;
  const tiles: Array<{ el: HTMLDivElement; d: number }> = [];
  const nearby: Array<{ sq: Square; d: number; col: number; row: number }> = [];
  for (let df = -radius; df <= radius; df++) {
    for (let dr = -radius; dr <= radius; dr++) {
      const sq = squareAt(f0 + df, r0 + dr);
      if (!sq) continue;
      const [col, row] = squareColRow(sq, asWhite);
      const d = Math.hypot(col - tc, row - tr);
      if (d > reach) continue;
      nearby.push({ sq, d, col, row });
      if (!showTiles || d === 0) continue;
      const ang = (Math.atan2(row - tr, col - tc) * 180) / Math.PI + 90;
      // A soft round swell, lit on its far side and shaded behind — a bump
      // in the surface, never a square tile.
      const el = squareBox(doc, sq, asWhite, {
        borderRadius: '50%',
        background: `linear-gradient(${ang.toFixed(1)}deg, ${umber(shadowA)} 0%, ${umber(0)} 42%, ${alpha(GOLD_SPEC, 0)} 58%, ${alpha(GOLD_SPEC, lightA)} 100%)`,
        filter: `blur(${cq(9)})`,
        opacity: '0',
        willChange: 'opacity',
      }, -6);
      under.appendChild(el);
      tiles.push({ el, d });
    }
  }

  // ── Underlay: the wave itself — trough, then crest ──
  const ringSize = reach * 2 * 100;
  const rings: HTMLDivElement[] = [];
  for (let i = 0; i < ringCount; i++) {
    const k = 1 - i * 0.22;
    const ring = divEl(doc, {
      position: 'absolute',
      left: pct(c.x - ringSize / 2),
      top: pct(c.y - ringSize / 2),
      width: pct(ringSize),
      height: pct(ringSize),
      borderRadius: '50%',
      background: `radial-gradient(circle closest-side, transparent 0%, transparent 74%, ${umber(0.34 * k)} 82%, ${umber(0.06 * k)} 88%, ${alpha(GOLD_SPEC, 0.6 * k)} 93%, ${alpha(GOLD_HI, 0.3 * k)} 96.5%, ${alpha(GOLD_HI, 0)} 100%)`,
      opacity: '0',
      // Rasterised once at full size; the expansion only scales that bitmap down.
      transform: 'scale(1)',
    });
    under.appendChild(ring);
    rings.push(ring);
  }

  // ── Host: impact origin (sparks, dust puff) ──
  const lock = squareBox(doc, square, asWhite);
  const origin = divEl(doc, { position: 'absolute', left: '50%', top: '64%' });
  lock.appendChild(origin);
  over.appendChild(lock);

  // ── Motion ──
  const entranceMs = IMPACT + expand + (ringCount - 1) * ECHO_MS;
  let resolveFinished: () => void = () => {};
  const finished = new Promise<void>((res) => { resolveFinished = res; });
  // Resolve on any teardown path (handle.clear, broadcast.clear, clearCinematics).
  fx.own(ctx.scope.add(() => resolveFinished()));
  let cleared: Promise<void> | null = null;
  const handle: ThreatPulseHandle = {
    entered: fx.wait(reduced ? 200 : entranceMs + 40),
    finished,
    clear(durationMs = 420) {
      cleared ??= fx.retire(durationMs).then(resolveFinished);
      return cleared;
    },
  };

  // The threatened piece holds a crimson rim light for as long as the pulse runs.
  rimPiece(fx, square, color, { delay: reduced ? 0 : IMPACT, durationMs: reduced ? 0 : 240 });

  if (reduced) {
    // Static: the heat under the piece and the first ring of shaded squares.
    heat.style.opacity = '0.8';
    for (const t of tiles) if (t.d <= 1.5) t.el.style.opacity = '0.5';
    fadeIn(fx, [under, over]);
    if (!infinite) {
      void (async () => {
        await fx.wait(1100);
        await handle.clear(300);
      })();
    }
    return handle;
  }

  // The piece: anticipation rise, gravity drop, squash on impact, settle.
  const pieceEl = ctx.pieceEl(square);
  if (pieceEl) {
    fx.loop(pieceEl, windowed(cycle, 0, IMPACT + 420, [
      { t: 0, translate: '0 0', easing: 'cubic-bezier(0.16, 0.84, 0.34, 1)' },
      { t: RISE_MS / (IMPACT + 420), translate: '0 -9%', easing: 'cubic-bezier(0.55, 0, 0.95, 0.5)' },
      { t: IMPACT / (IMPACT + 420), translate: '0 0.5%', easing: 'ease-out' },
      { t: (IMPACT + 130) / (IMPACT + 420), translate: '0 -1.6%', easing: 'ease-in-out' },
      { t: 1, translate: '0 0' },
    ], false), loopOpts());
    const glyph = glyphOf(pieceEl);
    if (glyph) {
      fx.loop(glyph, windowed(cycle, 0, IMPACT + 420, [
        { t: 0, scale: '1 1' },
        { t: RISE_MS / (IMPACT + 420), scale: '0.96 1.05' },
        { t: (IMPACT - 10) / (IMPACT + 420), scale: '0.98 1.03' },
        { t: (IMPACT + 50) / (IMPACT + 420), scale: '1.12 0.86', easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        { t: (IMPACT + 200) / (IMPACT + 420), scale: '0.97 1.03' },
        { t: 1, scale: '1 1' },
      ], false), loopOpts());
    }
  }

  // Heat: flares on impact, then smoulders low until the next drop.
  fx.loop(heat, windowed(cycle, 0, cycle, [
    { t: 0, opacity: 0.45, transform: 'scale(0.85)' },
    { t: (IMPACT - 20) / cycle, opacity: 0.3, transform: 'scale(0.7)', easing: 'cubic-bezier(0.1, 0.8, 0.2, 1)' },
    { t: (IMPACT + 70) / cycle, opacity: 1, transform: 'scale(1.18)', easing: 'ease-out' },
    { t: (IMPACT + 700) / cycle, opacity: 0.62, transform: 'scale(0.95)' },
    { t: 1, opacity: 0.45, transform: 'scale(0.85)' },
  ]), loopOpts());

  // The wave: decelerating expansion; echoes follow, weaker.
  rings.forEach((ring, i) => {
    const start = IMPACT + i * ECHO_MS;
    // Two tracks on one element: the expansion (transform only, its own
    // easing) and the fade (opacity only): in fast, out slow.
    fx.loop(ring, windowed(cycle, start, expand, [
      { t: 0, transform: 'scale(0.04)', easing: WAVE_EASE },
      { t: 1, transform: 'scale(1)' },
    ], false), loopOpts());
    fx.loop(ring, windowed(cycle, start, expand, [
      { t: 0, opacity: 0, easing: 'ease-out' },
      { t: 0.08, opacity: 1, easing: 'cubic-bezier(0.4, 0, 0.7, 1)' },
      { t: 1, opacity: 0 },
    ]), loopOpts());
  });

  // Square swells as the crest passes.
  const swell = 520;
  for (const { el, d } of tiles) {
    const at = hitAt(d);
    const peak = Math.max(0.2, 1 - (d / reach) * 0.75);
    fx.loop(el, windowed(cycle, Math.max(0, at - 120), swell, [
      { t: 0, opacity: 0, easing: 'ease-out' },
      { t: 120 / swell, opacity: peak, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
      { t: 1, opacity: 0 },
    ]), loopOpts());
  }

  // Pieces bob on the swell.
  if (bob) {
    for (const { sq, d } of nearby) {
      if (d === 0 || !pieces.has(sq)) continue;
      const el = ctx.pieceEl(sq);
      if (!el) continue;
      const at = hitAt(d);
      const amp = Math.max(1.2, 6.5 * (1 - d / reach));
      fx.loop(el, windowed(cycle, Math.max(0, at - 80), 640, [
        { t: 0, translate: '0 0', easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
        { t: 0.2, translate: `0 ${(-amp).toFixed(2)}%`, easing: 'cubic-bezier(0.5, 0, 0.8, 0.6)' },
        { t: 0.46, translate: `0 ${(amp * 0.3).toFixed(2)}%`, easing: 'ease-in-out' },
        { t: 0.72, translate: `0 ${(-amp * 0.12).toFixed(2)}%`, easing: 'ease-in-out' },
        { t: 1, translate: '0 0' },
      ], false), loopOpts());
    }
  }

  // Dust lifting off the squares as the crest passes.
  if (showDust) {
    const dustColor = tone === 'light' ? '#6a4e30' : tone === 'dark' ? IVORY : '#efe2c4';
    for (const { sq, d, col, row } of nearby) {
      const rand = rng(seedOf(sq + square));
      const grains = d < 1.6 ? 3 : d < 3 ? 2 : 1;
      for (let g = 0; g < grains; g++) {
        const anchor = divEl(doc, {
          position: 'absolute',
          left: pct(col * 100 + 18 + rand() * 64),
          top: pct(row * 100 + 30 + rand() * 55),
        });
        const mote = dustMote(doc, 2.6 + rand() * 2.8, dustColor, tone === 'light' ? 0.7 : 0.85);
        anchor.appendChild(mote);
        over.appendChild(anchor);
        const at = hitAt(d) + rand() * 90;
        const away = Math.atan2(row - tr, col - tc);
        const push = d === 0 ? 0 : 30 + rand() * 30;
        const vx = Math.cos(away) * push + (rand() - 0.5) * 24;
        const vy = -70 - rand() * 70 + Math.sin(away) * push * 0.4;
        const life = 900 + rand() * 500;
        fx.loop(mote, windowed(cycle, at, life, asWindow(ballistic(vx, vy, 90, life, { endScale: 0.6, fadeTail: 0.7 }))), loopOpts());
      }
    }
  }

  // Impact: ember sparks thrown up and out, and a low dust puff.
  const sparkRand = rng(seedOf(square) + 3);
  for (let i = 0; i < 9; i++) {
    const s = emberSpark(doc, 4 + sparkRand() * 4);
    origin.appendChild(s);
    const a = (-90 + (sparkRand() - 0.5) * 150) * (Math.PI / 180);
    const v = 190 + sparkRand() * 170;
    const life = 520 + sparkRand() * 420;
    fx.loop(s, windowed(cycle, IMPACT, life, asWindow(ballistic(Math.cos(a) * v, Math.sin(a) * v, 620, life, { endScale: 0.25, fadeTail: 0.5 }))), loopOpts());
  }
  for (let i = 0; i < 3; i++) {
    const puff = smokePuff(doc, 40 + i * 12, tone === 'light' ? '#6b5338' : '#d8c9ad', tone === 'light' ? 0.3 : 0.26);
    origin.appendChild(puff);
    const dir = i === 0 ? -1 : i === 1 ? 1 : 0;
    fx.loop(puff, windowed(cycle, IMPACT + 10, 900, [
      { t: 0, transform: 'translate(0, 0) scale(0.3)', opacity: 0, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      { t: 0.15, transform: `translate(${cq(dir * 10)}, ${cq(-2)}) scale(0.8)`, opacity: 1 },
      { t: 1, transform: `translate(${cq(dir * 34)}, ${cq(-16)}) scale(1.6)`, opacity: 0 },
    ]), loopOpts());
  }

  // Soft entrance for both planes so a late first frame never pops.
  for (const layer of [under, over]) {
    layer.style.opacity = '0';
    void fx.run(layer, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out', fill: 'forwards' });
  }

  if (!infinite) {
    const total = cycle * iterations - gap;
    void (async () => {
      await fx.wait(total);
      await handle.clear(420);
    })();
  }
  return handle;
}

/** Reduced-motion entrance: one quick fade per layer. */
function fadeIn(fx: Fx, layers: HTMLDivElement[]): void {
  for (const layer of layers) {
    layer.style.opacity = '0';
    void fx.run(layer, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
  }
}
