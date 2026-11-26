// Shared runtime for the broadcast effects toolkit.
//
// Broadcast effects are plain imperative DOM/SVG + Web Animations API code —
// no React state per effect, no per-frame JS. Each effect module exports a
// function `(ctx: BroadcastContext, ...args) => Promise<void> | Handle` that
// builds its nodes, appends them to `ctx.host()`, animates them with
// `ctx.scope.animate(...)` and removes them when done. Everything an effect
// creates must go through `ctx.scope` so `clearCinematics()` can cancel it.

import type { Pieces, Square } from '../types';
import { canAnimate, prefersReducedMotion, waitForAnimation } from '../cinematics/motion';

export interface BroadcastContext {
  /**
   * Overlay host: an empty absolutely-positioned div covering the board's
   * squares (inset 0, pointer-events none, z-index 12 — above pieces,
   * teaching and cinematic overlays, below arrows-as-overlays and the
   * promotion dialog). Effects append their nodes here.
   */
  host: () => HTMLDivElement | null;
  /**
   * Tactical plane: same box as `host` but BELOW the pieces (z-index 1, above
   * the squares). Use it for fills, heatmaps, rays and ground glows that
   * should sit "on the board" with pieces drawn over them.
   */
  underlay: () => HTMLDivElement | null;
  /**
   * Screen-space plane covering the whole component (board + margin),
   * OUTSIDE the camera transform: it never zooms, tilts or shakes. Use it for
   * overlays that must stay fixed on screen while the camera moves. It is a
   * size container, so `cqw`/`cqh` units scale with the board.
   */
  hud: () => HTMLDivElement | null;
  /** Board root element — the camera's transform target. */
  root: () => HTMLDivElement | null;
  /**
   * Content container that holds squares, pieces and every layer (the
   * direct child of root). 3D effects may need to change its transform-style.
   */
  stage: () => HTMLDivElement | null;
  /** True when the board is oriented with white at the bottom. */
  asWhite: () => boolean;
  /** Current committed position. */
  pieces: () => Pieces;
  /** The DOM node of the piece currently on `square`, if any. */
  pieceEl: (square: string) => HTMLDivElement | null;
  /** Board size in CSS px (offsetWidth/Height — unaffected by camera transforms). */
  size: () => { width: number; height: number };
  /** True when the effect should degrade (user prefers reduced motion and !force). */
  reduced: (force?: boolean) => boolean;
  /** Lifetime tracker; `clearCinematics()` calls `scope.clear()`. */
  scope: EffectScope;
}

/**
 * Tracks everything an effect creates so it can all be torn down at once.
 * Every method is safe to call after `clear()` (it simply no-ops / resolves).
 */
export class EffectScope {
  private disposers = new Set<() => void>();
  private generation = 0;

  /** Register a disposer. Returns a function that runs it now and unregisters it. */
  add(dispose: () => void): () => void {
    let done = false;
    const run = () => {
      if (done) return;
      done = true;
      this.disposers.delete(run);
      try { dispose(); } catch { /* never let one effect break teardown */ }
    };
    this.disposers.add(run);
    return run;
  }

  /** Append `node` to `parent` and register its removal. Returns the remover. */
  mount<T extends Element>(parent: Element | null, node: T): () => void {
    if (!parent) return () => {};
    parent.appendChild(node);
    return this.add(() => node.remove());
  }

  /**
   * Run a WAAPI animation, tracked for cancellation. Resolves when it
   * finishes OR is cancelled (never rejects). With `fill: 'forwards'` the end
   * state is held until the element is removed or the animation cancelled.
   * Environments without WAAPI resolve immediately.
   */
  animate(el: Element, keyframes: Keyframe[] | PropertyIndexedKeyframes, options: KeyframeAnimationOptions): Promise<void> {
    if (!canAnimate(el)) return Promise.resolve();
    let anim: Animation;
    try {
      anim = el.animate(keyframes, options);
    } catch {
      return Promise.resolve();
    }
    const remove = this.add(() => anim.cancel());
    const total = (typeof options.duration === 'number' ? options.duration : 0)
      * (typeof options.iterations === 'number' && Number.isFinite(options.iterations) ? options.iterations : 1)
      + (options.delay ?? 0);
    if (options.iterations === Infinity) {
      // Infinite loops never finish; the caller holds them until clear.
      return Promise.resolve();
    }
    return waitForAnimation(anim, total).then(() => {
      // Keep fill:forwards animations alive (their end state matters) until
      // the node is removed; otherwise drop the disposer.
      if (options.fill !== 'forwards' && options.fill !== 'both') remove();
    });
  }

  /** Start an animation and return it (tracked) — for loops you stop yourself. */
  start(el: Element, keyframes: Keyframe[] | PropertyIndexedKeyframes, options: KeyframeAnimationOptions): Animation | null {
    if (!canAnimate(el)) return null;
    try {
      const anim = el.animate(keyframes, options);
      this.add(() => anim.cancel());
      return anim;
    } catch {
      return null;
    }
  }

