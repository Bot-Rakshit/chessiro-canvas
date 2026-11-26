// "Premium physical" material kit for the analysis overlays (attackWeb,
// heatmap, threatPulse, pathTrail, hologram, pawnStructure, weakSquares,
// outpost). Not part of the public API.
//
// Everything here is real-world matter and light rather than HUD graphics:
// gold leaf with a specular core, umber shadow grooves, warm light pools,
// embers that fall under gravity, dust, and a single refined serif plaque.
// The palette has no blues, cyans or purples on purpose.

import type { BroadcastContext } from '../context';
import { divEl } from '../context';
import { parseColor, alpha, hot } from '../style';
import { cq } from './analysisKit';
import type { Fx } from './analysisKit';

// ── Palette ──────────────────────────────────────────────────────────

/** Burnished gold: the house metal. */
export const GOLD = '#c9973f';
/** Gold highlight. */
export const GOLD_HI = '#f3d27a';
/** Specular gold: the hot core of a glint. */
export const GOLD_SPEC = '#fff3c4';
/** Warm ivory: porcelain, chalk, warm light. */
export const IVORY = '#f5efe2';
/** Ember orange: danger, heat. */
export const EMBER = '#e0662f';
/** Deep crimson: threats. */
export const CRIMSON = '#a8261c';
/** Olive / sage: safety, support. */
export const SAGE = '#7d9a5a';
/** Burnt copper: Black's metal when two sides need telling apart. */
export const COPPER = '#b4592c';

/** Deep umber shadow at opacity `a`. */
export const umber = (a: number): string => `rgba(28, 18, 8, ${+Math.min(1, Math.max(0, a)).toFixed(3)})`;

/** The one typeface every analysis label uses: an old-style serif. */
export const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, ui-serif, serif';

/** Deceleration with a long, weighted settle (the house "set down" curve). */
export const EASE_SETTLE = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** Gravity: slow start, accelerating fall. */
export const EASE_GRAVITY = 'cubic-bezier(0.45, 0, 0.9, 0.55)';
/** Lift: brisk launch, soft apex. */
export const EASE_LIFT = 'cubic-bezier(0.16, 0.84, 0.34, 1)';

// ── Colour helpers ───────────────────────────────────────────────────

