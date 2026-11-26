// Line tactics: pin (the nail and the wire), skewer (the lance) and x-ray
// (light through warm glass).

import type { PinOptions, SkewerOptions, Square, TacticHandle, XrayOptions } from '../../../types';
import type { BroadcastContext } from '../../context';
import {
  type Frame, type Wire, EASE_COMPRESS, EASE_GRAVITY, EASE_OUT, EASE_RECOVER, EASE_SWAY, EMBER,
  GOLD, GOLD_DEEP, GOLD_HI, GOLD_SPEC, at, axis, beam, bloom, dust, extend, fadeOut, flinch, frame, glint, motes,
  plane, plaque, pool, radial, rig, rimLight, rimsOff, shake, shudder, sparks, star, svg, tr, twang, validSquares, wire,
} from './kit';

export const NOOP_TACTIC: TacticHandle = { ready: Promise.resolve(), clear: () => Promise.resolve() };

type P = { x: number; y: number };

/** Perpendicular to a→b pointing toward the board's open middle (the way to "freedom"). */
function freedom(a: P, b: P): { x: number; y: number } {
  const { nx, ny } = axis(a, b);
  const toMid = (400 - b.x) * nx + (400 - b.y) * ny;
  return toMid >= 0 ? { x: nx, y: ny } : { x: -nx, y: -ny };
}

/** Rotation (deg) that swings a wire's free end by `d` along `n`. */
function bendFor(w: Wire, n: P, d: number): number {
  const rad = (w.angle * Math.PI) / 180;
  const sign = Math.sign(-Math.sin(rad) * n.x + Math.cos(rad) * n.y) || 1;
  return (sign * Math.atan2(d, w.length) * 180) / Math.PI;
}

/** Grow a wire from its FAR end (the b side) toward its anchor. */
function extendFromEnd(f: Frame, w: Wire, delay: number, ms: number): Promise<void> {
  const L = w.length.toFixed(2);
  if (f.reduced) return Promise.resolve();
  void f.bag.play(w.sag, [{ scale: '1 1' }, { scale: '1 0.55' }], { duration: ms, delay, easing: 'linear', fill: 'both' });
  return f.bag.play(w.grow, [
    { transform: `translate(${L}px, 0px) scale(0, 1)` },
    { transform: 'translate(0px, 0px) scale(1, 1)' },
  ], { duration: ms, delay, easing: 'cubic-bezier(0.32, 0, 0.62, 1)', fill: 'both' });
}

/** A domed brass pin head driven into the pinned piece's foot. */
function nailHead(f: Frame, parent: Element, defs: SVGDefsElement, p: P): { g: SVGGElement; head: SVGGElement; shadow: SVGEllipseElement } {
  const g = svg(f, 'g', { transform: `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)})` }, parent);
  const shadowFill = radial(f, defs, [[0, '#1c1208', 0.7], [0.6, '#1c1208', 0.3], [1, '#1c1208', 0]]);
  const shadow = svg(f, 'ellipse', { cx: 3.5, cy: 5, rx: 15, ry: 9, fill: shadowFill }, g);
  shadow.style.transformBox = 'fill-box';
  shadow.style.transformOrigin = 'center';
  const head = svg(f, 'g', {}, g);
  head.style.transformOrigin = '0px 0px';
  const dome = radial(f, defs, [[0, '#ffffff', 1], [0.18, GOLD_SPEC, 1], [0.5, GOLD_HI, 1], [0.8, GOLD, 1], [1, GOLD_DEEP, 1]], { cx: '36%', cy: '32%', r: '70%' });
  svg(f, 'circle', { cx: 0, cy: 0, r: 10.5, fill: '#3a2610' }, head); // lacquered rim
  svg(f, 'circle', { cx: 0, cy: 0, r: 9.2, fill: dome }, head);
  svg(f, 'circle', { cx: 0, cy: 0, r: 9.2, fill: 'none', stroke: GOLD_DEEP, 'stroke-width': 0.8, 'stroke-opacity': 0.8 }, head);
  // Lathe rings: two faint concentric engravings.
  svg(f, 'circle', { cx: 0, cy: 0, r: 5.6, fill: 'none', stroke: GOLD_DEEP, 'stroke-width': 0.6, 'stroke-opacity': 0.45 }, head);
  svg(f, 'ellipse', { cx: -3.2, cy: -3.4, rx: 2.6, ry: 1.6, fill: '#ffffff', opacity: 0.85, transform: 'rotate(-35)' }, head);
  return { g, head, shadow };
}

