// Converging / diverging force: fork (twin embers), double check
// (converging light) and the discovered attack (the curtain).

import type { DiscoveredAttackOptions, DoubleCheckOptions, ForkOptions, Square, TacticHandle } from '../../../types';
import type { BroadcastContext } from '../../context';
import { BOARD_UNITS } from '../../context';
import {
  type Frame, EASE_COMPRESS, EASE_GRAVITY, EASE_OUT, EASE_RECOVER, EASE_SWAY, EMBER, GOLD, GOLD_HI, GOLD_SPEC,
  UMBER_RGB, at, axis, beam, bloom, dust, fadeOut, flinch, frame, linear, motes, plane, plaque, pool, radial, rig,
  rimLight, rimsOff, shake, shudder, sparks, star, svg, tr, validSquares,
} from './kit';
import { NOOP_TACTIC } from './pin';

type P = { x: number; y: number };

/** Quadratic point. */
function q(a: P, c: P, b: P, t: number): P {
  const m = 1 - t;
  return { x: m * m * a.x + 2 * m * t * c.x + t * t * b.x, y: m * m * a.y + 2 * m * t * c.y + t * t * b.y };
}

/** A smouldering ember ring on the wood under a piece. */
function emberRing(f: Frame, p: { root: SVGSVGElement; defs: SVGDefsElement }, c: P): SVGGElement {
  const g = svg(f, 'g', { transform: `translate(${c.x} ${c.y + 8})` }, p.root);
  const mid = svg(f, 'g', {}, g);
  mid.style.transformOrigin = '0px 0px';
  const inner = svg(f, 'g', {}, mid);
  inner.style.transformOrigin = '0px 0px';
  const ring = radial(f, p.defs, [[0, EMBER, 0], [0.55, EMBER, 0], [0.74, '#f08a3e', 0.55], [0.84, '#ffcf8a', 0.7], [0.9, EMBER, 0.45], [1, '#a8261c', 0]]);
  svg(f, 'ellipse', { cx: 0, cy: 0, rx: 50, ry: 40, fill: ring }, inner);
  const core = radial(f, p.defs, [[0, '#ffb070', 0.3], [0.6, EMBER, 0.12], [1, EMBER, 0]]);
  svg(f, 'ellipse', { cx: 0, cy: 0, rx: 40, ry: 32, fill: core }, inner);
  g.style.opacity = '0';
  return g;
}

// ── Fork ─────────────────────────────────────────────────────────────

