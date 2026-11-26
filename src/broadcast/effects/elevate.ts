// broadcast.elevate — a piece levitates off the board.
//
// The real piece lifts on an independent `translate` (+Z on the 3D stage,
// toward the viewer on a flat board) so it composes with any move animation
// the board plays. Its ground shadow stays on the board plane, growing and
// softening with height; a fine gold-leaf pedestal ring on the board and a
// warm rim of light on the piece mark it; a slow bob keeps it alive. `clear()` drops it back with a
// gravity curve and a small squash on touchdown.

import type { BroadcastHandle, ElevateHandle, ElevateOptions, Square } from '../../types';
import {
  type BroadcastContext, type EffectScope, docOf, divEl, isSquare, squareColRow, svgEl, uniqueId,
} from '../context';
import { isStaged, isStanding } from '../../cinematics/stage3d';
import { parseColor, rgba } from '../style';
import { waitForAnimation } from '../../cinematics/motion';

const DEFAULT_COLOR = '#c9973f';
const DEFAULT_HEIGHT = 34; // board units (a square is 100)
const EASE_LIFT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const EASE_BOB = 'cubic-bezier(0.45, 0, 0.55, 1)';
const EASE_DROP = 'cubic-bezier(0.55, 0, 0.9, 0.45)';

// ── lower3d registry: every live pillar / elevation per effect scope ──

const live = new WeakMap<EffectScope, Set<BroadcastHandle>>();

/** Track a persistent 3D handle so `broadcast.lower3d()` can find it. Returns an unregister function. */
export function register3d(scope: EffectScope, handle: BroadcastHandle): () => void {
  let set = live.get(scope);
  if (!set) {
    set = new Set();
    live.set(scope, set);
  }
  set.add(handle);
  const drop = scope.add(() => { live.get(scope)?.delete(handle); });
  return () => {
    live.get(scope)?.delete(handle);
    drop();
  };
}

/** Lower every pillar and land every elevated piece. */
export function lower3d(ctx: BroadcastContext, durationMs?: number): Promise<void> {
  const set = live.get(ctx.scope);
  if (!set || set.size === 0) return Promise.resolve();
  return Promise.all(Array.from(set).map((h) => h.clear(durationMs))).then(() => undefined);
}


