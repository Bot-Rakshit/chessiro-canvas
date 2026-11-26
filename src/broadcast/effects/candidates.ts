// broadcast.candidates(): candidate moves drawn as gilded pen strokes.
//
// From the moving piece, each candidate is written onto the board like a
// calligraphic stroke in gold ink: a nib glint leads it, the line swells and
// thins with the pen's pressure and ends in a small pool of ink. The fresh
// ink is bright and wet, bleeds a touch into the board and dries to burnished
// gold. An engraved tag is set down at each target. Strokes are staggered and
// ranked (later candidates are finer and quieter).
//
//   underlay — the fine gilt ring around the origin square
//   host     — strokes and tags (strokes pass over pieces, seated by an umber
//              shadow so they read on light boards)

import type { CandidateTarget, CandidatesHandle, CandidatesOptions, Square } from '../../types';
import { boardSvg, docOf, isSquare, svgEl, uniqueId, type BroadcastContext } from '../context';
import { EASE_IN, alpha, at, centerOf, createLife, effectRoot, round } from './zones-kit';
import {
  UMBER_DEEP,
  giltGradient,
  giltLine,
  glintAlong,
  makePlaque,
  metalFor,
  plaqueGlint,
  plaqueIn,
  plaqueOut,
  type Metal,
  type Plaque,
} from './gilt';

const PEN_EASE = 'cubic-bezier(0.35, 0.1, 0.2, 1)';

const inert = (): CandidatesHandle => ({
  ready: Promise.resolve(),
  highlight: () => {},
  clear: () => Promise.resolve(),
});

interface P { x: number; y: number }

const quad = (a: P, c: P, b: P, t: number): P => ({
  x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
  y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y,
});

function quadLength(a: P, c: P, b: P): number {
  let len = 0;
  let prev = a;
  for (let i = 1; i <= 32; i++) {
    const p = quad(a, c, b, i / 32);
    len += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  return len;
}

/**
 * The outline of a pen stroke along a quadratic curve: thin where the nib
 * touches down, full in the body, easing off before a round pool of ink at
 * the end.
 */
function strokeOutline(a: P, c: P, b: P, width: number): string {
  const N = 36;
  const left: P[] = [];
  const right: P[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = quad(a, c, b, t);
    const dx = 2 * (1 - t) * (c.x - a.x) + 2 * t * (b.x - c.x);
    const dy = 2 * (1 - t) * (c.y - a.y) + 2 * t * (b.y - c.y);
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l;
    const ny = dx / l;
    const press = Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.08)), 0.55);
    const w = (width * (0.2 + 0.8 * press)) / 2 + (t > 0.9 ? ((t - 0.9) / 0.1) * width * 0.12 : 0);
    left.push({ x: p.x + nx * w, y: p.y + ny * w });
    right.push({ x: p.x - nx * w, y: p.y - ny * w });
  }
  const pts = left.concat(right.reverse());
  return `M${pts.map((p) => `${round(p.x)} ${round(p.y)}`).join('L')}Z`;
}

interface Arc {
  g: SVGGElement;
  d: string;
  length: number;
  width: number;
  metal: Metal;
  rest: number;
  tag: Plaque | null;
}