export function fork(ctx: BroadcastContext, forker: Square, targets: Square[], options: ForkOptions = {}): TacticHandle {
  const f = frame(ctx, options.force);
  const list = (targets ?? []).filter((t) => t !== forker);
  if (!f || !validSquares([forker, ...list]) || list.length === 0) return NOOP_TACTIC;
  const F = at(f, forker);
  const under = plane(f, 'under');
  const top = plane(f, 'host');
  const rF = rig(f, forker);
  const rims: Array<Animation | null> = [];
  const slam = options.slam !== false && !f.reduced;

  // The forker's weight: a deep contact shade and a warm key light.
  const weight = pool(f, under, forker, 'umber', 75, 0.7);
  const key = pool(f, under, forker, 'gold', 60);
  const tImpact = slam ? 430 : 0;

  if (slam && rF.el && rF.glyph) {
    // Mini-slam: crouch, rise toward the viewer, hang, drop, squash.
    void f.bag.play(rF.glyph, [
      { scale: '1 1', offset: 0, easing: EASE_COMPRESS },
      { scale: '1.05 0.93', offset: 0.14, easing: EASE_OUT },
      { scale: '1.16 1.16', offset: 0.5, easing: 'linear' },
      { scale: '1.17 1.17', offset: 0.64, easing: EASE_GRAVITY },
      { scale: '1 1', offset: 0.78, easing: EASE_COMPRESS },
      { scale: '1.12 0.86', offset: 0.84, easing: EASE_RECOVER },
      { scale: '0.98 1.03', offset: 0.93, easing: EASE_SWAY },
      { scale: '1 1', offset: 1 },
    ], { duration: tImpact / 0.78 });
    void f.bag.play(rF.el, [
      { translate: '0px 0px', offset: 0 },
      { translate: '0px 0px', offset: 0.14, easing: EASE_OUT },
      { translate: tr(f, 0, -10), offset: 0.5 },
      { translate: tr(f, 0, -11), offset: 0.64, easing: EASE_GRAVITY },
      { translate: '0px 0px', offset: 0.78 },
      { translate: '0px 0px', offset: 1 },
    ], { duration: tImpact / 0.78, composite: 'add' });
    shake(f, 3, tImpact, 280);
    void dust(f, under.root, under.defs, F, { n: 9, delay: tImpact, radius: 54 });
  }
  void bloom(f, weight, tImpact, { to: 0.9 });
  void bloom(f, key, tImpact, { to: 0.8 });
  rims.push(rimLight(f, rF, GOLD_HI, tImpact));

  // Filaments: gold at the forker, cooling to ember at each victim, bowed
  // away from the centre of the spread so they part like drawn strings.
  const pts = list.map((s) => at(f, s));
  const mean = pts.reduce((m, p) => ({ x: m.x + p.x / pts.length, y: m.y + p.y / pts.length }), { x: 0, y: 0 });
  const arcs = svg(f, 'g', {}, top.root);
  const tFly = tImpact + 60;
  const flyMs = f.reduced ? 0 : 420;
  const tHit = tFly + flyMs;
  const rings: SVGGElement[] = [];
  list.forEach((sq, i) => {
    const T = pts[i];
    const { nx, ny, len } = axis(F, T);
    const side = Math.sign((T.x - mean.x) * nx + (T.y - mean.y) * ny) || (i % 2 === 0 ? 1 : -1);
    const bow = Math.min(46, len * 0.2) * side;
    const c = { x: (F.x + T.x) / 2 + nx * bow, y: (F.y + T.y) / 2 + ny * bow };
    // Stop short of the victim's centre: the string ends at its foot rim.
    const end = q(F, c, T, 1 - 30 / Math.max(60, len));
    const start = q(F, c, T, 26 / Math.max(60, len));
    const d = `M${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${c.x.toFixed(1)} ${c.y.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
    const grad = linear(f, top.defs, [[0, GOLD_SPEC, 1], [0.35, GOLD_HI, 1], [0.75, '#ee8a40', 1], [1, EMBER, 1]], {
      gradientUnits: 'userSpaceOnUse', x1: start.x, y1: start.y, x2: end.x, y2: end.y,
    });
    const g = svg(f, 'g', {}, arcs);
    svg(f, 'path', { d, fill: 'none', stroke: `rgb(${UMBER_RGB})`, 'stroke-width': 7, 'stroke-opacity': 0.22, 'stroke-linecap': 'round', transform: 'translate(3 5)', pathLength: 1, 'stroke-dasharray': '1 1' }, g);
    svg(f, 'path', { d, fill: 'none', stroke: '#3a1a08', 'stroke-width': 4.6, 'stroke-opacity': 0.7, 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 1' }, g);
    svg(f, 'path', { d, fill: 'none', stroke: grad, 'stroke-width': 3, 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 1' }, g);
    svg(f, 'path', { d, fill: 'none', stroke: '#fff3c4', 'stroke-width': 0.9, 'stroke-opacity': 0.85, 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 1' }, g);
    for (const path of Array.from(g.children)) {
      if (f.reduced) continue;
      (path as SVGElement).style.strokeDashoffset = '1';
      void f.bag.play(path, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: flyMs, delay: tFly, easing: 'cubic-bezier(0.3, 0, 0.5, 1)', fill: 'both' });
    }
    // The ember bead that carries the strike.
    if (!f.reduced) {
      const bead = svg(f, 'circle', { cx: 0, cy: 0, r: 5.5, fill: radial(f, top.defs, [[0, '#ffffff', 1], [0.35, GOLD_SPEC, 1], [0.7, EMBER, 0.7], [1, EMBER, 0]]) }, arcs);
      bead.style.opacity = '0';
      const frames: Keyframe[] = [];
      for (let k = 0; k <= 10; k++) {
        const p = q(start, c, end, k / 10);
        frames.push({ transform: `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`, opacity: k === 10 ? 0 : 1, offset: k / 10 });
      }
      void f.bag.play(bead, frames, { duration: flyMs + 40, delay: tFly, easing: 'cubic-bezier(0.3, 0, 0.5, 1)' }).then(() => bead.remove());
    }
    // Strike: ring, sparks, shudder — all victims on the same frame.
    const ring = emberRing(f, under, T);
    rings.push(ring);
    void f.bag.play(ring, [{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 1 }], { duration: f.reduced ? 1 : 520, delay: f.reduced ? 0 : tHit - 40, easing: EASE_OUT, fill: 'both' });
    void f.bag.play(ring.firstElementChild, [
      { transform: 'scale(0.5)' },
      { transform: 'scale(1.1)', offset: 0.4 },
      { transform: 'scale(1)' },
    ], { duration: f.reduced ? 1 : 520, delay: f.reduced ? 0 : tHit - 40, easing: EASE_OUT, fill: 'both' });
    const rv = rig(f, sq);
    const u = axis(F, T);
    void shudder(f, rv, u.ux * 6, u.uy * 6, tHit, 420);
    void flinch(f, rv, u.ux, tHit);
    void sparks(f, top.root, { x: end.x, y: end.y }, { n: 6, delay: tHit, dir: (Math.atan2(u.uy, u.ux) * 180) / Math.PI, spread: 140, speed: 50 });
    rims.push(rimLight(f, rv, '#e0663a', tHit, 0.7));
  });
  shake(f, 3, tHit, 300);
  if (!f.reduced) {
    // Smoulder: a slow, irregular 4–8% breath — never a strobe.
    rings.forEach((ring, i) => {
      const inner = ring.firstElementChild?.firstElementChild as SVGGElement;
      f.bag.start(inner, [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0.86, transform: 'scale(0.985)', offset: 0.4 },
        { opacity: 0.95, transform: 'scale(1.01)', offset: 0.7 },
        { opacity: 1, transform: 'scale(1)' },
      ], { duration: 2300 + i * 370, delay: tHit + 600, iterations: Infinity, easing: EASE_SWAY });
    });
  }
  let label: HTMLDivElement | null = null;
  if (options.label) label = plaque(f, forker, options.label, tHit + 100);
  const ready = f.reduced ? Promise.resolve() : f.bag.wait(tHit + 650);
  return {
    ready,
    clear: (ms = 420) => fadeOut(f, [under.root, top.root, ...(label ? [label] : [])], ms, () => { rimsOff(rims); }),
  };
}

// ── Double check ─────────────────────────────────────────────────────

export function doubleCheck(ctx: BroadcastContext, king: Square, checkers: Square[], options: DoubleCheckOptions = {}): TacticHandle {
  const f = frame(ctx, options.force);
  const list = (checkers ?? []).filter((s) => s !== king);
  if (!f || !validSquares([king, ...list]) || list.length === 0) return NOOP_TACTIC;
  const K = at(f, king);
  const under = plane(f, 'under');
  const top = plane(f, 'host');
  const veil = svg(f, 'rect', { x: 0, y: 0, width: BOARD_UNITS, height: BOARD_UNITS, fill: `rgb(${UMBER_RGB})`, opacity: 0 }, under.root);
  const rK = rig(f, king);
  const rims: Array<Animation | null> = [];
  const heat = pool(f, under, king, 'crimson', 83);
  const tHit = f.reduced ? 0 : 760;
  void f.bag.play(veil, [{ opacity: 0 }, { opacity: 0.34 }], { duration: f.reduced ? 1 : 420, easing: EASE_OUT, fill: 'both' });
  for (const s of list) {
    const S = at(f, s);
    const b = beam(f, under.root, under.defs, S, K, { w0: 14, w1: 44, tone: 'gold' });
    motes(f, b, 6, 12);
    const rS = rig(f, s);
    rims.push(rimLight(f, rS, GOLD_HI, 80));
    // Both shafts land on the same frame whatever their length.
    void f.bag.play(b.grow, f.reduced
      ? [{ transform: 'scale(1, 1)' }, { transform: 'scale(1, 1)' }]
      : [{ transform: 'scale(0, 0.5)' }, { transform: 'scale(1, 1)' }],
    { duration: f.reduced ? 1 : tHit - 220, delay: f.reduced ? 0 : 220, easing: 'cubic-bezier(0.3, 0, 0.4, 1)', fill: 'both' });
    const u = axis(S, K);
    void sparks(f, top.root, { x: K.x - u.ux * 34, y: K.y - u.uy * 34 }, { n: 6, delay: tHit, dir: (Math.atan2(-u.uy, -u.ux) * 180) / Math.PI, spread: 130, speed: 54 });
  }
  // The flash where the two shafts meet.
  const flash = svg(f, 'circle', { cx: K.x, cy: K.y, r: 70, fill: radial(f, top.defs, [[0, '#ffffff', 0.9], [0.25, GOLD_SPEC, 0.6], [0.6, GOLD_HI, 0.18], [1, GOLD, 0]]) }, top.root);
  flash.style.transformBox = 'fill-box';
  flash.style.transformOrigin = 'center';
  flash.style.opacity = '0';
  flash.style.mixBlendMode = 'screen';
  if (!f.reduced) {
    void f.bag.play(flash, [
      { opacity: 0, transform: 'scale(0.3)' },
      { opacity: 1, transform: 'scale(0.9)', offset: 0.18 },
      { opacity: 0, transform: 'scale(1.3)' },
    ], { duration: 620, delay: tHit - 20, easing: EASE_OUT });
  }
  void bloom(f, heat, tHit, { breathe: true });
  shake(f, 5, tHit, 380);
  if (!f.reduced && rK.glyph) {
    // Two damped rocks: no single block or capture answers both.
    void f.bag.play(rK.glyph, [
      { rotate: '0deg', scale: '1 1', easing: EASE_COMPRESS },
      { rotate: '-8deg', scale: '1.04 0.94', offset: 0.12, easing: EASE_SWAY },
      { rotate: '6deg', scale: '1 1', offset: 0.3, easing: EASE_SWAY },
      { rotate: '-7deg', scale: '1.03 0.95', offset: 0.46, easing: EASE_SWAY },
      { rotate: '3.5deg', scale: '1 1', offset: 0.66, easing: EASE_SWAY },
      { rotate: '-1.2deg', offset: 0.84, easing: EASE_SWAY },
      { rotate: '0deg', scale: '1 1' },
    ], { duration: 1100, delay: tHit });
  }
  rims.push(rimLight(f, rK, '#e0663a', tHit, 0.9));
  let label: HTMLDivElement | null = null;
  if (options.label) label = plaque(f, king, options.label, tHit + 200);
  const ready = f.reduced ? Promise.resolve() : f.bag.wait(tHit + 1100);
  return {
    ready,
    clear: (ms = 420) => fadeOut(f, [under.root, top.root, ...(label ? [label] : [])], ms, () => { rimsOff(rims); }),
  };
}

// ── Discovered attack ────────────────────────────────────────────────

export function discoveredAttack(
  ctx: BroadcastContext,
  mover: Square,
  revealedFrom: Square,
  target: Square,
  options: DiscoveredAttackOptions = {},
): TacticHandle {
  const f = frame(ctx, options.force);
  if (!f || !validSquares([mover, revealedFrom, target])) return NOOP_TACTIC;
  const M = at(f, mover);
  const S = at(f, revealedFrom);
  const T = at(f, target);
  const check = options.check ?? ctx.pieces().get(target)?.role === 'k';
  const under = plane(f, 'under');
  const top = plane(f, 'host');
  const rS = rig(f, revealedFrom);
  const rT = rig(f, target);
  const rims: Array<Animation | null> = [];
  const tReveal = f.reduced ? 0 : Math.max(0, options.revealAtMs ?? 380);

  // A closed room: the wood falls into shade (the pieces keep their light).
  const veil = svg(f, 'rect', { x: 0, y: 0, width: BOARD_UNITS, height: BOARD_UNITS, fill: `rgb(${UMBER_RGB})`, opacity: 0 }, under.root);
  void f.bag.play(veil, [{ opacity: 0 }, { opacity: 0.4 }], { duration: f.reduced ? 1 : 320, easing: EASE_OUT, fill: 'both' });
  // Light leaking under the door: a hairline from the hidden piece to the mover.
  const leak = svg(f, 'line', {
    x1: S.x, y1: S.y, x2: M.x, y2: M.y, stroke: GOLD_HI, 'stroke-width': 1.6, 'stroke-opacity': 0.75, 'stroke-linecap': 'round',
  }, under.root);
  leak.style.opacity = '0';
  void f.bag.play(leak, f.reduced ? [{ opacity: 0 }, { opacity: 0 }] : [
    { opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 0.7, offset: 0.7 }, { opacity: 0 },
  ], { duration: Math.max(1, tReveal + 300), easing: 'linear', fill: 'forwards' });
  const keyPool = pool(f, under, revealedFrom, 'gold', 62);
  void bloom(f, keyPool, tReveal * 0.5, { to: 0.9 });

  // The door opens: a wedge of light floods the line onto the target.
  const shaft = beam(f, under.root, under.defs, S, T, { w0: 20, w1: 74, strength: 1.15 });
  motes(f, shaft, 14, 22);
  const L = axis(S, T).len;
  const ms = f.reduced ? 1 : 300 + L * 0.65;
  void f.bag.play(shaft.grow, f.reduced
    ? [{ transform: 'scale(1, 1)' }, { transform: 'scale(1, 1)' }]
    : [
      { transform: 'scale(0.05, 0.08)', opacity: 0 },
      { transform: 'scale(0.4, 0.5)', opacity: 1, offset: 0.25 },
      { transform: 'scale(1, 1)', opacity: 1 },
    ], { duration: ms, delay: tReveal, easing: 'cubic-bezier(0.22, 0.8, 0.3, 1)', fill: 'both' });
  rims.push(rimLight(f, rS, GOLD_HI, tReveal));
  const tHit = tReveal + ms * 0.72;
  const heat = pool(f, under, target, check ? 'crimson' : 'ember', 81);
  void bloom(f, heat, tHit, { breathe: true });
  void flinch(f, rT, T.x - S.x, tHit);
  const u = axis(S, T);
  void shudder(f, rT, u.ux * (check ? 6 : 4), u.uy * (check ? 6 : 4), tHit);
  void sparks(f, top.root, { x: T.x - u.ux * 36, y: T.y - u.uy * 36 }, { n: check ? 9 : 6, delay: tHit, dir: (Math.atan2(-u.uy, -u.ux) * 180) / Math.PI, spread: 140, speed: check ? 64 : 48 });
  void star(f, top.root, { x: T.x - u.ux * 26, y: T.y - u.uy * 26 - 6 }, tHit + 60, check ? 20 : 15);
  shake(f, check ? 4 : 2, tHit, check ? 340 : 240);
  rims.push(rimLight(f, rT, '#e0663a', tHit, 0.9));
  if (!f.reduced) {
    f.bag.start(shaft.body, [{ opacity: 1 }, { opacity: 0.8 }], { duration: 2400, delay: tHit + 500, direction: 'alternate', iterations: Infinity, easing: EASE_SWAY });
  }
  let label: HTMLDivElement | null = null;
  if (options.label) label = plaque(f, target, options.label, tHit + 150);
  const ready = f.reduced ? Promise.resolve() : f.bag.wait(tHit + 600);
  return {
    ready,
    clear: (ms2 = 480) => fadeOut(f, [under.root, top.root, ...(label ? [label] : [])], ms2, () => { rimsOff(rims); }),
  };
}

