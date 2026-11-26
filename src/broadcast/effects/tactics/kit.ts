// Shared materials and physics for the tactics family (pins, forks, skewers…).
//
// Art direction: PREMIUM PHYSICAL. Everything here is a real object or real
// light: drawn gold wire with an umber cast shadow and a specular line,
// brass pin heads, embers, dust, heat pools that glow up from the wood, and
// pieces that strain, flinch and shudder on their actual DOM nodes. No
// HUD language, no cool hues.
//
// Coordinates are board units (800 × 800, 100 per square, viewer's top-left
// origin) everywhere except on real piece nodes, which move in CSS px
// (`units * f.unit`). CSS transforms on SVG elements are in user units, so
// WAAPI keyframes on SVG children use board units directly.

import type { Square } from '../../../types';
import {
  type BroadcastContext, type EffectScope, BOARD_UNITS, SQ, SVG_NS, colRowSquare, docOf, isSquare, squareCenter, uniqueId,
} from '../../context';
import { canAnimate, waitForAnimation } from '../../../cinematics/motion';

// ── Palette ──────────────────────────────────────────────────────────

export const GOLD = '#c9973f';
export const GOLD_HI = '#f3d27a';
export const GOLD_SPEC = '#fff3c4';
export const GOLD_DEEP = '#8a5d1c';
export const IVORY = '#f5efe2';
export const UMBER = 'rgba(28, 18, 8, 0.55)';
export const UMBER_RGB = '28, 18, 8';
export const EMBER = '#e0662f';
export const CRIMSON = '#a8261c';
export const SAGE = '#7d9a5a';

/** Refined serif for the (rare, optional) plaques. */
export const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, ui-serif, serif';

// ── Motion ───────────────────────────────────────────────────────────

/** Fast launch, long settle. */
export const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
/** Gravity: slow to leave, fast to arrive. */
export const EASE_GRAVITY = 'cubic-bezier(0.45, 0, 0.9, 0.55)';
/** Contact compression. */
export const EASE_COMPRESS = 'cubic-bezier(0.5, 0, 0.9, 0.5)';
/** Out of a squash, no elastic wobble. */
export const EASE_RECOVER = 'cubic-bezier(0.16, 1, 0.3, 1)';
/** Symmetric, for breathing loops and leans. */
export const EASE_SWAY = 'cubic-bezier(0.45, 0, 0.55, 1)';
/** Accelerating throw (a wire or lance leaving the hand). */
export const EASE_THROW = 'cubic-bezier(0.32, 0, 0.62, 1)';

// ── Effect frame ─────────────────────────────────────────────────────

export interface Frame {
  ctx: BroadcastContext;
  doc: Document;
  host: HTMLDivElement;
  under: HTMLDivElement;
  /** CSS px per board unit. */
  unit: number;
  /** Board size in px. */
  px: number;
  asWhite: boolean;
  /** Static / fade-only presentation. */
  reduced: boolean;
  bag: Bag;
}

/** Resolve the shared bits every tactic needs, or null when the board is not mounted. */
export function frame(ctx: BroadcastContext, force?: boolean): Frame | null {
  const doc = docOf(ctx);
  const host = ctx.host();
  const under = ctx.underlay();
  if (!doc || !host || !under) return null;
  const px = ctx.size().width || 0;
  return {
    ctx,
    doc,
    host,
    under,
    unit: px > 0 ? px / BOARD_UNITS : 0.75,
    px: px > 0 ? px : 600,
    asWhite: ctx.asWhite(),
    reduced: ctx.reduced(force),
    bag: new Bag(ctx.scope),
  };
}

/** Square centre in board units for this frame's orientation. */
export function at(f: Frame, sq: Square): { x: number; y: number } {
  return squareCenter(sq, f.asWhite);
}

export function validSquares(list: unknown[]): list is Square[] {
  return list.every((s) => isSquare(s));
}

// ── Lifetime bag ─────────────────────────────────────────────────────

/**
 * Everything one effect instance creates: nodes, animations (including the
 * ones on REAL piece nodes, which must be cancelled, not removed), timers.
 * Registered once in the board's EffectScope so `clearCinematics()` and
 * `broadcast.clear()` also dispose it.
 */
export class Bag {
  private fns: Array<() => void> = [];
  private anims = new Set<Animation>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private wakers = new Set<() => void>();
  private unregister: () => void;
  dead = false;

  constructor(scope: EffectScope) {
    this.unregister = scope.add(() => this.dispose());
  }

  /** Append and remember to remove. */
  mount<T extends Element>(parent: Element | null, node: T): T {
    if (parent && !this.dead) {
      parent.appendChild(node);
      this.fns.push(() => node.remove());
    }
    return node;
  }

  onDispose(fn: () => void): void {
    if (this.dead) fn();
    else this.fns.push(fn);
  }

