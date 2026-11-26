// True-3D "stage" for the cinematic camera — pure CSS 3D, no WebGL.
//
// The board root becomes the camera rig: its transform is a chain of
// registered custom properties (`--cc3d-pitch`, `--cc3d-yaw`, …) and every
// piece glyph reads the SAME properties to counter-rotate into an upright,
// camera-facing billboard. Animating one property on the root (WAAPI) moves
// the camera and keeps every standing piece facing the lens with zero
// per-frame JavaScript — no React renders, no rAF loops.
//
// Nothing here exists until a 3D method is called: the stylesheet, the
// property registrations, the slab and every attribute are created lazily and
// removed again by `flat()` / `reset()`, so idle and 2D boards pay nothing.
//
// Flattening rules: CSS 3D collapses into a plane at any ancestor with
// `overflow` other than visible, `opacity < 1`, `filter`, … or without
// `transform-style: preserve-3d`. While staged the root carries
// `data-cc3d`, and a scoped stylesheet opens the chain root → stage → pieces
// layer → piece → glyph (and the broadcast planes), forcing
// `overflow: visible` where the 2D board clips.

import type {
  CameraFlatOptions, CameraFlip3dOptions, CameraOrbitOptions, CameraStage3dOptions,
} from '../types';
import { canAnimate, prefersReducedMotion, waitForAnimation } from './motion';
import { EASE_CRANE, EASE_BACK as EASE_POP, EASE_OUT, parseColor } from '../broadcast/style';

// ── Motion language ──────────────────────────────────────────────────

// Crane (slow start, long glide), pop (overshoot as pieces stand) and
// expo-out come from the shared broadcast motion language.
export { EASE_CRANE, EASE_POP, EASE_OUT };
/** Accelerating ease-in (first half of a flip). */
const EASE_FLIP_IN = 'cubic-bezier(0.55, 0, 0.9, 0.4)';
/** Decelerating landing with a small overshoot (second half of a flip). */
const EASE_FLIP_OUT = 'cubic-bezier(0.12, 0.72, 0.3, 1.1)';

const DEFAULT_PITCH = 50;
const DEFAULT_ZOOM = 0.84;
const DEFAULT_THICKNESS = 34; // board units (a square is 100)
const DEFAULT_STAGE_MS = 1500;
const DEFAULT_FLAT_MS = 1100;
const DEFAULT_ORBIT_MS = 9000;
const DEFAULT_FLIP_MS = 1300;
const PERSPECTIVE_FACTOR = 2.3; // × board width
const STAND_MS = 620;

// ── Custom properties ────────────────────────────────────────────────

type Key = 'pitch' | 'yaw' | 'flip' | 'zoom' | 'lift' | 'panx' | 'pany' | 'dy' | 'stand';
type State = Record<Key, number>;

const IDENTITY: State = { pitch: 0, yaw: 0, flip: 0, zoom: 1, lift: 0, panx: 0, pany: 0, dy: 0, stand: 0 };

const VARS: Record<Key, { name: string; syntax: string; unit: string }> = {
  pitch: { name: '--cc3d-pitch', syntax: '<angle>', unit: 'deg' },
  yaw: { name: '--cc3d-yaw', syntax: '<angle>', unit: 'deg' },
  flip: { name: '--cc3d-flip', syntax: '<angle>', unit: 'deg' },
  zoom: { name: '--cc3d-zoom', syntax: '<number>', unit: '' },
  lift: { name: '--cc3d-lift', syntax: '<length>', unit: 'px' },
  panx: { name: '--cc3d-panx', syntax: '<length>', unit: 'px' },
  pany: { name: '--cc3d-pany', syntax: '<length>', unit: 'px' },
  dy: { name: '--cc3d-dy', syntax: '<length>', unit: 'px' },
  stand: { name: '--cc3d-stand', syntax: '<number>', unit: '' },
};
const KEYS = Object.keys(VARS) as Key[];

/**
 * The camera rig. Read right-to-left: pan the focus point to the pivot,
 * scale, spin around the table (yaw), tilt (pitch), flip over the screen's
 * vertical axis, dolly toward the lens, project, then nudge in screen space.
 */
