// Loose and overworked pieces: hanging (teetering on embers) and the
// overloaded defender (strained tethers that heat and can snap).

import type { HangingOptions, OverloadedHandle, OverloadedOptions, Square, TacticHandle } from '../../../types';
import type { BroadcastContext } from '../../context';
import { isSquare } from '../../context';
import {
  type Frame, type Wire, EASE_COMPRESS, EASE_OUT, EASE_RECOVER, EASE_SWAY, EMBER, GOLD, GOLD_HI, GOLD_SPEC, at, axis, bloom, extend,
  fadeOut, flinch, frame, plane, plaque, pool, pseudo, radial, rig, rimLight, rimsOff, shake, sparks, star, svg, tr,
  twang, validSquares, wire,
} from './kit';
import { NOOP_TACTIC } from './pin';

// ── Hanging ──────────────────────────────────────────────────────────

export function hanging(ctx: BroadcastContext, squares: Square | Square[], options: HangingOptions = {}): TacticHandle {
  const list = (Array.isArray(squares) ? squares : [squares]).filter((s) => isSquare(s));
  const f = frame(ctx, options.force);
  if (!f || list.length === 0) return NOOP_TACTIC;
  const under = plane(f, 'under');
  const rims: Array<Animation | null> = [];
  const shadowFill = radial(f, under.defs, [[0, '#1c1208', 0.55], [0.6, '#1c1208', 0.24], [1, '#1c1208', 0]]);
  list.forEach((sq, i) => {
    const c = at(f, sq);
    const delay = i * 140;
    const embers = pool(f, under, sq, 'ember', 70, 0.7);
    void bloom(f, embers, delay, { breathe: true, to: 0.95 });
    // A contact shadow that rocks with the piece: it is balanced on an edge.
    const sh = svg(f, 'ellipse', { cx: c.x, cy: c.y + 34, rx: 26, ry: 8, fill: shadowFill }, under.root);
    sh.style.transformBox = 'fill-box';
    sh.style.transformOrigin = 'center';
    void f.bag.play(sh, [{ opacity: 0 }, { opacity: 1 }], { duration: f.reduced ? 1 : 400, delay: f.reduced ? 0 : delay, fill: 'both' });
    const r = rig(f, sq);
    rims.push(rimLight(f, r, '#f08a4a', delay + 200, 0.6));
    if (f.reduced) return;
    const lift = 4;
    if (r.el) {
      void f.bag.play(r.el, [{ translate: '0px 0px' }, { translate: tr(f, 0, -lift) }], {
        duration: 520, delay, easing: EASE_OUT, fill: 'both', composite: 'add',
      });
    }
    // Irregular rocking: two rocks, a held breath, one more.
    const seq: Array<[number, number]> = [[0, 0], [0.12, 3.8], [0.26, -2.9], [0.38, 1.6], [0.48, -0.6], [0.56, 0], [0.74, 0], [0.84, 2.6], [0.93, -1.1], [1, 0]];
    const dur = 3600 + pseudo(i * 3.3) * 700;
    const sgn = i % 2 === 0 ? 1 : -1;
    if (r.glyph) {
      f.bag.start(r.glyph, seq.map(([o, a]) => ({ rotate: `${(a * sgn).toFixed(2)}deg`, offset: o, easing: EASE_SWAY })), {
        duration: dur, delay: delay + 300, iterations: Infinity,
      });
    }
    f.bag.start(sh, seq.map(([o, a]) => ({
      transform: `translate(${(a * sgn * 1.6).toFixed(2)}px, 0px) scale(${(1 - Math.abs(a) * 0.05).toFixed(3)}, 1)`,
      opacity: 1 - Math.abs(a) * 0.06,
      offset: o,
      easing: EASE_SWAY,
    })), { duration: dur, delay: delay + 300, iterations: Infinity });
    // Now and then a grain of ember drifts up past it.
    const rise = (k: number) => {
      f.bag.later(() => {
        void sparks(f, under.root, { x: c.x + (pseudo(k + i) - 0.5) * 40, y: c.y + 30 }, { n: 2, dir: -90, spread: 30, speed: 30 });
        rise(k + 1);
      }, 1500 + pseudo(k * 2.1 + i) * 1400);
    };
    rise(0);
  });
  let label: HTMLDivElement | null = null;
  if (options.label) label = plaque(f, list[0], options.label, 400);
  const ready = f.reduced ? Promise.resolve() : f.bag.wait(700 + (list.length - 1) * 140);
  return {
    ready,
    clear: (ms = 420) => fadeOut(f, [under.root, ...(label ? [label] : [])], ms, () => { rimsOff(rims); }),
  };
}

