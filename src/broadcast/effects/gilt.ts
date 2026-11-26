// Physical materials for the zone family: gold leaf, engraved plaques, warm
// light, sparks and dust. Everything here is plain DOM/SVG + WAAPI and draws
// from one warm palette — burnished gold, ivory, umber shadow, ember, crimson
// and sage. No cyan, no glow strokes, no monospace readouts.
//
// Legibility on every board theme comes from pairing each metal edge with a
// thin umber under-stroke (dark enough for cream boards) and an ivory
// specular edge (bright enough for slate and walnut boards), the way brass is
// set into routed wood.

import type { ZoneTone } from '../../types';
import { EffectScope, divEl, svgEl, uniqueId } from '../context';
import { EASE_OUT_EXPO, EASE_IN, alpha, hot, parseColor, round, unitBox, type Pt } from './zones-kit';

// ── Palette ──────────────────────────────────────────────────────────

export const UMBER = 'rgba(28, 18, 8, 0.55)';
export const UMBER_DEEP = 'rgba(20, 12, 5, 0.78)';
/** Refined serif for every plaque and tag. */
export const SERIF = 'ui-serif, "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';

/** One metal: base colour, highlight, specular, shadow side, and the colour of the light it throws. */
export interface Metal {
  base: string;
  hi: string;
  spec: string;
  deep: string;
  /** "r, g, b" of the warm light this tone casts on the board. */
  light: string;
}

const METALS: Record<ZoneTone, Metal> = {
  gold: { base: '#c9973f', hi: '#f3d27a', spec: '#fff3c4', deep: '#7a5520', light: '255, 214, 138' },
  ivory: { base: '#ddd0b4', hi: '#f5efe2', spec: '#ffffff', deep: '#8f8166', light: '255, 242, 220' },
  ember: { base: '#e0662f', hi: '#f6a05e', spec: '#ffe2bd', deep: '#86300f', light: '255, 160, 92' },
  crimson: { base: '#a8261c', hi: '#d0533c', spec: '#f6b49a', deep: '#561009', light: '236, 104, 80' },
  sage: { base: '#7d9a5a', hi: '#b2c88a', spec: '#eef5d8', deep: '#43562c', light: '214, 232, 170' },
};