const CHAIN = [
  'translateY(var(--cc3d-dy))',
  'perspective(var(--cc3d-persp))',
  'translateZ(var(--cc3d-lift))',
  'rotateY(var(--cc3d-flip))',
  'rotateX(var(--cc3d-pitch))',
  'rotateZ(var(--cc3d-yaw))',
  'scale3d(var(--cc3d-zoom), var(--cc3d-zoom), var(--cc3d-zoom))',
  'translate(var(--cc3d-panx), var(--cc3d-pany))',
].join(' ');

function explicitChain(s: State, persp: number): string {
  return `translateY(${s.dy}px) perspective(${persp}px) translateZ(${s.lift}px) rotateY(${s.flip}deg) `
    + `rotateX(${s.pitch}deg) rotateZ(${s.yaw}deg) scale3d(${s.zoom}, ${s.zoom}, ${s.zoom}) `
    + `translate(${s.panx}px, ${s.pany}px)`;
}

const fmt = (k: Key, v: number): string => `${Math.round(v * 1000) / 1000}${VARS[k].unit}`;

// The stand-up billboard: the glyph pivots on its base (88% down the image),
// slides that base back to just below the square centre, then undoes the
// camera's yaw and pitch so it faces the lens. Scaled by --cc3d-stand
// (0 = lying flat, 1 = upright) so the transition is one property.
const STYLE_TEXT = `
[data-cc3d]{transform-style:preserve-3d}
[data-cc3d]>[data-cc-stage],[data-cc3d] [data-cc-pieces],[data-cc3d] [data-cc-piece],[data-cc3d] [data-cc-glyph],
[data-cc3d] [data-broadcast-underlay],[data-cc3d] [data-broadcast-host],[data-cc3d] [data-cc3d-pillars]{transform-style:preserve-3d}
[data-cc3d]>[data-cc-stage],[data-cc3d] [data-cc-pieces]{overflow:visible!important}
[data-cc3d-stand] [data-cc-glyph]>*{transform-origin:50% 88%;transform:translateY(calc(-31% * var(--cc3d-stand))) rotateZ(calc(var(--cc3d-yaw) * -1 * var(--cc3d-stand))) rotateX(calc(var(--cc3d-pitch) * -1 * var(--cc3d-stand))) scale(calc(1 - .03 * var(--cc3d-stand)));filter:drop-shadow(0 1px 1.2px rgba(0,0,0,.28))}
[data-cc3d-stand] [data-cc-piece]::before{content:"";position:absolute;left:17%;top:24%;width:66%;height:66%;border-radius:50%;pointer-events:none;background:radial-gradient(closest-side,rgba(0,0,0,.55),rgba(0,0,0,.26) 48%,rgba(0,0,0,.08) 78%,rgba(0,0,0,0));opacity:calc(var(--cc3d-stand) * var(--cc3d-cs, 1));transform:translateZ(.6px)}
`;

const styledRoots = new WeakSet<Node>();
function injectStyle(root: HTMLElement): void {
  const node = root.getRootNode?.() ?? root.ownerDocument;
  if (styledRoots.has(node)) return;
  const doc = root.ownerDocument;
  const style = doc.createElement('style');
  style.setAttribute('data-cc3d-style', '');
  style.textContent = STYLE_TEXT;
  // Works inside shadow roots too: styles go next to the board.
  const target = (node as ShadowRoot).host ? (node as ShadowRoot) : (doc.head ?? doc.documentElement);
  target.appendChild(style);
  styledRoots.add(node);
}

const registeredWindows = new WeakSet<object>();
/** Register the rig's properties (typed, so they interpolate). False when unsupported. */
function registerProps(win: (Window & typeof globalThis) | null): boolean {
  const css = (win as unknown as { CSS?: { registerProperty?: (d: PropertyDefinition) => void } } | null)?.CSS;
  if (!win || !css || typeof css.registerProperty !== 'function') return false;
  if (registeredWindows.has(win)) return true;
  for (const k of KEYS) {
    try {
      css.registerProperty({
        name: VARS[k].name,
        syntax: VARS[k].syntax,
        inherits: true,
        initialValue: fmt(k, IDENTITY[k]),
      });
    } catch {
      // Already registered (another bundle copy, hot reload) — fine.
    }
  }
  registeredWindows.add(win);
  return true;
}

// ── Colour helpers ───────────────────────────────────────────────────

export { parseColor };