export function candidates(
  ctx: BroadcastContext,
  from: Square,
  targetsIn: CandidateTarget[],
  options: CandidatesOptions = {},
): CandidatesHandle {
  const doc = docOf(ctx);
  const host = ctx.host();
  const under = ctx.underlay() ?? host;
  const targets = (targetsIn ?? []).filter((t) => t && isSquare(t.to) && t.to !== from);
  if (!doc || !host || !under || !isSquare(from) || targets.length === 0) return inert();

  const life = createLife(ctx);
  const { scope } = life;
  const reduced = ctx.reduced(options.force);
  const base = metalFor(options.tone, options.color);
  const stagger = Math.max(0, options.staggerMs ?? 180);
  const D = Math.max(140, options.durationMs ?? 640);
  const ranked = options.ranked !== false;
  const pulse = options.pulse !== false && !reduced;
  const asWhite = ctx.asWhite();

  const hostRoot = effectRoot(doc, 'candidates');
  scope.mount(host, hostRoot);
  const underRoot = effectRoot(doc, 'candidates-origin');
  scope.mount(under, underRoot);
  const svg = boardSvg(doc);
  hostRoot.appendChild(svg);

  const F = centerOf(from, asWhite);
  const dirs = targets.map((t) => {
    const T = centerOf(t.to, asWhite);
    const dist = Math.hypot(T.x - F.x, T.y - F.y) || 1;
    return { T, dist, ux: (T.x - F.x) / dist, uy: (T.y - F.y) / dist };
  });
  let mx = dirs.reduce((s, d) => s + d.ux, 0);
  let my = dirs.reduce((s, d) => s + d.uy, 0);
  const ml = Math.hypot(mx, my);
  if (ml < 1e-3) {
    mx = 0;
    my = -1;
  } else {
    mx /= ml;
    my /= ml;
  }

  // ── Origin ring (underlay) ─────────────────────────────────────────
  const oSvg = boardSvg(doc);
  const oGrad = giltGradient(doc, oSvg, base);
  const R0 = 43;
  const ringD = `M${F.x} ${F.y - R0}A${R0} ${R0} 0 1 1 ${F.x - 0.01} ${F.y - R0}Z`;
  const ring = giltLine(doc, ringD, base, oGrad, 2.4);
  oSvg.appendChild(ring.g);
  underRoot.appendChild(oSvg);
  const ringLen = 2 * Math.PI * R0;
  if (!reduced) {
    for (const p of ring.reveal) {
      p.style.strokeDasharray = `${round(ringLen)} ${round(ringLen + 6)}`;
      void scope.animate(p, [{ strokeDashoffset: `${round(ringLen)}` }, { strokeDashoffset: '0' }], { duration: 520, easing: PEN_EASE, fill: 'backwards' });
    }
  }

  const arcs: Arc[] = [];
  const jobs: Promise<void>[] = [];

  dirs.forEach((d, i) => {
    const t = targets[i];
    const metal = t.tone || t.color ? metalFor(t.tone, t.color) : base;
    const rankF = ranked ? Math.max(0.55, 1 - i * 0.15) : 1;
    const rest = ranked ? Math.max(0.62, 1 - i * 0.12) : 1;
    const cross = mx * d.uy - my * d.ux;
    let sign = cross >= 0 ? 1 : -1;
    if (Math.abs(cross) < 0.12) sign = dirs.length === 1 ? 1 : (i % 2 === 0 ? 1 : -1);
    const bend = d.dist * (0.14 + 0.1 * Math.min(1, Math.abs(cross) * 1.5));
    const S = { x: F.x + d.ux * Math.min(40, d.dist * 0.3), y: F.y + d.uy * Math.min(40, d.dist * 0.3) };
    const E = { x: d.T.x - d.ux * Math.min(34, d.dist * 0.25), y: d.T.y - d.uy * Math.min(34, d.dist * 0.25) };
    const mid = { x: (S.x + E.x) / 2, y: (S.y + E.y) / 2 };
    const C = { x: mid.x - d.uy * bend * sign, y: mid.y + d.ux * bend * sign };
    const dpath = `M${round(S.x)} ${round(S.y)}Q${round(C.x)} ${round(C.y)} ${round(E.x)} ${round(E.y)}`;
    const L = quadLength(S, C, E);
    const W = 11 * rankF;
    const outline = strokeOutline(S, C, E, W);
    const delay = i * stagger + 160;

    const g = svgEl(doc, 'g');
    g.setAttribute('data-candidate-arc', t.to);
    g.style.opacity = String(rest);
    g.style.transition = 'opacity 420ms cubic-bezier(0.3, 0, 0.2, 1)';
    const gradId = giltGradient(doc, svg, metal);

    // The pen reveal: a fat centre-line stroke in a mask draws the stroke.
    const maskId = uniqueId('pen');
    const mask = svgEl(doc, 'mask', { id: maskId, maskUnits: 'userSpaceOnUse', x: -100, y: -100, width: 1000, height: 1000 });
    const penPath = svgEl(doc, 'path', { d: dpath, fill: 'none', 'stroke-width': round(W * 3), 'stroke-linecap': 'round' });
    penPath.style.stroke = '#ffffff';
    mask.appendChild(penPath);
    const defs = svg.querySelector('defs')!;
    defs.appendChild(mask);
    const ink = svgEl(doc, 'g', { mask: `url(#${maskId})` });

    const shadow = svgEl(doc, 'path', { d: outline, transform: 'translate(1.6 2.6)' });
    shadow.style.fill = UMBER_DEEP;
    const pool = svgEl(doc, 'circle', { cx: round(E.x), cy: round(E.y), r: round(W * 0.62) });
    pool.style.fill = `url(#${gradId})`;
    const poolShadow = svgEl(doc, 'circle', { cx: round(E.x + 1.6), cy: round(E.y + 2.6), r: round(W * 0.62) });
    poolShadow.style.fill = UMBER_DEEP;
    const body = svgEl(doc, 'path', { d: outline });
    body.style.fill = `url(#${gradId})`;
    body.style.stroke = 'rgba(40, 24, 8, 0.45)';
    body.style.strokeWidth = '0.7';
    const ridge = svgEl(doc, 'path', { d: dpath, fill: 'none', 'stroke-width': round(Math.max(0.7, W * 0.16)), 'stroke-linecap': 'round', transform: 'translate(-0.5 -0.8)' });
    ridge.style.stroke = alpha(metal.spec, 0.75);
    // Wet ink: bright and slightly spread while fresh, then it dries.
    const wet = svgEl(doc, 'path', { d: outline });
    wet.style.fill = alpha(metal.spec, 0.6);
    wet.style.opacity = '0';
    const bleed = svgEl(doc, 'path', { d: outline, fill: 'none' });
    bleed.style.stroke = alpha(metal.hi, 0.4);
    bleed.style.strokeWidth = '0';
    bleed.style.opacity = '0';
    ink.append(bleed, shadow, poolShadow, body, pool, ridge, wet);
    g.appendChild(ink);

    // The nib glint leading the stroke.
    const nib = svgEl(doc, 'g', { fill: 'none', 'stroke-linecap': 'round' });
    for (const [w, c] of [[W * 2.2, alpha(metal.spec, 0.35)], [W * 0.9, '#fffaf0']] as Array<[number, string]>) {
      const p = svgEl(doc, 'path', { d: dpath, 'stroke-width': round(w) });
      p.style.stroke = c;
      p.style.strokeDasharray = `0.1 ${round(L * 2)}`;
      p.style.opacity = '0';
      nib.appendChild(p);
      if (!reduced) {
        void scope.animate(p, [
          { strokeDashoffset: '0', opacity: 0 },
          { opacity: 1, offset: 0.06 },
          { opacity: 1, offset: 0.9 },
          { strokeDashoffset: `${round(-L)}`, opacity: 0 },
        ], { duration: D, delay, easing: PEN_EASE, fill: 'both' }).then(() => nib.remove());
      }
    }
    g.appendChild(nib);
    svg.appendChild(g);

    // Engraved tag: set on an empty target square itself; beside an
    // occupied one (on the far side from the stroke) so the piece shows.
    let tag: Plaque | null = null;
    if (t.label || t.detail) {
      const occupied = ctx.pieces().has(t.to);
      tag = makePlaque(doc, metal, 'center', 1.38);
      tag.set(t.label ?? t.detail ?? '', t.label ? t.detail : undefined);
      tag.wrap.setAttribute('data-candidate-tag', t.to);
      let ty = d.T.y + 6;
      if (occupied) {
        const below = d.uy >= -0.3 ? d.T.y + 58 <= 780 : d.T.y - 58 < 20;
        ty = below ? d.T.y + 58 : d.T.y - 58;
      }
      const x = Math.max(62, Math.min(738, d.T.x));
      tag.wrap.style.transform = at(x, ty);
      hostRoot.appendChild(tag.wrap);
      jobs.push(plaqueIn(scope, tag, reduced ? 0 : delay + Math.round(D * 0.82), reduced, d.uy < 0 ? 1 : -1));
    }

    if (reduced) {
      jobs.push(scope.animate(g as unknown as Element, [{ opacity: 0 }, { opacity: rest }], { duration: 160, fill: 'backwards' }));
    } else {
      penPath.style.strokeDasharray = `${round(L)} ${round(L + 20)}`;
      penPath.style.strokeDashoffset = '0';
      jobs.push(scope.animate(penPath, [{ strokeDashoffset: `${round(L)}` }, { strokeDashoffset: '0' }], { duration: D, delay, easing: PEN_EASE, fill: 'backwards' }));
      void scope.animate(wet, [
        { opacity: 0.9 },
        { opacity: 0.9, offset: 0.3 },
        { opacity: 0 },
      ], { duration: D + 900, delay, easing: 'cubic-bezier(0.3, 0, 0.4, 1)', fill: 'backwards' });
      void scope.animate(bleed, [
        { strokeWidth: '0', opacity: 0 },
        { strokeWidth: `${round(W * 0.45)}`, opacity: 1, offset: 0.35 },
        { strokeWidth: `${round(W * 0.7)}`, opacity: 0 },
      ], { duration: 900, delay: delay + Math.round(D * 0.55), easing: 'ease-out' });
      jobs.push(scope.wait(delay + D + 300));
      if (pulse) {
        const seg = Math.min(60, Math.max(22, L * 0.18));
        const gl = svgEl(doc, 'path', { d: dpath, fill: 'none', 'stroke-width': round(W * 0.7), 'stroke-linecap': 'round' });
        gl.style.stroke = alpha(metal.spec, 0.9);
        gl.style.strokeDasharray = `${round(seg)} ${round(L + seg)}`;
        gl.style.strokeDashoffset = `${round(seg)}`;
        gl.style.opacity = '0';
        ink.appendChild(gl);
        scope.start(gl, [
          { strokeDashoffset: `${round(seg)}`, opacity: 0 },
          { strokeDashoffset: `${round(seg)}`, opacity: 0, offset: 0.78 },
          { opacity: 1, offset: 0.82 },
          { opacity: 1, offset: 0.96 },
          { strokeDashoffset: `${round(-L)}`, opacity: 0 },
        ], { duration: 6400, delay: delay + D + 2000 + i * 700, iterations: Infinity, easing: 'linear' });
      }
    }
    arcs.push({ g, d: dpath, length: L, width: W, metal, rest, tag });
  });

  const ready = Promise.all(jobs).then(() => undefined);
  let cleared = false;

  const setOpacity = (arc: Arc, to: number) => {
    arc.g.style.opacity = String(to);
    if (arc.tag) {
      arc.tag.body.style.transition = 'opacity 420ms cubic-bezier(0.3, 0, 0.2, 1)';
      arc.tag.body.style.opacity = String(Math.max(0.35, to));
    }
  };

  return {
    ready,
    highlight: (index) => {
      if (cleared || life.dead()) return;
      arcs.forEach((arc, i) => {
        if (index === null || index === undefined) setOpacity(arc, arc.rest);
        else setOpacity(arc, i === index ? 1 : 0.22);
      });
      const chosen = index === null || index === undefined ? null : arcs[index];
      if (chosen && !reduced) {
        void glintAlong(scope, doc, chosen.g, chosen.d, chosen.length, chosen.metal, chosen.width * 0.9, 60, 900);
        if (chosen.tag) void plaqueGlint(scope, chosen.tag, 300);
      }
    },
    clear: (durationMs?: number) => {
      if (cleared) return Promise.resolve();
      cleared = true;
      if (life.dead()) return Promise.resolve();
      const ms = Math.max(0, durationMs ?? 420);
      if (ms === 0) {
        life.dispose();
        return Promise.resolve();
      }
      const t = reduced ? Math.min(ms, 200) : ms;
      const out: Promise<void>[] = [
        scope.animate(hostRoot, [{ opacity: 1 }, { opacity: 0 }], { duration: t, easing: EASE_IN, fill: 'forwards' }),
        scope.animate(underRoot, [{ opacity: 1 }, { opacity: 0 }], { duration: t, easing: EASE_IN, fill: 'forwards' }),
      ];
      if (!reduced) for (const a of arcs) if (a.tag) out.push(plaqueOut(scope, a.tag, Math.round(t * 0.7)));
      return Promise.all(out).then(() => life.dispose());
    },
  };
}