  /** setTimeout that is cancelled by clear(). */
  timeout(fn: () => void, ms: number): () => void {
    const tid = setTimeout(() => {
      remove();
      fn();
    }, ms);
    const remove = this.add(() => clearTimeout(tid));
    return remove;
  }

  /** Promise-returning delay that resolves early if the scope is cleared. */
  wait(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const tid = setTimeout(() => {
        remove();
        resolve();
      }, ms);
      const remove = this.add(() => {
        clearTimeout(tid);
        resolve();
      });
    });
  }

  /** Incremented on every clear(); effects can compare to detect cancellation. */
  get epoch(): number {
    return this.generation;
  }

  /** Tear down everything: cancel animations, clear timers, remove nodes. */
  clear(): void {
    this.generation += 1;
    const all = Array.from(this.disposers);
    this.disposers.clear();
    for (const d of all) {
      try { d(); } catch { /* ignore */ }
    }
  }
}

// ── Geometry ─────────────────────────────────────────────────────────
//
// Board space: an 800×800 unit square (100 units per square), origin at the
// top-left as the viewer sees it. Use it as an SVG viewBox
// ("0 0 800 800", preserveAspectRatio="none") or divide by 8 for percent.

export const BOARD_UNITS = 800;
export const SQ = 100;

export function isSquare(sq: unknown): sq is Square {
  return typeof sq === 'string' && /^[a-h][1-8]$/.test(sq);
}

/** Visual column/row (0..7, top-left origin) of a square for the orientation. */
export function squareColRow(sq: string, asWhite: boolean): [number, number] {
  const f = sq.charCodeAt(0) - 97;
  const r = sq.charCodeAt(1) - 49;
  return [asWhite ? f : 7 - f, asWhite ? 7 - r : r];
}

/** Inverse of squareColRow. */
export function colRowSquare(col: number, row: number, asWhite: boolean): Square {
  const f = asWhite ? col : 7 - col;
  const r = asWhite ? 7 - row : row;
  return `${String.fromCharCode(97 + f)}${r + 1}` as Square;
}

/** Centre of a square in board units (0..800). */
export function squareCenter(sq: string, asWhite: boolean): { x: number; y: number } {
  const [c, r] = squareColRow(sq, asWhite);
  return { x: c * SQ + SQ / 2, y: r * SQ + SQ / 2 };
}

/** Centre of a square in percent of the board (0..100). */
export function squareCenterPct(sq: string, asWhite: boolean): { x: number; y: number } {
  const { x, y } = squareCenter(sq, asWhite);
  return { x: x / 8, y: y / 8 };
}

/** File (0..7) and rank (0..7) of a square, orientation-independent. */
export function fileRank(sq: string): [number, number] {
  return [sq.charCodeAt(0) - 97, sq.charCodeAt(1) - 49];
}

/** Square from file/rank indices, or null when off-board. */
export function squareAt(file: number, rank: number): Square | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${String.fromCharCode(97 + file)}${rank + 1}` as Square;
}

// ── DOM helpers ──────────────────────────────────────────────────────

export const SVG_NS = 'http://www.w3.org/2000/svg';

/** Create an SVG element with attributes. */
export function svgEl<K extends keyof SVGElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/** Full-board SVG in board units, ready to append to the host. */
export function boardSvg(doc: Document, extraStyle: Partial<CSSStyleDeclaration> = {}): SVGSVGElement {
  const svg = svgEl(doc, 'svg', {
    viewBox: `0 0 ${BOARD_UNITS} ${BOARD_UNITS}`,
    preserveAspectRatio: 'none',
    width: '100%',
    height: '100%',
  });
  Object.assign(svg.style, {
    position: 'absolute',
    inset: '0',
    overflow: 'visible',
    pointerEvents: 'none',
    ...extraStyle,
  });
  return svg;
}

/** Create a div with inline styles. */
export function divEl(doc: Document, style: Partial<CSSStyleDeclaration> = {}): HTMLDivElement {
  const el = doc.createElement('div');
  Object.assign(el.style, style);
  return el;
}

/** Process-unique id for SVG defs (gradients/filters) so boards never collide. */
let uid = 0;
export function uniqueId(prefix: string): string {
  uid += 1;
  return `cc-${prefix}-${uid}`;
}

/** Owner document of the host, falling back to the global document. */
export function docOf(ctx: BroadcastContext): Document | null {
  const host = ctx.host();
  if (host) return host.ownerDocument;
  return typeof document !== 'undefined' ? document : null;
}

/** Reduced-motion check shared by effects. */
export function shouldReduce(force?: boolean): boolean {
  return prefersReducedMotion() && !force;
}

/** Generic handle returned by persistent broadcast effects. */
export interface BroadcastHandle {
  /** Animate out and remove. Resolves when gone. */
  clear: (durationMs?: number) => Promise<void>;
}