/** Multiply a colour toward black (f < 1) or mix toward white (f > 1). */
export function shade(rgb: [number, number, number], f: number, alpha = 1): string {
  const ch = rgb.map((v) => Math.round(f <= 1 ? v * f : v + (255 - v) * (f - 1))).map((v) => Math.max(0, Math.min(255, v)));
  return alpha >= 1 ? `rgb(${ch[0]}, ${ch[1]}, ${ch[2]})` : `rgba(${ch[0]}, ${ch[1]}, ${ch[2]}, ${alpha})`;
}

function nextFrames(win: Window | null, n: number): Promise<void> {
  return new Promise<void>((resolve) => {
    let left = n;
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    const fallback = setTimeout(finish, 80 + n * 20);
    const raf = win?.requestAnimationFrame?.bind(win);
    if (!raf) { clearTimeout(fallback); setTimeout(finish, 16 * n); return; }
    const tick = () => {
      left -= 1;
      if (left <= 0) { clearTimeout(fallback); finish(); } else raf(tick);
    };
    raf(tick);
  });
}

// ── Engine ───────────────────────────────────────────────────────────

/** One per board root (shared by `ref.camera` and `ref.broadcast`). */
export class Stage3D {
  readonly root: HTMLElement;
  /** Logical (target) camera state. */
  state: State = { ...IDENTITY };
  /** True while the root carries the 3D rig. */
  active = false;
  /** True while pieces are standing (or rising). */
  standing = false;
  /** True while a flip3d is running. */
  flipping = false;
  /** True when the rig exists only for a flip3d (torn down after it). */
  temporary = false;
  /** Increments on every activation and teardown. */
  generation = 0;
  /** Board zoom chosen by the last stage3d (zoomOut returns here). */
  stageZoom = 1;
  private props = false;
  private persp = 1600;
  private anims = new Map<Animation, Key[]>();
  private pieceAnims = new Set<Animation>();
  private nodes = new Set<Element>();
  private margin: { el: HTMLElement; visibility: string } | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  get win(): (Window & typeof globalThis) | null {
    return (this.root.ownerDocument?.defaultView as (Window & typeof globalThis) | null) ?? null;
  }

  /** Board width in px (offsetWidth ignores transforms). */
  size(): number {
    return this.root.offsetWidth || 0;
  }

  /** Install the rig (idempotent). */
  activate(thicknessUnits = DEFAULT_THICKNESS): void {
    if (this.active) return;
    const root = this.root;
    injectStyle(root);
    this.props = registerProps(this.win);
    this.generation += 1;
    this.active = true;
    this.state = { ...IDENTITY };
    const size = this.size();
    this.persp = Math.round((size > 0 ? size : 640) * PERSPECTIVE_FACTOR);
    root.setAttribute('data-cc3d', '');
    root.style.setProperty('--cc3d-persp', `${this.persp}px`);
    this.write(this.state);
    root.style.transformOrigin = '';
    root.style.transform = CHAIN;
    this.buildSlab(thicknessUnits);
  }

  /** Instant, complete teardown back to the 2D board. */
  reset(): void {
    for (const a of Array.from(this.anims.keys())) a.cancel();
    this.anims.clear();
    for (const a of Array.from(this.pieceAnims)) a.cancel();
    this.pieceAnims.clear();
    for (const n of Array.from(this.nodes)) n.remove();
    this.nodes.clear();
    if (this.margin) {
      this.margin.el.style.visibility = this.margin.visibility;
      this.margin = null;
    }
    if (!this.active) return;
    const root = this.root;
    root.removeAttribute('data-cc3d');
    root.removeAttribute('data-cc3d-stand');
    for (const k of KEYS) root.style.removeProperty(VARS[k].name);
    root.style.removeProperty('--cc3d-persp');
    root.style.transform = '';
    this.state = { ...IDENTITY };
    this.active = false;
    this.standing = false;
    this.flipping = false;
    this.temporary = false;
    this.stageZoom = 1;
    this.generation += 1;
  }

  /** Write inline property values. */
  write(values: Partial<State>): void {
    for (const k of Object.keys(values) as Key[]) {
      this.root.style.setProperty(VARS[k].name, fmt(k, values[k] as number));
    }
  }

  /** Current on-screen values (mid-animation aware). */
  sample(): State {
    const out = { ...this.state };
    if (this.anims.size === 0 || !this.props) return out;
    let cs: CSSStyleDeclaration | null = null;
    try {
      cs = this.win?.getComputedStyle(this.root) ?? null;
    } catch {
      cs = null;
    }
    if (!cs) return out;
    const animated = new Set<Key>();
    for (const keys of this.anims.values()) for (const k of keys) animated.add(k);
    for (const k of animated) {
      const v = parseFloat(cs.getPropertyValue(VARS[k].name));
      if (Number.isFinite(v)) out[k] = v;
    }
    return out;
  }