/** A brass eyelet screwed into an empty duty square: where the tether is tied. */
function eyelet(f: Frame, pl: { root: SVGSVGElement; defs: SVGDefsElement }, p: { x: number; y: number }, delay: number): void {
  const outer = svg(f, 'g', { transform: `translate(${p.x} ${p.y})` }, pl.root);
  const g = svg(f, 'g', {}, outer);
  g.style.transformOrigin = '0px 0px';
  svg(f, 'ellipse', { cx: 2.5, cy: 4, rx: 13, ry: 8, fill: radial(f, pl.defs, [[0, '#1c1208', 0.55], [1, '#1c1208', 0]]) }, g);
  const ring = radial(f, pl.defs, [[0, '#ffffff', 1], [0.25, GOLD_SPEC, 1], [0.6, GOLD_HI, 1], [1, GOLD, 1]], { cx: '35%', cy: '30%', r: '75%' });
  svg(f, 'circle', { cx: 0, cy: 0, r: 9, fill: '#3a2610' }, g);
  svg(f, 'circle', { cx: 0, cy: 0, r: 8, fill: ring }, g);
  svg(f, 'circle', { cx: 0, cy: 0, r: 3.4, fill: '#2a1a0a' }, g);
  if (f.reduced) return;
  g.style.opacity = '0';
  void f.bag.play(g, [{ opacity: 0, transform: 'translate(0px, -16px) scale(1.4)' }, { opacity: 1, transform: 'translate(0px, 0px) scale(1)' }], { duration: 300, delay, easing: 'cubic-bezier(0.45, 0, 0.9, 0.55)', fill: 'both' });
  void star(f, pl.root, { x: p.x - 2, y: p.y - 3 }, delay + 280, 9);
}

// ── Overloaded defender ──────────────────────────────────────────────

interface Tether {
  duty: Square;
  a: Wire; // defender → middle
  b: Wire; // duty → middle (its frame points back, so its slack is mirrored)
  mid: { x: number; y: number };
  loops: Array<Animation | null>;
  snapped: boolean;
}

