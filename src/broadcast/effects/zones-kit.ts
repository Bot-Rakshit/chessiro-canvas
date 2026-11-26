// Shared building blocks for the zone family (zone, lockOn, corridor,
// candidates, velvetStage, coinDrop, cordon): lifetimes, the board-sized
// container trick and rectilinear union tracing. The physical materials
// (gold leaf, plaques, light, sparks, dust) live in ./gilt.ts.

import type { Square } from '../../types';
import {
  EffectScope,
  SQ,
  divEl,
  isSquare,
  squareColRow,
  type BroadcastContext,
} from '../context';

// ── Motion language ──────────────────────────────────────────────────

import { EASE_OUT as EASE_OUT_EXPO, EASE_BACK, parseColor, alpha, hot } from '../style';

/** Fast out, long settle — the default "lock" curve. */
export { EASE_OUT_EXPO, EASE_BACK, parseColor, alpha, hot };
/** Gentler overshoot for glides and morphs. */
export const EASE_GLIDE = 'cubic-bezier(0.34, 1.25, 0.64, 1)';
/** Accelerating exit. */
export const EASE_IN = 'cubic-bezier(0.55, 0, 0.75, 0.2)';
/** Symmetric ease for breathing loops. */
export const EASE_SINE = 'cubic-bezier(0.37, 0, 0.63, 1)';



// ── Lifetime ─────────────────────────────────────────────────────────

/**
 * A private scope per effect instance, registered as one disposer on the
 * board-wide `ctx.scope`. `broadcast.clear()` / `clearCinematics()` tear it
 * down through ctx.scope; `dispose()` tears it down early and unregisters, so
 * long broadcast sessions don't accumulate dead disposers.
 */
export interface Life {
  scope: EffectScope;
  dead: () => boolean;
  dispose: () => void;
}

export function createLife(ctx: BroadcastContext): Life {
  const scope = new EffectScope();
  let dead = false;
  const dispose = ctx.scope.add(() => {
    dead = true;
    scope.clear();
  });
  return { scope, dead: () => dead, dispose };
}

/** Run a WAAPI animation and remember it under `key`, cancelling the previous one. */
export class AnimSlots {
  private slots = new Map<string, Animation>();
  constructor(private scope: EffectScope) {}
  play(key: string, el: Element, frames: Keyframe[], options: KeyframeAnimationOptions): Animation | null {
    this.slots.get(key)?.cancel();
    const a = this.scope.start(el, frames, options);
    if (a) this.slots.set(key, a);
    else this.slots.delete(key);
    return a;
  }
  cancel(key: string): void {
    this.slots.get(key)?.cancel();
    this.slots.delete(key);
  }
}

// ── Containers ───────────────────────────────────────────────────────

/**
 * Board-sized root for one effect: inset 0, a CSS size container so `cqw`
 * scales type and strokes with the board.
 */
export function effectRoot(doc: Document, kind: string): HTMLDivElement {
  const el = divEl(doc, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none',
    containerType: 'size',
  } as Partial<CSSStyleDeclaration>);
  el.setAttribute('data-broadcast-effect', kind);
  return el;
}

/**
 * A one-square (12.5%) box anchored at the board's top-left. Because it is
 * exactly 100 board units wide, `translate(x%, y%)` on it moves it by x/y
 * BOARD UNITS — a compositor-only way to position things in board space that
 * still scales with the board.
 */
export function unitBox(doc: Document, extra: Partial<CSSStyleDeclaration> = {}): HTMLDivElement {
  return divEl(doc, {
    position: 'absolute',
    left: '0',
    top: '0',
    width: '12.5%',
    height: '12.5%',
    pointerEvents: 'none',
    ...extra,
  });
}

/** CSS translate for a unitBox placed at board-unit point (x, y). */
export function at(x: number, y: number, extra = ''): string {
  return `translate(${round(x)}%, ${round(y)}%)${extra ? ` ${extra}` : ''}`;
}

export function round(n: number): number {
  return Math.round(n * 100) / 100;
}

// ── Squares ──────────────────────────────────────────────────────────