  /** Run a WAAPI animation; resolves on finish or cancel (never rejects). */
  play(el: Element | null | undefined, keyframes: Keyframe[], options: KeyframeAnimationOptions): Promise<void> {
    const a = this.start(el, keyframes, options);
    if (!a) return Promise.resolve();
    if (options.iterations === Infinity) return Promise.resolve();
    const total = (typeof options.duration === 'number' ? options.duration : 0)
      * (typeof options.iterations === 'number' ? options.iterations : 1) + (options.delay ?? 0);
    return waitForAnimation(a, total).then(() => {
      if (options.fill !== 'forwards' && options.fill !== 'both') this.anims.delete(a);
    });
  }

  /** Start an animation and return it (for loops the caller may cancel). */
  start(el: Element | null | undefined, keyframes: Keyframe[], options: KeyframeAnimationOptions): Animation | null {
    if (this.dead || !el || !canAnimate(el)) return null;
    try {
      const a = el.animate(keyframes, options);
      this.anims.add(a);
      return a;
    } catch {
      return null;
    }
  }

  /** Cancel a set of animations started by this bag. */
  cancel(list: Array<Animation | null | undefined>): void {
    for (const a of list) {
      if (!a) continue;
      try { a.cancel(); } catch { /* ignore */ }
      this.anims.delete(a);
    }
  }

  /** setTimeout that dies with the bag. */
  later(fn: () => void, ms: number): void {
    if (this.dead) return;
    const t = setTimeout(() => {
      this.timers.delete(t);
      if (!this.dead) fn();
    }, Math.max(0, ms));
    this.timers.add(t);
  }

  /** Delay that resolves early when the bag dies. */
  wait(ms: number): Promise<void> {
    if (this.dead || ms <= 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const wake = () => {
        clearTimeout(t);
        this.timers.delete(t);
        this.wakers.delete(wake);
        resolve();
      };
      const t = setTimeout(wake, ms);
      this.timers.add(t);
      this.wakers.add(wake);
    });
  }

  dispose(): void {
    if (this.dead) return;
    this.dead = true;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    for (const w of Array.from(this.wakers)) w();
    for (const a of this.anims) {
      try { a.cancel(); } catch { /* ignore */ }
    }
    this.anims.clear();
    for (const fn of this.fns.splice(0).reverse()) {
      try { fn(); } catch { /* ignore */ }
    }
    this.unregister();
  }
}

// ── DOM / SVG ────────────────────────────────────────────────────────

export function svg<K extends keyof SVGElementTagNameMap>(
  f: Frame,
  tag: K,
  attrs: Record<string, string | number> = {},
  parent?: Element,
): SVGElementTagNameMap[K] {
  const el = f.doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (parent) parent.appendChild(el);
  return el;
}

export function div(f: Frame, style: Partial<CSSStyleDeclaration> = {}, parent?: Element): HTMLDivElement {
  const el = f.doc.createElement('div');
  Object.assign(el.style, style);
  if (parent) parent.appendChild(el);
  return el;
}

/** A full-board SVG plane (board units) mounted on the overlay host or the underlay. */
export function plane(f: Frame, where: 'host' | 'under', z = 0): { root: SVGSVGElement; defs: SVGDefsElement } {
  const root = svg(f, 'svg', {
    viewBox: `0 0 ${BOARD_UNITS} ${BOARD_UNITS}`,
    preserveAspectRatio: 'none',
    width: '100%',
    height: '100%',
  });
  Object.assign(root.style, {
    position: 'absolute', inset: '0', overflow: 'visible', pointerEvents: 'none', zIndex: String(z),
  });
  root.setAttribute('data-cc-tactic', '');
  const defs = svg(f, 'defs', {}, root);
  f.bag.mount(where === 'host' ? f.host : f.under, root);
  return { root, defs };
}

/** Radial gradient def; stops are [offset, color, opacity]. */
export function radial(f: Frame, defs: SVGDefsElement, stops: Array<[number, string, number]>, attrs: Record<string, string | number> = {}): string {
  const id = uniqueId('tac-rg');
  const g = svg(f, 'radialGradient', { id, cx: '50%', cy: '50%', r: '50%', ...attrs }, defs);
  for (const [o, c, a] of stops) svg(f, 'stop', { offset: o, 'stop-color': c, 'stop-opacity': a }, g);
  return `url(#${id})`;
}

/** Linear gradient def; stops are [offset, color, opacity]. */
export function linear(f: Frame, defs: SVGDefsElement, stops: Array<[number, string, number]>, attrs: Record<string, string | number> = {}): string {
  const id = uniqueId('tac-lg');
  const g = svg(f, 'linearGradient', { id, x1: 0, y1: 0, x2: 1, y2: 0, ...attrs }, defs);
  for (const [o, c, a] of stops) svg(f, 'stop', { offset: o, 'stop-color': c, 'stop-opacity': a }, g);
  return `url(#${id})`;
}

