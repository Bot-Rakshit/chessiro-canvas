// Enclosures: trapped piece (attempt and recoil), mating net (the gold
// noose) and back-rank weakness (the ember fissure).

import type {
  BackRankOptions, MatingNetHandle, MatingNetOptions, PieceColor, Pieces, Square, TacticHandle, TrappedOptions,
} from '../../../types';
import type { BroadcastContext } from '../../context';
import { BOARD_UNITS, SQ, fileRank, isSquare, squareAt, uniqueId } from '../../context';
import { attackedSquares, pieceRays } from '../attacks';
import {
  type Frame, EASE_COMPRESS, EASE_GRAVITY, EASE_OUT, EASE_RECOVER, EASE_SWAY, EMBER, GOLD, GOLD_DEEP, GOLD_HI,
  GOLD_SPEC, UMBER_RGB, at, axis, bloom, fadeOut, flinch, frame, linear, plane, plaque, pool, pseudo, radial, rig,
  rimLight, rimsOff, shake, shudder, sparks, star, svg, tr,
} from './kit';
import { NOOP_TACTIC } from './pin';

type P = { x: number; y: number };
type Plane = { root: SVGSVGElement; defs: SVGDefsElement };

/** Squares of `color` attacked by `by` with `without` lifted off the board. */
function attackedBy(pieces: Pieces, by: PieceColor, without?: Square): Set<Square> {
  const board: Pieces = new Map(pieces);
  if (without) board.delete(without);
  const out = new Set<Square>();
  for (const [sq, p] of board) {
    if (p.color !== by) continue;
    for (const t of attackedSquares(sq, board)) out.add(t);
  }
  return out;
}

/** Pieces of `by` that attack `target` (with `without` lifted). */
function attackersOf(pieces: Pieces, by: PieceColor, target: Square, without?: Square): Square[] {
  const board: Pieces = new Map(pieces);
  if (without) board.delete(without);
  const out: Square[] = [];
  for (const [sq, p] of board) {
    if (p.color === by && attackedSquares(sq, board).includes(target)) out.push(sq);
  }
  return out;
}

/** Where the piece on `sq` could go, and which of those are sealed. */
export function escapeSquares(pieces: Pieces, sq: Square): { sealed: Square[]; open: Square[] } {
  const p = pieces.get(sq);
  if (!p) return { sealed: [], open: [] };
  const foe: PieceColor = p.color === 'w' ? 'b' : 'w';
  const hit = attackedBy(pieces, foe, sq);
  const dests: Square[] = [];
  if (p.role === 'p') {
    const [f0, r0] = fileRank(sq);
    const dir = p.color === 'w' ? 1 : -1;
    const one = squareAt(f0, r0 + dir);
    if (one && !pieces.has(one)) dests.push(one);
    for (const ray of pieceRays(sq, pieces)) for (const t of ray.squares) if (pieces.get(t)?.color === foe) dests.push(t);
  } else {
    for (const ray of pieceRays(sq, pieces)) for (const t of ray.squares) dests.push(t);
  }
  const sealed: Square[] = [];
  const open: Square[] = [];
  for (const t of dests) {
    if (pieces.get(t)?.color === p.color) sealed.push(t);
    else if (hit.has(t)) sealed.push(t);
    else open.push(t);
  }
  return { sealed, open };
}

/** A shaded pocket: walls of shade close in on a square. */
function pocket(f: Frame, pl: Plane, sq: Square, fill: string): SVGGElement {
  const { x, y } = at(f, sq);
  const g = svg(f, 'g', { transform: `translate(${x} ${y})` }, pl.root);
  const inner = svg(f, 'g', {}, g);
  inner.style.transformOrigin = '0px 0px';
  svg(f, 'rect', { x: -SQ / 2, y: -SQ / 2, width: SQ, height: SQ, fill }, inner);
  // A lit lip on the far (bottom-right) wall, a shaded one on the near wall.
  svg(f, 'path', { d: `M${-SQ / 2 + 3} ${SQ / 2 - 2} H ${SQ / 2 - 2} V ${-SQ / 2 + 3}`, fill: 'none', stroke: GOLD_HI, 'stroke-width': 1.2, 'stroke-opacity': 0.35 }, inner);
  svg(f, 'path', { d: `M${-SQ / 2 + 1} ${SQ / 2 - 3} V ${-SQ / 2 + 1} H ${SQ / 2 - 3}`, fill: 'none', stroke: `rgb(${UMBER_RGB})`, 'stroke-width': 3, 'stroke-opacity': 0.55 }, inner);
  g.style.opacity = '0';
  return g;
}