export function validSquares(squares: readonly unknown[] | null | undefined): Square[] {
  const out: Square[] = [];
  const seen = new Set<string>();
  for (const s of squares ?? []) {
    if (isSquare(s) && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

/** Square centre in board units for the orientation. */
export function centerOf(sq: string, asWhite: boolean): { x: number; y: number } {
  const [c, r] = squareColRow(sq, asWhite);
  return { x: c * SQ + SQ / 2, y: r * SQ + SQ / 2 };
}

// ── Rectilinear union tracing ────────────────────────────────────────

export interface Pt { x: number; y: number }

export interface Island {
  /** Squares of this 4-connected island, in input order. */
  squares: Square[];
  /** Closed loops in board units: the outer boundary first, then holes. */
  loops: Pt[][];
  /** Bounding box in board units. */
  box: { x0: number; y0: number; x1: number; y1: number };
}

/**
 * Trace the union outline of a square set. Squares are grouped into
 * 4-connected islands (diagonal-only contact = separate islands); each island
 * yields its outer loop and any holes. Loops run with the region on their
 * right (clockwise on screen for outer loops), start at their top-left-most
 * vertex and contain corner vertices only.
 */
export function traceIslands(squares: Square[], asWhite: boolean): Island[] {
  const occ: number[] = new Array(64).fill(-1);
  const cells: Array<[number, number, Square]> = [];
  for (const sq of squares) {
    const [c, r] = squareColRow(sq, asWhite);
    if (occ[r * 8 + c] !== -1) continue;
    occ[r * 8 + c] = -2;
    cells.push([c, r, sq]);
  }
  const filled = (c: number, r: number) => c >= 0 && c < 8 && r >= 0 && r < 8 && occ[r * 8 + c] !== -1;

  // Islands by flood fill, numbered in input order so island 0 holds the
  // first square the caller passed.
  const islands: Island[] = [];
  for (const [c0, r0] of cells) {
    if (occ[r0 * 8 + c0] >= 0) continue;
    const id = islands.length;
    const stack: Array<[number, number]> = [[c0, r0]];
    occ[r0 * 8 + c0] = id;
    while (stack.length) {
      const [c, r] = stack.pop()!;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc;
        const nr = r + dr;
        if (filled(nc, nr) && occ[nr * 8 + nc] === -2) {
          occ[nr * 8 + nc] = id;
          stack.push([nc, nr]);
        }
      }
    }
    islands.push({ squares: [], loops: [], box: { x0: 800, y0: 800, x1: 0, y1: 0 } });
  }
  for (const [c, r, sq] of cells) {
    const isl = islands[occ[r * 8 + c]];
    isl.squares.push(sq);
    isl.box.x0 = Math.min(isl.box.x0, c * SQ);
    isl.box.y0 = Math.min(isl.box.y0, r * SQ);
    isl.box.x1 = Math.max(isl.box.x1, (c + 1) * SQ);
    isl.box.y1 = Math.max(isl.box.y1, (r + 1) * SQ);
  }

  // Directed boundary edges (grid vertices 0..8), region on the right.
  interface Edge { sx: number; sy: number; dx: number; dy: number; island: number; used: boolean }
  const byStart = new Map<number, Edge[]>();
  const all: Edge[] = [];
  const push = (sx: number, sy: number, dx: number, dy: number, island: number) => {
    const e: Edge = { sx, sy, dx, dy, island, used: false };
    all.push(e);
    const k = sy * 9 + sx;
    const list = byStart.get(k);
    if (list) list.push(e);
    else byStart.set(k, [e]);
  };
  for (const [c, r] of cells) {
    const id = occ[r * 8 + c];
    if (!filled(c, r - 1)) push(c, r, 1, 0, id);
    if (!filled(c + 1, r)) push(c + 1, r, 0, 1, id);
    if (!filled(c, r + 1)) push(c + 1, r + 1, -1, 0, id);
    if (!filled(c - 1, r)) push(c, r + 1, 0, -1, id);
  }

  for (const first of all) {
    if (first.used) continue;
    const pts: Pt[] = [];
    let e: Edge = first;
    // Guard: a loop can never be longer than the number of edges.
    for (let guard = 0; guard <= all.length; guard++) {
      e.used = true;
      pts.push({ x: e.sx, y: e.sy });
      const ex = e.sx + e.dx;
      const ey = e.sy + e.dy;
      if (ex === first.sx && ey === first.sy) break;
      const out = (byStart.get(ey * 9 + ex) ?? []).filter((o) => !o.used || o === first);
      if (out.length === 0) break;
      // Prefer the right turn at pinch vertices: it keeps hugging this
      // island's own cells so diagonal neighbours never merge loops.
      const right = { dx: -e.dy, dy: e.dx };
      const pick = out.find((o) => o.dx === right.dx && o.dy === right.dy)
        ?? out.find((o) => o.dx === e.dx && o.dy === e.dy)
        ?? out[0];
      if (pick === first) break;
      e = pick;
    }
    const loop = simplify(pts).map((p) => ({ x: p.x * SQ, y: p.y * SQ }));
    if (loop.length >= 4) islands[first.island].loops.push(rotateToTopLeft(loop));
  }
  // Outer loop first: the one whose top-left vertex is the island's.
  for (const isl of islands) {
    isl.loops.sort((a, b) => (a[0].y - b[0].y) || (a[0].x - b[0].x));
  }
  return islands;
}

function simplify(pts: Pt[]): Pt[] {
  const n = pts.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[(i - 1 + n) % n];
    const v = pts[i];
    const q = pts[(i + 1) % n];
    const collinear = (v.x - p.x) * (q.y - v.y) - (v.y - p.y) * (q.x - v.x) === 0;
    if (!collinear) out.push(v);
  }
  return out;
}

function rotateToTopLeft(loop: Pt[]): Pt[] {
  let best = 0;
  for (let i = 1; i < loop.length; i++) {
    if (loop[i].y < loop[best].y || (loop[i].y === loop[best].y && loop[i].x < loop[best].x)) best = i;
  }
  return loop.slice(best).concat(loop.slice(0, best));
}

/**
 * SVG path for a loop, offset `inset` units toward the region (negative =
 * outward) with circular corners of `radius`. Starts just past the first
 * corner so a stroke-dashoffset trace begins at the top-left. Returns the
 * exact path length for dash animation.
 */
export function loopPath(loop: Pt[], inset: number, radius: number): { d: string; length: number } {
  const n = loop.length;
  const dir = (a: Pt, b: Pt) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  };
  const pts = loop.map((v, i) => {
    const din = dir(loop[(i - 1 + n) % n], v);
    const dout = dir(v, loop[(i + 1) % n]);
    // Right-hand normal (region side) of each adjoining edge.
    return {
      x: v.x + inset * (-din.y - dout.y),
      y: v.y + inset * (din.x + dout.x),
      din,
      dout,
    };
  });
  const seg = (i: number) => Math.hypot(pts[(i + 1) % n].x - pts[i].x, pts[(i + 1) % n].y - pts[i].y);
  const rad = pts.map((_, i) => Math.max(0, Math.min(radius, seg(i) / 2, seg((i - 1 + n) % n) / 2)));
  let d = '';
  let length = 0;
  for (let k = 0; k <= n; k++) {
    const i = k % n;
    const p = pts[i];
    const r = rad[i];
    const a = { x: p.x - p.din.x * r, y: p.y - p.din.y * r };
    const b = { x: p.x + p.dout.x * r, y: p.y + p.dout.y * r };
    if (k === 0) {
      d += `M${round(b.x)} ${round(b.y)}`;
      continue;
    }
    d += `L${round(a.x)} ${round(a.y)}`;
    length += seg((i - 1 + n) % n) - rad[(i - 1 + n) % n] - r;
    if (r > 0) {
      const cross = p.din.x * p.dout.y - p.din.y * p.dout.x;
      d += `A${round(r)} ${round(r)} 0 0 ${cross > 0 ? 1 : 0} ${round(b.x)} ${round(b.y)}`;
      length += (Math.PI / 2) * r;
    }
  }
  return { d: `${d}Z`, length: Math.max(1, length) };
}

