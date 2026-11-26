// broadcast.pathTrail — a variation as an ember comet.
//
// A glowing ember travels square to square, its hot core trailing a short
// streak, shedding sparks that fall away and leaving a smoke trail that
// billows and drifts off. Behind it the line it burned stays on the board:
// a charred groove whose ember core cools from white-hot through orange to a
// dark scorch. Every waypoint gets a footprint — a scorch ring that flares
// on landing and cools — and a small engraved gold seal with its number (or
// your SAN label) that drops onto the square's corner. With `piece`, a
// porcelain ghost of the piece hops the same line with a real contact
// shadow. Everything is scheduled up front as WAAPI timelines.

import type { PathTrailHandle, PathTrailOptions, Square } from '../../types';
import type { BroadcastContext } from '../context';
import { boardSvg, divEl, isSquare, squareCenter, svgEl, uniqueId } from '../context';
import { resolvePieceImageSrc } from '../../defaultPieces';
import { cq, Fx, squareBox } from './analysisKit';
import {
  EASE_SETTLE, EMBER, GOLD, GOLD_HI, GOLD_SPEC,
  alpha, ballistic, boardTone, coin, emberSpark, plaque, rng, seedOf, smokePuff, umber,
} from './analysisLook';

interface Pt { x: number; y: number }

const DENSE = 72; // samples per leg used for arc-length lookups
const FLIGHT_SAMPLES = 30; // keyframes per leg for the head / ghost

const ease = (u: number): number => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

function noopHandle(): PathTrailHandle {
  return { clear: () => Promise.resolve(), finished: Promise.resolve() };
}

/** Leg geometry: a dense polyline of a bowed quadratic Bezier with arc-length lookup. */
class Leg {
  readonly pts: Pt[] = [];
  readonly cum: number[] = [0];
  constructor(a: Pt, b: Pt, bow: number) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const c = { x: (a.x + b.x) / 2 + (dy / len) * len * bow, y: (a.y + b.y) / 2 - (dx / len) * len * bow };
    for (let i = 0; i <= DENSE; i++) {
      const t = i / DENSE;
      const u = 1 - t;
      this.pts.push({
        x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
        y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
      });
      if (i > 0) {
        const p = this.pts[i - 1];
        const q = this.pts[i];
        this.cum.push(this.cum[i - 1] + Math.hypot(q.x - p.x, q.y - p.y));
      }
    }
  }
  get length(): number {
    return this.cum[this.cum.length - 1];
  }
  /** Point at arc-length fraction f (0..1). */
  at(f: number): Pt {
    const target = Math.min(1, Math.max(0, f)) * this.length;
    let lo = 0;
    let hi = this.cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= target) lo = mid; else hi = mid;
    }
    const span = this.cum[hi] - this.cum[lo] || 1;
    const k = (target - this.cum[lo]) / span;
    return { x: this.pts[lo].x + (this.pts[hi].x - this.pts[lo].x) * k, y: this.pts[lo].y + (this.pts[hi].y - this.pts[lo].y) * k };
  }
  /** SVG outline of a ribbon that widens from `w0` at the tail to `w1` at the head. */
  ribbon(w0: number, w1: number, scale: number): string {
    const m = 40;
    const left: Pt[] = [];
    const right: Pt[] = [];
    for (let j = 0; j <= m; j++) {
      const s = j / m;
      const p = this.at(s);
      const q = this.at(Math.min(1, s + 0.012));
      const r = this.at(Math.max(0, s - 0.012));
      let tx = q.x - r.x;
      let ty = q.y - r.y;
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const half = ((w0 + (w1 - w0) * Math.pow(s, 1.45)) * scale) / 2;
      left.push({ x: p.x - ty * half, y: p.y + tx * half });
      right.push({ x: p.x + ty * half, y: p.y - tx * half });
    }
    const pts = [...left, ...right.reverse()];
    return `M${pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`;
  }
  /** SVG polyline of the centre line. */
  line(): string {
    return `M${this.pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}`;
  }
}


