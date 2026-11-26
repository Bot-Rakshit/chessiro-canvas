// broadcast.zone(): a gold-leaf inlay around an arbitrary square set.
//
// Layers (back to front):
//   underlay — warm light pooling inside the exact union (one pool per
//              island), a routed-groove shade along the inside edge, one
//              varnish sheen sweep; the inlaid frame itself (umber seat,
//              brushed gold, specular bevel, an inner fillet) and gilt mounts
//              on every convex corner. Pieces stand on top of all of it.
//   host     — the burnisher's spark that draws the frame, the gold flecks it
//              throws, and the engraved plaque.

import type { Square, ZoneHandle, ZoneOptions, ZoneStyle } from '../../types';
import { boardSvg, divEl, docOf, svgEl, uniqueId, type BroadcastContext } from '../context';
import {
  AnimSlots,
  EASE_GLIDE,
  EASE_IN,
  EASE_OUT_EXPO,
  EASE_SINE,
  alpha,
  at,
  clipPolygon,
  createLife,
  effectRoot,
  loopPath,
  round,
  traceIslands,
  unitBox,
  validSquares,
  type Island,
  type Pt,
} from './zones-kit';
import {
  TRACE_EASE,
  TRACE_EASE_CSS,
  UMBER_DEEP,
  giltGradient,
  giltLine,
  glintAlong,
  insetLoop,
  lightOf,
  makePlaque,
  metalFor,
  placePlaque,
  plaqueGlint,
  plaqueIn,
  plaqueOut,
  pointAlong,
  polyLength,
  sparkBurst,
  timeAt,
  type Metal,
  type Plaque,
  type PlaqueAnchor,
} from './gilt';

const DEFAULT_DURATION = 1100;
/** Frame line sits this far inside the region's edge (board units). */
const FRAME_INSET = 6;
const FRAME_WIDTH = 4.4;
const FILLET_INSET = 13;
const LABEL_PAD = 8;
const ISLAND_STAGGER = 120;

interface FrameGen {
  svg: SVGSVGElement;
  loops: Array<{ d: string; length: number; g: SVGGElement }>;
  mounts: Mount[];
}

interface Mount {
  wrap: HTMLDivElement;
  seat: HTMLDivElement;
}

interface LightGen {
  el: HTMLDivElement;
  pool: HTMLDivElement;
  sheen: HTMLDivElement;
}

// Live zones per board, for `id` re-use and clearZone().
const registry = new WeakMap<BroadcastContext, Map<ZoneHandle, string | undefined>>();

function zonesOf(ctx: BroadcastContext): Map<ZoneHandle, string | undefined> {
  let m = registry.get(ctx);
  if (!m) {
    m = new Map();
    registry.set(ctx, m);
  }
  return m;
}

/** Clear the zone registered under `id`, or every live zone. */
export function clearZone(ctx: BroadcastContext, id?: string, durationMs?: number): Promise<void> {
  const all = Array.from(zonesOf(ctx).entries())
    .filter(([, zid]) => id === undefined || zid === id)
    .map(([h]) => h.clear(durationMs));
  return Promise.all(all).then(() => undefined);
}