/** CSS `clip-path: polygon(evenodd, …)` (percent) covering every loop exactly. */
export function clipPolygon(islands: Island[]): string {
  const loops = islands.flatMap((i) => i.loops);
  if (loops.length === 0) return 'polygon(0 0)';
  const pct = (p: Pt) => `${round(p.x / 8)}% ${round(p.y / 8)}%`;
  const anchor = loops[0][0];
  const parts: string[] = [];
  loops.forEach((loop, li) => {
    for (const p of loop) parts.push(pct(p));
    parts.push(pct(loop[0]));
    // Zero-area bridge back to the shared anchor before the next loop.
    if (li > 0) parts.push(pct(anchor));
  });
  return `polygon(evenodd, ${parts.join(', ')})`;
}

/** Reveal paths by dash offset from `from` to `to` (fractions of `length`). */
export function dashFrames(length: number, from: number, to: number): Keyframe[] {
  return [
    { strokeDashoffset: `${round(length * from)}` },
    { strokeDashoffset: `${round(length * to)}` },
  ];
}

export function primeDash(paths: SVGPathElement[], length: number, offsetFrac: number): void {
  for (const p of paths) {
    p.style.strokeDasharray = `${round(length)} ${round(length + 4)}`;
    p.style.strokeDashoffset = `${round(length * offsetFrac)}`;
  }
}