function pocketFill(f: Frame, pl: Plane): string {
  return radial(f, pl.defs, [[0, '#1c1208', 0.16], [0.55, '#1c1208', 0.3], [0.85, '#1c1208', 0.5], [1, '#1c1208', 0.62]], { r: '72%' });
}

/** Walls rise: the pocket closes in from outside the square. */
function closePocket(f: Frame, g: SVGGElement, delay: number): Promise<void> {
  const inner = g.firstElementChild as SVGGElement;
  void f.bag.play(g, [{ opacity: 0 }, { opacity: 1 }], { duration: f.reduced ? 1 : 260, delay: f.reduced ? 0 : delay, fill: 'both' });
  if (f.reduced) return Promise.resolve();
  return f.bag.play(inner, [
    { transform: 'scale(1.3)' },
    { transform: 'scale(0.97)', offset: 0.7, easing: EASE_RECOVER },
    { transform: 'scale(1)' },
  ], { duration: 420, delay, easing: EASE_GRAVITY, fill: 'both' });
}

/** A small domed brass stud that clinks into a sealed square. */
function stud(f: Frame, pl: Plane, p: P, delay: number, r = 7): void {
  const g = svg(f, 'g', { transform: `translate(${p.x} ${p.y})` }, pl.root);
  const sh = svg(f, 'ellipse', { cx: 2.5, cy: 3.5, rx: r * 1.3, ry: r * 0.8, fill: radial(f, pl.defs, [[0, '#1c1208', 0.6], [1, '#1c1208', 0]]) }, g);
  const head = svg(f, 'g', {}, g);
  head.style.transformOrigin = '0px 0px';
  svg(f, 'circle', { cx: 0, cy: 0, r: r + 1, fill: '#3a2610' }, head);
  svg(f, 'circle', { cx: 0, cy: 0, r, fill: radial(f, pl.defs, [[0, '#ffffff', 1], [0.2, GOLD_SPEC, 1], [0.55, GOLD_HI, 1], [0.85, GOLD, 1], [1, GOLD_DEEP, 1]], { cx: '36%', cy: '32%', r: '70%' }) }, head);
  if (f.reduced) return;
  g.style.opacity = '0';
  void f.bag.play(g, [{ opacity: 0 }, { opacity: 1 }], { duration: 80, delay, fill: 'both' });
  void f.bag.play(head, [
    { transform: 'translate(0px, -22px) scale(1.5)', easing: EASE_GRAVITY },
    { transform: 'translate(0px, 0px) scale(1.15, 0.85)', offset: 0.7, easing: EASE_RECOVER },
    { transform: 'translate(0px, 0px) scale(1)' },
  ], { duration: 320, delay, fill: 'both' });
  void f.bag.play(sh, [{ opacity: 0.1 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], { duration: 320, delay, fill: 'both' });
  void star(f, pl.root, { x: p.x - 2, y: p.y - 3 }, delay + 240, 9);
}

/** Shade that irises in around a square (hole stays lit), clipped to the board. */
function iris(f: Frame, pl: Plane, c: P, hole = 62, strength = 0.42): SVGCircleElement {
  const R = 1400;
  const h = hole / R;
  const fill = radial(f, pl.defs, [[0, '#1c1208', 0], [h, '#1c1208', 0], [h * 1.7, '#1c1208', strength * 0.75], [h * 2.6, '#1c1208', strength], [1, '#1c1208', strength]]);
  const clipId = uniqueId('tac-board-clip');
  const clip = svg(f, 'clipPath', { id: clipId, clipPathUnits: 'userSpaceOnUse' }, pl.defs);
  svg(f, 'rect', { x: 0, y: 0, width: BOARD_UNITS, height: BOARD_UNITS }, clip);
  const g = svg(f, 'g', { 'clip-path': `url(#${clipId})` }, pl.root);
  const el = svg(f, 'circle', { cx: c.x, cy: c.y, r: R, fill }, g);
  el.style.transformBox = 'fill-box';
  el.style.transformOrigin = 'center';
  el.style.opacity = '0';
  return el;
}

function closeIris(f: Frame, el: SVGCircleElement, delay: number, ms = 900, from = 2.6): Promise<void> {
  return f.bag.play(el, f.reduced
    ? [{ opacity: 1, transform: 'scale(1)' }, { opacity: 1, transform: 'scale(1)' }]
    : [{ opacity: 0, transform: `scale(${from})` }, { opacity: 1, transform: 'scale(1)' }],
  { duration: f.reduced ? 1 : ms, delay: f.reduced ? 0 : delay, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'both' });
}

// ── Trapped ──────────────────────────────────────────────────────────

export function trapped(ctx: BroadcastContext, square: Square, options: TrappedOptions = {}): TacticHandle {
  const f = frame(ctx, options.force);
  if (!f || !isSquare(square)) return NOOP_TACTIC;
  const V = at(f, square);
  const pieces = ctx.pieces();
  const flights = (options.flights ?? escapeSquares(pieces, square).sealed).filter((s) => isSquare(s) && s !== square);
  flights.sort((a, b) => axis(V, at(f, a)).len - axis(V, at(f, b)).len);
  const under = plane(f, 'under');
  const top = plane(f, 'host');
  const rV = rig(f, square);
  const rims: Array<Animation | null> = [];
  const fill = pocketFill(f, under);
  const shade = iris(f, under, V, 60, 0.38);
  // Try the nearest few exits in turn; every exit gets sealed.
  const tries = flights.slice(0, 4);
  const tryMs = 420;
  let t = 120;
  tries.forEach((sq, i) => {
    const T = at(f, sq);
    const u = axis(V, T);
    const tSeal = t + tryMs * 0.45;
    if (!f.reduced && rV.el) {
      void f.bag.play(rV.el, [
        { translate: '0px 0px', easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
        { translate: tr(f, u.ux * 7, u.uy * 7), offset: 0.45, easing: EASE_COMPRESS },
        { translate: tr(f, -u.ux * 2, -u.uy * 2), offset: 0.7, easing: EASE_SWAY },
        { translate: '0px 0px' },
      ], { duration: tryMs, delay: t, composite: 'add' });
    }
    if (!f.reduced && rV.glyph) {
      void f.bag.play(rV.glyph, [
        { rotate: '0deg' }, { rotate: `${(4 * u.ux).toFixed(2)}deg`, offset: 0.45 }, { rotate: `${(-1.4 * u.ux).toFixed(2)}deg`, offset: 0.7 }, { rotate: '0deg' },
      ], { duration: tryMs, delay: t, easing: EASE_SWAY });
    }
    void closePocket(f, pocket(f, under, sq, fill), tSeal - 60);
    if (!pieces.has(sq)) stud(f, top, T, tSeal);
    if (i === tries.length - 1) shake(f, 1.2, tSeal + 200, 180);
    t += tryMs + 60;
  });
  flights.slice(tries.length).forEach((sq, i) => {
    const d = t + i * 60;
    void closePocket(f, pocket(f, under, sq, fill), d);
    if (!pieces.has(sq)) stud(f, top, at(f, sq), d + 60, 6);
  });
  const tIris = t + Math.max(0, flights.length - tries.length) * 60 + 120;
  void closeIris(f, shade, tIris);
  rims.push(rimLight(f, rV, '#e0663a', tIris + 300, 0.7));
  if (!f.reduced && rV.glyph) {
    // Resigned: it settles lower on its base.
    void f.bag.play(rV.glyph, [{ scale: '1 1' }, { scale: '1.03 0.96' }], { duration: 700, delay: tIris + 400, easing: EASE_OUT, fill: 'both' });
  }
  let label: HTMLDivElement | null = null;
  if (options.label) label = plaque(f, square, options.label, tIris + 300);
  const ready = f.reduced ? Promise.resolve() : f.bag.wait(tIris + 900);
  return {
    ready,
    clear: (ms = 420) => fadeOut(f, [under.root, top.root, ...(label ? [label] : [])], ms, () => { rimsOff(rims); }),
  };
}

// ── Mating net ───────────────────────────────────────────────────────

export function matingNet(ctx: BroadcastContext, kingSquare: Square, options: MatingNetOptions = {}): MatingNetHandle {
  const f = frame(ctx, options.force);
  const noop: MatingNetHandle = { ...NOOP_TACTIC, cinch: () => Promise.resolve() };
  if (!f || !isSquare(kingSquare)) return noop;
  const pieces = ctx.pieces();
  const king = pieces.get(kingSquare);
  const color: PieceColor = king?.color ?? 'b';
  const foe: PieceColor = color === 'w' ? 'b' : 'w';
  const K = at(f, kingSquare);
  const [kf, kr] = fileRank(kingSquare);
  const box: Square[] = [];
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
    const s = squareAt(kf + df, kr + dr);
    if (s) box.push(s);
  }
  const hit = attackedBy(pieces, foe, kingSquare);
  const neighbours = box.filter((s) => s !== kingSquare);
  const sealed = neighbours.filter((s) => pieces.get(s)?.color === color || hit.has(s));
  const under = plane(f, 'under');
  const top = plane(f, 'host');
  const rK = rig(f, kingSquare);
  const rims: Array<Animation | null> = [];
  const fill = pocketFill(f, under);

  // Who holds each bar of the cage: faint threads of gold from the attackers.
  const threads = svg(f, 'g', {}, under.root);
  let t = 120;
  const covered = sealed.filter((s) => pieces.get(s)?.color !== color);
  covered.sort((a, b) => Math.atan2(at(f, a).y - K.y, at(f, a).x - K.x) - Math.atan2(at(f, b).y - K.y, at(f, b).x - K.x));
  const seen = new Set<string>();
  for (const s of covered) {
    const T = at(f, s);
    for (const a of attackersOf(pieces, foe, s, kingSquare)) {
      const key = `${a}${s}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const A = at(f, a);
      const u = axis(A, T);
      const line = svg(f, 'line', {
        x1: A.x + u.ux * 30, y1: A.y + u.uy * 30, x2: T.x, y2: T.y,
        stroke: GOLD_HI, 'stroke-width': 1.4, 'stroke-opacity': 0.6, 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 1',
      }, threads);
      if (!f.reduced) {
        line.style.strokeDashoffset = '1';
        void f.bag.play(line, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 360, delay: t, easing: EASE_OUT, fill: 'both' });
      }
    }
    void closePocket(f, pocket(f, under, s, fill), t + 200);
    if (!pieces.has(s)) stud(f, top, T, t + 260, 6);
    t += 110;
  }
  for (const s of sealed.filter((x) => pieces.get(x)?.color === color)) {
    void closePocket(f, pocket(f, under, s, fill), t);
    t += 60;
  }
  if (!f.reduced) {
    void f.bag.play(threads, [{ opacity: 1 }, { opacity: 0.55 }], { duration: 900, delay: t + 400, fill: 'forwards' });
  }

  // The noose: a braided gold rope around the king's box.
  const xs = box.map((s) => at(f, s).x);
  const ys = box.map((s) => at(f, s).y);
  const x0 = Math.min(...xs) - SQ / 2 + 5;
  const x1 = Math.max(...xs) + SQ / 2 - 5;
  const y0 = Math.min(...ys) - SQ / 2 + 5;
  const y1 = Math.max(...ys) + SQ / 2 - 5;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const w = x1 - x0;
  const h = y1 - y0;
  const g = svg(f, 'g', { transform: `translate(${cx} ${cy})` }, top.root);
  const rope = svg(f, 'g', {}, g);
  rope.style.transformOrigin = '0px 0px';
  const u = f.unit;
  const rect = (stroke: string, width: number, extra: Record<string, string | number> = {}) => svg(f, 'rect', {
    x: -w / 2, y: -h / 2, width: w, height: h, rx: 30, ry: 30, fill: 'none', stroke, 'stroke-width': (width * u).toFixed(2),
    'vector-effect': 'non-scaling-stroke', ...extra,
  }, rope);
  rect(`rgb(${UMBER_RGB})`, 12, { 'stroke-opacity': 0.18, transform: 'translate(3 5)' });
  rect('#3a2610', 7, { 'stroke-opacity': 0.9 });
  rect(GOLD, 5);
  rect(GOLD_DEEP, 5, { 'stroke-dasharray': `${(2.2 * u).toFixed(2)} ${(4.6 * u).toFixed(2)}`, 'stroke-opacity': 0.75 });
  rect(GOLD_SPEC, 1.6, { 'stroke-dasharray': `${(3.6 * u).toFixed(2)} ${(3.2 * u).toFixed(2)}`, 'stroke-opacity': 0.9, transform: 'translate(-0.6 -0.6)' });
  // The knot: a brass ferrule on the edge nearest the board's open middle.
  const toMid = { x: 400 - cx, y: 400 - cy };
  const horiz = Math.abs(toMid.x) * h > Math.abs(toMid.y) * w;
  const kx = horiz ? Math.sign(toMid.x || 1) * (w / 2) : 0;
  const ky = horiz ? 0 : Math.sign(toMid.y || 1) * (h / 2);
  const knot = svg(f, 'g', { transform: `translate(${kx} ${ky}) rotate(${horiz ? 90 : 0})` }, rope);
  const ferrule = linear(f, top.defs, [[0, GOLD_DEEP, 1], [0.35, GOLD_SPEC, 1], [0.6, GOLD_HI, 1], [1, GOLD_DEEP, 1]], { x1: 0, y1: 0, x2: 0, y2: 1 });
  svg(f, 'rect', { x: -11, y: -6.5, width: 22, height: 13, rx: 3, fill: '#3a2610' }, knot);
  svg(f, 'rect', { x: -10, y: -5.5, width: 20, height: 11, rx: 2.5, fill: ferrule }, knot);
  svg(f, 'line', { x1: -4, y1: -5.5, x2: -4, y2: 5.5, stroke: GOLD_DEEP, 'stroke-width': 0.8 }, knot);
  svg(f, 'line', { x1: 4, y1: -5.5, x2: 4, y2: 5.5, stroke: GOLD_DEEP, 'stroke-width': 0.8 }, knot);
  const tNoose = t + 120;
  if (f.reduced) {
    g.style.opacity = '1';
  } else {
    g.style.opacity = '0';
    void f.bag.play(g, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: tNoose, fill: 'both' });
    void f.bag.play(rope, [
      { transform: 'scale(1.5)', easing: EASE_GRAVITY },
      { transform: 'scale(0.95)', offset: 0.62, easing: EASE_RECOVER },
      { transform: 'scale(1.015)', offset: 0.82, easing: EASE_SWAY },
      { transform: 'scale(1)' },
    ], { duration: 720, delay: tNoose, fill: 'both' });
  }
  const tTight = tNoose + 720 * 0.62;
  shake(f, 2, tTight, 220);
  void shudder(f, rK, 3, 0, tTight, 340);
  const heat = pool(f, under, kingSquare, 'crimson', 70);
  void bloom(f, heat, tTight, { breathe: true });
  rims.push(rimLight(f, rK, '#e0663a', tTight, 0.8));
  if (!f.reduced) {
    // The rope breathes a hair tighter, like a held noose.
    f.bag.start(rope, [{ transform: 'scale(1)' }, { transform: 'scale(0.985)' }], { duration: 1900, delay: tNoose + 900, iterations: Infinity, direction: 'alternate', easing: EASE_SWAY });
  }
  let label: HTMLDivElement | null = null;
  if (options.label) label = plaque(f, kingSquare, options.label, tTight + 200);
  const entered = f.reduced ? Promise.resolve() : f.bag.wait(tNoose + 900);

  let cinched = false;
  const shadeAll = iris(f, under, K, 58, 0.48);
  const cinch = async (): Promise<void> => {
    if (cinched || f.bag.dead) return;
    cinched = true;
    const sx = (SQ - 4) / w;
    const sy = (SQ - 4) / h;
    const dx = K.x - cx;
    const dy = K.y - cy;
    void closeIris(f, shadeAll, 120, 800, 3);
    if (f.reduced) {
      rope.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
      return;
    }
    const anims = rope.getAnimations?.() ?? [];
    for (const a of anims) a.cancel();
    void f.bag.play(rope, [
      { transform: 'translate(0px, 0px) scale(1, 1)', easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
      { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${(sx * 0.93).toFixed(4)}, ${(sy * 0.93).toFixed(4)})`, offset: 0.7, easing: EASE_RECOVER },
      { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})` },
    ], { duration: 620, fill: 'forwards' });
    const hitAt = 620 * 0.7;
    shake(f, 4, hitAt, 320);
    void shudder(f, rK, 5, 0, hitAt, 420);
    void flinch(f, rK, 1, hitAt + 200);
    void sparks(f, top.root, { x: K.x, y: K.y + 40 }, { n: 8, delay: hitAt, dir: -90, spread: 200, speed: 50 });
    await f.bag.wait(1100);
  };
  const ready = entered.then(() => (options.cinch ? cinch() : undefined));
  return {
    ready,
    cinch,
    clear: (ms = 420) => fadeOut(f, [under.root, top.root, ...(label ? [label] : [])], ms, () => { rimsOff(rims); }),
  };
}

// ── Back rank ────────────────────────────────────────────────────────

export function backRank(ctx: BroadcastContext, color: PieceColor, options: BackRankOptions = {}): TacticHandle {
  const f = frame(ctx, options.force);
  if (!f || (color !== 'w' && color !== 'b')) return NOOP_TACTIC;
  const pieces = ctx.pieces();
  const rank = color === 'w' ? 0 : 7;
  let kingSq: Square | null = null;
  for (const [sq, p] of pieces) if (p.role === 'k' && p.color === color) kingSq = sq;
  if (!kingSq) return NOOP_TACTIC;
  const [kf] = fileRank(kingSq);
  const homeKing = squareAt(kf, rank) as Square;
  const K = at(f, homeKing);
  const fromFile = options.from === 'a' ? 0 : options.from === 'h' ? 7 : kf >= 4 ? 0 : 7;
  const edgeSq = squareAt(fromFile, rank) as Square;
  const E0 = at(f, edgeSq);
  const dir = axis(E0, K);
  const start = { x: E0.x - dir.ux * SQ * 0.5, y: E0.y - dir.uy * SQ * 0.5 };
  const end = { x: K.x - dir.ux * 18, y: K.y - dir.uy * 18 };
  const under = plane(f, 'under');
  const top = plane(f, 'host');
  const rK = rig(f, kingSq);
  const rims: Array<Animation | null> = [];

  // A jagged seam in the wood along the back rank, open toward the king.
  const pts: P[] = [start];
  const total = axis(start, end).len;
  // Irregular joinery crack: uneven steps, drifting offset, never a zigzag.
  let along = 0;
  let off = 0;
  let k = 0;
  while (along < total - 30) {
    k += 1;
    along += 16 + pseudo(k * 3.7) * 26;
    off = Math.max(-9, Math.min(9, off * 0.45 + (pseudo(k * 5.9) - 0.5) * 13));
    const s = Math.min(1, along / total);
    pts.push({ x: start.x + (end.x - start.x) * s - dir.uy * off, y: start.y + (end.y - start.y) * s + dir.ux * off });
  }
  pts.push(end);
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const crack = svg(f, 'g', {}, under.root);
  const glow = svg(f, 'path', { d, fill: 'none', stroke: EMBER, 'stroke-width': 16, 'stroke-opacity': 0.22, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 1' }, crack);
  svg(f, 'path', { d, fill: 'none', stroke: '#140a04', 'stroke-width': 6, 'stroke-opacity': 0.88, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 1' }, crack);
  const core = svg(f, 'path', { d, fill: 'none', stroke: EMBER, 'stroke-width': 2.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 1' }, crack);
  svg(f, 'path', { d, fill: 'none', stroke: '#ffd08a', 'stroke-width': 0.9, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 1' }, crack);
  const runMs = f.reduced ? 1 : 260 + total * 1.1;
  const t0 = 160;
  for (const p of Array.from(crack.children)) {
    if (f.reduced) continue;
    (p as SVGElement).style.strokeDashoffset = '1';
    void f.bag.play(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: runMs, delay: t0, easing: 'cubic-bezier(0.35, 0, 0.65, 1)', fill: 'both' });
  }
  // The burning tip of the crack, throwing sparks as it runs.
  if (!f.reduced) {
    const bead = svg(f, 'circle', { cx: 0, cy: 0, r: 6, fill: radial(f, top.defs, [[0, '#ffffff', 1], [0.3, '#ffd08a', 1], [0.7, EMBER, 0.6], [1, EMBER, 0]]) }, top.root);
    bead.style.opacity = '0';
    const frames: Keyframe[] = pts.map((p, i) => ({ transform: `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`, opacity: i === pts.length - 1 ? 0 : 1, offset: i / (pts.length - 1) }));
    void f.bag.play(bead, frames, { duration: runMs, delay: t0, easing: 'cubic-bezier(0.35, 0, 0.65, 1)' }).then(() => bead.remove());
    for (let i = 1; i < pts.length - 1; i += 2) {
      void sparks(f, top.root, pts[i], { n: 2, delay: t0 + runMs * (i / (pts.length - 1)), dir: -90, spread: 90, speed: 28 });
    }
  }
  const tHit = t0 + runMs;
  const heat = pool(f, under, kingSq, 'crimson', 75);
  void bloom(f, heat, tHit - 40, { breathe: true });
  shake(f, 2.2, tHit, 260);
  void flinch(f, rK, -dir.ux, tHit);
  void sparks(f, top.root, end, { n: 7, delay: tHit, dir: -90, spread: 160, speed: 52 });
  rims.push(rimLight(f, rK, '#e0663a', tHit, 0.8));
  if (!f.reduced) {
    // Banked coals: an irregular slow glow.
    f.bag.start(glow, [{ strokeOpacity: 0.22 }, { strokeOpacity: 0.34, offset: 0.3 }, { strokeOpacity: 0.18, offset: 0.65 }, { strokeOpacity: 0.22 }], { duration: 2900, delay: tHit + 300, iterations: Infinity, easing: EASE_SWAY });
    f.bag.start(core, [{ strokeOpacity: 1 }, { strokeOpacity: 0.72, offset: 0.45 }, { strokeOpacity: 1 }], { duration: 2300, delay: tHit + 300, iterations: Infinity, easing: EASE_SWAY });
    const smoulder = (k: number) => {
      f.bag.later(() => {
        const p = pts[1 + Math.floor(pseudo(k * 5.3) * (pts.length - 2))];
        void sparks(f, top.root, p, { n: 2, dir: -90, spread: 50, speed: 26 });
        smoulder(k + 1);
      }, 900 + pseudo(k * 1.3) * 900);
    };
    f.bag.later(() => smoulder(0), tHit + 600);
  }

  // The pawns in front of the king: a prison wall. Bronze seals on their
  // king-side edge.
  const fwd = color === 'w' ? 1 : -1;
  let ts = tHit - 200;
  for (let df = -1; df <= 1; df++) {
    const sq = squareAt(kf + df, rank + fwd);
    const p = sq ? pieces.get(sq) : undefined;
    if (!sq || !p || p.color !== color || p.role !== 'p') continue;
    const c = at(f, sq);
    const back = axis(c, at(f, squareAt(kf + df, rank) as Square));
    const bx = c.x + back.ux * (SQ / 2 - 3);
    const by = c.y + back.uy * (SQ / 2 - 3);
    const g = svg(f, 'g', { transform: `translate(${bx.toFixed(1)} ${by.toFixed(1)})` }, top.root);
    const bar = svg(f, 'g', {}, g);
    bar.style.transformOrigin = '0px 0px';
    const bronze = linear(f, top.defs, [[0, '#5a3a14', 1], [0.3, GOLD_HI, 1], [0.5, GOLD_SPEC, 1], [0.7, GOLD, 1], [1, '#4a2e10', 1]], { x1: 0, y1: 0, x2: 0, y2: 1 });
    svg(f, 'rect', { x: -33, y: -1, width: 70, height: 10, rx: 3, fill: `rgb(${UMBER_RGB})`, opacity: 0.3 }, bar);
    svg(f, 'rect', { x: -35, y: -4.5, width: 70, height: 9, rx: 2.5, fill: '#2e1c0a' }, bar);
    svg(f, 'rect', { x: -34, y: -3.6, width: 68, height: 7.2, rx: 2, fill: bronze }, bar);
    for (const rx of [-27, 27]) svg(f, 'circle', { cx: rx, cy: 0, r: 1.7, fill: '#3a2610' }, bar);
    if (!f.reduced) {
      g.style.opacity = '0';
      void f.bag.play(g, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: ts, fill: 'both' });
      void f.bag.play(bar, [{ transform: 'scale(0.1, 1)' }, { transform: 'scale(1.06, 1)', offset: 0.7, easing: EASE_RECOVER }, { transform: 'scale(1, 1)' }], { duration: 360, delay: ts, easing: EASE_OUT, fill: 'both' });
      void star(f, top.root, { x: bx + 20, y: by - 2 }, ts + 300, 9);
    }
    ts += 120;
  }
  let label: HTMLDivElement | null = null;
  if (options.label) label = plaque(f, squareAt(Math.round((kf + fromFile) / 2), rank) as Square, options.label, tHit + 200);
  const ready = f.reduced ? Promise.resolve() : f.bag.wait(Math.max(tHit, ts) + 700);
  return {
    ready,
    clear: (ms = 420) => fadeOut(f, [under.root, top.root, ...(label ? [label] : [])], ms, () => { rimsOff(rims); }),
  };
}