const inert = (): ZoneHandle => ({
  ready: Promise.resolve(),
  squares: [],
  update: () => Promise.resolve(),
  setLabel: () => Promise.resolve(),
  flash: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

function normStyle(s: ZoneStyle | undefined): 'inlay' | 'mounts' | 'outline' | 'fill' {
  if (s === 'mounts') return 'mounts';
  if (s === 'outline' || s === 'fill') return s;
  return 'inlay';
}

/** Convex corners of a clockwise loop: vertex, incoming and outgoing directions, distance from the loop start. */
function convexCorners(loop: Pt[], inset: number): Array<{ p: Pt; angle: number; dist: number }> {
  const n = loop.length;
  const pts = insetLoop(loop, inset);
  const out: Array<{ p: Pt; angle: number; dist: number }> = [];
  let dist = 0;
  for (let i = 0; i < n; i++) {
    const prev = loop[(i - 1 + n) % n];
    const v = loop[i];
    const next = loop[(i + 1) % n];
    const din = { x: Math.sign(v.x - prev.x), y: Math.sign(v.y - prev.y) };
    const dout = { x: Math.sign(next.x - v.x), y: Math.sign(next.y - v.y) };
    const cross = din.x * dout.y - din.y * dout.x;
    if (cross > 0) out.push({ p: pts[i], angle: (Math.atan2(dout.y, dout.x) * 180) / Math.PI, dist: i === 0 ? -1 : dist });
    const nxt = pts[(i + 1) % n];
    dist += Math.hypot(nxt.x - pts[i].x, nxt.y - pts[i].y);
  }
  // The start corner is seated last, when the spark closes the loop.
  for (const c of out) if (c.dist < 0) c.dist = dist;
  return out;
}

export function zone(ctx: BroadcastContext, squaresIn: Square[], options: ZoneOptions = {}): ZoneHandle {
  const zones = zonesOf(ctx);
  if (options.id !== undefined) {
    for (const [h, zid] of zones) {
      if (zid === options.id) {
        void h.update(squaresIn, options.label);
        return h;
      }
    }
  }

  const doc = docOf(ctx);
  const host = ctx.host();
  const under = ctx.underlay() ?? host;
  if (!doc || !host || !under) return inert();

  const life = createLife(ctx);
  const { scope } = life;
  const slots = new AnimSlots(scope);
  const reduced = ctx.reduced(options.force);
  const m: Metal = metalFor(options.tone, options.color);
  const style = normStyle(options.style);
  const D = Math.max(160, options.durationMs ?? DEFAULT_DURATION);
  const pulse = options.pulse !== false && !reduced;
  const lightK = Math.max(0, Math.min(1, options.light ?? 0.75));
  const showFrame = style === 'inlay' || style === 'outline';
  const showMounts = style === 'inlay' || style === 'mounts';
  const showLight = style === 'inlay' || style === 'fill';

  const hostRoot = effectRoot(doc, 'zone');
  scope.mount(host, hostRoot);
  const underRoot = effectRoot(doc, 'zone-light');
  scope.mount(under, underRoot);
  const sparkSvg = boardSvg(doc);
  hostRoot.appendChild(sparkSvg);

  let squares: Square[] = [];
  let islands: Island[] = [];
  let frame: FrameGen | null = null;
  let light: LightGen | null = null;
  let label: string | null = options.label ?? null;
  let plaque: Plaque | null = null;
  let plaqueAnchor: PlaqueAnchor | null = null;
  let cleared = false;
  let ready: Promise<void> = Promise.resolve();
  let epoch = 0;

  // ── Light (underlay) ───────────────────────────────────────────────

  const buildLight = (delay: number): LightGen => {
    const el = divEl(doc, { position: 'absolute', inset: '0', clipPath: clipPolygon(islands) });
    el.setAttribute('data-zone-fill', String(islands.reduce((n, i) => n + i.loops.length, 0)));
    // One pool per island, brightest a little above centre — an overhead
    // lamp slightly toward the viewer.
    const pools = islands.map((isl) => {
      const { x0, y0, x1, y1 } = isl.box;
      const cx = (x0 + x1) / 2 / 8;
      const cy = (y0 * 0.58 + y1 * 0.42) / 8;
      const rx = Math.max(9, ((x1 - x0) / 8) * 0.78);
      const ry = Math.max(9, ((y1 - y0) / 8) * 0.82);
      return `radial-gradient(ellipse ${round(rx)}% ${round(ry)}% at ${round(cx)}% ${round(cy)}%, ${lightOf(m, 0.56 * lightK)} 0%, ${lightOf(m, 0.32 * lightK)} 45%, ${lightOf(m, 0.12 * lightK)} 100%)`;
    });
    const pool = divEl(doc, { position: 'absolute', inset: '0', background: pools.join(', ') });
    el.appendChild(pool);
    // Routed groove: an umber shade along the inside of the edge.
    const s = boardSvg(doc);
    for (const isl of islands) {
      for (const loop of isl.loops) {
        const { d } = loopPath(loop, 0, 0);
        for (const [w, a] of [[40, 0.07], [16, 0.12], [5, 0.22]] as Array<[number, number]>) {
          const p = svgEl(doc, 'path', { d, fill: 'none', 'stroke-width': w });
          p.style.stroke = `rgba(28, 18, 8, ${a})`;
          s.appendChild(p);
        }
      }
    }
    el.appendChild(s);
    const sheen = divEl(doc, {
      position: 'absolute',
      top: '-40%',
      left: '0',
      width: '30%',
      height: '180%',
      background: `linear-gradient(90deg, transparent 0%, ${alpha(m.spec, 0)} 22%, ${alpha(m.spec, 0.32)} 50%, ${alpha(m.spec, 0)} 78%, transparent 100%)`,
      transform: 'translateX(-120%) skewX(-22deg)',
      opacity: '0',
      willChange: 'transform',
    });
    el.appendChild(sheen);
    underRoot.insertBefore(el, underRoot.firstChild);
    if (!reduced) {
      void scope.animate(el, [{ opacity: 0 }, { opacity: 1 }], { duration: Math.round(D * 0.7), delay, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'backwards' });
      sweepSheen(sheen, delay + D * 0.42, 1300);
      if (pulse) {
        // Tungsten breath: the lamp's warmth drifts very slightly.
        scope.start(pool, [{ opacity: 1 }, { opacity: 0.84 }], {
          duration: 4200, delay: delay + D, iterations: Infinity, direction: 'alternate', easing: EASE_SINE,
        });
      }
    }
    return { el, pool, sheen };
  };

  const sweepSheen = (sheen: HTMLDivElement, delay: number, duration: number) => {
    const xs = islands.map((i) => i.box);
    const x0 = Math.min(...xs.map((b) => b.x0)) / 800;
    const x1 = Math.max(...xs.map((b) => b.x1)) / 800;
    // translateX is in % of the 30%-wide band: board fraction f → f / 0.3.
    const from = round(((x0 - 0.3) / 0.3) * 100);
    const to = round((x1 / 0.3) * 100);
    void scope.animate(sheen, [
      { transform: `translateX(${from}%) skewX(-22deg)`, opacity: 0 },
      { opacity: 1, offset: 0.2 },
      { opacity: 1, offset: 0.75 },
      { transform: `translateX(${to}%) skewX(-22deg)`, opacity: 0 },
    ], { duration, delay, easing: 'cubic-bezier(0.45, 0, 0.3, 1)' });
  };

  const retireLight = (gen: LightGen | null, duration: number): Promise<void> => {
    if (!gen) return Promise.resolve();
    if (duration <= 0 || reduced) {
      gen.el.remove();
      return Promise.resolve();
    }
    return scope.animate(gen.el, [{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'cubic-bezier(0.4, 0, 0.7, 0.4)', fill: 'forwards' })
      .then(() => gen.el.remove());
  };

  // ── Frame + mounts (underlay) and the spark (host) ─────────────────

  const buildMount = (c: { p: Pt; angle: number }, mountDelay: number, sparkParent: Element | null, k: number): Mount => {
    const wrap = unitBox(doc, { transform: at(c.p.x, c.p.y) });
    wrap.setAttribute('data-zone-mount', '');
    const seat = divEl(doc, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', transformOrigin: '0 0', willChange: 'transform, opacity' });
    const s = svgEl(doc, 'svg', { viewBox: '0 0 100 100', width: '100%', height: '100%' });
    Object.assign(s.style, { position: 'absolute', inset: '0', overflow: 'visible' });
    const gid = uniqueId('mount');
    const defs = svgEl(doc, 'defs');
    // Rotation-invariant shading: bright at the boss, darkening toward the
    // tips, so every corner reads as lit from above whatever its heading.
    const rg = svgEl(doc, 'radialGradient', { id: gid, gradientUnits: 'userSpaceOnUse', cx: -2, cy: -2, r: 30 });
    for (const [o, col] of [[0, m.spec], [0.28, m.hi], [0.62, m.base], [1, m.deep]] as Array<[number, string]>) {
      const st = svgEl(doc, 'stop', { offset: o });
      st.style.stopColor = col;
      rg.appendChild(st);
    }
    defs.appendChild(rg);
    s.appendChild(defs);
    const plate = 'M-4.6 -4.6L17 -4.6L24.5 0L17 4.6L4.6 4.6L4.6 17L0 24.5L-4.6 17Z';
    const rot = svgEl(doc, 'g', { transform: `rotate(${round(c.angle)})` });
    const shadow = svgEl(doc, 'path', { d: plate, transform: 'translate(1.4 2.2)' });
    shadow.style.fill = UMBER_DEEP;
    const body = svgEl(doc, 'path', { d: plate, 'stroke-width': 0.9, 'stroke-linejoin': 'round' });
    body.style.fill = `url(#${gid})`;
    body.style.stroke = 'rgba(40, 24, 8, 0.75)';
    // Engraved line down the middle of each arm.
    const groove = svgEl(doc, 'path', { d: 'M7 0L18 0M0 7L0 18', fill: 'none', 'stroke-width': 1, 'stroke-linecap': 'round' });
    groove.style.stroke = 'rgba(40, 24, 8, 0.55)';
    rot.append(shadow, body, groove);
    const bossShadow = svgEl(doc, 'circle', { cx: 1.2, cy: 2, r: 5.4 });
    bossShadow.style.fill = UMBER_DEEP;
    const boss = svgEl(doc, 'circle', { cx: 0, cy: 0, r: 5, 'stroke-width': 0.8 });
    boss.style.fill = `url(#${gid})`;
    boss.style.stroke = 'rgba(40, 24, 8, 0.7)';
    const spec = svgEl(doc, 'circle', { cx: -1.6, cy: -1.8, r: 1.5 });
    spec.style.fill = alpha(m.spec, 0.95);
    const scaled = svgEl(doc, 'g', { transform: `scale(${round(k)})` });
    scaled.append(rot, bossShadow, boss, spec);
    s.appendChild(scaled);
    seat.appendChild(s);
    wrap.appendChild(seat);
    if (!reduced) {
      // Pressed into the wood: arrives large and light, overshoots down, settles.
      void scope.animate(seat, [
        { transform: 'scale(1.6)', opacity: 0 },
        { transform: 'scale(1.16)', opacity: 1, offset: 0.35, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
        { transform: 'scale(0.93)', opacity: 1, offset: 0.62, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        { transform: 'scale(1)', opacity: 1 },
      ], { duration: 460, delay: mountDelay, fill: 'backwards' });
      if (sparkParent) {
        void sparkBurst(scope, doc, sparkParent, c.p.x, c.p.y, m, { count: 4, spread: 20, size: 0.34, delay: mountDelay + 150, duration: 420 });
      }
    }
    return { wrap, seat };
  };

  const buildFrame = (delay: number, traceMs: number): FrameGen => {
    const svg = boardSvg(doc);
    const gradId = giltGradient(doc, svg, m);
    const gen: FrameGen = { svg, loops: [], mounts: [] };
    const mountLayer = divEl(doc, { position: 'absolute', inset: '0' });
    islands.forEach((isl, ii) => {
      const dl = delay + ii * ISLAND_STAGGER;
      isl.loops.forEach((loop, li) => {
        const g = svgEl(doc, 'g');
        if (showFrame) {
          const fillet = loopPath(loop, FILLET_INSET, 2);
          const finner = giltLine(doc, fillet.d, m, gradId, 1.3);
          finner.g.style.opacity = '0.75';
          g.appendChild(finner.g);
          const main = loopPath(loop, FRAME_INSET, 2.5);
          const line = giltLine(doc, main.d, m, gradId, FRAME_WIDTH);
          line.g.setAttribute('data-zone-loop', '');
          g.appendChild(line.g);
          gen.loops.push({ d: main.d, length: main.length, g });
          if (!reduced && traceMs > 0) {
            for (const p of line.reveal) {
              p.style.strokeDasharray = `${round(main.length)} ${round(main.length + 8)}`;
              void scope.animate(p, [
                { strokeDashoffset: `${round(main.length)}` },
                { strokeDashoffset: '0' },
              ], { duration: traceMs, delay: dl, easing: TRACE_EASE_CSS, fill: 'backwards' });
            }
            for (const p of finner.reveal) {
              p.style.strokeDasharray = `${round(fillet.length)} ${round(fillet.length + 8)}`;
              void scope.animate(p, [
                { strokeDashoffset: `${round(fillet.length)}` },
                { strokeDashoffset: '0' },
              ], { duration: traceMs, delay: dl + 90, easing: TRACE_EASE_CSS, fill: 'backwards' });
            }
            drawSpark(main.d, main.length, insetLoop(loop, FRAME_INSET), dl, traceMs, ii * 31 + li);
          }
        }
        svg.appendChild(g);
        if (showMounts && li === 0) {
          const total = polyLength(insetLoop(loop, FRAME_INSET));
          // Single-square islands get finer mounts so the square stays readable.
          const span = Math.min(isl.box.x1 - isl.box.x0, isl.box.y1 - isl.box.y0);
          const k = span <= 100 ? 0.72 : 1;
          for (const c of convexCorners(loop, FRAME_INSET)) {
            const t = showFrame && !reduced && traceMs > 0 ? dl + timeAt(TRACE_EASE, Math.min(1, c.dist / total)) * traceMs - 60 : dl + 80;
            const mount = buildMount(c, Math.max(0, t), showFrame ? hostRoot : null, k);
            mountLayer.appendChild(mount.wrap);
            gen.mounts.push(mount);
          }
        }
      });
    });
    underRoot.appendChild(svg);
    underRoot.appendChild(mountLayer);
    if (pulse && showFrame) startIdleGlint(gen, delay + traceMs + 1800);
    // The mounts share the frame's lifetime.
    const svgRemove = svg.remove.bind(svg);
    svg.remove = () => {
      svgRemove();
      mountLayer.remove();
    };
    return gen;
  };

  /** The burnisher's spark riding the leading edge of the trace, shedding flecks. */
  const drawSpark = (d: string, length: number, poly: Pt[], delay: number, traceMs: number, seed: number) => {
    const head = svgEl(doc, 'g', { fill: 'none', 'stroke-linecap': 'round' });
    const layers: Array<[number, string]> = [[22, alpha(m.hi, 0.18)], [10, alpha(m.spec, 0.55)], [4.4, '#fffaf0']];
    for (const [w, c] of layers) {
      const p = svgEl(doc, 'path', { d, 'stroke-width': w });
      p.style.stroke = c;
      p.style.strokeDasharray = `0.1 ${round(length * 2)}`;
      p.style.opacity = '0';
      head.appendChild(p);
      void scope.animate(p, [
        { strokeDashoffset: '0', opacity: 0 },
        { opacity: 1, offset: 0.04 },
        { opacity: 1, offset: 0.93 },
        { strokeDashoffset: `${round(-length)}`, opacity: 0 },
      ], { duration: traceMs, delay, easing: TRACE_EASE_CSS, fill: 'both' });
    }
    sparkSvg.appendChild(head);
    void scope.wait(delay + traceMs + 40).then(() => head.remove());
    const total = polyLength(poly);
    const flecks = Math.max(4, Math.min(14, Math.round(total / 110)));
    for (let k = 1; k <= flecks; k++) {
      const f = k / (flecks + 1);
      const pt = pointAlong(poly, total * f);
      const t = delay + timeAt(TRACE_EASE, f) * traceMs;
      void sparkBurst(scope, doc, hostRoot, pt.x, pt.y, m, { count: 2, spread: 16, size: 0.26, delay: t, duration: 440, seed: seed * 97 + k });
    }
    // The loop closes with a small flare at the start corner.
    void sparkBurst(scope, doc, hostRoot, poly[0].x, poly[0].y, m, { count: 6, spread: 26, size: 0.36, delay: delay + traceMs - 30, duration: 520, seed: seed + 5 });
  };

  /** Idle life: now and then one slow glint crosses each loop. */
  const startIdleGlint = (gen: FrameGen, delay: number) => {
    gen.loops.forEach(({ d, length, g }, i) => {
      const seg = Math.min(80, Math.max(26, length * 0.08));
      const p = svgEl(doc, 'path', { d, fill: 'none', 'stroke-width': FRAME_WIDTH * 0.8, 'stroke-linecap': 'round' });
      p.style.stroke = alpha(m.spec, 0.9);
      p.style.strokeDasharray = `${round(seg)} ${round(length + seg)}`;
      p.style.strokeDashoffset = `${round(seg)}`;
      p.style.opacity = '0';
      g.appendChild(p);
      scope.start(p, [
        { strokeDashoffset: `${round(seg)}`, opacity: 0 },
        { strokeDashoffset: `${round(seg)}`, opacity: 0, offset: 0.7 },
        { opacity: 1, offset: 0.74 },
        { opacity: 1, offset: 0.96 },
        { strokeDashoffset: `${round(-length)}`, opacity: 0 },
      ], { duration: 7200, delay: delay + i * 400, iterations: Infinity, easing: 'linear' });
    });
  };

  const retireFrame = (gen: FrameGen | null, duration: number): Promise<void> => {
    if (!gen) return Promise.resolve();
    if (duration <= 0 || reduced) {
      gen.svg.remove();
      return Promise.resolve();
    }
    // The leaf lifts: it rises a touch toward the light and fades, the
    // mounts lift with it.
    const jobs: Promise<void>[] = [
      scope.animate(gen.svg, [
        { transform: 'translate(0, 0)', opacity: 1 },
        { transform: 'translate(-0.15%, -0.3%)', opacity: 0 },
      ], { duration, easing: 'cubic-bezier(0.4, 0, 0.8, 0.6)', fill: 'forwards' }),
    ];
    gen.mounts.forEach((mt, i) => {
      jobs.push(scope.animate(mt.seat, [
        { transform: 'scale(1)', opacity: 1 },
        { transform: 'scale(1.25)', opacity: 0 },
      ], { duration: Math.round(duration * 0.8), delay: i * 30, easing: EASE_IN, fill: 'forwards' }));
    });
    return Promise.all(jobs).then(() => gen.svg.remove());
  };

  // ── Plaque ─────────────────────────────────────────────────────────

  const rangeText = () => {
    if (islands.length === 0) return '';
    const range = (isl: Island) => {
      const files = isl.squares.map((s) => s.charCodeAt(0));
      const ranks = isl.squares.map((s) => Number(s[1]));
      const a = `${String.fromCharCode(Math.min(...files))}${Math.min(...ranks)}`;
      const b = `${String.fromCharCode(Math.max(...files))}${Math.max(...ranks)}`;
      return a === b ? a : `${a} – ${b}`;
    };
    return islands.slice(0, 3).map(range).join(', ') + (islands.length > 3 ? ' …' : '');
  };

  const plaqueText = (): { text: string; sub?: string } | null => {
    const r = options.readout ? rangeText() : '';
    if (label) return { text: label, sub: r || undefined };
    if (r) return { text: r };
    return null;
  };

  const placeLabel = (text: string): { x: number; y: number; anchor: PlaqueAnchor } => {
    const box = islands[0]?.box ?? { x0: 0, y0: 0, x1: 100, y1: 100 };
    const pref = options.labelPosition ?? 'auto';
    const estW = Array.from(text).length * 17 + 46;
    const roomAbove = box.y0 >= 46;
    const roomBelow = box.y1 <= 754;
    const right = box.x0 + estW > 798 && box.x1 - estW >= 2;
    const lx = right ? box.x1 - LABEL_PAD : box.x0 + LABEL_PAD;
    const side = right ? 'right' : 'left';
    let v: 'above' | 'below' | 'inside' = 'above';
    if (pref === 'top') v = roomAbove ? 'above' : 'inside';
    else if (pref === 'bottom') v = roomBelow ? 'below' : 'inside';
    else if (pref === 'inside') v = 'inside';
    else v = roomAbove ? 'above' : roomBelow ? 'below' : 'inside';
    if (v === 'above') return { x: lx, y: box.y0 - 1, anchor: `above-${side}` as PlaqueAnchor };
    if (v === 'below') return { x: lx, y: box.y1 + 1, anchor: `below-${side}` as PlaqueAnchor };
    return { x: right ? box.x1 - 14 : box.x0 + 14, y: box.y0 + 14, anchor: `inside-${side}` as PlaqueAnchor };
  };

  const showPlaque = (delay: number): Promise<void> => {
    const t = plaqueText();
    if (!t) return Promise.resolve();
    const pl = placeLabel(t.text + (t.sub ?? ''));
    plaque = makePlaque(doc, m, pl.anchor);
    plaque.set(t.text, t.sub);
    plaqueAnchor = pl.anchor;
    plaque.wrap.style.transform = at(pl.x, pl.y);
    hostRoot.appendChild(plaque.wrap);
    return plaqueIn(scope, plaque, delay, reduced, pl.anchor.startsWith('below') ? -1 : 1);
  };

  // ── Lifecycle ──────────────────────────────────────────────────────

  const enter = (): Promise<void> => {
    const traceMs = Math.round(D * 0.74);
    if (showFrame || showMounts) frame = buildFrame(Math.round(D * 0.06), showFrame ? traceMs : 0);
    if (showLight) light = buildLight(Math.round(D * 0.34));
    const placed = showPlaque(reduced ? 0 : Math.round(D * 0.72));
    if (reduced) {
      void scope.animate(hostRoot, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, fill: 'backwards' });
      void scope.animate(underRoot, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, fill: 'backwards' });
      return Promise.all([placed, scope.wait(180)]).then(() => undefined);
    }
    return Promise.all([placed, scope.wait(D + (islands.length - 1) * ISLAND_STAGGER + 120)]).then(() => undefined);
  };

  const morph = (next: Square[], nextLabel?: string | null): Promise<void> => {
    if (cleared || life.dead()) return Promise.resolve();
    const valid = validSquares(next);
    if (valid.length === 0) return Promise.resolve();
    epoch += 1;
    squares = valid;
    islands = traceIslands(valid, ctx.asWhite());
    const jobs: Promise<void>[] = [];
    const lift = Math.round(Math.min(420, D * 0.4));
    if (frame) {
      void retireFrame(frame, lift);
      frame = buildFrame(Math.round(lift * 0.55), showFrame ? Math.round(D * 0.68) : 0);
    }
    if (light) {
      void retireLight(light, lift);
      light = buildLight(Math.round(D * 0.3));
    }
    if (nextLabel !== undefined && nextLabel !== label) {
      jobs.push(setLabel(nextLabel));
    } else if (plaque) {
      const t = plaqueText();
      if (t) {
        plaque.set(t.text, t.sub);
        const pl = placeLabel(t.text + (t.sub ?? ''));
        const prev = plaque.wrap.style.transform;
        plaque.wrap.style.transform = at(pl.x, pl.y);
        if (pl.anchor !== plaqueAnchor) {
          placePlaque(plaque.body, pl.anchor);
          plaqueAnchor = pl.anchor;
        }
        if (!reduced) {
          slots.play('plaque', plaque.wrap, [{ transform: prev }, { transform: plaque.wrap.style.transform }], {
            duration: Math.round(D * 0.7), easing: EASE_GLIDE, fill: 'backwards',
          });
          void plaqueGlint(scope, plaque, Math.round(D * 0.6));
        }
      }
    }
    jobs.push(reduced ? Promise.resolve() : scope.wait(D + 120));
    const done = Promise.all(jobs).then(() => undefined);
    ready = done;
    return done;
  };

  const setLabel = (text: string | null): Promise<void> => {
    if (cleared || life.dead()) return Promise.resolve();
    const prev = plaque;
    label = text && text.length > 0 ? text : null;
    plaque = null;
    plaqueAnchor = null;
    const myEpoch = ++epoch;
    const out = prev
      ? (reduced ? Promise.resolve() : plaqueOut(scope, prev, 200)).then(() => prev.wrap.remove())
      : Promise.resolve();
    return out.then(() => {
      if (cleared || life.dead() || myEpoch !== epoch) return undefined;
      return showPlaque(0);
    });
  };

  const flash = (): Promise<void> => {
    if (cleared || life.dead() || reduced) return Promise.resolve();
    const jobs: Promise<void>[] = [];
    if (light) {
      jobs.push(scope.animate(light.el, [
        { filter: 'brightness(1) saturate(1)' },
        { filter: 'brightness(1.45) saturate(1.15)', offset: 0.22 },
        { filter: 'brightness(1) saturate(1)' },
      ], { duration: 1100, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' }));
      sweepSheen(light.sheen, 80, 900);
    }
    if (frame) {
      for (const l of frame.loops) {
        jobs.push(glintAlong(scope, doc, l.g, l.d, l.length, m, FRAME_WIDTH, 0, 1000));
      }
      frame.mounts.forEach((mt, i) => {
        jobs.push(scope.animate(mt.seat, [
          { transform: 'scale(1)' },
          { transform: 'scale(1.12)', offset: 0.3, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
          { transform: 'scale(0.96)', offset: 0.6 },
          { transform: 'scale(1)' },
        ], { duration: 520, delay: i * 40, easing: EASE_OUT_EXPO }));
      });
    }
    if (plaque) jobs.push(plaqueGlint(scope, plaque, 200));
    return Promise.all(jobs).then(() => undefined);
  };

  const handle: ZoneHandle = {
    get ready() { return ready; },
    get squares() { return squares.slice(); },
    update: (next, nextLabel) => morph(next, nextLabel),
    setLabel,
    flash,
    clear: (durationMs?: number) => {
      if (cleared) return Promise.resolve();
      cleared = true;
      zones.delete(handle);
      if (life.dead()) return Promise.resolve();
      const ms = Math.max(0, durationMs ?? 480);
      if (ms === 0) {
        life.dispose();
        return Promise.resolve();
      }
      const jobs: Promise<void>[] = [];
      if (reduced) {
        jobs.push(scope.animate(hostRoot, [{ opacity: 1 }, { opacity: 0 }], { duration: Math.min(ms, 200), fill: 'forwards' }));
        jobs.push(scope.animate(underRoot, [{ opacity: 1 }, { opacity: 0 }], { duration: Math.min(ms, 200), fill: 'forwards' }));
      } else {
        jobs.push(retireFrame(frame, ms));
        jobs.push(retireLight(light, Math.round(ms * 0.9)));
        if (plaque) jobs.push(plaqueOut(scope, plaque, Math.round(ms * 0.6)));
        jobs.push(scope.wait(ms));
      }
      return Promise.all(jobs).then(() => life.dispose());
    },
  };

  scope.add(() => { zones.delete(handle); });

  squares = validSquares(squaresIn);
  if (squares.length === 0) {
    life.dispose();
    return inert();
  }
  islands = traceIslands(squares, ctx.asWhite());
  zones.set(handle, options.id);
  ready = enter();
  return handle;
}