export function pathTrail(
  ctx: BroadcastContext,
  squaresArg: Square[],
  options: PathTrailOptions = {},
): PathTrailHandle {
  const squares = (Array.isArray(squaresArg) ? squaresArg : []).filter(isSquare);
  const fx = new Fx(ctx, 'host');
  if (fx.dead || squares.length < 2) {
    fx.dispose();
    return noopHandle();
  }
  const doc = fx.doc;
  const asWhite = ctx.asWhite();
  const reduced = ctx.reduced(options.force);
  const tone = boardTone(ctx);

  const color = options.color ?? EMBER;
  const segMs = Math.max(160, options.segmentMs ?? 680);
  const dwellMs = Math.max(0, options.dwellMs ?? 200);
  const bow = options.curvature ?? 0.16;
  const maxW = Math.max(3, options.width ?? 17);
  const showNumbers = options.numbers !== false;
  const showStart = options.startMarker !== false;
  const labels = options.labels ?? [];
  const showSmoke = options.smoke !== false && !reduced;

  const under = fx.layer(undefined, 'underlay');
  const over = fx.layer();
  if (!under || !over) {
    fx.dispose();
    return noopHandle();
  }

  const centers = squares.map((s) => squareCenter(s, asWhite));
  const legs: Leg[] = [];
  for (let i = 0; i < centers.length - 1; i++) legs.push(new Leg(centers[i], centers[i + 1], bow));
  const lead = reduced ? 0 : 260;
  const legStart = (i: number) => lead + i * (segMs + dwellMs);
  const total = legStart(legs.length - 1) + segMs;
  /** Arrival time at waypoint k (k >= 1). */
  const arrive = (k: number) => legStart(k - 1) + segMs;

  const charInk = tone === 'light' ? 'rgb(52, 28, 12)' : 'rgb(30, 16, 6)';
  const smokeInk = tone === 'light' ? '#5e4a34' : tone === 'dark' ? '#d9cbb2' : '#8f7f69';
  const w = maxW / 17;

  // ── The burned line (underlay SVG), revealed in lock-step with the head ──
  const svg = boardSvg(doc);
  const defs = svgEl(doc, 'defs');
  const blurId = uniqueId('emberblur');
  const filter = svgEl(doc, 'filter', { id: blurId, x: '-20%', y: '-20%', width: '140%', height: '140%' });
  filter.appendChild(svgEl(doc, 'feGaussianBlur', { stdDeviation: 4 }));
  defs.appendChild(filter);
  const softId = uniqueId('emberSoft');
  const soft = svgEl(doc, 'filter', { id: softId, x: '-20%', y: '-20%', width: '140%', height: '140%' });
  soft.appendChild(svgEl(doc, 'feGaussianBlur', { stdDeviation: 1.3 }));
  defs.appendChild(soft);
  svg.appendChild(defs);

  legs.forEach((leg, i) => {
    const maskId = uniqueId('trailmask');
    const mask = svgEl(doc, 'mask', { id: maskId, maskUnits: 'userSpaceOnUse', x: -100, y: -100, width: 1000, height: 1000 });
    const len = leg.length;
    const reveal = svgEl(doc, 'path', {
      d: leg.line(),
      fill: 'none',
      stroke: '#fff',
      'stroke-width': maxW * 6,
      'stroke-linecap': 'butt',
      'stroke-linejoin': 'round',
      'stroke-dasharray': `${len.toFixed(1)} ${len.toFixed(1)}`,
      'stroke-dashoffset': reduced ? 0 : len.toFixed(1),
    });
    mask.appendChild(reveal);
    defs.appendChild(mask);

    const g = svgEl(doc, 'g', { mask: `url(#${maskId})` });
    const d = leg.line();
    const stroke = (attrs: Record<string, string | number>) => {
      const p = svgEl(doc, 'path', { d, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...attrs });
      g.appendChild(p);
      return p;
    };
    // Scorched wood: a soft wide singe and a narrower charred groove.
    stroke({ stroke: charInk, 'stroke-opacity': tone === 'dark' ? 0.5 : 0.26, 'stroke-width': 16 * w, filter: `url(#${blurId})` });
    stroke({ stroke: charInk, 'stroke-opacity': tone === 'dark' ? 0.75 : 0.55, 'stroke-width': 7.5 * w, filter: `url(#${softId})` });
    // Heat haze over the fresh burn, and the ember core that cools.
    const haze = stroke({ stroke: color, 'stroke-opacity': 0.45, 'stroke-width': 14 * w, filter: `url(#${blurId})` });
    const core = stroke({ stroke: GOLD_SPEC, 'stroke-width': 3.2 * w });
    const coreHot = stroke({ stroke: '#ffffff', 'stroke-opacity': 0.8, 'stroke-width': 1 * w });
    svg.appendChild(g);

    const cool = legStart(i) + segMs * 0.55;
    if (!reduced) {
      void fx.run(reveal, (() => {
        const frames: Keyframe[] = [];
        for (let k = 0; k <= FLIGHT_SAMPLES; k++) {
          const u = k / FLIGHT_SAMPLES;
          frames.push({ strokeDashoffset: +(len * (1 - ease(u))).toFixed(2) });
        }
        return frames;
      })(), { duration: segMs, delay: legStart(i), easing: 'linear', fill: 'both' });
      // Cooling: white-hot → ember → a dull dark glow that stays.
      void fx.run(core, [
        { stroke: GOLD_SPEC, strokeOpacity: 1 },
        { stroke: '#ffb35c', strokeOpacity: 1, offset: 0.18 },
        { stroke: color, strokeOpacity: 0.95, offset: 0.45 },
        { stroke: '#7a2d10', strokeOpacity: 0.75 },
      ], { duration: 2200, delay: cool, easing: 'ease-out', fill: 'both' });
      void fx.run(coreHot, [{ strokeOpacity: 0.8 }, { strokeOpacity: 0 }], { duration: 700, delay: cool, easing: 'ease-out', fill: 'both' });
      void fx.run(haze, [{ strokeOpacity: 0.45 }, { strokeOpacity: 0.1 }], { duration: 2200, delay: cool, easing: 'ease-out', fill: 'both' });
    } else {
      core.setAttribute('stroke', '#a8401a');
      coreHot.setAttribute('stroke-opacity', '0');
      haze.setAttribute('stroke-opacity', '0.12');
    }
  });
  under.appendChild(svg);

  // ── Footprints: scorch rings that flare on landing and cool (underlay) ──
  squares.forEach((sq, k) => {
    if (k === 0) return;
    const at = arrive(k) - 40;
    const box = squareBox(doc, sq, asWhite, {}, -6);
    const scorch = divEl(doc, {
      position: 'absolute',
      inset: '0',
      borderRadius: '50%',
      background: `radial-gradient(circle closest-side, transparent 0%, transparent 38%, ${alpha(charInk, tone === 'dark' ? 0.55 : 0.4)} 56%, ${alpha(charInk, 0.18)} 70%, transparent 86%)`,
    });
    const glow = divEl(doc, {
      position: 'absolute',
      inset: '0',
      borderRadius: '50%',
      background: `radial-gradient(circle closest-side, ${alpha('#ffb35c', 0.55)} 0%, ${alpha(color, 0.45)} 36%, ${alpha(color, 0.5)} 52%, ${alpha(color, 0)} 74%)`,
      willChange: 'transform, opacity',
    });
    box.appendChild(scorch);
    box.appendChild(glow);
    under.appendChild(box);
    if (reduced) {
      glow.style.opacity = '0.25';
      return;
    }
    scorch.style.opacity = '0';
    void fx.run(scorch, [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }], {
      duration: 500, delay: at, easing: EASE_SETTLE, fill: 'forwards',
    });
    glow.style.opacity = '0';
    void fx.run(glow, [
      { opacity: 0, transform: 'scale(0.4)' },
      { opacity: 1, transform: 'scale(1.08)', offset: 0.12 },
      { opacity: 0.55, transform: 'scale(1)', offset: 0.45 },
      { opacity: 0.22, transform: 'scale(1)' },
    ], { duration: 2400, delay: at, easing: 'ease-out', fill: 'forwards' });
  });

  // ── Seals (host): the start pin and numbered/labelled seals ──
  const markerAt = (sq: Square, k: number): void => {
    const isStart = k === 0;
    if (isStart && !showStart) return;
    const box = squareBox(doc, sq, asWhite);
    let seal: HTMLDivElement;
    if (isStart) {
      // A hollow brass ring: where the line set out from.
      seal = divEl(doc, {
        position: 'absolute',
        right: cq(6),
        top: cq(6),
        width: cq(20),
        height: cq(20),
        borderRadius: '50%',
        boxSizing: 'border-box',
        border: `${cq(3.4)} solid ${GOLD}`,
        boxShadow: `inset 0 0 0 ${cq(0.8)} ${alpha(GOLD_SPEC, 0.6)}, 0 0 0 ${cq(0.8)} ${umber(0.55)}, 0 ${cq(2)} ${cq(4)} ${umber(0.5)}`,
        willChange: 'transform, opacity',
      });
    } else {
      const text = labels[k - 1] ?? (showNumbers ? String(k) : '');
      if (!text) return;
      if (text.length <= 2) {
        seal = coin(doc, text, 30);
        seal.style.right = cq(3);
        seal.style.top = cq(3);
      } else {
        seal = plaque(doc, text, 12);
        seal.style.right = cq(2);
        seal.style.top = cq(3);
      }
    }
    box.appendChild(seal);
    over.appendChild(box);
    if (reduced) return;
    seal.style.opacity = '0';
    const at = isStart ? 60 : arrive(k) + 40;
    // Dropped onto the corner: falls, squashes, settles.
    void fx.run(seal, [
      { transform: `translateY(${cq(-16)}) scale(1.25)`, opacity: 0, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
      { transform: 'translateY(0) scale(1.08, 0.9)', opacity: 1, offset: 0.5, easing: EASE_SETTLE },
      { transform: `translateY(${cq(-2)}) scale(0.98, 1.02)`, opacity: 1, offset: 0.75 },
      { transform: 'translateY(0) scale(1)', opacity: 1 },
    ], { duration: 520, delay: at, fill: 'forwards' });
  };
  squares.forEach((sq, k) => markerAt(sq, k));

  // ── Flight keyframes shared by the comet head and the ghost piece ──
  const flight = (xform: (p: Pt, u: number, ang: number) => string, extra: (u: number) => Keyframe = () => ({})): Keyframe[] => {
    const frames: Keyframe[] = [];
    const span = total - lead;
    const off = (ms: number) => Math.min(1, Math.max(0, (ms - lead) / span));
    legs.forEach((leg, i) => {
      for (let k = 0; k <= FLIGHT_SAMPLES; k++) {
        const u = k / FLIGHT_SAMPLES;
        const e = ease(u);
        const a = leg.at(Math.max(0, e - 0.02));
        const b = leg.at(Math.min(1, e + 0.02));
        const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        frames.push({
          offset: off(legStart(i) + u * segMs),
          transform: xform(leg.at(e), u, ang),
          ...extra(u),
        });
      }
    });
    frames[0].offset = 0;
    frames[frames.length - 1].offset = 1;
    return frames;
  };
  const place = (p: Pt, scale: number) => `translate(${cq(p.x)}, ${cq(p.y)}) scale(${scale.toFixed(3)})`;

  // ── Ghost piece: porcelain, hopping with a contact shadow ──
  let pieceKey: string | null = null;
  if (options.piece === 'auto') {
    const p = ctx.pieces().get(squares[0]);
    if (p) pieceKey = `${p.color}${p.role}`;
  } else if (options.piece) {
    pieceKey = options.piece;
  }
  if (pieceKey) {
    const size = 88;
    const shadow = divEl(doc, {
      position: 'absolute',
      left: cq(-30),
      top: cq(-10),
      width: cq(60),
      height: cq(20),
      borderRadius: '50%',
      background: `radial-gradient(ellipse closest-side, ${umber(0.5)} 0%, ${umber(0.2)} 60%, ${umber(0)} 100%)`,
      willChange: 'transform, opacity',
    });
    const ghost = doc.createElement('img');
    ghost.alt = '';
    ghost.draggable = false;
    ghost.src = resolvePieceImageSrc(pieceKey, options.piecePath);
    Object.assign(ghost.style, {
      position: 'absolute',
      left: cq(-size / 2),
      top: cq(-size / 2),
      width: cq(size),
      height: cq(size),
      pointerEvents: 'none',
      opacity: '0.82',
      filter: `sepia(0.45) saturate(0.75) brightness(1.22) contrast(0.9) drop-shadow(0 0 ${cq(1.6)} ${alpha('#ffcf8a', 0.95)}) drop-shadow(0 0 ${cq(6)} ${alpha(color, 0.45)})`,
      willChange: 'transform',
    } as Partial<CSSStyleDeclaration>);
    const endP = centers[centers.length - 1];
    const groundOff = 30; // shadow sits at the piece's base
    const groundAt = (p: Pt) => ({ x: p.x, y: p.y + groundOff });
    shadow.style.transform = place(groundAt(reduced ? endP : centers[0]), 1);
    ghost.style.transform = place(reduced ? endP : centers[0], 1);
    over.appendChild(shadow);
    over.appendChild(ghost);
    if (!reduced) {
      const hop = (u: number) => Math.sin(Math.PI * u);
      void fx.run(ghost, flight((p, u) => place({ x: p.x, y: p.y - 22 * hop(u) }, 1 + 0.12 * hop(u))), {
        duration: total - lead, delay: lead, easing: 'linear', fill: 'both',
      });
      void fx.run(shadow, flight((p, u) => place(groundAt(p), 1 - 0.35 * hop(u)), (u) => ({ opacity: 1 - 0.45 * hop(u) })), {
        duration: total - lead, delay: lead, easing: 'linear', fill: 'both',
      });
    }
  }

  // ── Comet head, sparks and smoke ──
  if (!reduced) {
    const fade = divEl(doc, { position: 'absolute', inset: '0', willChange: 'opacity' });
    const head = divEl(doc, { position: 'absolute', left: '0', top: '0', willChange: 'transform' });
    const streak = divEl(doc, {
      position: 'absolute',
      left: cq(-78),
      top: cq(-7),
      width: cq(84),
      height: cq(14),
      borderRadius: cq(8),
      background: `linear-gradient(90deg, ${alpha(color, 0)} 0%, ${alpha(color, 0.35)} 45%, ${alpha('#ffb35c', 0.85)} 85%, ${alpha(GOLD_SPEC, 0.95)} 100%)`,
      filter: `blur(${cq(1.6)})`,
    });
    const halo = divEl(doc, {
      position: 'absolute',
      left: cq(-34),
      top: cq(-34),
      width: cq(68),
      height: cq(68),
      borderRadius: '50%',
      background: `radial-gradient(circle closest-side, ${alpha('#ffcf8a', 0.75)} 0%, ${alpha(color, 0.45)} 38%, ${alpha(color, 0.12)} 70%, ${alpha(color, 0)} 100%)`,
    });
    const coreEl = divEl(doc, {
      position: 'absolute',
      left: cq(-11),
      top: cq(-11),
      width: cq(22),
      height: cq(22),
      borderRadius: '50%',
      background: `radial-gradient(circle, #ffffff 0 26%, ${GOLD_SPEC} 40%, ${GOLD_HI} 58%, ${alpha('#ffb35c', 0)} 74%)`,
    });
    head.appendChild(halo);
    head.appendChild(streak);
    head.appendChild(coreEl);
    fade.appendChild(head);

    // Smoke billowing off the trail, sparks shed from the head.
    const smokeLayer = divEl(doc, { position: 'absolute', inset: '0' });
    const sparkLayer = divEl(doc, { position: 'absolute', inset: '0' });
    over.appendChild(smokeLayer);
    over.appendChild(sparkLayer);
    over.appendChild(fade);
    const rand = rng(seedOf(squares.join('')));
    legs.forEach((leg, i) => {
      const n = Math.max(4, Math.round(leg.length / 34));
      for (let k = 1; k <= n; k++) {
        const u = k / (n + 1);
        const p = leg.at(ease(u));
        const t = legStart(i) + u * segMs;
        if (showSmoke) {
          const anchor = divEl(doc, { position: 'absolute', left: cq(p.x), top: cq(p.y) });
          const puff = smokePuff(doc, 32 + rand() * 18, smokeInk, tone === 'dark' ? 0.3 : 0.4);
          anchor.appendChild(puff);
          smokeLayer.appendChild(anchor);
          const dx = (rand() - 0.5) * 26;
          const dy = -18 - rand() * 22;
          void fx.run(puff, [
            { transform: 'translate(0, 0) scale(0.35)', opacity: 0 },
            { transform: `translate(${cq(dx * 0.2)}, ${cq(dy * 0.15)}) scale(0.8)`, opacity: 1, offset: 0.12 },
            { transform: `translate(${cq(dx * 0.6)}, ${cq(dy * 0.55)}) scale(1.4)`, opacity: 0.55, offset: 0.5 },
            { transform: `translate(${cq(dx)}, ${cq(dy)}) scale(2)`, opacity: 0 },
          ], { duration: 1700 + rand() * 600, delay: t + 30, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)', fill: 'forwards' });
        }
        if (k % 2 === 0 || n <= 4) {
          const anchor = divEl(doc, { position: 'absolute', left: cq(p.x), top: cq(p.y) });
          const spark = emberSpark(doc, 4 + rand() * 3);
          anchor.appendChild(spark);
          sparkLayer.appendChild(anchor);
          const a = rand() * Math.PI * 2;
          const v = 50 + rand() * 80;
          const life = 420 + rand() * 360;
          void fx.run(spark, ballistic(Math.cos(a) * v, Math.sin(a) * v - 40, 380, life, { endScale: 0.2, fadeTail: 0.6 }), {
            duration: life, delay: t, easing: 'linear', fill: 'forwards',
          });
        }
      }
    });
    // Landing bursts at every waypoint.
    squares.forEach((_sq, k) => {
      if (k === 0) return;
      const c = centers[k];
      const anchor = divEl(doc, { position: 'absolute', left: cq(c.x), top: cq(c.y + 8) });
      sparkLayer.appendChild(anchor);
      for (let j = 0; j < 7; j++) {
        const spark = emberSpark(doc, 4 + rand() * 4);
        anchor.appendChild(spark);
        const a = (-90 + (rand() - 0.5) * 170) * (Math.PI / 180);
        const v = 120 + rand() * 120;
        const life = 500 + rand() * 300;
        void fx.run(spark, ballistic(Math.cos(a) * v, Math.sin(a) * v, 560, life, { endScale: 0.25 }), {
          duration: life, delay: arrive(k) - 30, easing: 'linear', fill: 'forwards',
        });
      }
    });

    void fx.run(head, flight((p, _u, ang) => `translate(${cq(p.x)}, ${cq(p.y)}) rotate(${ang.toFixed(1)}deg)`), {
      duration: total - lead, delay: lead, easing: 'linear', fill: 'both',
    });
    // Ignite, then burn out after the last landing.
    void fx.run(fade, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: lead - 120, fill: 'backwards' });
    void fx.run(fade, [{ opacity: 1 }, { opacity: 0 }], { duration: 480, delay: total + 30, easing: 'ease-out', fill: 'forwards' });
  } else {
    for (const layer of [under, over]) {
      layer.style.opacity = '0';
      void fx.run(layer, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
    }
  }

  const done = reduced ? 200 : total + 520;
  const finished = fx.wait(done);
  let cleared: Promise<void> | null = null;
  return {
    finished,
    clear(durationMs = 400) {
      cleared ??= fx.retire(durationMs);
      return cleared;
    },
  };
}