/** `color` pushed toward black by `amount` (0..1). */
export function shade(color: string, amount = 0.4): string {
  const rgb = parseColor(color);
  const t = Math.min(1, Math.max(0, amount));
  if (!rgb) return `color-mix(in srgb, ${color}, black ${Math.round(t * 100)}%)`;
  const [r, g, b] = rgb.map((v) => Math.round(v * (1 - t)));
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * A metal cross-section gradient for a thread or rod lying along the x axis:
 * dark edges, the base colour, a narrow specular core. Reads as a turned gold
 * wire on any board.
 */
export function metal(color: string, angle = 180): string {
  return `linear-gradient(${angle}deg, ${shade(color, 0.55)} 0%, ${color} 26%, ${hot(color, 0.55)} 44%, ${GOLD_SPEC} 50%, ${hot(color, 0.35)} 58%, ${color} 76%, ${shade(color, 0.5)} 100%)`;
}

/** Gold-leaf face for coins, plaques and plinth rims (diagonal light). */
export function goldLeaf(color = GOLD, angle = 135): string {
  return `linear-gradient(${angle}deg, ${shade(color, 0.35)} 0%, ${color} 22%, ${hot(color, 0.6)} 42%, ${GOLD_SPEC} 50%, ${hot(color, 0.4)} 58%, ${color} 78%, ${shade(color, 0.4)} 100%)`;
}

export { alpha, hot };

// ── Board tone ───────────────────────────────────────────────────────

export type BoardTone = 'light' | 'mid' | 'dark';

const luminance = (rgb: [number, number, number]): number => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * How bright the board's squares are, sampled from the rendered square
 * colours. Light boards (cream/white) need umber under-strokes and stronger
 * shadows for gold to read; dark boards (slate/ebony) can carry light alone.
 * Falls back to 'mid' (classic brown) when it cannot tell.
 */
export function boardTone(ctx: BroadcastContext): BoardTone {
  try {
    const under = ctx.underlay();
    const squares = under?.previousElementSibling;
    const win = under?.ownerDocument?.defaultView;
    if (!squares || !win) return 'mid';
    const cells = squares.children;
    let sum = 0;
    let n = 0;
    for (let i = 0; i < Math.min(cells.length, 4); i++) {
      const rgb = parseColor(win.getComputedStyle(cells[i]).backgroundColor);
      if (!rgb) continue;
      sum += luminance(rgb);
      n += 1;
    }
    if (!n) return 'mid';
    const avg = sum / n;
    return avg > 0.42 ? 'light' : avg < 0.12 ? 'dark' : 'mid';
  } catch {
    return 'mid';
  }
}

// ── Randomness ───────────────────────────────────────────────────────

/** Deterministic PRNG (mulberry32) so every replay of an effect is identical. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable seed from a string (square names, labels). */
export function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ── Particles ────────────────────────────────────────────────────────

/**
 * Keyframes for a particle thrown with velocity (vx, vy) board units/s under
 * gravity g (board units/s², +y is down the screen), sampled so it truly
 * arcs and falls rather than drifting linearly. Opacity fades over the last
 * `fadeTail` of the flight and the particle shrinks to `endScale`.
 */
export function ballistic(
  vx: number,
  vy: number,
  g: number,
  durMs: number,
  opts: { samples?: number; endScale?: number; fadeTail?: number; startOpacity?: number; spin?: number } = {},
): Keyframe[] {
  const n = opts.samples ?? 8;
  const endScale = opts.endScale ?? 0.4;
  const fadeTail = opts.fadeTail ?? 0.55;
  const o0 = opts.startOpacity ?? 1;
  const spin = opts.spin ?? 0;
  const T = durMs / 1000;
  const out: Keyframe[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const t = u * T;
    const x = vx * t;
    const y = vy * t + 0.5 * g * t * t;
    const fade = u < 1 - fadeTail ? 1 : Math.max(0, (1 - u) / fadeTail);
    const s = 1 + (endScale - 1) * u;
    out.push({
      offset: u,
      transform: `translate(${cq(x)}, ${cq(y)}) scale(${s.toFixed(3)})${spin ? ` rotate(${(spin * u).toFixed(1)}deg)` : ''}`,
      opacity: +(o0 * fade).toFixed(3),
    });
  }
  return out;
}

/** A glowing ember spark (centre-anchored at its parent's 0,0). `size` in board units. */
export function emberSpark(doc: Document, size: number, hotCore = true): HTMLDivElement {
  return divEl(doc, {
    position: 'absolute',
    left: cq(-size / 2),
    top: cq(-size / 2),
    width: cq(size),
    height: cq(size),
    borderRadius: '50%',
    background: hotCore
      ? `radial-gradient(circle, ${GOLD_SPEC} 0 22%, #ffb35c 38%, ${alpha(EMBER, 0.85)} 58%, ${alpha(EMBER, 0)} 74%)`
      : `radial-gradient(circle, #ffc27a 0 30%, ${alpha(EMBER, 0.7)} 55%, ${alpha(EMBER, 0)} 74%)`,
    opacity: '0',
    willChange: 'transform, opacity',
  });
}

/** A soft dust mote / grain (centre-anchored). `size` in board units. */
export function dustMote(doc: Document, size: number, color: string, a = 0.85): HTMLDivElement {
  return divEl(doc, {
    position: 'absolute',
    left: cq(-size / 2),
    top: cq(-size / 2),
    width: cq(size),
    height: cq(size),
    borderRadius: '50%',
    background: `radial-gradient(circle, ${alpha(color, a)} 0 35%, ${alpha(color, 0)} 72%)`,
    opacity: '0',
    willChange: 'transform, opacity',
  });
}

/** A soft smoke puff (centre-anchored). `size` in board units. */
export function smokePuff(doc: Document, size: number, color: string, a = 0.35): HTMLDivElement {
  return divEl(doc, {
    position: 'absolute',
    left: cq(-size / 2),
    top: cq(-size / 2),
    width: cq(size),
    height: cq(size),
    borderRadius: '50%',
    background: `radial-gradient(circle, ${alpha(color, a)} 0%, ${alpha(color, a * 0.55)} 38%, ${alpha(color, 0)} 70%)`,
    opacity: '0',
    willChange: 'transform, opacity',
  });
}

// ── Labels ───────────────────────────────────────────────────────────

/**
 * The single label primitive: a dark translucent pill with a gold hairline
 * and gold-foil small-caps serif text. `size` is the cap height in board
 * units (13 ≈ an eighth of a square).
 */
export function plaque(doc: Document, text: string, size = 11, tone: string = GOLD_HI): HTMLDivElement {
  const el = divEl(doc, {
    position: 'absolute',
    whiteSpace: 'nowrap',
    padding: `${cq(size * 0.42)} ${cq(size * 1.05)} ${cq(size * 0.38)}`,
    borderRadius: cq(size * 2),
    background: `linear-gradient(180deg, rgba(36, 25, 13, 0.86), rgba(18, 12, 6, 0.9))`,
    boxShadow: `inset 0 0 0 ${cq(0.9)} ${alpha(GOLD, 0.75)}, inset 0 ${cq(1)} 0 ${alpha(GOLD_SPEC, 0.18)}, 0 ${cq(2.5)} ${cq(7)} ${umber(0.45)}`,
    font: `600 ${cq(size)}/1.15 ${SERIF}`,
    fontVariant: 'small-caps',
    letterSpacing: '0.14em',
    color: tone,
    textShadow: `0 ${cq(0.6)} 0 ${umber(0.8)}`,
    pointerEvents: 'none',
  });
  el.textContent = text;
  return el;
}

/**
 * A small engraved coin/seal with a serif numeral or short text. `d` is the
 * diameter in board units. The text node is the coin's only child content
 * (no nested elements) so it stays a leaf.
 */
export function coin(doc: Document, text: string, d: number, face = GOLD): HTMLDivElement {
  const el = divEl(doc, {
    position: 'absolute',
    width: cq(d),
    height: cq(d),
    borderRadius: '50%',
    display: 'grid',
    placeItems: 'center',
    background: `radial-gradient(circle at 34% 30%, ${GOLD_SPEC} 0%, ${hot(face, 0.45)} 18%, ${face} 46%, ${shade(face, 0.38)} 100%)`,
    boxShadow: `inset 0 0 0 ${cq(d * 0.07)} ${alpha(shade(face, 0.3), 0.9)}, inset 0 0 0 ${cq(d * 0.1)} ${alpha(GOLD_SPEC, 0.35)}, 0 ${cq(d * 0.09)} ${cq(d * 0.16)} ${umber(0.55)}`,
    color: '#3a2510',
    font: `700 ${cq(d * 0.56)}/1 ${SERIF}`,
    textShadow: `0 ${cq(0.7)} 0 ${alpha(GOLD_SPEC, 0.55)}`,
    fontVariantNumeric: 'lining-nums',
    textAlign: 'center',
    pointerEvents: 'none',
    willChange: 'transform, opacity',
  });
  el.textContent = text;
  return el;
}

// ── Real-piece touches ───────────────────────────────────────────────

/** The glyph wrapper inside a piece element (safe target for rotate / scale). */
export function glyphOf(pieceEl: HTMLElement | null): HTMLElement | null {
  if (!pieceEl) return null;
  return (pieceEl.querySelector('[data-cc-glyph]') as HTMLElement | null) ?? (pieceEl.firstElementChild as HTMLElement | null);
}

/**
 * `filter` value that rim-lights a piece silhouette in `color`. Pieces live
 * outside the effect layers (no size container), so lengths are real px
 * derived from the board width.
 */
export function rimFilter(color: string, boardPx: number, strength = 1): string {
  const u = Math.max(0.2, boardPx / 800) * Math.max(0, strength);
  const px = (v: number) => `${(v * u).toFixed(2)}px`;
  return `drop-shadow(0 0 ${px(1.4)} ${alpha(color, 0.95)}) drop-shadow(0 0 ${px(5)} ${alpha(color, 0.6)})`;
}

/** The same filter at zero strength, so WAAPI can interpolate in and out. */
export function rimFilterOff(color: string): string {
  return `drop-shadow(0 0 0px ${alpha(color, 0)}) drop-shadow(0 0 0px ${alpha(color, 0)})`;
}

/**
 * Rim-light the real piece on `square` in `color`: eases on after `delay`,
 * holds, and eases off again when the effect retires (nothing pops).
 */
export function rimPiece(
  fx: Fx,
  square: string,
  color: string,
  opts: { delay?: number; strength?: number; durationMs?: number } = {},
): void {
  const el = fx.ctx.pieceEl(square);
  if (!el) return;
  const boardPx = fx.ctx.size().width || 480;
  const on = rimFilter(color, boardPx, opts.strength ?? 1);
  const off = rimFilterOff(color);
  void fx.run(el, [{ filter: off }, { filter: on }], {
    duration: opts.durationMs ?? 320, delay: opts.delay ?? 0, easing: 'ease-out', fill: 'forwards',
  });
  fx.onExit((ms) => fx.run(el, [{ filter: on }, { filter: off }], { duration: ms, easing: 'ease-out', fill: 'forwards' }));
}

/**
 * Time fraction (0..1) at which a CSS `cubic-bezier(x1, y1, x2, y2)` easing
 * reaches `progress` — used to time events (tiles lifting, pieces bobbing)
 * to a wave whose expansion uses that easing.
 */
export function bezierTimeAt(x1: number, y1: number, x2: number, y2: number, progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  const bez = (s: number, a: number, b: number) => 3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    if (bez(mid, y1, y2) < p) lo = mid; else hi = mid;
  }
  return bez((lo + hi) / 2, x1, x2);
}

