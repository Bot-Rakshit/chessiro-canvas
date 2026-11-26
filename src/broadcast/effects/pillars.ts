// broadcast.pillars — squares rise out of the board as extruded 3D columns.
//
// Look: stone plinths cut from the square itself — veined walls lit from the
// front-left key light, a polished cap edged in gold leaf, ambient occlusion
// at the foot and a soft umber shadow cast across the board. No glow.
//
// Each pillar is a real CSS box: a wrapper with `transform-style:
// preserve-3d` holding a lit top cap and four shaded walls hinged at the
// square's edges. The rise is a single compositor animation per pillar —
// `scaleZ(≈0) → scaleZ(1)` on the wrapper — so the walls grow and the cap
// climbs in one motion.
//
// On the 3D stage (camera.stage3d) pillars live in the tactical plane inside
// the board's own 3D context and the REAL pieces ride up on an independent
// `translate` (it composes with the pieces' move transforms), so standing
// billboards stay standing on top. On a flat board the pillars render in the
// overlay plane through their own perspective lens (viewed from low in
// front), and a clone of the piece rides the cap while the original hides —
// the "raised tiles" fallback, still genuinely 3D.

import type { PillarsHandle, PillarsOptions, Square } from '../../types';
import {
  type BroadcastContext, docOf, divEl, isSquare, squareColRow,
} from '../context';
import { isStaged, shade } from '../../cinematics/stage3d';
import { parseColor, rgba } from '../style';
import { waitForAnimation } from '../../cinematics/motion';
import { register3d } from './elevate';

const DEFAULT_COLOR = '#c9973f';
const DEFAULT_HEIGHT = 60; // board units (a square is 100)
const EASE_RISE = 'cubic-bezier(0.34, 1.42, 0.64, 1)';
const EASE_SINK = 'cubic-bezier(0.55, 0, 0.8, 0.35)';
const FLAT_SCALE = 0.001;


