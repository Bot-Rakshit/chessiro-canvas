// Shared plumbing for the analysis overlays (attackWeb, heatmap, threatPulse,
// pathTrail). Not part of the public API.
//
// `Fx` is a per-effect lifetime tracker layered over the board-wide
// `ctx.scope`: everything it creates is also registered with the scope (so
// `broadcast.clear()` / `clearCinematics()` still tear it down), but it keeps
// its own list so a handle's `clear()` can retire just this effect.

import type { BroadcastContext } from '../context';
import { divEl, squareColRow } from '../context';
import { canAnimate, waitForAnimation } from '../../cinematics/motion';

import {
  EASE_OUT, EASE_BACK as EASE_SPRING, EASE_IN_OUT as EASE_INOUT, HUD_FONT as FONT,
  alpha, hot as tint,
} from '../style';

export { EASE_OUT, EASE_SPRING, EASE_INOUT, FONT, alpha, tint };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Board units (0..800) to container-width units. Needs a `container-type: size` ancestor (see `Fx.layer`). */
export const cq = (units: number): string => `${+(units * 0.125).toFixed(4)}cqw`;
/** Board units to percent of the board. */
export const pct = (units: number): string => `${+(units / 8).toFixed(4)}%`;

/** Board-space geometry of a square as percent strings. */
export function squareRect(sq: string, asWhite: boolean): { left: string; top: string; width: string; height: string } {
  const [c, r] = squareColRow(sq, asWhite);
  return { left: `${c * 12.5}%`, top: `${r * 12.5}%`, width: '12.5%', height: '12.5%' };
}

/** An absolutely-positioned box covering `sq`, optionally grown/shrunk by `inset` board units per side. */
export function squareBox(doc: Document, sq: string, asWhite: boolean, style: Partial<CSSStyleDeclaration> = {}, inset = 0): HTMLDivElement {
  const [c, r] = squareColRow(sq, asWhite);
  const el = divEl(doc, {
    position: 'absolute',
    left: pct(c * 100 + inset),
    top: pct(r * 100 + inset),
    width: pct(100 - inset * 2),
    height: pct(100 - inset * 2),
    pointerEvents: 'none',
    ...style,
  });
  return el;
}

/**
 * A keyframe set that plays one visual "window" inside a longer looping
 * cycle: invisible until `startMs`, runs `frames` across `durMs`, invisible
 * again for the rest of `cycleMs`. `frames[i].t` is 0..1 within the window.
 * The off-state keeps the neighbouring frame's other properties (so
 * transforms don't swim while hidden) and only zeroes opacity — or, with
 * `hide = false`, holds the first/last frame as-is (for real pieces).
 */
export function windowed(
  cycleMs: number,
  startMs: number,
  durMs: number,
  frames: Array<{ t: number } & Keyframe>,
  hide = true,
): Keyframe[] {
  const strip = (f: { t: number } & Keyframe): Keyframe => {
    const { t: _t, ...rest } = f;
    void _t;
    return rest;
  };
  const eps = 1e-4;
  const first = strip(frames[0]);
  const last = strip(frames[frames.length - 1]);
  const s = clamp01(startMs / cycleMs);
  const e = clamp01((startMs + durMs) / cycleMs);
  const out: Keyframe[] = [];
  const off = hide ? { opacity: 0 } : {};
  if (s > eps * 2) {
    out.push({ offset: 0, ...first, ...off });
    out.push({ offset: s - eps, ...first, ...off });
  }
  for (const f of frames) out.push({ offset: s + (e - s) * clamp01(f.t), ...strip(f) });
  if (e < 1 - eps * 2) {
    out.push({ offset: e + eps, ...last, ...off });
    out.push({ offset: 1, ...last, ...off });
  }
  let prev = 0;
  for (const k of out) {
    k.offset = Math.max(prev, Math.min(1, k.offset as number));
    prev = k.offset;
  }
  return out;
}

export type PlaneName = 'host' | 'underlay' | 'hud';

/** Lifetime tracker for one analysis effect. */
export class Fx {
  readonly doc: Document;
  private offs: Array<() => void> = [];
  private roots: HTMLDivElement[] = [];
  private retiring: Promise<void> | null = null;
  private exits: Array<(ms: number) => Promise<void> | void> = [];
  private disposed = false;
  private readonly epoch: number;