  /** Stop running tweens that touch `keys`, freezing them where they are. */
  stop(keys: Key[]): void {
    const hit = Array.from(this.anims.entries()).filter(([, ks]) => ks.some((k) => keys.includes(k)));
    if (hit.length === 0) return;
    const now = this.sample();
    for (const [anim, ks] of hit) {
      const frozen: Partial<State> = {};
      for (const k of ks) frozen[k] = now[k];
      this.anims.delete(anim);
      anim.cancel();
      this.write(frozen);
      Object.assign(this.state, frozen);
    }
  }

  /** Stop everything touching the camera keys. */
  stopAll(): void {
    this.stop(KEYS);
  }

  /**
   * Tween rig properties from where they are now to `to`. Infinite loops
   * resolve immediately and run until another tween touches their keys.
   */
  tween(
    to: Partial<State>,
    durationMs: number,
    easing: string,
    extra: { iterations?: number; direction?: PlaybackDirection; from?: Partial<State> } = {},
  ): Promise<void> {
    const keys = Object.keys(to) as Key[];
    if (keys.length === 0) return Promise.resolve();
    const cur = this.sample();
    this.stop(keys);
    const from: State = { ...cur, ...extra.from };
    const target: State = { ...from, ...to };
    const root = this.root;
    if (durationMs <= 0 || !canAnimate(root)) {
      this.write(to);
      Object.assign(this.state, to);
      return Promise.resolve();
    }
    let anim: Animation;
    try {
      if (this.props) {
        const a: Record<string, string> = {};
        const b: Record<string, string> = {};
        for (const k of keys) {
          a[VARS[k].name] = fmt(k, from[k]);
          b[VARS[k].name] = fmt(k, target[k]);
        }
        anim = root.animate([a, b], {
          duration: durationMs,
          easing,
          fill: 'forwards',
          iterations: extra.iterations ?? 1,
          direction: extra.direction ?? 'normal',
        });
      } else {
        // No @property: animate the resolved transform instead. Billboards
        // snap rather than track, but the camera still moves smoothly.
        if (extra.iterations === Infinity) {
          this.write(to);
          Object.assign(this.state, to);
          return Promise.resolve();
        }
        anim = root.animate(
          [{ transform: explicitChain(from, this.persp) }, { transform: explicitChain(target, this.persp) }],
          { duration: durationMs, easing },
        );
      }
    } catch {
      this.write(to);
      Object.assign(this.state, to);
      return Promise.resolve();
    }
    this.write(to);
    Object.assign(this.state, to);
    this.anims.set(anim, keys);
    if (extra.iterations === Infinity) return Promise.resolve();
    const total = durationMs * (extra.iterations ?? 1);
    return waitForAnimation(anim, total).then(() => {
      if (this.anims.has(anim)) {
        this.anims.delete(anim);
        anim.cancel();
      }
    });
  }