export function pillars(ctx: BroadcastContext, squares: Square[], options: PillarsOptions = {}): PillarsHandle {
  const noop: PillarsHandle = { clear: () => Promise.resolve(), squares: [], entered: Promise.resolve() };
  const doc = docOf(ctx);
  const root = ctx.root();
  const list = Array.from(new Set((squares ?? []).filter(isSquare))) as Square[];
  if (!doc || !root || list.length === 0) return noop;

  const scope = ctx.scope;
  const staged = isStaged(root);
  const asWhite = ctx.asWhite();
  const size = ctx.size().width || 0;
  const unit = size > 0 ? size / 800 : 0.8;
  const accent = parseColor(options.color ?? DEFAULT_COLOR) ?? [201, 151, 63];
  const reduced = ctx.reduced(options.force);
  const riseMs = reduced ? 0 : Math.max(0, options.durationMs ?? 820);
  const staggerMs = reduced ? 0 : Math.max(0, options.staggerMs ?? 75);
  const parent = staged ? ctx.underlay() : ctx.host();
  if (!parent) return noop;

  const disposers: Array<() => void> = [];
  const pieceAnims: Animation[] = [];
  const rides: Array<{ el: HTMLElement; top: string; i: number }> = [];
  const own = (fn: () => void) => disposers.push(fn);

  // Container: inside the board's 3D context when staged; otherwise its own
  // perspective lens looking at the board from low in front.
  const container = divEl(doc, {
    position: 'absolute', inset: '0', pointerEvents: 'none', transformStyle: 'preserve-3d',
  });
  container.setAttribute('data-cc3d-pillars', '');
  if (!staged) {
    container.style.perspective = `${Math.round((size || 640) * 2.6)}px`;
    container.style.perspectiveOrigin = '50% 250%';
  }
  own(scope.mount(parent, container));

  // Light spill on the board around each column (tactical plane, below pieces).
  const under = ctx.underlay();
  const spill = divEl(doc, { position: 'absolute', inset: '0', pointerEvents: 'none' });
  if (under && under !== parent) own(scope.mount(under, spill));
  else container.appendChild(spill);

  // Back rows first so overlapping columns paint correctly even without sorting.
  const ordered = list
    .map((sq) => ({ sq, cr: squareColRow(sq, asWhite) }))
    .sort((a, b) => a.cr[1] - b.cr[1] || a.cr[0] - b.cr[0]);

  const wrappers: HTMLDivElement[] = [];
  const enters: Promise<void>[] = [];

  ordered.forEach(({ sq, cr: [col, row] }, i) => {
    const hUnits = Math.max(4, options.heights?.[sq] ?? options.height ?? DEFAULT_HEIGHT);
    const H = hUnits * unit;
    const delay = staggerMs * i;
    let base: [number, number, number] | null = null;
    const cell = root.querySelector<HTMLElement>(`[data-square="${sq}"]`);
    try {
      base = cell ? parseColor(getComputedStyle(cell).backgroundColor) ?? parseColor(cell.style.backgroundColor) : null;
    } catch {
      base = null;
    }
    const f = sq.charCodeAt(0) - 97;
    const r = sq.charCodeAt(1) - 49;
    const isLight = (f + r) % 2 !== 0;
    const mat: [number, number, number] = base ?? (isLight ? [223, 194, 154] : [120, 94, 69]);

    // ── column ──
    const wrap = divEl(doc, {
      position: 'absolute',
      left: `${col * 12.5}%`, top: `${row * 12.5}%`, width: '12.5%', height: '12.5%',
      transformStyle: 'preserve-3d',
      transformOrigin: '50% 50% 0px',
      transform: `scale3d(1, 1, ${riseMs > 0 ? FLAT_SCALE : 1})`,
      pointerEvents: 'none',
    });
    wrap.setAttribute('data-cc3d-pillar', sq);
    const face = (style: Partial<CSSStyleDeclaration>): HTMLDivElement => {
      const el = divEl(doc, { position: 'absolute', backfaceVisibility: 'hidden', pointerEvents: 'none', ...style });
      wrap.appendChild(el);
      return el;
    };
    // Faint marble veining: two crossing families of soft, irregular streaks.
    const veins = [
      'repeating-linear-gradient(63deg, rgba(255,255,255,0) 0px, rgba(255,255,255,0) 9px, rgba(255,255,255,0.07) 10px, rgba(255,255,255,0) 12px, rgba(255,255,255,0) 23px)',
      'repeating-linear-gradient(-28deg, rgba(40,26,12,0) 0px, rgba(40,26,12,0) 15px, rgba(40,26,12,0.06) 16px, rgba(40,26,12,0) 18px, rgba(40,26,12,0) 31px)',
    ];
    const band = Math.max(1.2, unit * 1.8);
    const wall = (dir: string, f: number) => [
      // gold-leaf band right under the cap
      `linear-gradient(${dir}, ${rgba(accent, 0)} 0px, ${rgba([243, 210, 122], 0.95)} 0.5px, ${rgba(accent, 0.95)} ${(band * 0.6).toFixed(1)}px, ${rgba([138, 100, 36], 0.95)} ${band.toFixed(1)}px, ${rgba(accent, 0)} ${(band + 0.5).toFixed(1)}px)`,
      ...veins,
      // ambient occlusion where the column meets the board
      `linear-gradient(${dir}, rgba(28,18,8,0) 55%, rgba(28,18,8,0.34) 100%)`,
      `linear-gradient(${dir}, ${shade(mat, f * 1.08)} 0%, ${shade(mat, f * 0.74)} 100%)`,
    ].join(', ');
    const edge = 'inset 1px 0 0 rgba(255,243,196,0.14), inset -1px 0 0 rgba(28,18,8,0.18)';
    // Walls hinge at the square edge and fold up toward the lens (+Z).
    const south = face({
      left: '0', top: `calc(100% - ${H}px)`, width: '100%', height: `${H}px`,
      transformOrigin: '50% 100%', transform: 'rotateX(-90deg)',
      background: wall('to bottom', 0.86), boxShadow: edge,
    });
    face({
      left: '0', top: '0', width: '100%', height: `${H}px`,
      transformOrigin: '50% 0%', transform: 'rotateX(90deg)',
      background: wall('to top', 0.5), boxShadow: edge,
    });
    face({
      left: '0', top: '0', width: `${H}px`, height: '100%',
      transformOrigin: '0% 50%', transform: 'rotateY(-90deg)',
      background: wall('to left', 0.64), boxShadow: edge,
    });
    face({
      left: `calc(100% - ${H}px)`, top: '0', width: `${H}px`, height: '100%',
      transformOrigin: '100% 50%', transform: 'rotateY(90deg)',
      background: wall('to right', 0.64), boxShadow: edge,
    });
    // Specular glint that climbs the front wall once the column lands.
    const glintBox = divEl(doc, { position: 'absolute', inset: '0', overflow: 'hidden' });
    const glint = divEl(doc, {
      position: 'absolute', left: '0', right: '0', height: '45%', top: '100%',
      background: 'linear-gradient(to top, rgba(255,243,196,0), rgba(255,243,196,0.38), rgba(255,243,196,0))',
      opacity: '0',
    });
    glintBox.appendChild(glint);
    south.appendChild(glintBox);
    // Cap: the square itself, lifted and polished, edged in gold leaf.
    const cap = face({
      inset: '0',
      transform: `translateZ(${H}px)`,
      background: [
        'linear-gradient(135deg, rgba(255,243,196,0.26) 0%, rgba(255,243,196,0) 42%)',
        ...veins,
        shade(mat, 1.04),
      ].join(', '),
      boxShadow: [
        `inset 0 0 0 ${Math.max(1, unit * 1.3).toFixed(2)}px ${rgba(accent, 0.9)}`,
        `inset ${Math.max(1, unit * 1.3).toFixed(2)}px ${Math.max(1, unit * 1.3).toFixed(2)}px 0 ${Math.max(1, unit * 1.3).toFixed(2)}px rgba(255,243,196,0.35)`,
        `inset 0 0 ${Math.round(Math.max(3, unit * 6))}px rgba(28,18,8,0.18)`,
      ].join(', '),
      backfaceVisibility: 'visible',
    });

    // ── piece riding on top ──
    const pieceEl = ctx.pieceEl(sq);
    if (pieceEl && !staged) {
      // Flat board: a clone rides the cap; the original hides underneath.
      const glyph = (pieceEl.querySelector('[data-cc-glyph]') ?? pieceEl.firstElementChild) as HTMLElement | null;
      if (glyph) {
        const clone = glyph.cloneNode(true) as HTMLElement;
        clone.removeAttribute('data-cc-glyph');
        Object.assign(clone.style, {
          position: 'absolute', inset: '0', width: '100%', height: '100%', transition: 'none',
          filter: 'drop-shadow(0 3px 3px rgba(0,0,0,0.35))',
        });
        const rider = divEl(doc, { position: 'absolute', inset: '0', transform: `translateZ(${H + 0.5}px)` });
        rider.appendChild(clone);
        wrap.appendChild(rider);
        const hide = scope.start(pieceEl, [{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: 'forwards' });
        if (hide) pieceAnims.push(hide);
      }
    }
    container.appendChild(wrap);
    wrappers.push(wrap);

    // Cast shadow on the board: the key light sits front-left, so the shadow
    // falls back and to the right, longer for taller columns.
    const reach = Math.min(1.6, hUnits / 100) * 0.55;
    const glow = divEl(doc, {
      position: 'absolute',
      left: `${(col - 0.2 + reach * 0.6) * 12.5}%`, top: `${(row - 0.2 - reach) * 12.5}%`,
      width: `${(1.4 + reach * 0.4) * 12.5}%`, height: `${(1.4 + reach) * 12.5}%`,
      background: 'radial-gradient(closest-side, rgba(28,18,8,0.42), rgba(28,18,8,0.18) 55%, rgba(28,18,8,0))',
      opacity: riseMs > 0 ? '0' : '1',
      pointerEvents: 'none',
    });
    spill.appendChild(glow);

    if (riseMs > 0) {
      enters.push(scope.animate(wrap, [
        { transform: `scale3d(1, 1, ${FLAT_SCALE})` },
        { transform: 'scale3d(1, 1, 1)' },
      ], { duration: riseMs, delay, easing: EASE_RISE, fill: 'both' }));
      void scope.animate(glow, [{ opacity: 0 }, { opacity: 1 }], { duration: riseMs, delay, easing: 'ease-out', fill: 'forwards' });
      void scope.animate(cap, [
        { filter: 'brightness(1.9)' }, { filter: 'brightness(1)' },
      ], { duration: riseMs * 0.9, delay: delay + riseMs * 0.45, easing: 'ease-out' });
      void scope.animate(glint, [
        { transform: 'translateY(0%)', opacity: 0 },
        { opacity: 1, offset: 0.3 },
        { transform: 'translateY(-330%)', opacity: 0 },
      ], { duration: 900, delay: delay + riseMs * 0.65, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' });
    }
    if (pieceEl && staged) {
      // Stage: the real piece rides up (billboards keep standing).
      const top = `0 0 ${(H + 0.6).toFixed(2)}px`;
      const kf = [{ translate: '0 0 0px' }, { translate: top }];
      rides.push({ el: pieceEl, top, i: wrappers.length - 1 });
      const ride = riseMs > 0
        ? scope.start(pieceEl, kf, { duration: riseMs, delay, easing: EASE_RISE, fill: 'both' })
        : scope.start(pieceEl, kf, { duration: 1, fill: 'forwards' });
      if (ride) pieceAnims.push(ride);
    }
  });

  const entered = Promise.all(enters).then(() => undefined);
  let cleared = false;
  const removeAll = () => {
    for (const a of pieceAnims) a.cancel();
    pieceAnims.length = 0;
    for (const d of disposers.splice(0)) d();
  };

  const handle: PillarsHandle = {
    squares: ordered.map((o) => o.sq),
    entered,
    clear: async (durationMs?: number) => {
      if (cleared) return;
      cleared = true;
      unregister();
      const ms = ctx.reduced(options.force) ? 0 : Math.max(0, durationMs ?? 520);
      if (ms > 0) {
        const waits: Promise<void>[] = [];
        const sinkDelay = (i: number) => Math.min(240, (wrappers.length - 1 - i) * 40);
        wrappers.forEach((w, i) => {
          const d = sinkDelay(i);
          waits.push(scope.animate(w, [
            { transform: 'scale3d(1, 1, 1)' }, { transform: `scale3d(1, 1, ${FLAT_SCALE})` },
          ], { duration: ms, delay: d, easing: EASE_SINK, fill: 'forwards' }));
        });
        void scope.animate(spill, [{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-in', fill: 'forwards' });
        for (const { el, top, i } of rides) {
          // Ride the piece back down in step with its column.
          const back = scope.start(el, [{ translate: top }, { translate: '0 0 0px' }], {
            duration: ms, delay: sinkDelay(i), easing: EASE_SINK, fill: 'both',
          });
          if (back) {
            pieceAnims.push(back);
            waits.push(waitForAnimation(back, ms + sinkDelay(i)));
          }
        }
        await Promise.all(waits);
      }
      removeAll();
    },
  };
  const unregister = register3d(scope, handle);
  return handle;
}