/** Make CSS transforms on an SVG element pivot around its own box centre. */
export function selfPivot(el: SVGElement | HTMLElement, origin = 'center'): void {
  (el.style as CSSStyleDeclaration & { transformBox?: string }).transformBox = 'fill-box';
  el.style.transformOrigin = origin;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

// ── Light: heat / light pools on the wood ────────────────────────────

export type PoolTone = 'gold' | 'ember' | 'crimson' | 'umber' | 'ivory' | 'sage';

const POOL_STOPS: Record<PoolTone, Array<[number, string, number]>> = {
  gold: [[0, GOLD_SPEC, 0.62], [0.4, GOLD_HI, 0.46], [0.72, GOLD, 0.2], [1, GOLD, 0]],
  ivory: [[0, '#ffffff', 0.45], [0.45, IVORY, 0.3], [1, IVORY, 0]],
  ember: [[0, '#ffd08a', 0.6], [0.38, EMBER, 0.52], [0.7, '#c2401f', 0.26], [1, CRIMSON, 0]],
  crimson: [[0, '#ff8a5c', 0.55], [0.38, '#d0402a', 0.52], [0.7, CRIMSON, 0.3], [1, CRIMSON, 0]],
  umber: [[0, '#1c1208', 0.62], [0.55, '#1c1208', 0.36], [1, '#1c1208', 0]],
  sage: [[0, '#e9f0cf', 0.45], [0.45, SAGE, 0.34], [1, SAGE, 0]],
};

/**
 * A soft elliptical pool of light (or shade) centred on a square, on a
 * plane. Returns the element (pivoting on its own centre) — fade it in.
 */
export function pool(f: Frame, p: { root: SVGSVGElement; defs: SVGDefsElement }, sq: Square, tone: PoolTone, r = 72, squashY = 0.8): SVGEllipseElement {
  const { x, y } = at(f, sq);
  const fill = radial(f, p.defs, POOL_STOPS[tone]);
  const el = svg(f, 'ellipse', { cx: x, cy: y + 10, rx: r, ry: r * squashY, fill }, p.root);
  selfPivot(el);
  el.style.opacity = '0';
  if (tone === 'gold' || tone === 'ember' || tone === 'ivory') el.style.mixBlendMode = 'screen';
  return el;
}

/** Fade a pool up with a small bloom, then (optionally) keep it breathing. */
export function bloom(f: Frame, el: Element, delay: number, opts: { to?: number; breathe?: boolean; ms?: number } = {}): Promise<void> {
  const to = opts.to ?? 1;
  const ms = f.reduced ? 160 : opts.ms ?? 520;
  const p = f.bag.play(el, [
    { opacity: 0, transform: 'scale(0.55)' },
    { opacity: to, transform: 'scale(1.08)', offset: 0.55 },
    { opacity: to, transform: 'scale(1)' },
  ], { duration: ms, delay: f.reduced ? 0 : delay, easing: EASE_OUT, fill: 'both' });
  if (opts.breathe && !f.reduced) {
    p.then(() => {
      f.bag.start(el, [
        { opacity: to, transform: 'scale(1)' },
        { opacity: to * 0.78, transform: 'scale(0.96)' },
      ], { duration: 2400, easing: EASE_SWAY, direction: 'alternate', iterations: Infinity });
    });
  }
  return p;
}

// ── Matter: gold wire ────────────────────────────────────────────────

export type WireTone = 'gold' | 'ember' | 'crimson';

export interface WireSpec {
  /** Thickness in board units. Default 3.2. */
  width?: number;
  tone?: WireTone;
  /** Sag at the middle when slack, board units (scaled by the sag group). Default 22. */
  sag?: number;
  /** Sag profile: 'mid' peaks mid-span; 'end' peaks at the free end with zero slope (for half-cords). */
  profile?: 'mid' | 'end';
  /** Draw the cast shadow. Default true. */
  shadow?: boolean;
}

export interface Wire {
  /** Outer group: positioned at the anchor and rotated along the span. */
  g: SVGGElement;
  /** Rotation about the anchor (CSS `rotate`, deg) — for strain deflection. */
  bend: SVGGElement;
  /** Extension (CSS `scale` X 0→1) from the anchor. */
  grow: SVGGElement;
  /** Slack (CSS `scale` Y; 1 = full sag, 0 = taut). */
  sag: SVGGElement;
  /** The coloured strand (stroke animatable for heat). */
  strand: SVGPathElement;
  /** Specular travelling glint (child of grow; translate X 0→length). */
  glint: SVGEllipseElement;
  length: number;
  angle: number;
}

const TONES: Record<WireTone, { base: string; hi: string; spec: string; under: string }> = {
  gold: { base: GOLD, hi: GOLD_HI, spec: GOLD_SPEC, under: '#3a2610' },
  ember: { base: '#c8642c', hi: '#f0a060', spec: '#ffe2b8', under: '#3a1608' },
  crimson: { base: '#9b2a1e', hi: '#d0583c', spec: '#ffc7a8', under: '#2a0a06' },
};

/**
 * A physical wire from `a` to `b` (board units) on a plane. Strokes are
 * non-scaling (CSS px) so the slack / extension transforms never thin it.
 * Nested groups: g (place) → bend (rotate) → grow (scaleX) → sag (scaleY).
 * `flip` anchors the growth at `b` side instead (wire grows from b to a)
 * while `bend` still pivots at `a`.
 */
export function wire(f: Frame, parent: Element, a: { x: number; y: number }, b: { x: number; y: number }, spec: WireSpec = {}, defs?: SVGDefsElement): Wire {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const w = (spec.width ?? 3.2) * f.unit;
  const tone = TONES[spec.tone ?? 'gold'];
  const s = spec.sag ?? 22;
  const g = svg(f, 'g', { transform: `translate(${r2(a.x)} ${r2(a.y)}) rotate(${r2(angle)})` }, parent);
  const bend = svg(f, 'g', {}, g);
  bend.style.transformOrigin = '0px 0px';
  const grow = svg(f, 'g', {}, bend);
  grow.style.transformOrigin = '0px 0px';
  const sag = svg(f, 'g', {}, grow);
  sag.style.transformOrigin = '0px 0px';
  const L = r2(length);
  // 'mid': quadratic through (L/2, s). 'end': y = s·t(2 − t), zero slope at the free end.
  const d = spec.profile === 'end'
    ? `M0 0 Q ${r2(L / 2)} ${r2(s)} ${L} ${r2(s)}`
    : `M0 0 Q ${r2(L / 2)} ${r2(s * 2)} ${L} 0`;
  const stroke = (color: string, width: number, opacity: number, extra: Record<string, string | number> = {}) => {
    const el = svg(f, 'path', {
      d, fill: 'none', stroke: color, 'stroke-width': r2(width), 'stroke-opacity': opacity,
      'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke', ...extra,
    }, sag);
    return el;
  };
  if (spec.shadow !== false) {
    // Cast shadow: the light is top-left, so it falls down-right in SCREEN
    // space; rotate that offset into the wire's frame.
    const rad = (-angle * Math.PI) / 180;
    const ox = 3.5 * Math.cos(rad) - 6 * Math.sin(rad);
    const oy = 3.5 * Math.sin(rad) + 6 * Math.cos(rad);
    const sh = svg(f, 'g', { transform: `translate(${r2(ox)} ${r2(oy)})` }, sag);
    for (const [wd, op] of [[w * 3.2, 0.12], [w * 1.8, 0.2], [w * 1.1, 0.26]] as const) {
      svg(f, 'path', {
        d, fill: 'none', stroke: `rgb(${UMBER_RGB})`, 'stroke-width': r2(wd), 'stroke-opacity': op,
        'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke',
      }, sh);
    }
  }
  stroke(tone.under, w * 1.55, 0.85); // umber lacquer edge: reads on cream
  const strand = stroke(tone.base, w, 1);
  stroke(tone.hi, w * 0.5, 0.95);
  stroke(tone.spec, Math.max(0.6, w * 0.2), 0.9);
  // Glint: a soft specular bead that runs the wire.
  const gl = svg(f, 'ellipse', { cx: 0, cy: 0, rx: 15, ry: Math.max(2.2, (spec.width ?? 3.2) * 0.9), opacity: 0 }, grow);
  if (defs) gl.setAttribute('fill', radial(f, defs, [[0, '#ffffff', 1], [0.4, GOLD_SPEC, 0.8], [1, GOLD_HI, 0]]));
  else gl.setAttribute('fill', GOLD_SPEC);
  return { g, bend, grow, sag, strand, glint: gl, length, angle };
}

/** Extend a wire from its anchor (with slack that is pulled out as it flies). */
export function extend(f: Frame, w: Wire, delay: number, ms: number, sign = 1): Promise<void> {
  if (f.reduced) {
    void f.bag.play(w.grow, [{ scale: '1 1' }, { scale: '1 1' }], { duration: 1, fill: 'both' });
    void f.bag.play(w.sag, [{ scale: '1 0.002' }, { scale: '1 0.002' }], { duration: 1, fill: 'both' });
    return Promise.resolve();
  }
  void f.bag.play(w.sag, [{ scale: `1 ${sign}` }, { scale: `1 ${0.55 * sign}` }], { duration: ms, delay, easing: 'linear', fill: 'both' });
  return f.bag.play(w.grow, [{ scale: '0 1' }, { scale: '1 1' }], { duration: ms, delay, easing: EASE_THROW, fill: 'both' });
}

/** Pull a wire taut with a decaying twang (from `from` sag, default 0.55). */
export function twang(f: Frame, w: Wire, delay: number, amp = 0.55, ms = 620): Promise<void> {
  if (f.reduced) return Promise.resolve();
  return f.bag.play(w.sag, [
    { scale: `1 ${amp}`, easing: 'cubic-bezier(0.5, 0, 0.75, 0.4)' },
    { scale: `1 ${-amp * 0.62}`, offset: 0.2, easing: EASE_SWAY },
    { scale: `1 ${amp * 0.3}`, offset: 0.42, easing: EASE_SWAY },
    { scale: `1 ${-amp * 0.12}`, offset: 0.66, easing: EASE_SWAY },
    { scale: '1 0.002' },
  ], { duration: ms, delay, fill: 'both' });
}

/** One specular glint travelling the wire. */
export function glint(f: Frame, w: Wire, delay: number, ms = 900): Promise<void> {
  if (f.reduced) return Promise.resolve();
  return f.bag.play(w.glint, [
    { transform: 'translate(0px, 0px)', opacity: 0 },
    { opacity: 1, offset: 0.15 },
    { opacity: 1, offset: 0.8 },
    { transform: `translate(${r2(w.length)}px, 0px)`, opacity: 0 },
  ], { duration: ms, delay, easing: 'cubic-bezier(0.4, 0, 0.3, 1)' });
}

// ── Matter: sparks, dust, glints ─────────────────────────────────────

/** Ballistic sparks from a point (board units): streaks that fly, fall and cool. */
export function sparks(f: Frame, parent: Element, p: { x: number; y: number }, opts: { n?: number; delay?: number; dir?: number; spread?: number; speed?: number; hot?: boolean } = {}): Promise<void> {
  if (f.reduced) return Promise.resolve();
  const n = opts.n ?? 7;
  const dir = opts.dir ?? -90;
  const spread = opts.spread ?? 160;
  const speed = opts.speed ?? 70;
  const jobs: Promise<void>[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const ang = ((dir - spread / 2 + spread * t + (pseudo(i * 7.13) - 0.5) * 14) * Math.PI) / 180;
    const v = speed * (0.6 + pseudo(i * 3.7) * 0.6);
    const len = 8 + pseudo(i * 1.9) * 7;
    const el = svg(f, 'line', {
      x1: -len / 2, y1: 0, x2: len / 2, y2: 0,
      stroke: i % 3 === 0 ? GOLD_SPEC : i % 3 === 1 ? GOLD_HI : EMBER,
      'stroke-width': 2.3, 'stroke-linecap': 'round',
    }, parent);
    el.style.opacity = '0';
    const frames: Keyframe[] = [];
    const steps = 6;
    for (let k = 0; k <= steps; k++) {
      const u = k / steps;
      const x = p.x + Math.cos(ang) * v * u;
      const y = p.y + Math.sin(ang) * v * u + 70 * u * u; // gravity
      const vx = Math.cos(ang) * v;
      const vy = Math.sin(ang) * v + 140 * u;
      const rot = (Math.atan2(vy, vx) * 180) / Math.PI;
      frames.push({
        transform: `translate(${r2(x)}px, ${r2(y)}px) rotate(${r2(rot)}deg) scale(${r2(1 - u * 0.6)}, 1)`,
        opacity: k === 0 ? 1 : r2(1 - u * u),
        offset: u,
      });
    }
    jobs.push(f.bag.play(el, frames, { duration: 460 + pseudo(i * 5.1) * 260, delay: opts.delay ?? 0, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' }).then(() => el.remove()));
  }
  return Promise.all(jobs).then(() => undefined);
}

/** A low ring of dust puffing out along the board from a piece's foot. */
export function dust(f: Frame, parent: Element, defs: SVGDefsElement, p: { x: number; y: number }, opts: { n?: number; delay?: number; radius?: number } = {}): Promise<void> {
  if (f.reduced) return Promise.resolve();
  const n = opts.n ?? 8;
  const R = opts.radius ?? 46;
  const fill = radial(f, defs, [[0, '#e8d8b8', 0.55], [0.6, '#b89a6a', 0.22], [1, '#8a6a3a', 0]]);
  const jobs: Promise<void>[] = [];
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + pseudo(i * 2.3) * 0.5;
    const r0 = 14;
    const r1 = R * (0.8 + pseudo(i * 4.1) * 0.4);
    const size = 9 + pseudo(i * 8.7) * 7;
    const el = svg(f, 'circle', { cx: 0, cy: 0, r: size, fill }, parent);
    el.style.opacity = '0';
    const cx = p.x;
    const cy = p.y + 30; // the foot of the piece
    jobs.push(f.bag.play(el, [
      { transform: `translate(${r2(cx + Math.cos(ang) * r0)}px, ${r2(cy + Math.sin(ang) * r0 * 0.45)}px) scale(0.4)`, opacity: 0.9 },
      { transform: `translate(${r2(cx + Math.cos(ang) * r1)}px, ${r2(cy + Math.sin(ang) * r1 * 0.45 - 6)}px) scale(1.5)`, opacity: 0 },
    ], { duration: 640 + pseudo(i) * 200, delay: opts.delay ?? 0, easing: EASE_OUT }).then(() => el.remove()));
  }
  return Promise.all(jobs).then(() => undefined);
}

/** Four-point specular star: the "click" of brass catching light. */
export function star(f: Frame, parent: Element, p: { x: number; y: number }, delay: number, size = 16): Promise<void> {
  if (f.reduced) return Promise.resolve();
  const g = svg(f, 'g', {}, parent);
  const s = size;
  const w = s * 0.16;
  svg(f, 'path', {
    d: `M0 ${-s} Q ${w} ${-w} ${s} 0 Q ${w} ${w} 0 ${s} Q ${-w} ${w} ${-s} 0 Q ${-w} ${-w} 0 ${-s} Z`,
    fill: '#ffffff',
  }, g);
  svg(f, 'circle', { cx: 0, cy: 0, r: s * 0.32, fill: GOLD_SPEC, opacity: 0.9 }, g);
  g.style.opacity = '0';
  return f.bag.play(g, [
    { transform: `translate(${r2(p.x)}px, ${r2(p.y)}px) scale(0.1) rotate(0deg)`, opacity: 0 },
    { transform: `translate(${r2(p.x)}px, ${r2(p.y)}px) scale(1) rotate(30deg)`, opacity: 1, offset: 0.35 },
    { transform: `translate(${r2(p.x)}px, ${r2(p.y)}px) scale(0.2) rotate(70deg)`, opacity: 0 },
  ], { duration: 520, delay, easing: EASE_OUT }).then(() => g.remove());
}

/** Deterministic 0..1 noise (stable frames for tests and screenshots). */
export function pseudo(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// ── Real pieces ──────────────────────────────────────────────────────

export interface Rig {
  el: HTMLDivElement | null;
  glyph: HTMLElement | null;
}

/**
 * The real piece on `sq`, prepared for physical motion: its glyph wrapper
 * pivots at the piece's foot (restored on dispose). Translate the piece
 * node (`translate`, px), rotate / squash the glyph (`rotate`, `scale`).
 */
export function rig(f: Frame, sq: Square): Rig {
  const el = f.ctx.pieceEl(sq);
  const glyph = el?.querySelector<HTMLElement>('[data-cc-glyph]') ?? null;
  if (glyph) {
    const prev = glyph.style.transformOrigin;
    glyph.style.transformOrigin = '50% 88%';
    f.bag.onDispose(() => { glyph.style.transformOrigin = prev; });
  }
  return { el, glyph };
}

/** Board units → CSS px translate value. */
export function tr(f: Frame, x: number, y: number): string {
  return `${r2(x * f.unit)}px ${r2(y * f.unit)}px`;
}

/** Damped shudder along (dx, dy) — a piece taking a hit. */
export function shudder(f: Frame, r: Rig, dx: number, dy: number, delay = 0, ms = 380): Promise<void> {
  if (f.reduced || !r.el) return Promise.resolve();
  const k = [1, -0.62, 0.36, -0.16, 0];
  return f.bag.play(r.el, k.map((m, i) => ({ translate: tr(f, dx * m, dy * m), offset: i / (k.length - 1) })), {
    duration: ms, delay, easing: 'cubic-bezier(0.2, 0.5, 0.4, 1)', composite: 'add',
  });
}

/** Flinch: tilt away from (dx, dy) and recover — rim of fear. */
export function flinch(f: Frame, r: Rig, dx: number, delay = 0): Promise<void> {
  if (f.reduced || !r.glyph) return Promise.resolve();
  const s = dx >= 0 ? 1 : -1;
  return f.bag.play(r.glyph, [
    { rotate: '0deg', scale: '1 1', easing: EASE_COMPRESS },
    { rotate: `${6 * s}deg`, scale: '1.03 0.95', offset: 0.18, easing: EASE_RECOVER },
    { rotate: `${-2.4 * s}deg`, scale: '0.99 1.02', offset: 0.5, easing: EASE_SWAY },
    { rotate: `${0.8 * s}deg`, scale: '1 1', offset: 0.75, easing: EASE_SWAY },
    { rotate: '0deg', scale: '1 1' },
  ], { duration: 640, delay });
}

/** Micro camera shake on a real impact (translate on the board stage). */
export function shake(f: Frame, intensity: number, delay = 0, ms = 300): void {
  if (f.reduced) return;
  const stage = f.ctx.stage();
  if (!stage) return;
  const a = intensity * Math.max(0.5, f.unit);
  const k = [[0, 0], [1, -0.6], [-0.8, 0.7], [0.55, -0.35], [-0.3, 0.25], [0, 0]];
  void f.bag.play(stage, k.map(([x, y], i) => ({ translate: `${r2(x * a)}px ${r2(y * a)}px`, offset: i / (k.length - 1) })), {
    duration: ms, delay, easing: 'cubic-bezier(0.25, 0.5, 0.4, 1)', composite: 'add',
  });
}

/** Warm rim light on a piece (light from the top-left, so the rim is offset up-left). */
export function rimLight(f: Frame, r: Rig, color: string, delay = 0, strength = 1): Animation | null {
  if (!r.glyph) return null;
  const inner = r.glyph.firstElementChild as HTMLElement | null;
  const target = inner ?? r.glyph;
  const o = Math.max(0.6, 1.4 * f.unit);
  const on = `drop-shadow(${r2(-o)}px ${r2(-o)}px ${r2(o * 0.5)}px ${withAlpha(color, 0.95)}) drop-shadow(0px ${r2(o)}px ${r2(3.5 * f.unit)}px ${withAlpha(color, 0.3 * strength)})`;
  const off = `drop-shadow(0px 0px 0px ${withAlpha(color, 0)}) drop-shadow(0px 0px 0px ${withAlpha(color, 0)})`;
  return f.bag.start(target, [{ filter: off }, { filter: on }], { duration: f.reduced ? 1 : 420, delay: f.reduced ? 0 : delay, easing: EASE_OUT, fill: 'both' });
}

export function withAlpha(hex: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const h = m[1];
  return `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${a})`;
}

// ── Plaque (the only label primitive) ────────────────────────────────

/**
 * A small serif plaque near a square: gold-foil small caps on a dark
 * translucent pill with a hairline gold edge. Placed above the square, or
 * below when the square is on the top row.
 */
export function plaque(f: Frame, sq: Square, text: string, delay = 0, prefer?: 'above' | 'below'): HTMLDivElement {
  const { x, y } = at(f, sq);
  const col = Math.floor(x / SQ);
  const row = Math.floor(y / SQ);
  const occupied = (r: number) => r < 0 || r > 7 || f.ctx.pieces().has(colRowSquare(col, r, f.asWhite));
  // Prefer the gap above the piece; drop below when that hides a piece and below is clear.
  let above = row > 0 && !(occupied(row - 1) && !occupied(row + 1));
  if (prefer === 'below' && row < 7 && !occupied(row + 1)) above = false;
  if (prefer === 'above' && row > 0 && !occupied(row - 1)) above = true;
  const fs = Math.max(9, Math.min(15, f.px * 0.0205));
  const el = div(f, {
    position: 'absolute',
    left: `${(x / BOARD_UNITS) * 100}%`,
    top: `${((y + (above ? -SQ * 0.56 : SQ * 0.56)) / BOARD_UNITS) * 100}%`,
    transform: `translate(-50%, ${above ? '-100%' : '0%'})`,
    pointerEvents: 'none',
    zIndex: '4',
  });
  const pill = div(f, {
    padding: `${r2(fs * 0.34)}px ${r2(fs * 0.95)}px ${r2(fs * 0.4)}px`,
    borderRadius: '999px',
    background: 'linear-gradient(180deg, rgba(38, 26, 12, 0.86), rgba(18, 12, 6, 0.9))',
    border: '1px solid rgba(201, 151, 63, 0.7)',
    boxShadow: '0 0 0 1px rgba(255, 243, 196, 0.06) inset, 0 6px 16px rgba(10, 6, 2, 0.45), 0 1px 2px rgba(10, 6, 2, 0.5)',
    whiteSpace: 'nowrap',
  }, el);
  const t = div(f, {
    fontFamily: SERIF,
    fontSize: `${r2(fs)}px`,
    lineHeight: '1',
    letterSpacing: '0.16em',
    textTransform: 'uppercase',
    fontWeight: '600',
    color: GOLD_HI,
    backgroundImage: `linear-gradient(100deg, ${GOLD} 0%, ${GOLD_HI} 38%, ${GOLD_SPEC} 50%, ${GOLD_HI} 62%, ${GOLD} 100%)`,
    backgroundSize: '260% 100%',
    backgroundPosition: '100% 0',
    backgroundClip: 'text',
    paddingLeft: '0.16em',
  }, pill);
  (t.style as CSSStyleDeclaration & { webkitBackgroundClip?: string }).webkitBackgroundClip = 'text';
  t.style.webkitTextFillColor = 'transparent';
  t.textContent = text;
  f.bag.mount(f.host, el);
  void f.bag.play(el, [
    { opacity: 0, translate: `0px ${above ? 6 : -6}px` },
    { opacity: 1, translate: '0px 0px' },
  ], { duration: f.reduced ? 160 : 460, delay: f.reduced ? 0 : delay, easing: EASE_OUT, fill: 'both' });
  if (!f.reduced) {
    void f.bag.play(t, [{ backgroundPosition: '100% 0' }, { backgroundPosition: '0% 0' }], {
      duration: 1100, delay: delay + 260, easing: 'cubic-bezier(0.4, 0, 0.3, 1)', fill: 'both',
    });
  }
  return el;
}

// ── Handle helper ────────────────────────────────────────────────────

/**
 * Standard persistent clear: fade every plane/plaque this bag mounted, then
 * dispose (which also cancels the motion on the real pieces).
 */
export function fadeOut(f: Frame, nodes: Element[], ms: number, before?: () => Promise<void> | void): Promise<void> {
  if (f.bag.dead) return Promise.resolve();
  const d = f.reduced ? Math.min(ms, 160) : ms;
  const extra = before ? before() : undefined;
  const jobs = nodes.map((n) => f.bag.play(n, [{ opacity: 1 }, { opacity: 0 }], { duration: Math.max(1, d), easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }));
  return Promise.all([...jobs, extra ?? Promise.resolve()]).then(() => f.bag.dispose());
}

/** Unit vector and perpendicular from a to b (board units). */
export function axis(a: { x: number; y: number }, b: { x: number; y: number }): { ux: number; uy: number; nx: number; ny: number; len: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { ux: dx / len, uy: dy / len, nx: -dy / len, ny: dx / len, len };
}

// ── Light: shafts ────────────────────────────────────────────────────

export interface Beam {
  g: SVGGElement;
  /** Growth group (CSS `transform`, origin at the source). */
  grow: SVGGElement;
  body: SVGPolygonElement;
  length: number;
}

/**
 * A shaft of warm light from `a` to `b`: a soft wedge (narrow at the
 * source, wider where it lands) with a bright core, like a god-ray through
 * a gallery window. Grow it with `transform: scale(x, y)` on `grow`.
 */
export function beam(
  f: Frame,
  parent: Element,
  defs: SVGDefsElement,
  a: { x: number; y: number },
  b: { x: number; y: number },
  opts: { w0?: number; w1?: number; tone?: 'gold' | 'crimson' | 'ember'; strength?: number } = {},
): Beam {
  const { len } = axis(a, b);
  const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  const w0 = opts.w0 ?? 16;
  const w1 = opts.w1 ?? 48;
  const k = opts.strength ?? 1;
  const [base, mid] = opts.tone === 'crimson' ? ['#c0442a', '#ffb489'] : opts.tone === 'ember' ? [EMBER, '#ffd08a'] : [GOLD, GOLD_SPEC];
  const g = svg(f, 'g', { transform: `translate(${r2(a.x)} ${r2(a.y)}) rotate(${r2(angle)})` }, parent);
  const grow = svg(f, 'g', {}, g);
  grow.style.transformOrigin = '0px 0px';
  const across = linear(f, defs, [
    [0, base, 0], [0.22, base, 0.16 * k], [0.42, mid, 0.42 * k], [0.5, '#ffffff', 0.55 * k],
    [0.58, mid, 0.42 * k], [0.78, base, 0.16 * k], [1, base, 0],
  ], { x1: 0, y1: 0, x2: 0, y2: 1 });
  const L = r2(len);
  const body = svg(f, 'polygon', {
    points: `0,${-w0 / 2} ${L},${-w1 / 2} ${L},${w1 / 2} 0,${w0 / 2}`,
    fill: across,
  }, grow);
  // Fade the shaft in from its source so it reads as light, not a bar.
  const along = linear(f, defs, [[0, '#000', 0], [0.12, '#fff', 1], [0.88, '#fff', 1], [1, '#fff', 0.35]]);
  const maskId = uniqueId('tac-beam-mask');
  const mask = svg(f, 'mask', { id: maskId, maskUnits: 'userSpaceOnUse', x: -20, y: -w1, width: L + 40, height: w1 * 2 }, defs);
  svg(f, 'rect', { x: 0, y: -w1, width: L, height: w1 * 2, fill: along }, mask);
  // The mask is in the beam's local frame only if applied inside it.
  grow.setAttribute('mask', `url(#${maskId})`);
  svg(f, 'line', { x1: 8, y1: 0, x2: L, y2: 0, stroke: mid, 'stroke-width': 1.3, 'stroke-opacity': 0.75 * k, 'stroke-linecap': 'round' }, grow);
  return { g, grow, body, length: len };
}

/** Dust motes drifting down a beam's frame (children of `beam.grow`). Loops until disposed. */
export function motes(f: Frame, b: Beam, n = 10, spread = 16): void {
  if (f.reduced) return;
  for (let i = 0; i < n; i++) {
    const r = 1.1 + pseudo(i * 9.3) * 1.5;
    const el = svg(f, 'circle', { cx: 0, cy: 0, r, fill: GOLD_SPEC }, b.grow);
    el.style.opacity = '0';
    const y0 = (pseudo(i * 4.4) - 0.5) * spread * 2;
    const y1 = y0 + (pseudo(i * 6.6) - 0.5) * spread;
    const dur = 2600 + pseudo(i * 2.2) * 2400;
    f.bag.start(el, [
      { transform: `translate(${r2(b.length * 0.06)}px, ${r2(y0)}px)`, opacity: 0 },
      { opacity: 0.9, offset: 0.2 },
      { opacity: 0.7, offset: 0.75 },
      { transform: `translate(${r2(b.length * 0.96)}px, ${r2(y1)}px)`, opacity: 0 },
    ], { duration: dur, delay: -pseudo(i * 1.7) * dur, iterations: Infinity, easing: 'linear' });
  }
}

/** Fade rim-light filters back to nothing (plays them in reverse). */
export function rimsOff(list: Array<Animation | null>): void {
  for (const a of list) {
    if (!a) continue;
    try { a.reverse(); } catch { /* ignore */ }
  }
}