export function elevate(ctx: BroadcastContext, square: Square, options: ElevateOptions = {}): ElevateHandle {
  const noop: ElevateHandle = { clear: () => Promise.resolve(), entered: Promise.resolve() };
  const doc = docOf(ctx);
  const root = ctx.root();
  const under = ctx.underlay();
  if (!doc || !root || !under || !isSquare(square)) return noop;

  const scope = ctx.scope;
  const staged = isStaged(root);
  const standing = isStanding(root);
  const size = ctx.size().width || 0;
  const unit = size > 0 ? size / 800 : 0.8;
  const accent = parseColor(options.color ?? DEFAULT_COLOR) ?? [255, 211, 107];
  const reduced = ctx.reduced(options.force);
  const liftMs = reduced ? 0 : Math.max(0, options.durationMs ?? 680);
  const bob = (options.bob ?? true) && !reduced;
  const glow = options.glow ?? true;
  const H = Math.max(4, options.height ?? DEFAULT_HEIGHT) * unit;
  const [col, row] = squareColRow(square, ctx.asWhite());

  const disposers: Array<() => void> = [];
  const loops: Animation[] = [];
  const pieceAnims: Animation[] = [];

  // ── ground: shadow + pedestal ring on the board plane ──
  const ground = divEl(doc, {
    position: 'absolute',
    left: `${col * 12.5}%`, top: `${row * 12.5}%`, width: '12.5%', height: '12.5%',
    pointerEvents: 'none',
  });
  ground.setAttribute('data-cc3d-elevate', square);
  // A standing billboard's foot sits a little below the square centre.
  const footY = standing ? 57 : 50;
  const shadow = divEl(doc, {
    position: 'absolute', left: '15%', width: '70%', height: '70%', top: `${footY - 35}%`,
    borderRadius: '50%',
    background: 'radial-gradient(closest-side, rgba(0,0,0,0.62), rgba(0,0,0,0.3) 50%, rgba(0,0,0,0.08) 80%, rgba(0,0,0,0))',
    opacity: '0.6',
  });
  const ringBox = divEl(doc, {
    position: 'absolute', left: '0%', width: '100%', height: '100%', top: `${footY - 50}%`,
    opacity: '0',
  });
  const svg = svgEl(doc, 'svg', { viewBox: '0 0 100 100', width: '100%', height: '100%' });
  svg.style.overflow = 'visible';
  svg.style.display = 'block';
  const c = (attrs: Record<string, string | number>) => {
    const el = svgEl(doc, 'circle', { cx: 50, cy: 50, fill: 'none', ...attrs });
    svg.appendChild(el);
    return el;
  };
  const poolId = uniqueId('elev-pool');
  const pool = svgEl(doc, 'radialGradient', { id: poolId, cx: '50%', cy: '50%', r: '50%' });
  for (const [o, a] of [[0, 0.28], [0.55, 0.12], [1, 0]] as const) {
    pool.appendChild(svgEl(doc, 'stop', { offset: o, 'stop-color': rgba(accent, 1), 'stop-opacity': a }));
  }
  const defs = svgEl(doc, 'defs', {});
  defs.appendChild(pool);
  svg.appendChild(defs);
  c({ r: 40, fill: `url(#${poolId})`, stroke: 'none' }); // light pool
  // Engraved gold ring: a dark cut line under a bright leaf line.
  c({ r: 38.6, stroke: 'rgba(28,18,8,0.35)', 'stroke-width': 2.2 });
  c({ r: 38, stroke: rgba(accent, 0.95), 'stroke-width': 1.6 });
  c({ r: 37.4, stroke: 'rgba(255,243,196,0.7)', 'stroke-width': 0.6 });
  const ticks = svgEl(doc, 'g', {});
  const tickRing = svgEl(doc, 'circle', {
    cx: 50, cy: 50, r: 44, fill: 'none', stroke: rgba(accent, 0.7), 'stroke-width': 0.8,
    'stroke-dasharray': '1.2 10.32', 'stroke-linecap': 'round',
  });
  ticks.appendChild(tickRing);
  svg.appendChild(ticks);
  ringBox.appendChild(svg);
  ground.appendChild(shadow);
  ground.appendChild(ringBox);
  disposers.push(scope.mount(under, ground));

  // ── the piece ──
  const pieceEl = ctx.pieceEl(square);
  const glyph = pieceEl
    ? (pieceEl.querySelector<HTMLElement>('[data-cc-glyph] > *') ?? pieceEl.querySelector<HTMLElement>('img') ?? pieceEl)
    : null;
  const t0 = staged ? '0 0 0px' : '0px 0px';
  const t1 = staged ? `0 0 ${H.toFixed(2)}px` : `0px ${(-H * 0.95).toFixed(2)}px`;
  const tBob = staged ? `0 0 ${(H * 0.8).toFixed(2)}px` : `0px ${(-H * 0.78).toFixed(2)}px`;
  // Scale lives on the glyph wrapper (its own centre); a `scale` on the piece
  // element itself would pivot around the board's top-left square.
  const s1 = staged ? '1' : '1.14';
  const sBob = staged ? '1' : '1.12';
  const glyphWrap = pieceEl?.querySelector<HTMLElement>('[data-cc-glyph]') ?? null;
  type Pose = { translate: string; scale: string; offset?: number; easing?: string };
  /** Play a pose track: translate (+ raise) on the piece, scale on its glyph wrapper. */
  const play = (poses: Pose[], opts: KeyframeAnimationOptions, into: Animation[]): Animation | null => {
    if (!pieceEl) return null;
    const meta = (p: Pose) => ({
      ...(p.offset !== undefined ? { offset: p.offset } : {}),
      ...(p.easing ? { easing: p.easing } : {}),
    });
    const a = scope.start(pieceEl, poses.map((p) => ({ translate: p.translate, zIndex: '7', ...meta(p) })), opts);
    if (a) into.push(a);
    if (glyphWrap && !staged) {
      const g = scope.start(glyphWrap, poses.map((p) => ({ scale: p.scale, ...meta(p) })), opts);
      if (g) into.push(g);
    }
    return a;
  };
  const shadowShift = staged ? '0%, 0%' : '10%, 16%';
  // Warm rim light plus a soft umber occlusion below: lit, not glowing.
  const glowOn = `drop-shadow(0 0 ${(unit * 1.1).toFixed(1)}px rgba(255,243,196,0.75)) drop-shadow(0 ${(unit * 3).toFixed(1)}px ${(unit * 4).toFixed(1)}px rgba(28,18,8,0.35))`;
  const glowOff = 'drop-shadow(0 0 0px rgba(255,243,196,0)) drop-shadow(0 0px 0px rgba(28,18,8,0))';

  // The standing piece's own contact shadow would float up with it.
  if (pieceEl) {
    const prev = pieceEl.style.getPropertyValue('--cc3d-cs');
    pieceEl.style.setProperty('--cc3d-cs', '0');
    disposers.push(scope.add(() => {
      if (prev) pieceEl.style.setProperty('--cc3d-cs', prev);
      else pieceEl.style.removeProperty('--cc3d-cs');
    }));
  }

  const enters: Promise<void>[] = [];
  const dur = Math.max(1, liftMs);
  if (pieceEl) {
    const lift = play(liftMs > 0
      ? [
        { translate: t0, scale: '1', offset: 0, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
        { translate: t0, scale: '1.05 0.93', offset: 0.16, easing: EASE_LIFT },
        { translate: t1, scale: s1, offset: 1 },
      ]
      : [{ translate: t1, scale: s1 }, { translate: t1, scale: s1 }],
    { duration: dur, fill: 'forwards' }, pieceAnims);
    if (lift) enters.push(waitForAnimation(lift, dur));
    if (glow && glyph) {
      const g = scope.start(glyph, [{ filter: glowOff }, { filter: glowOn }], {
        duration: Math.max(1, liftMs * 0.8), delay: liftMs * 0.2, easing: 'ease-out', fill: 'forwards',
      });
      if (g) pieceAnims.push(g);
    }
    if (bob) {
      play([
        { translate: t1, scale: s1 },
        { translate: tBob, scale: sBob },
      ], { duration: 1700, delay: dur, easing: EASE_BOB, direction: 'alternate', iterations: Infinity }, loops);
    }
  }
  void scope.animate(shadow, [
    { transform: 'translate(0%, 0%) scale(1)', opacity: 0.6 },
    { transform: `translate(${shadowShift}) scale(1.4)`, opacity: 0.48 },
  ], { duration: dur, easing: EASE_LIFT, fill: 'forwards' });
  enters.push(scope.animate(ringBox, [
    { transform: 'scale(0.45)', opacity: 0 },
    { transform: 'scale(1.06)', opacity: 1, offset: 0.6 },
    { transform: 'scale(1)', opacity: 1 },
  ], { duration: Math.max(1, liftMs * 0.9), delay: liftMs * 0.12, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', fill: 'both' }));
  if (bob) {
    const sb = scope.start(shadow, [
      { transform: `translate(${shadowShift}) scale(1.4)`, opacity: 0.48 },
      { transform: `translate(${staged ? '0%, 0%' : '8%, 13%'}) scale(1.28)`, opacity: 0.56 },
    ], { duration: 1700, delay: dur, easing: EASE_BOB, direction: 'alternate', iterations: Infinity });
    if (sb) loops.push(sb);
    const spin = scope.start(ticks, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], {
      duration: 9000, iterations: Infinity, easing: 'linear',
    });
    if (spin) loops.push(spin);
    (ticks as SVGGElement).style.transformOrigin = '50px 50px';
    const breathe = scope.start(svg, [{ opacity: 1 }, { opacity: 0.7 }], {
      duration: 1700, delay: dur, easing: EASE_BOB, direction: 'alternate', iterations: Infinity,
    });
    if (breathe) loops.push(breathe);
  }

  let cleared = false;
  const removeAll = () => {
    for (const a of loops.splice(0)) a.cancel();
    for (const a of pieceAnims.splice(0)) a.cancel();
    for (const d of disposers.splice(0)) d();
  };

  const handle: ElevateHandle = {
    entered: Promise.all(enters).then(() => undefined),
    clear: async (durationMs?: number) => {
      if (cleared) return;
      cleared = true;
      unregister();
      const ms = ctx.reduced(options.force) ? 0 : Math.max(0, durationMs ?? 560);
      for (const a of loops.splice(0)) a.cancel();
      if (ms > 0) {
        const waits: Promise<void>[] = [];
        if (pieceEl) {
          const land = play([
            { translate: t1, scale: s1, offset: 0, easing: EASE_DROP },
            { translate: t0, scale: '1', offset: 0.72, easing: 'cubic-bezier(0.2, 0, 0.4, 1)' },
            { translate: t0, scale: '1.06 0.93', offset: 0.84, easing: 'cubic-bezier(0.3, 0, 0.3, 1)' },
            { translate: t0, scale: '1', offset: 1 },
          ], { duration: ms, fill: 'forwards' }, pieceAnims);
          if (land) waits.push(waitForAnimation(land, ms));
          if (glow && glyph) {
            const g = scope.start(glyph, [{ filter: glowOn }, { filter: glowOff }], { duration: ms * 0.7, easing: 'ease-in', fill: 'forwards' });
            if (g) pieceAnims.push(g);
          }
        }
        waits.push(scope.animate(shadow, [
          { transform: `translate(${shadowShift}) scale(1.4)`, opacity: 0.48 },
          { transform: 'translate(0%, 0%) scale(1)', opacity: 0.62, offset: 0.72 },
          { transform: 'translate(0%, 0%) scale(1)', opacity: 0 },
        ], { duration: ms, easing: EASE_DROP, fill: 'forwards' }));
        waits.push(scope.animate(ringBox, [
          { transform: 'scale(1)', opacity: 1 },
          { transform: 'scale(1.3)', opacity: 0 },
        ], { duration: ms * 0.8, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' }));
        await Promise.all(waits);
      }
      removeAll();
    },
  };
  const unregister = register3d(scope, handle);
  return handle;
}