export function overloaded(ctx: BroadcastContext, defender: Square, duties: Square[], options: OverloadedOptions = {}): OverloadedHandle {
  const list = (duties ?? []).filter((d) => d !== defender);
  const f = frame(ctx, options.force);
  if (!f || !validSquares([defender, ...list]) || list.length === 0) {
    return { ...NOOP_TACTIC, snap: () => Promise.resolve() };
  }
  const D = at(f, defender);
  const under = plane(f, 'under');
  const top = plane(f, 'host');
  const rD = rig(f, defender);
  const rims: Array<Animation | null> = [];
  const weight = pool(f, under, defender, 'umber', 70, 0.7);
  const key = pool(f, under, defender, 'gold', 57);
  void bloom(f, weight, 0, { to: 0.8 });
  void bloom(f, key, 0, { to: 0.75 });
  rims.push(rimLight(f, rD, GOLD_HI, 60));
  const cords = svg(f, 'g', {}, under.root);
  const tethers: Tether[] = list.map((duty, i) => {
    const T = at(f, duty);
    const mid = { x: (D.x + T.x) / 2, y: (D.y + T.y) / 2 };
    const sag = 14;
    const a = wire(f, cords, D, mid, { sag, width: 3.4, profile: 'end' }, under.defs);
    const b = wire(f, cords, T, mid, { sag, width: 3.4, profile: 'end' }, under.defs);
    if (!ctx.pieces().has(duty)) eyelet(f, top, T, 380 + i * 90);
    return { duty, a, b, mid, loops: [], snapped: false };
  });
  const tMeet = 160 + 420;
  tethers.forEach((t, i) => {
    const d = i * 90;
    void extend(f, t.a, 160 + d, 420, 1);
    void extend(f, t.b, 160 + d, 420, -1);
    void twang(f, t.a, tMeet + d, 0.55, 560);
    void twang(f, t.b, tMeet + d, -0.55, 560);
    void star(f, top.root, t.mid, tMeet + d, 12);
    if (!f.reduced) {
      // Under strain the cords heat from gold toward ember.
      for (const w of [t.a, t.b]) {
        void f.bag.play(w.strand, [{ stroke: GOLD }, { stroke: '#d9783a' }, { stroke: EMBER }], {
          duration: 3200, delay: tMeet + 400, easing: 'ease-in', fill: 'forwards',
        });
      }
      // A high, tight quiver (≈1 unit) — strings near their limit.
      const q = [0.002, 0.07, -0.06, 0.05, -0.07, 0.04, 0.002];
      t.loops.push(f.bag.start(t.a.sag, q.map((v) => ({ scale: `1 ${v}` })), { duration: 300 + i * 23, delay: tMeet + 600, iterations: Infinity }));
      t.loops.push(f.bag.start(t.b.sag, q.map((v) => ({ scale: `1 ${-v}` })), { duration: 300 + i * 23, delay: tMeet + 600, iterations: Infinity }));
    }
  });
  // The defender is pulled toward each duty in turn, ever so slightly faster.
  let strainLoop: Animation | null = null;
  if (!f.reduced && rD.el && tethers.length > 0) {
    const frames: Keyframe[] = [{ translate: '0px 0px', offset: 0 }];
    const n = tethers.length;
    tethers.forEach((t, i) => {
      const u = axis(D, at(f, t.duty));
      frames.push({ translate: tr(f, u.ux * 5, u.uy * 5), offset: (i + 0.45) / n, easing: EASE_SWAY });
      frames.push({ translate: '0px 0px', offset: (i + 0.9) / n, easing: EASE_SWAY });
    });
    frames.push({ translate: '0px 0px', offset: 1 });
    frames.forEach((k, i) => { if (!k.easing && i < frames.length - 1) k.easing = EASE_SWAY; });
    strainLoop = f.bag.start(rD.el, frames, { duration: 1500 * n, delay: tMeet + 500, iterations: Infinity, composite: 'add' });
  }
  // Friction sparks off the hottest cord now and then.
  const crackle = (k: number) => {
    f.bag.later(() => {
      const live = tethers.filter((t) => !t.snapped);
      if (live.length) {
        const t = live[k % live.length];
        void sparks(f, top.root, t.mid, { n: 3, dir: -90, spread: 120, speed: 30 });
      }
      crackle(k + 1);
    }, 1300 + pseudo(k * 1.7) * 900);
  };
  if (!f.reduced) f.bag.later(() => crackle(0), tMeet + 1200);
  let label: HTMLDivElement | null = null;
  if (options.label) {
    // Hang the plaque on the side away from the tethers.
    const dy = list.reduce((m, d) => m + (at(f, d).y - D.y), 0);
    label = plaque(f, defender, options.label, tMeet + 200, dy < 0 ? 'below' : 'above');
  }
  const ready = f.reduced ? Promise.resolve() : f.bag.wait(tMeet + 700 + list.length * 90);

  const snap = async (duty: Square): Promise<void> => {
    const t = tethers.find((x) => x.duty === duty && !x.snapped);
    if (!t || f.bag.dead) return;
    t.snapped = true;
    f.bag.cancel(t.loops);
    const T = at(f, duty);
    const rT = rig(f, duty);
    if (f.reduced) {
      for (const w of [t.a, t.b]) w.g.style.opacity = '0';
    } else {
      // Both ends whip back toward their anchors, coiling as they go.
      const whip = (w: Wire, s: number) => Promise.all([
        f.bag.play(w.grow, [{ scale: '1 1' }, { scale: '0.18 1' }], { duration: 460, easing: EASE_OUT, fill: 'forwards' }),
        f.bag.play(w.sag, [
          { scale: '1 0.002' }, { scale: `1 ${2.4 * s}`, offset: 0.3 }, { scale: `1 ${-1.2 * s}`, offset: 0.6 }, { scale: `1 ${0.8 * s}` },
        ], { duration: 460, easing: EASE_SWAY, fill: 'forwards' }),
        f.bag.play(w.g, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: 700, fill: 'forwards' }),
      ]);
      void whip(t.a, 1);
      void whip(t.b, -1);
      void sparks(f, top.root, t.mid, { n: 10, dir: -90, spread: 320, speed: 64 });
      void star(f, top.root, t.mid, 0, 18);
      shake(f, 2.4, 0, 260);
    }
    const heat = pool(f, under, duty, 'crimson', 78);
    void bloom(f, heat, 120, { breathe: true });
    rims.push(rimLight(f, rT, '#e0663a', 120, 0.8));
    void flinch(f, rT, T.x - D.x, 140);
    // The defender lurches toward what it still guards.
    if (strainLoop) f.bag.cancel([strainLoop]);
    strainLoop = null;
    const rest = tethers.find((x) => !x.snapped);
    if (!f.reduced && rD.el && rest) {
      const u = axis(D, at(f, rest.duty));
      await f.bag.play(rD.el, [
        { translate: '0px 0px', easing: EASE_COMPRESS },
        { translate: tr(f, u.ux * 9, u.uy * 9), offset: 0.3, easing: EASE_RECOVER },
        { translate: tr(f, -u.ux * 2, -u.uy * 2), offset: 0.65, easing: EASE_SWAY },
        { translate: '0px 0px' },
      ], { duration: 620, composite: 'add' });
    } else {
      await f.bag.wait(f.reduced ? 0 : 620);
    }
  };

  return {
    ready,
    snap,
    clear: (ms = 420) => fadeOut(f, [under.root, top.root, ...(label ? [label] : [])], ms, () => { rimsOff(rims); }),
  };
}