/** Convert absolute-offset keyframes (e.g. from `ballistic`) into `windowed` frames. */
export function asWindow(frames: Keyframe[]): Array<{ t: number } & Keyframe> {
  return frames.map((f) => {
    const { offset, ...rest } = f;
    return { t: typeof offset === 'number' ? offset : 0, ...rest };
  });
}

/**
 * A metal rod / wire lying from (ax, ay) to (bx, by) in board units: an
 * umber groove offset like a cast shadow, then the metal itself. Returns the
 * rotated wrapper (append it to a layer), the inner element to scale for a
 * draw-in (`g`, origin at the start) and a transverse wrapper (`vib`) for
 * twangs. `width` is the metal's thickness in board units.
 */
export function rod(
  doc: Document,
  ax: number, ay: number, bx: number, by: number,
  opts: { color: string; width?: number; groove?: number },
): { wrap: HTMLDivElement; g: HTMLDivElement; vib: HTMLDivElement; len: number } {
  const len = Math.hypot(bx - ax, by - ay);
  const ang = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
  const w = opts.width ?? 3.4;
  const pctU = (u: number) => `${+(u / 8).toFixed(4)}%`;
  const wrap = divEl(doc, {
    position: 'absolute',
    left: pctU(ax),
    top: pctU(ay),
    width: pctU(len),
    height: '0',
    transformOrigin: '0 0',
    transform: `rotate(${ang.toFixed(3)}deg)`,
  });
  const g = divEl(doc, { position: 'absolute', inset: '0', transformOrigin: '0 50%', willChange: 'transform, opacity' });
  const vib = divEl(doc, { position: 'absolute', inset: '0' });
  g.appendChild(vib);
  const gw = w * 2.6;
  vib.appendChild(divEl(doc, {
    position: 'absolute',
    left: '0',
    width: '100%',
    top: cq(-gw / 2 + w * 0.5),
    height: cq(gw),
    borderRadius: cq(gw),
    background: `linear-gradient(180deg, transparent 0%, ${umber(opts.groove ?? 0.45)} 38%, ${umber(opts.groove ?? 0.45)} 62%, transparent 100%)`,
  }));
  vib.appendChild(divEl(doc, {
    position: 'absolute',
    left: '0',
    width: '100%',
    top: cq(-w / 2),
    height: cq(w),
    borderRadius: cq(w),
    background: metal(opts.color),
  }));
  wrap.appendChild(g);
  return { wrap, g, vib, len };
}