// ── Pin ──────────────────────────────────────────────────────────────

export function pin(ctx: BroadcastContext, pinner: Square, pinned: Square, behind: Square, options: PinOptions = {}): TacticHandle {
  const f = frame(ctx, options.force);
  if (!f || !validSquares([pinner, pinned, behind])) return NOOP_TACTIC;
  const A = at(f, pinner);
  const B = at(f, pinned);
  const C = at(f, behind);
  const absolute = options.kind ? options.kind === 'absolute' : ctx.pieces().get(behind)?.role === 'k';
  const under = plane(f, 'under');
  const top = plane(f, 'host');
  const rPinner = rig(f, pinner);
  const rPinned = rig(f, pinned);
  const rBehind = rig(f, behind);

  // Light: a warm key pool under the pinner, heat under the shielded piece.
  const keyPool = pool(f, under, pinner, 'gold', 62);
  const heat = pool(f, under, behind, absolute ? 'crimson' : 'ember', 78);
  const wires = svg(f, 'g', {}, under.root);
  const w1 = wire(f, wires, A, B, { sag: 24, width: 3.8 }, under.defs);
  const w2 = wire(f, wires, C, B, { sag: 18, width: 3.8 }, under.defs);
  const fx = svg(f, 'g', {}, top.root);
  const foot = { x: B.x, y: B.y + 31 };
  const nail = nailHead(f, top.root, top.defs, foot);
  nail.g.style.opacity = '0';

  const L1 = axis(A, B).len;
  const L2 = axis(B, C).len;
  const ms1 = 150 + L1 * 0.5;
  const ms2 = 120 + L2 * 0.45;
  const t1 = 140;
  const tHit = t1 + ms1 + ms2;
  const tNail = tHit + 140;
  const rims: Array<Animation | null> = [];

  // 1. Anticipation: the pinner settles into the light.
  void bloom(f, keyPool, 0, { to: 0.85 });
  rims.push(rimLight(f, rPinner, GOLD_HI, 60));
  if (!f.reduced && rPinner.glyph) {
    void f.bag.play(rPinner.glyph, [
      { scale: '1 1', easing: EASE_COMPRESS },
      { scale: '1.04 0.95', offset: 0.45, easing: EASE_RECOVER },
      { scale: '1 1' },
    ], { duration: 300 });
  }
  // 2. The wire is thrown from the pinner through the pinned piece…
  void extend(f, w1, t1, ms1);
  void extendFromEnd(f, w2, t1 + ms1, ms2);
  // 3. …and bites into the piece behind.
  void bloom(f, heat, tHit - 40, { breathe: true });
  const u = axis(B, C);
  void shudder(f, rBehind, u.ux * 4, u.uy * 4, tHit);
  void sparks(f, fx, { x: C.x - u.ux * 34, y: C.y - u.uy * 34 }, { n: 5, delay: tHit, dir: (Math.atan2(-u.uy, -u.ux) * 180) / Math.PI, spread: 120, speed: 46 });
  // 4. Pulled taut with a twang.
  void twang(f, w1, tHit, 0.55, 700);
  void twang(f, w2, tHit, 0.55, 700);

  // 5. The nail: dropped, then tapped home twice.
  if (f.reduced) {
    nail.g.style.opacity = '1';
  } else {
    void f.bag.play(nail.g, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: tNail, fill: 'both' });
    void f.bag.play(nail.head, [
      { transform: 'translate(0px, -40px) scale(1.55)', easing: EASE_GRAVITY },
      { transform: 'translate(0px, 0px) scale(1.12, 0.86)', offset: 0.62, easing: EASE_RECOVER },
      { transform: 'translate(0px, -5px) scale(1.02)', offset: 0.72, easing: EASE_COMPRESS },
      { transform: 'translate(0px, 0px) scale(1.08, 0.9)', offset: 0.84, easing: EASE_RECOVER },
      { transform: 'translate(0px, 0px) scale(1)' },
    ], { duration: 560, delay: tNail, fill: 'both' });
    void f.bag.play(nail.shadow, [
      { transform: 'scale(1.8)', opacity: 0.15, easing: EASE_GRAVITY },
      { transform: 'scale(1)', opacity: 1, offset: 0.62 },
      { transform: 'scale(1.06)', opacity: 1 },
    ], { duration: 560, delay: tNail, fill: 'both' });
    const hit1 = tNail + 560 * 0.62;
    const hit2 = tNail + 560 * 0.84;
    shake(f, 1.6, hit1, 220);
    shake(f, 1.1, hit2, 180);
    void dust(f, under.root, under.defs, B, { n: 7, delay: hit1, radius: 40 });
    void star(f, fx, { x: foot.x - 3, y: foot.y - 4 }, hit2 + 40, 15);
    if (rPinned.glyph) {
      void f.bag.play(rPinned.glyph, [
        { scale: '1 1', easing: EASE_COMPRESS },
        { scale: '1.045 0.94', offset: 0.3, easing: EASE_RECOVER },
        { scale: '1 1' },
      ], { duration: 320, delay: hit1 });
    }
  }
  rims.push(rimLight(f, rBehind, absolute ? '#e0663a' : EMBER, tHit, 0.8));

  // 6. Strain toward freedom, yanked back by the wire.
  const n = freedom(A, B);
  const strainOnce = (delay: number, d = 6): Promise<void> => {
    if (f.reduced) return Promise.resolve();
    const k = [0, 0.55, 1, -0.4, 0.14, 0];
    const offs = [0, 0.38, 0.55, 0.64, 0.8, 1];
    const easing = [EASE_SWAY, 'cubic-bezier(0.3, 0, 0.7, 1)', EASE_COMPRESS, EASE_SWAY, EASE_SWAY, 'linear'];
    const ms = 1150;
    const jobs: Promise<void>[] = [];
    if (rPinned.el) {
      jobs.push(f.bag.play(rPinned.el, k.map((m, i) => ({
        translate: tr(f, n.x * d * m, n.y * d * m), offset: offs[i], easing: easing[i],
      })), { duration: ms, delay, composite: 'add' }));
    }
    if (rPinned.glyph) {
      const lean = 5.5 * n.x;
      void f.bag.play(rPinned.glyph, k.map((m, i) => ({ rotate: `${(lean * m).toFixed(2)}deg`, offset: offs[i], easing: easing[i] })), { duration: ms, delay });
    }
    for (const w of [w1, w2]) {
      const th = bendFor(w, n, d);
      void f.bag.play(w.bend, k.map((m, i) => ({ rotate: `${(th * m).toFixed(3)}deg`, offset: offs[i], easing: easing[i] })), { duration: ms, delay });
      void f.bag.play(w.sag, [
        { scale: '1 0.002', offset: 0 },
        { scale: '1 0.002', offset: 0.6 },
        { scale: '1 0.16', offset: 0.68, easing: EASE_SWAY },
        { scale: '1 -0.07', offset: 0.8, easing: EASE_SWAY },
        { scale: '1 0.002' },
      ], { duration: ms, delay });
    }
    // The yank: a tiny spark where the wire bites the pinned piece.
    void star(f, fx, { x: B.x + n.x * 6, y: B.y + n.y * 6 - 4 }, delay + ms * 0.62, 10);
    return Promise.all(jobs).then(() => undefined);
  };
  const tStrain = tNail + 900;
  const strain = options.strain !== false;
  const entrance = strain ? strainOnce(tStrain) : f.bag.wait(tNail + 600);
  void glint(f, w1, tNail + 300, 700);

  let label: HTMLDivElement | null = null;
  if (options.label) label = plaque(f, pinned, options.label, tNail + 200);

  // Held: a glint runs the wire now and then; the piece keeps testing it.
  const idle = (k: number) => {
    f.bag.later(() => {
      void glint(f, w1, 0, 760);
      f.bag.later(() => { void glint(f, w2, 0, 600); }, 560);
      if (strain && k % 2 === 0) void strainOnce(900, 5);
      idle(k + 1);
    }, 4200);
  };

  const ready = (f.reduced ? Promise.resolve() : entrance).then(() => { if (!f.bag.dead) idle(0); });
  return {
    ready,
    clear: (ms = 420) => fadeOut(f, [under.root, top.root, ...(label ? [label] : [])], ms, () => {
      rimsOff(rims);
      if (!f.reduced) {
        void f.bag.play(nail.head, [{ transform: 'translate(0px, 0px) scale(1)' }, { transform: 'translate(0px, -14px) scale(1.2)' }], { duration: ms, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
      }
    }),
  };
}

// ── Skewer ───────────────────────────────────────────────────────────

export function skewer(ctx: BroadcastContext, attacker: Square, front: Square, back: Square, options: SkewerOptions = {}): TacticHandle {
  const f = frame(ctx, options.force);
  if (!f || !validSquares([attacker, front, back])) return NOOP_TACTIC;
  const A = at(f, attacker);
  const B = at(f, front);
  const C = at(f, back);
  const under = plane(f, 'under');
  const top = plane(f, 'host');
  const rA = rig(f, attacker);
  const rB = rig(f, front);
  const rC = rig(f, back);
  const keyPool = pool(f, under, attacker, 'gold', 62);
  const heat = pool(f, under, back, 'crimson', 78);
  const lances = svg(f, 'g', {}, under.root);
  const w1 = wire(f, lances, A, B, { sag: 5, width: 5.2 }, under.defs);
  const w2 = wire(f, lances, B, C, { sag: 4, width: 5.2 }, under.defs);
  const fx = svg(f, 'g', {}, top.root);
  const u = axis(A, C);
  const n = freedom(A, B);
  const L1 = axis(A, B).len;
  const L2 = axis(B, C).len;
  const t1 = 180;
  const ms1 = 120 + L1 * 0.32;
  const hit1 = t1 + ms1;
  const t2 = hit1 + 300;
  const ms2 = 110 + L2 * 0.3;
  const hit2 = t2 + ms2;
  const rims: Array<Animation | null> = [];

  void bloom(f, keyPool, 0, { to: 0.85 });
  rims.push(rimLight(f, rA, GOLD_HI, 40));
  if (!f.reduced && rA.el) {
    // Draw back before the thrust.
    void f.bag.play(rA.el, [
      { translate: '0px 0px', easing: EASE_SWAY },
      { translate: tr(f, -u.ux * 6, -u.uy * 6), offset: 0.55, easing: 'cubic-bezier(0.5, 0, 1, 0.6)' },
      { translate: tr(f, u.ux * 3, u.uy * 3), offset: 0.8, easing: EASE_RECOVER },
      { translate: '0px 0px' },
    ], { duration: hit1 + 80, composite: 'add' });
  }
  void extend(f, w1, t1, ms1);
  // Strike the front piece.
  shake(f, 3, hit1, 260);
  void sparks(f, fx, { x: B.x - u.ux * 36, y: B.y - u.uy * 36 }, { n: 8, delay: hit1, dir: (Math.atan2(-u.uy, -u.ux) * 180) / Math.PI, spread: 150, speed: 60 });
  void shudder(f, rB, u.ux * 7, u.uy * 7, hit1, 300);
  // Forced aside: it slides off the line with friction and stays there.
  const aside = 24;
  if (options.shove !== false && !f.reduced && rB.el) {
    void f.bag.play(rB.el, [
      { translate: '0px 0px' },
      { translate: tr(f, n.x * aside * 1.06, n.y * aside * 1.06), offset: 0.7, easing: EASE_SWAY },
      { translate: tr(f, n.x * aside, n.y * aside) },
    ], { duration: 520, delay: hit1 + 140, easing: EASE_OUT, fill: 'forwards', composite: 'add' });
    if (rB.glyph) {
      void f.bag.play(rB.glyph, [
        { rotate: '0deg' },
        { rotate: `${(-7 * n.x).toFixed(2)}deg`, offset: 0.35 },
        { rotate: `${(2 * n.x).toFixed(2)}deg`, offset: 0.75 },
        { rotate: '0deg' },
      ], { duration: 640, delay: hit1 + 140, easing: EASE_SWAY });
    }
    void dust(f, under.root, under.defs, { x: B.x + n.x * aside, y: B.y + n.y * aside }, { n: 5, delay: hit1 + 380, radius: 30 });
  }
  // The lance runs on, through, into the prize behind.
  void extend(f, w2, t2, ms2);
  void twang(f, w1, hit1, 0.4, 420);
  void twang(f, w2, hit2, 0.5, 460);
  void bloom(f, heat, hit2 - 40, { breathe: true });
  void flinch(f, rC, u.ux, hit2);
  void shudder(f, rC, u.ux * 4, u.uy * 4, hit2);
  void star(f, fx, { x: C.x - u.ux * 30, y: C.y - u.uy * 30 }, hit2, 17);
  shake(f, 2, hit2, 220);
  rims.push(rimLight(f, rC, '#e0663a', hit2, 0.8));
  void glint(f, w2, hit2 + 300, 520);

  let label: HTMLDivElement | null = null;
  if (options.label) label = plaque(f, back, options.label, hit2 + 120);
  const idle = () => {
    f.bag.later(() => {
      void glint(f, w1, 0, 520);
      f.bag.later(() => { void glint(f, w2, 0, 460); }, 420);
      idle();
    }, 4600);
  };
  const ready = (f.reduced ? Promise.resolve() : f.bag.wait(hit2 + 700)).then(() => { if (!f.bag.dead) idle(); });
  return {
    ready,
    clear: (ms = 420) => fadeOut(f, [under.root, top.root, ...(label ? [label] : [])], ms, () => {
      rimsOff(rims);
      if (options.shove !== false && !f.reduced && rB.el) {
        // Slide the front piece home before the motion is cancelled.
        return f.bag.play(rB.el, [{ translate: '0px 0px' }, { translate: tr(f, -n.x * aside, -n.y * aside) }], {
          duration: ms, easing: EASE_SWAY, fill: 'forwards', composite: 'add',
        });
      }
      return undefined;
    }),
  };
}

// ── X-ray ────────────────────────────────────────────────────────────

export function xray(ctx: BroadcastContext, attacker: Square, through: Square, target: Square, options: XrayOptions = {}): TacticHandle {
  const f = frame(ctx, options.force);
  if (!f || !validSquares([attacker, through, target])) return NOOP_TACTIC;
  const A = at(f, attacker);
  const B = at(f, through);
  const C = at(f, target);
  const under = plane(f, 'under');
  const rA = rig(f, attacker);
  const rB = rig(f, through);
  const rC = rig(f, target);
  const keyPool = pool(f, under, attacker, 'gold', 60);
  const heat = pool(f, under, target, 'crimson', 73);
  const shaft = beam(f, under.root, under.defs, A, C, { w0: 18, w1: 52 });
  motes(f, shaft, 10, 14);
  const L = axis(A, C).len;
  const LB = axis(A, B).len;
  const ms = 360 + L * 0.7;
  const tB = 160 + ms * Math.sqrt(LB / L);
  const tHit = 160 + ms;
  const rims: Array<Animation | null> = [];

  void bloom(f, keyPool, 0, { to: 0.8 });
  rims.push(rimLight(f, rA, GOLD_HI, 40));
  void f.bag.play(shaft.grow, f.reduced
    ? [{ transform: 'scale(1, 1)', opacity: 1 }, { transform: 'scale(1, 1)', opacity: 1 }]
    : [{ transform: 'scale(0, 0.4)', opacity: 0.4 }, { transform: 'scale(1, 1)', opacity: 1 }],
  { duration: f.reduced ? 1 : ms, delay: f.reduced ? 0 : 160, easing: EASE_OUT, fill: 'both' });
  // The blocker turns to warm glass as the light reaches it.
  const glassTarget = (rB.glyph?.firstElementChild as HTMLElement | null) ?? rB.glyph;
  if (glassTarget) {
    void f.bag.play(glassTarget, [
      { opacity: 1, filter: 'sepia(0) brightness(1)' },
      { opacity: 0.4, filter: 'sepia(0.55) brightness(1.18)' },
    ], { duration: f.reduced ? 1 : 360, delay: f.reduced ? 0 : tB - 120, easing: EASE_OUT, fill: 'both' });
  }
  void bloom(f, heat, tHit - 40, { breathe: true });
  void flinch(f, rC, C.x - A.x, tHit);
  rims.push(rimLight(f, rC, '#e0663a', tHit, 0.8));
  if (!f.reduced) {
    f.bag.start(shaft.body, [{ opacity: 1 }, { opacity: 0.78 }], { duration: 2200, delay: tHit + 400, direction: 'alternate', iterations: Infinity, easing: EASE_SWAY });
  }
  let label: HTMLDivElement | null = null;
  if (options.label) label = plaque(f, through, options.label, tHit);
  const ready = f.reduced ? Promise.resolve() : f.bag.wait(tHit + 500);
  return {
    ready,
    clear: (ms2 = 420) => fadeOut(f, [under.root, ...(label ? [label] : [])], ms2, () => {
      rimsOff(rims);
      if (glassTarget && !f.reduced) {
        return f.bag.play(glassTarget, [{ opacity: 0.4, filter: 'sepia(0.55) brightness(1.18)' }, { opacity: 1, filter: 'sepia(0) brightness(1)' }], { duration: ms2, fill: 'forwards' });
      }
      return undefined;
    }),
  };
}