  /**
   * Stand pieces up (0 → 1) or lay them down (1 → 0) in a wave that rolls
   * from the far rank to the near one. The root value is set to `to` at
   * once; each piece holds `from` until its turn.
   */
  wave(from: number, to: number, opts: { durationMs?: number; spreadMs?: number; easing?: string } = {}): Promise<void> {
    this.write({ stand: to });
    this.state.stand = to;
    for (const a of Array.from(this.pieceAnims)) a.cancel();
    this.pieceAnims.clear();
    const dur = opts.durationMs ?? STAND_MS;
    if (!this.props || dur <= 0) return Promise.resolve();
    const spread = opts.spreadMs ?? 420;
    const easing = opts.easing ?? EASE_POP;
    const name = VARS.stand.name;
    const waits: Promise<void>[] = [];
    const els = Array.from(this.root.querySelectorAll<HTMLElement>('[data-cc-piece]'));
    for (const el of els) {
      if (!canAnimate(el)) continue;
      const m = /translate\(\s*(-?[\d.]+)%,\s*(-?[\d.]+)%/.exec(el.style.transform);
      const col = m ? Number(m[1]) / 100 : 3.5;
      const row = m ? Number(m[2]) / 100 : 3.5;
      const order = from < to ? row : 7 - row;
      const delay = Math.max(0, (order / 7) * spread * 0.82 + (Math.abs(col - 3.5) / 3.5) * spread * 0.18);
      try {
        const anim = el.animate([{ [name]: String(from) }, { [name]: String(to) }], {
          duration: dur, delay, easing, fill: 'backwards',
        });
        this.pieceAnims.add(anim);
        waits.push(waitForAnimation(anim, dur + delay).then(() => { this.pieceAnims.delete(anim); }));
      } catch {
        /* ignore */
      }
    }
    return Promise.all(waits).then(() => undefined);
  }

  /** Specular glint that sweeps across the board face. */
  sweep(delayMs = 0, durationMs = 1100, strength = 0.2): Promise<void> {
    const doc = this.root.ownerDocument;
    if (!doc || !canAnimate(this.root)) return Promise.resolve();
    const wrap = doc.createElement('div');
    wrap.setAttribute('data-cc3d-sheen', '');
    Object.assign(wrap.style, {
      position: 'absolute', inset: '0', overflow: 'hidden', pointerEvents: 'none',
      transform: 'translateZ(0.7px)', zIndex: '13',
    } as Partial<CSSStyleDeclaration>);
    const band = doc.createElement('div');
    Object.assign(band.style, {
      position: 'absolute', top: '-60%', left: '0', width: '42%', height: '220%',
      background: `linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,${strength * 0.35}) 38%, `
        + `rgba(255,255,255,${strength}) 50%, rgba(255,255,255,${strength * 0.35}) 62%, rgba(255,255,255,0) 100%)`,
      transform: 'translateX(-130%) rotate(16deg)',
    } as Partial<CSSStyleDeclaration>);
    wrap.appendChild(band);
    this.root.appendChild(wrap);
    this.nodes.add(wrap);
    let anim: Animation;
    try {
      anim = band.animate(
        [
          { transform: 'translateX(-130%) rotate(16deg)', opacity: 0 },
          { opacity: 1, offset: 0.25 },
          { opacity: 1, offset: 0.75 },
          { transform: 'translateX(290%) rotate(16deg)', opacity: 0 },
        ],
        { duration: durationMs, delay: delayMs, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'both' },
      );
    } catch {
      wrap.remove();
      this.nodes.delete(wrap);
      return Promise.resolve();
    }
    return waitForAnimation(anim, durationMs + delayMs).then(() => {
      wrap.remove();
      this.nodes.delete(wrap);
    });
  }

  /**
   * After the app swapped orientation mid-flip, the pieces layer starts its
   * own 2D flip transition — redundant (and wrong) inside a 3D flip.
   */
  quietOrientationSwap(): void {
    const layer = this.root.querySelector<HTMLElement>('[data-cc-pieces]');
    if (!layer) return;
    const targets: Element[] = [layer, ...Array.from(layer.querySelectorAll('[data-cc-piece]'))];
    for (const el of targets) {
      const list = (el as HTMLElement).getAnimations?.() ?? [];
      for (const a of list) {
        const effect = a.effect as KeyframeEffect | null;
        const kfs = effect?.getKeyframes?.() ?? [];
        if (kfs.some((k) => 'transform' in k || 'opacity' in k)) a.cancel();
      }
    }
  }

  /** Physical board: frame plate, four shaded edge faces, underside and a floor shadow. */
  private buildSlab(thicknessUnits: number): void {
    const root = this.root;
    const doc = root.ownerDocument;
    if (!doc) return;
    const size = this.size();
    const unit = size > 0 ? size / 800 : 0.8;
    const T = Math.max(2, thicknessUnits * unit);
    const wrapper = root.parentElement;
    const marginEl = wrapper?.parentElement?.querySelector<HTMLElement>(':scope > [data-cc-margin]') ?? null;
    let m = 0;
    try {
      m = wrapper ? parseFloat(this.win?.getComputedStyle(wrapper).paddingLeft ?? '0') || 0 : 0;
    } catch {
      m = 0;
    }
    if (!marginEl) m = 0;
    let rgb: [number, number, number] | null = null;
    let radius = '0px';
    if (marginEl) {
      try {
        rgb = parseColor(this.win?.getComputedStyle(marginEl).backgroundColor) ?? parseColor(marginEl.style.backgroundColor);
      } catch {
        rgb = parseColor(marginEl.style.backgroundColor);
      }
      radius = marginEl.style.borderRadius || '0px';
    }
    const base: [number, number, number] = rgb ?? [52, 42, 33];

    const slab = doc.createElement('div');
    slab.setAttribute('data-cc3d-slab', '');
    Object.assign(slab.style, {
      position: 'absolute',
      left: `${-m}px`, top: `${-m}px`,
      width: `calc(100% + ${2 * m}px)`, height: `calc(100% + ${2 * m}px)`,
      pointerEvents: 'none',
      transformStyle: 'preserve-3d',
      transform: 'translateZ(-1px)',
    } as Partial<CSSStyleDeclaration>);

    const face = (style: Partial<CSSStyleDeclaration>): HTMLDivElement => {
      const el = doc.createElement('div');
      Object.assign(el.style, {
        position: 'absolute', pointerEvents: 'none', backfaceVisibility: 'hidden',
        ...style,
      } as Partial<CSSStyleDeclaration>);
      slab.appendChild(el);
      return el;
    };

    // Floor shadow: far below the slab, soft, biased toward the viewer.
    face({
      left: '3%', right: '3%', top: '7%', bottom: '-5%',
      borderRadius: '6%',
      background: 'rgba(0,0,0,0.5)',
      filter: `blur(${Math.round(Math.max(8, size * 0.04))}px)`,
      transform: `translateZ(${-(T * 2.6)}px)`,
      backfaceVisibility: 'visible',
    });
    // Underside.
    face({
      inset: '0', borderRadius: radius,
      background: shade(base, 0.32),
      transform: `translateZ(${-T}px) rotateX(180deg)`,
    });
    // Edge faces (hinged at the plate edge, folded down away from the lens).
    const edgeBg = (dir: string, f: number) =>
      `linear-gradient(${dir}, ${shade(base, f * 1.18)} 0%, ${shade(base, f)} 22%, ${shade(base, f * 0.62)} 100%)`;
    const rim = 'inset 0 0 0 0.5px rgba(0,0,0,0.25)';
    face({ // south (toward the camera at yaw 0)
      left: '0', top: '100%', width: '100%', height: `${T}px`,
      transformOrigin: '50% 0%', transform: 'rotateX(-90deg)',
      background: edgeBg('to bottom', 0.78), boxShadow: `inset 0 1px 0 ${shade(base, 1.35, 0.9)}, ${rim}`,
    });
    face({ // north
      left: '0', bottom: '100%', width: '100%', height: `${T}px`,
      transformOrigin: '50% 100%', transform: 'rotateX(90deg)',
      background: edgeBg('to top', 0.5), boxShadow: rim,
    });
    face({ // west
      right: '100%', top: '0', width: `${T}px`, height: '100%',
      transformOrigin: '100% 50%', transform: 'rotateY(-90deg)',
      background: edgeBg('to left', 0.62), boxShadow: `inset -1px 0 0 ${shade(base, 1.25, 0.7)}, ${rim}`,
    });
    face({ // east
      left: '100%', top: '0', width: `${T}px`, height: '100%',
      transformOrigin: '0% 50%', transform: 'rotateY(90deg)',
      background: edgeBg('to right', 0.62), boxShadow: `inset 1px 0 0 ${shade(base, 1.25, 0.7)}, ${rim}`,
    });
    // Top plate (the margin frame, now part of the 3D object), with a lit bevel.
    face({
      inset: '0', borderRadius: radius,
      background: `linear-gradient(160deg, ${shade(base, 1.1)} 0%, ${shade(base, 1)} 45%, ${shade(base, 0.86)} 100%)`,
      boxShadow: `inset 0 0 0 1px ${shade(base, 1.4, 0.55)}, inset 0 0 ${Math.round(Math.max(4, size * 0.02))}px rgba(0,0,0,0.25)`,
      backfaceVisibility: 'visible',
    });

    root.appendChild(slab);
    this.nodes.add(slab);

    if (marginEl) {
      this.margin = { el: marginEl, visibility: marginEl.style.visibility };
      marginEl.style.visibility = 'hidden';
    }
  }
}

const engines = new WeakMap<HTMLElement, Stage3D>();

/** The 3D engine for a board root (created on demand). */
export function stage3dFor(root: HTMLElement): Stage3D {
  let e = engines.get(root);
  if (!e) {
    e = new Stage3D(root);
    engines.set(root, e);
  }
  return e;
}

/** The engine only if one exists (never creates). */
export function peekStage3d(root: HTMLElement | null | undefined): Stage3D | null {
  return root ? engines.get(root) ?? null : null;
}

/** True when the board is currently on the 3D stage (and not just mid-flip). */
export function isStaged(root: HTMLElement | null | undefined): boolean {
  const e = peekStage3d(root);
  return !!e && e.active && !e.temporary;
}

/** True when the pieces are standing as billboards. */
export function isStanding(root: HTMLElement | null | undefined): boolean {
  const e = peekStage3d(root);
  return !!e && e.active && e.standing;
}

// ── Public methods (shared by ref.camera and ref.broadcast.camera3d) ──

export interface Camera3DMethods {
  stage3d: (options?: CameraStage3dOptions) => Promise<void>;
  flat: (options?: CameraFlatOptions) => Promise<void>;
  orbit: (options?: CameraOrbitOptions) => Promise<void>;
  flip3d: (options?: CameraFlip3dOptions) => Promise<void>;
}

const normYaw = (y: number): number => {
  let v = y % 360;
  if (v > 180) v -= 360;
  if (v <= -180) v += 360;
  return v;
};

/**
 * Build the 3D camera methods for a board. `onActivate` runs whenever these
 * methods put the board on the stage (the broadcast toolkit uses it to tie
 * the stage to its effect scope).
 */
export function createCamera3d(
  getRoot: () => HTMLElement | null,
  onActivate?: (engine: Stage3D) => void,
): Camera3DMethods {
  const skip = (force?: boolean): boolean => prefersReducedMotion() && !force;
  const engineOf = (): Stage3D | null => {
    const root = getRoot();
    return root ? stage3dFor(root) : null;
  };

  const stage3d = async (o: CameraStage3dOptions = {}): Promise<void> => {
    const e = engineOf();
    if (!e) return;
    const wasActive = e.active && !e.temporary;
    const activating = !e.active;
    e.activate(o.thickness ?? DEFAULT_THICKNESS);
    e.temporary = false;
    if (activating) onActivate?.(e);
    const gen = e.generation;
    const size = e.size();
    const zoom = o.zoom ?? DEFAULT_ZOOM;
    e.stageZoom = zoom;
    const target = {
      pitch: Math.max(0, Math.min(85, o.pitch ?? DEFAULT_PITCH)),
      yaw: o.yaw ?? (wasActive ? e.state.yaw : 0),
      zoom,
      dy: -size * 0.045,
      lift: 0,
      flip: 0,
      panx: 0,
      pany: 0,
    };
    const stand = o.standPieces ?? true;
    const wasStanding = e.standing;
    e.standing = stand;
    if (stand) e.root.setAttribute('data-cc3d-stand', '');
    if (skip(o.force)) {
      e.stopAll();
      e.write(target);
      Object.assign(e.state, target);
      await e.wave(e.state.stand, stand ? 1 : 0, { durationMs: 0 });
      if (!stand) e.root.removeAttribute('data-cc3d-stand');
      return;
    }
    const dur = Math.max(0, o.durationMs ?? DEFAULT_STAGE_MS);
    const camera = e.tween(target, dur, o.easing ?? EASE_CRANE);
    let standing: Promise<void> = Promise.resolve();
    if (stand && !wasStanding) {
      standing = new Promise<void>((r) => setTimeout(r, dur * 0.34)).then(() => (
        e.generation === gen ? e.wave(0, 1, { spreadMs: Math.min(520, dur * 0.4) }) : undefined
      ));
    } else if (!stand && wasStanding) {
      standing = e.wave(1, 0, { durationMs: Math.min(520, dur * 0.5), easing: EASE_OUT }).then(() => {
        if (e.generation === gen && !e.standing) e.root.removeAttribute('data-cc3d-stand');
      });
    }
    const glint = wasActive ? Promise.resolve() : e.sweep(dur * 0.55, 1200, 0.16);
    await Promise.all([camera, standing, glint]);
  };

  const flat = async (o: CameraFlatOptions = {}): Promise<void> => {
    const e = engineOf();
    if (!e || !e.active) return;
    if (skip(o.force)) {
      e.reset();
      return;
    }
    const gen = e.generation;
    const dur = Math.max(0, o.durationMs ?? DEFAULT_FLAT_MS);
    // Shortest way home: fold the yaw into (-180, 180] first (same picture).
    const now = e.sample();
    e.stopAll();
    const y = normYaw(now.yaw);
    e.write({ ...now, yaw: y });
    Object.assign(e.state, now, { yaw: y });
    const lying = e.standing
      ? e.wave(1, 0, { durationMs: Math.min(560, dur * 0.55), spreadMs: Math.min(300, dur * 0.3), easing: 'cubic-bezier(0.5, 0, 0.3, 1)' })
      : Promise.resolve();
    const camera = e.tween(
      { pitch: 0, yaw: 0, zoom: 1, dy: 0, lift: 0, flip: 0, panx: 0, pany: 0 },
      dur,
      o.easing ?? EASE_CRANE,
    );
    await Promise.all([lying, camera]);
    if (e.generation === gen) e.reset();
  };

  const orbit = async (o: CameraOrbitOptions = {}): Promise<void> => {
    const e = engineOf();
    if (!e) return;
    const reduced = skip(o.force);
    if (reduced && o.loop) return;
    if (!e.active || e.temporary) {
      await stage3d({ pitch: o.pitch, yaw: o.fromYaw, force: o.force });
    } else if (o.pitch !== undefined && !reduced) {
      void e.tween({ pitch: Math.max(0, Math.min(85, o.pitch)) }, 900, EASE_CRANE);
    }
    if (!e.active) return;
    const from = o.fromYaw ?? e.sample().yaw;
    const to = o.toYaw ?? from + 360;
    if (reduced) {
      e.stopAll();
      e.write({ yaw: normYaw(to) });
      e.state.yaw = normYaw(to);
      if (o.pitch !== undefined) {
        e.write({ pitch: o.pitch });
        e.state.pitch = o.pitch;
      }
      return;
    }
    const dur = Math.max(1, o.durationMs ?? DEFAULT_ORBIT_MS);
    if (o.loop) {
      const full = Math.abs(to - from) % 360 === 0;
      await e.tween({ yaw: to }, dur, o.easing ?? 'linear', {
        from: { yaw: from },
        iterations: Infinity,
        direction: full ? 'normal' : 'alternate',
      });
      return;
    }
    const gen = e.generation;
    await e.tween({ yaw: to }, dur, o.easing ?? 'cubic-bezier(0.45, 0, 0.55, 1)', { from: { yaw: from } });
    if (e.generation === gen && e.active) {
      const y = normYaw(e.state.yaw);
      if (y !== e.state.yaw) {
        e.write({ yaw: y });
        e.state.yaw = y;
      }
    }
  };

  const flip3d = async (o: CameraFlip3dOptions = {}): Promise<void> => {
    const e = engineOf();
    if (!e) {
      o.onMidpoint?.();
      return;
    }
    if (skip(o.force)) {
      o.onMidpoint?.();
      return;
    }
    if (!e.active) {
      e.activate(DEFAULT_THICKNESS);
      e.temporary = true;
      onActivate?.(e);
    }
    e.flipping = true;
    const gen = e.generation;
    const dir = o.direction === -1 ? -1 : 1;
    const dur = Math.max(2, o.durationMs ?? DEFAULT_FLIP_MS);
    const start = e.sample();
    const lift = e.size() * (o.lift ?? 0.04);
    const half1 = dur * 0.44;
    const half2 = dur - half1;
    await e.tween({ flip: 90 * dir, lift, zoom: start.zoom * 0.8 }, half1, EASE_FLIP_IN);
    if (e.generation !== gen) return;
    try {
      o.onMidpoint?.();
    } catch {
      /* the app's callback must not strand the board edge-on */
    }
    e.stop(['flip']);
    e.write({ flip: -90 * dir });
    e.state.flip = -90 * dir;
    // Let the app's orientation commit land while the board is edge-on.
    await nextFrames(e.win, 2);
    if (e.generation !== gen) return;
    e.quietOrientationSwap();
    const glint = e.sweep(half2 * 0.15, half2 * 0.9, 0.22);
    await Promise.all([
      e.tween({ flip: 0, lift: start.lift, zoom: start.zoom }, half2, EASE_FLIP_OUT, { from: { flip: -90 * dir } }),
      glint,
    ]);
    if (e.generation !== gen) return;
    e.flipping = false;
    if (e.temporary) e.reset();
  };

  return { stage3d, flat, orbit, flip3d };
}