  constructor(readonly ctx: BroadcastContext, plane: PlaneName = 'host') {
    this.epoch = ctx.scope.epoch;
    const p = plane === 'host' ? ctx.host() : plane === 'underlay' ? ctx.underlay() : ctx.hud();
    this.doc = (p?.ownerDocument ?? (typeof document !== 'undefined' ? document : null)) as Document;
    this.plane = p;
  }

  /** The default plane host element (null when the board is not mounted). */
  readonly plane: HTMLDivElement | null;

  /** True when there is nowhere to draw. */
  get dead(): boolean {
    return !this.plane || !this.doc;
  }

  /**
   * A full-board layer on `plane` (default: this effect's plane). It is a CSS
   * size container, so `cqw` units inside scale with the board.
   */
  layer(zIndex?: number, plane?: PlaneName): HTMLDivElement | null {
    const parent = plane
      ? plane === 'host' ? this.ctx.host() : plane === 'underlay' ? this.ctx.underlay() : this.ctx.hud()
      : this.plane;
    if (!parent) return null;
    const root = divEl(this.doc, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none',
      containerType: 'size',
      contain: 'layout style',
    });
    if (zIndex !== undefined) root.style.zIndex = String(zIndex);
    this.own(this.ctx.scope.mount(parent, root));
    this.roots.push(root);
    return root;
  }

  /** Register a disposer with both the scope and this effect. */
  own(remove: () => void): () => void {
    this.offs.push(remove);
    return remove;
  }

  /** True once this effect was disposed or the whole scope was cleared under it. */
  get isDisposed(): boolean {
    return this.disposed || this.ctx.scope.epoch !== this.epoch;
  }

  /** Run a WAAPI animation; resolves when it settles. No-ops when unsupported. */
  run(el: Element, keyframes: Keyframe[] | PropertyIndexedKeyframes, options: KeyframeAnimationOptions): Promise<void> {
    if (this.isDisposed || !canAnimate(el)) return Promise.resolve();
    let anim: Animation;
    try {
      anim = el.animate(keyframes, options);
    } catch {
      return Promise.resolve();
    }
    this.own(this.ctx.scope.add(() => anim.cancel()));
    const total = (typeof options.duration === 'number' ? options.duration : 0) + (options.delay ?? 0);
    return waitForAnimation(anim, total);
  }

  /** Start an animation (typically infinite) and return it, tracked for teardown. */
  loop(el: Element, keyframes: Keyframe[] | PropertyIndexedKeyframes, options: KeyframeAnimationOptions): Animation | null {
    if (this.isDisposed || !canAnimate(el)) return null;
    try {
      const anim = el.animate(keyframes, options);
      this.own(this.ctx.scope.add(() => anim.cancel()));
      return anim;
    } catch {
      return null;
    }
  }

  /** Scope-aware delay. */
  wait(ms: number): Promise<void> {
    return this.ctx.scope.wait(ms);
  }

  timeout(fn: () => void, ms: number): void {
    this.own(this.ctx.scope.timeout(fn, ms));
  }

  /**
   * Register an exit beat that runs alongside the layer fade in `retire()` —
   * e.g. easing a rim light off a real piece so nothing pops at removal.
   */
  onExit(fn: (durationMs: number) => Promise<void> | void): void {
    this.exits.push(fn);
  }

  /** Fade every layer out, then remove. Idempotent. */
  retire(durationMs = 360): Promise<void> {
    if (this.retiring) return this.retiring;
    this.retiring = (async () => {
      if (!this.isDisposed && durationMs > 0 && (this.roots.length || this.exits.length)) {
        await Promise.all([
          ...this.roots.map((r) => (
            this.run(r, [{ opacity: 1 }, { opacity: 0 }], { duration: durationMs, easing: 'ease-out', fill: 'forwards' })
          )),
          ...this.exits.map((fn) => Promise.resolve().then(() => fn(durationMs)).catch(() => {})),
        ]);
      }
      this.dispose();
    })();
    return this.retiring;
  }

  /** Remove everything immediately. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const all = this.offs.splice(0);
    for (const d of all) {
      try { d(); } catch { /* ignore */ }
    }
    this.roots = [];
  }
}