/** Darken a parsable colour toward umber. */
function shade(color: string, t: number): string {
  const rgb = parseColor(color);
  if (!rgb) return `color-mix(in srgb, ${color}, #1c1208 ${Math.round(t * 100)}%)`;
  const [r, g, b] = rgb.map((v, i) => Math.round(v + ([28, 18, 8][i] - v) * t));
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * The metal for a tone, or for a free CSS colour (`color` wins when both are
 * given). Unknown tones fall back to gold.
 */
export function metalFor(tone?: ZoneTone, color?: string): Metal {
  if (color) {
    const rgb = parseColor(color);
    const light = rgb ? hot(color, 0.45).replace(/^rgb\(|\)$/g, '') : METALS.gold.light;
    return { base: color, hi: hot(color, 0.38), spec: hot(color, 0.82), deep: shade(color, 0.5), light };
  }
  return METALS[tone ?? 'gold'] ?? METALS.gold;
}

/** `rgba()` of a metal's light at opacity `a`. */
export function lightOf(m: Metal, a: number): string {
  return `rgba(${m.light}, ${round(Math.max(0, Math.min(1, a)))})`;
}

// ── Easing maths ─────────────────────────────────────────────────────

/** A CSS cubic-bezier as a JS function of time → progress. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const bez = (a: number, b: number, t: number) => 3 * a * (1 - t) * (1 - t) * t + 3 * b * (1 - t) * t * t + t * t * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (bez(x1, x2, mid) < x) lo = mid;
      else hi = mid;
    }
    return bez(y1, y2, (lo + hi) / 2);
  };
}

/** Inverse of an easing: the time fraction at which progress reaches `p`. */
export function timeAt(ease: (t: number) => number, p: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (ease(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The burnisher's pace: eases in, glides, eases out onto the last corner. */
export const TRACE_EASE_CSS = 'cubic-bezier(0.42, 0.04, 0.3, 1)';
export const TRACE_EASE = cubicBezier(0.42, 0.04, 0.3, 1);

/** Deterministic pseudo-random in [0, 1) so frames are reproducible. */
export function seeded(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

// ── Geometry along a polyline ────────────────────────────────────────

/** Vertices of a loop pulled `inset` units toward the region (matches loopPath). */
export function insetLoop(loop: Pt[], inset: number): Pt[] {
  const n = loop.length;
  const dir = (a: Pt, b: Pt) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  };
  return loop.map((v, i) => {
    const din = dir(loop[(i - 1 + n) % n], v);
    const dout = dir(v, loop[(i + 1) % n]);
    return { x: v.x + inset * (-din.y - dout.y), y: v.y + inset * (din.x + dout.x) };
  });
}

/** Point at distance `d` along a closed polyline. */
export function pointAlong(poly: Pt[], d: number): Pt {
  const n = poly.length;
  let left = d;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= seg) {
      const t = seg ? left / seg : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= seg;
  }
  return poly[0];
}

export function polyLength(poly: Pt[]): number {
  let len = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    len += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return len;
}

// ── Gold leaf (SVG) ──────────────────────────────────────────────────

/**
 * Brushed-gold gradient in board space. Several bands of highlight run across
 * the board diagonally, so a long frame catches the light in more than one
 * place, as polished brass does under a key light. Returns the gradient id.
 */
export function giltGradient(doc: Document, svg: SVGSVGElement, m: Metal): string {
  let defs = svg.querySelector('defs');
  if (!defs) {
    defs = svgEl(doc, 'defs');
    svg.insertBefore(defs, svg.firstChild);
  }
  const id = uniqueId('gilt');
  const grad = svgEl(doc, 'linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 800, y2: 520, spreadMethod: 'reflect' });
  const stops: Array<[number, string]> = [
    [0, m.deep], [0.12, m.base], [0.24, m.hi], [0.3, m.spec], [0.38, m.hi], [0.55, m.base], [0.72, m.deep], [0.86, m.base], [1, m.hi],
  ];
  for (const [o, c] of stops) {
    const st = svgEl(doc, 'stop', { offset: o });
    st.style.stopColor = c;
    grad.appendChild(st);
  }
  defs.appendChild(grad);
  return id;
}

export interface GiltLine {
  g: SVGGElement;
  /** Paths revealed by the drawing stroke (shadow, metal, bevel). */
  reveal: SVGPathElement[];
}

/**
 * A gold-leaf inlay line: an umber shadow seated down-right of the line, the
 * brushed metal itself, and a hairline specular bevel on its upper-left edge.
 * All three share `d`, so a stroke-dashoffset draws them together.
 */
export function giltLine(doc: Document, d: string, m: Metal, gradId: string, width: number): GiltLine {
  const g = svgEl(doc, 'g', { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
  const shadow = svgEl(doc, 'path', { d, 'stroke-width': round(width + 2.2), transform: `translate(${round(width * 0.35)} ${round(width * 0.55)})` });
  shadow.style.stroke = UMBER_DEEP;
  const metal = svgEl(doc, 'path', { d, 'stroke-width': round(width) });
  metal.style.stroke = `url(#${gradId})`;
  const bevel = svgEl(doc, 'path', { d, 'stroke-width': round(Math.max(0.6, width * 0.22)), transform: `translate(${round(-width * 0.2)} ${round(-width * 0.26)})` });
  bevel.style.stroke = alpha(m.spec, 0.8);
  g.append(shadow, metal, bevel);
  return { g, reveal: [shadow, metal, bevel] };
}

/**
 * One travelling specular glint along a path of known length: a short bright
 * dash over a softer, wider one. Resolves (and removes itself) when done.
 */
export function glintAlong(
  scope: EffectScope,
  doc: Document,
  parent: Element,
  d: string,
  length: number,
  m: Metal,
  width: number,
  delay: number,
  duration: number,
): Promise<void> {
  const g = svgEl(doc, 'g', { fill: 'none', 'stroke-linecap': 'round' });
  const seg = Math.min(80, Math.max(26, length * 0.08));
  const layers: Array<[number, string]> = [[width * 2.6, alpha(m.spec, 0.22)], [width * 0.8, alpha(m.spec, 0.95)]];
  const paths = layers.map(([w, c]) => {
    const p = svgEl(doc, 'path', { d, 'stroke-width': round(w) });
    p.style.stroke = c;
    p.style.strokeDasharray = `${round(seg)} ${round(length + seg)}`;
    p.style.strokeDashoffset = `${round(seg)}`;
    p.style.opacity = '0';
    g.appendChild(p);
    return p;
  });
  parent.appendChild(g);
  const jobs = paths.map((p) => scope.animate(p, [
    { strokeDashoffset: `${round(seg)}`, opacity: 0 },
    { opacity: 1, offset: 0.12 },
    { opacity: 1, offset: 0.8 },
    { strokeDashoffset: `${round(-length)}`, opacity: 0 },
  ], { duration, delay, easing: 'cubic-bezier(0.45, 0, 0.3, 1)', fill: 'both' }));
  return Promise.all(jobs).then(() => g.remove());
}

// ── Engraved plaque (HTML) ───────────────────────────────────────────

export type PlaqueAnchor = 'above-left' | 'above-right' | 'below-left' | 'below-right' | 'inside-left' | 'inside-right' | 'center' | 'above' | 'below';

export interface Plaque {
  /** Positioned by the caller (a unitBox at a board-unit point). */
  wrap: HTMLDivElement;
  /** The plaque itself; anchored to `wrap` by placePlaque. */
  body: HTMLDivElement;
  /** Gold-foil headline. */
  text: HTMLSpanElement;
  /** Secondary engraved line segment (hidden while empty). */
  sub: HTMLSpanElement;
  set: (text: string, sub?: string) => void;
}

/**
 * An engraved plaque: a dark lacquered pill with a double gilt fillet, the
 * label set in spaced serif capitals filled with gold foil. `sizeCqw` is the
 * cap size as a percentage of the board width.
 */
export function makePlaque(doc: Document, m: Metal, anchor: PlaqueAnchor, sizeCqw = 1.75): Plaque {
  const wrap = unitBox(doc);
  const px = (k: number) => `${round(sizeCqw * k)}cqw`;
  const body = divEl(doc, {
    position: 'absolute',
    display: 'flex',
    alignItems: 'baseline',
    gap: px(0.7),
    width: 'max-content',
    whiteSpace: 'nowrap',
    fontFamily: SERIF,
    fontWeight: '600',
    fontSize: `${sizeCqw}cqw`,
    lineHeight: '1.05',
    letterSpacing: '0.16em',
    textTransform: 'uppercase',
    padding: `${px(0.52)} ${px(0.95)} ${px(0.46)}`,
    borderRadius: px(0.32),
    background: 'linear-gradient(180deg, rgba(46, 31, 16, 0.94) 0%, rgba(22, 14, 7, 0.94) 100%)',
    boxShadow: [
      `inset 0 0 0 ${px(0.06)} ${alpha(m.hi, 0.85)}`,
      `inset 0 0 0 ${px(0.2)} rgba(22, 14, 7, 0.9)`,
      `inset 0 0 0 ${px(0.25)} ${alpha(m.base, 0.45)}`,
      `inset 0 ${px(0.1)} 0 ${px(0.26)} rgba(255, 243, 196, 0.06)`,
      `0 ${px(0.2)} ${px(0.55)} rgba(10, 6, 2, 0.5)`,
      `0 ${px(0.05)} ${px(0.1)} rgba(10, 6, 2, 0.6)`,
    ].join(', '),
    willChange: 'transform, opacity',
  });
  placePlaque(body, anchor, sizeCqw);
  const text = doc.createElement('span');
  Object.assign(text.style, {
    display: 'inline-block',
    marginRight: '-0.16em',
    color: m.hi,
    backgroundImage: `linear-gradient(100deg, ${m.base} 0%, ${m.hi} 30%, ${m.spec} 46%, ${m.hi} 58%, ${m.base} 78%, ${m.hi} 100%)`,
    backgroundSize: '260% 100%',
    backgroundPosition: '100% 0',
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    filter: 'drop-shadow(0 -0.04em 0 rgba(0, 0, 0, 0.7))',
  } as Partial<CSSStyleDeclaration>);
  const sub = doc.createElement('span');
  Object.assign(sub.style, {
    display: 'none',
    paddingLeft: px(0.7),
    borderLeft: `${px(0.06)} solid ${alpha(m.base, 0.6)}`,
    fontStyle: 'italic',
    fontWeight: '500',
    textTransform: 'none',
    letterSpacing: '0.04em',
    fontSize: '0.92em',
    color: alpha('#f5efe2', 0.78),
  });
  body.append(text, sub);
  wrap.appendChild(body);
  const set = (t: string, s?: string) => {
    text.textContent = t;
    sub.textContent = s ?? '';
    sub.style.display = s ? 'inline-block' : 'none';
  };
  return { wrap, body, text, sub, set };
}

export function placePlaque(body: HTMLElement, anchor: PlaqueAnchor, sizeCqw = 1.75): void {
  const gap = `${round(sizeCqw * 0.45)}cqw`;
  Object.assign(body.style, { left: '', right: '', top: '', bottom: '', transform: '' });
  switch (anchor) {
    case 'above-left': Object.assign(body.style, { left: '0', bottom: `calc(100% + ${gap})`, transformOrigin: '0 100%' }); break;
    case 'above-right': Object.assign(body.style, { right: '100%', bottom: `calc(100% + ${gap})`, transformOrigin: '100% 100%' }); break;
    case 'below-left': Object.assign(body.style, { left: '0', top: gap, transformOrigin: '0 0' }); break;
    case 'below-right': Object.assign(body.style, { right: '100%', top: gap, transformOrigin: '100% 0' }); break;
    case 'inside-left': Object.assign(body.style, { left: gap, top: gap, transformOrigin: '0 0' }); break;
    case 'inside-right': Object.assign(body.style, { right: `calc(100% + ${gap})`, top: gap, transformOrigin: '100% 0' }); break;
    case 'above': Object.assign(body.style, { left: '0', bottom: `calc(100% + ${gap})`, transform: 'translateX(-50%)', transformOrigin: '50% 100%' }); break;
    case 'below': Object.assign(body.style, { left: '0', top: gap, transform: 'translateX(-50%)', transformOrigin: '50% 0' }); break;
    case 'center': Object.assign(body.style, { left: '0', top: '0', transform: 'translate(-50%, -50%)', transformOrigin: '50% 50%' }); break;
  }
}

/**
 * Set the plaque down: it eases in from a few units off, as if slid along the
 * board, settles, then one glint crosses the foil. Resolves once settled.
 */
export function plaqueIn(scope: EffectScope, p: Plaque, delay: number, reduced: boolean, rise = 1): Promise<void> {
  if (reduced) return scope.animate(p.body, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay, fill: 'backwards' });
  const base = p.body.style.transform;
  const t = (s: string) => (base ? `${base} ${s}` : s);
  const dy = round(0.45 * rise);
  const done = scope.animate(p.body, [
    { transform: t(`translateY(${dy}cqw) scale(0.97)`), opacity: 0, letterSpacing: '0.3em' },
    { transform: t('translateY(0) scale(1)'), opacity: 1, letterSpacing: '0.16em' },
  ], { duration: 560, delay, easing: EASE_OUT_EXPO, fill: 'backwards' });
  void scope.animate(p.text, [
    { backgroundPosition: '100% 0' },
    { backgroundPosition: '0% 0' },
  ], { duration: 1100, delay: delay + 260, easing: 'cubic-bezier(0.45, 0, 0.3, 1)', fill: 'backwards' });
  return done;
}

/** Lift the plaque away. */
export function plaqueOut(scope: EffectScope, p: Plaque, duration: number): Promise<void> {
  const base = p.body.style.transform;
  const t = (s: string) => (base ? `${base} ${s}` : s);
  return scope.animate(p.body, [
    { transform: t('translateY(0)'), opacity: 1 },
    { transform: t('translateY(-0.3cqw)'), opacity: 0 },
  ], { duration, easing: EASE_IN, fill: 'forwards' });
}

/** One glint across the foil (emphasis). */
export function plaqueGlint(scope: EffectScope, p: Plaque, delay = 0): Promise<void> {
  return scope.animate(p.text, [
    { backgroundPosition: '100% 0' },
    { backgroundPosition: '0% 0' },
  ], { duration: 900, delay, easing: 'cubic-bezier(0.45, 0, 0.3, 1)' });
}

// ── Sparks and dust (HTML) ───────────────────────────────────────────

export interface SparkOptions {
  count?: number;
  /** Travel distance in board units. */
  spread?: number;
  delay?: number;
  /** Dot diameter in cqw. */
  size?: number;
  /** Bias direction in radians (sparks fly mostly this way); undefined = all round. */
  heading?: number;
  /** Cone half-angle around `heading`. */
  cone?: number;
  seed?: number;
  duration?: number;
}

/**
 * A burst of hot flecks from (x, y): each leaves fast and decelerates on the
 * board's friction, cooling from specular white to the metal colour as it
 * shrinks out. Resolves when the last one is gone.
 */
export function sparkBurst(scope: EffectScope, doc: Document, parent: Element, x: number, y: number, m: Metal, o: SparkOptions = {}): Promise<void> {
  const count = o.count ?? 6;
  const rnd = seeded(o.seed ?? Math.round(x * 13 + y * 7));
  const spread = o.spread ?? 34;
  const size = o.size ?? 0.42;
  const dur = o.duration ?? 520;
  const jobs: Promise<void>[] = [];
  for (let i = 0; i < count; i++) {
    const a = o.heading === undefined
      ? rnd() * Math.PI * 2
      : o.heading + (rnd() * 2 - 1) * (o.cone ?? 0.9);
    const dist = spread * (0.45 + rnd() * 0.75);
    const tx = x + Math.cos(a) * dist;
    const ty = y + Math.sin(a) * dist;
    const s = size * (0.6 + rnd() * 0.7);
    const wrap = unitBox(doc, { transform: `translate(${round(x)}%, ${round(y)}%)`, willChange: 'transform' });
    const dot = divEl(doc, {
      position: 'absolute',
      left: `${round(-s / 2)}cqw`,
      top: `${round(-s / 2)}cqw`,
      width: `${round(s)}cqw`,
      height: `${round(s)}cqw`,
      borderRadius: '50%',
      background: `radial-gradient(circle, ${m.spec} 0%, ${m.hi} 45%, ${alpha(m.base, 0)} 100%)`,
    });
    wrap.appendChild(dot);
    parent.appendChild(wrap);
    const d = Math.round(dur * (0.7 + rnd() * 0.5));
    const dl = (o.delay ?? 0) + Math.round(rnd() * 60);
    jobs.push(Promise.all([
      scope.animate(wrap, [
        { transform: `translate(${round(x)}%, ${round(y)}%)` },
        { transform: `translate(${round(tx)}%, ${round(ty)}%)` },
      ], { duration: d, delay: dl, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)', fill: 'both' }),
      scope.animate(dot, [
        { opacity: 0, transform: 'scale(1.3)' },
        { opacity: 1, transform: 'scale(1.1)', offset: 0.08 },
        { opacity: 0.85, transform: 'scale(0.8)', offset: 0.55 },
        { opacity: 0, transform: 'scale(0.2)' },
      ], { duration: d, delay: dl, easing: 'ease-out', fill: 'both' }),
    ]).then(() => wrap.remove()));
  }
  return Promise.all(jobs).then(() => undefined);
}

export interface MoteRegion { x: number; y: number; w: number; h: number }

/**
 * Dust motes hanging in a light: tiny soft specks drifting on slow, uneven
 * paths and catching the light as they turn. Loops until the scope clears.
 * Returns the container so the caller can fade or move it.
 */
export function dustMotes(
  scope: EffectScope,
  doc: Document,
  parent: Element,
  region: MoteRegion,
  m: Metal,
  o: { count?: number; delay?: number; seed?: number; size?: number; drift?: number } = {},
): HTMLDivElement {
  const box = divEl(doc, { position: 'absolute', inset: '0' });
  const rnd = seeded(o.seed ?? 7);
  const count = o.count ?? 12;
  const drift = o.drift ?? 14;
  for (let i = 0; i < count; i++) {
    const x = region.x + rnd() * region.w;
    const y = region.y + rnd() * region.h;
    const s = (o.size ?? 0.32) * (0.55 + rnd() * 0.9);
    const wrap = unitBox(doc, { transform: `translate(${round(x)}%, ${round(y)}%)` });
    const dot = divEl(doc, {
      position: 'absolute',
      left: `${round(-s / 2)}cqw`,
      top: `${round(-s / 2)}cqw`,
      width: `${round(s)}cqw`,
      height: `${round(s)}cqw`,
      borderRadius: '50%',
      background: `radial-gradient(circle, ${alpha(m.spec, 0.95)} 0%, ${alpha(m.hi, 0.5)} 50%, ${alpha(m.hi, 0)} 100%)`,
      opacity: '0',
    });
    wrap.appendChild(dot);
    box.appendChild(wrap);
    const dx = (rnd() * 2 - 1) * drift;
    const dy = (rnd() * 2 - 1) * drift * 0.8 - drift * 0.25;
    const dl = (o.delay ?? 0) + Math.round(rnd() * 900);
    scope.start(wrap, [
      { transform: `translate(${round(x)}%, ${round(y)}%)` },
      { transform: `translate(${round(x + dx * 0.6)}%, ${round(y + dy * 0.3)}%)`, offset: 0.4 },
      { transform: `translate(${round(x + dx)}%, ${round(y + dy)}%)` },
    ], { duration: 5200 + Math.round(rnd() * 4200), delay: dl, iterations: Infinity, direction: 'alternate', easing: 'cubic-bezier(0.37, 0, 0.63, 1)' });
    const peak = round(0.45 + rnd() * 0.55);
    scope.start(dot, [
      { opacity: 0 },
      { opacity: peak, offset: 0.3 },
      { opacity: round(peak * 0.25), offset: 0.6 },
      { opacity: peak, offset: 0.8 },
      { opacity: 0 },
    ], { duration: 3600 + Math.round(rnd() * 3000), delay: dl, iterations: Infinity, easing: 'ease-in-out' });
  }
  parent.appendChild(box);
  return box;
}
