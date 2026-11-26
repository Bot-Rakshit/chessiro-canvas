// broadcast.lockOn(): a theatre spotlight on one square.
//
// A followspot hangs above the far edge of the board. Its beam (a soft,
// narrow cone of warm light with dust hanging in it) swings onto the square
// with an operator's inertia, the pool on the square pulls into focus, and
// the rest of the board falls into a soft umber shade. retarget() swings the
// same light to a new square along a natural arc.
//
//   host     — the shade over the rest of the board (pieces dim too), the
//              beam, its motes, a faint warm haze over the lit piece and the
//              engraved plaque
//   underlay — the pool of light on the square itself, under the piece

import type { LockOnHandle, LockOnOptions, Square } from '../../types';
import { divEl, docOf, isSquare, type BroadcastContext } from '../context';
import {
  AnimSlots,
  EASE_GLIDE,
  EASE_SINE,
  at,
  centerOf,
  createLife,
  effectRoot,
  round,
  unitBox,
} from './zones-kit';
import {
  dustMotes,
  lightOf,
  makePlaque,
  metalFor,
  placePlaque,
  plaqueIn,
  plaqueOut,
  type Plaque,
  type PlaqueAnchor,
} from './gilt';

const DEFAULT_DURATION = 1000;
/** The light hangs this far beyond the board edge (board units). */
const SOURCE_OFF = 340;
const POOL = 150;

const inert = (square: Square): LockOnHandle => ({
  ready: Promise.resolve(),
  square,
  retarget: () => Promise.resolve(),
  setLabel: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

interface Aim { angle: number; length: number; x: number; y: number }

export function lockOn(ctx: BroadcastContext, square: Square, options: LockOnOptions = {}): LockOnHandle {
  const doc = docOf(ctx);
  const host = ctx.host();
  const under = ctx.underlay() ?? host;
  if (!doc || !host || !under || !isSquare(square)) return inert(square);

  const life = createLife(ctx);
  const { scope } = life;
  const slots = new AnimSlots(scope);
  const reduced = ctx.reduced(options.force);
  const m = metalFor(options.tone, options.color);
  const D = Math.max(160, options.durationMs ?? DEFAULT_DURATION);
  const pulse = options.pulse !== false && !reduced;
  const dim = Math.max(0, Math.min(0.8, options.dim ?? 0.36));
  const asWhite = ctx.asWhite();

  let current: Square = square;
  let label: string | null = options.label ?? null;
  let cleared = false;
  let ready: Promise<void> = Promise.resolve();

  const center0 = centerOf(square, asWhite);
  // The lamp's position is fixed for the life of the light, so retargets
  // swing it rather than teleporting it. It hangs beyond the far edge from
  // the target, so as much of the beam as possible crosses the board.
  const source = {
    x: round(400 + (center0.x - 400) * 0.35 - 50),
    y: center0.y < 400 ? 800 + SOURCE_OFF : -SOURCE_OFF,
  };
  const aim = (sq: Square): Aim => {
    const c = centerOf(sq, asWhite);
    const dx = c.x - source.x;
    const dy = c.y - source.y;
    return { angle: (Math.atan2(dy, dx) * 180) / Math.PI - 90, length: Math.hypot(dx, dy), x: c.x, y: c.y };
  };
  let a = aim(square);

  // ── Host: shade, beam, motes, haze ─────────────────────────────────

  const hostRoot = effectRoot(doc, 'lock-on');
  hostRoot.style.overflow = 'hidden';
  scope.mount(host, hostRoot);
  const underRoot = effectRoot(doc, 'lock-on-light');
  underRoot.style.overflow = 'hidden';
  scope.mount(under, underRoot);

  // A rig is a one-square box at the lamp; `swing` rotates about the lamp
  // and `arm` reaches out along the beam to the pool, so one rotation and
  // one translation move everything that belongs to the light.
  const rig = (parent: HTMLElement) => {
    const box = unitBox(doc, { transform: at(source.x, source.y) });
    const swing = divEl(doc, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', transformOrigin: '0 0', transform: `rotate(${round(a.angle)}deg)`, willChange: 'transform' });
    const arm = divEl(doc, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', transform: `translateY(${round(a.length)}%)`, willChange: 'transform' });
    swing.appendChild(arm);
    box.appendChild(swing);
    parent.appendChild(box);
    return { box, swing, arm };
  };

  const top = rig(hostRoot);
  const bottom = rig(underRoot);

  // Shade: an enormous soft-holed veil centred on the pool. Its hole is
  // round, so the rotation never shows.
  const veil = divEl(doc, {
    position: 'absolute',
    left: '-1600%',
    top: '-1600%',
    width: '3200%',
    height: '3200%',
    background: `radial-gradient(ellipse 50% 50% at 50% 50%, rgba(20, 12, 4, 0) 0%, rgba(20, 12, 4, 0) 2.1%, rgba(20, 12, 4, ${round(dim * 0.55)}) 3.4%, rgba(20, 12, 4, ${round(dim)}) 6.5%, rgba(20, 12, 4, ${round(dim)}) 100%)`,
  });
  veil.setAttribute('data-lock-veil', '');
  top.arm.appendChild(veil);

  // Beam: a trapezoid of light in the swing's frame (lamp at 0, pool at
  // +length), blurred so its edges feather like a real cone.
  const beamWrap = divEl(doc, {
    position: 'absolute',
    left: '-75%',
    top: '0',
    width: '150%',
    height: '100%',
    transformOrigin: '50% 0',
    transform: `scaleY(${round(a.length / 100)})`,
    filter: 'blur(0.55cqw)',
    willChange: 'transform, opacity',
  });
  const beam = divEl(doc, {
    position: 'absolute',
    inset: '0',
    clipPath: 'polygon(46% 0, 54% 0, 92% 100%, 8% 100%)',
    background: `linear-gradient(180deg, ${lightOf(m, 0)} 0%, ${lightOf(m, 0.07)} 35%, ${lightOf(m, 0.16)} 78%, ${lightOf(m, 0.25)} 100%)`,
  });
  beamWrap.setAttribute('data-lock-beam', '');
  beamWrap.appendChild(beam);
  top.swing.insertBefore(beamWrap, top.arm);

  // Warm haze over the lit piece, so the piece itself reads as lit.
  const haze = divEl(doc, {
    position: 'absolute',
    left: '-60%',
    top: '-60%',
    width: '120%',
    height: '120%',
    borderRadius: '50%',
    background: `radial-gradient(circle closest-side, ${lightOf(m, 0.2)} 0%, ${lightOf(m, 0.1)} 55%, ${lightOf(m, 0)} 100%)`,
  });
  top.arm.appendChild(haze);

  // Motes hang in the lower part of the beam, where the light is strongest.
  let motes: HTMLDivElement | null = null;
  if (options.motes !== false && !reduced) {
    motes = dustMotes(scope, doc, top.arm, { x: -38, y: -190, w: 76, h: 200 }, m, { count: 14, delay: Math.round(D * 0.5), seed: square.charCodeAt(0) * 9 + Number(square[1]), size: 0.3, drift: 10 });
    motes.style.maskImage = 'linear-gradient(180deg, transparent 0%, black 40%, black 85%, transparent 100%)';
    (motes.style as unknown as Record<string, string>).webkitMaskImage = motes.style.maskImage;
  }

  // ── Underlay: the pool on the square ───────────────────────────────

  const poolWrap = divEl(doc, {
    position: 'absolute',
    left: `${-POOL / 2}%`,
    top: `${-POOL / 2}%`,
    width: `${POOL}%`,
    height: `${POOL}%`,
    willChange: 'transform, opacity, filter',
  });
  poolWrap.setAttribute('data-lock-pool', '');
  const pool = divEl(doc, {
    position: 'absolute',
    inset: '0',
    borderRadius: '50%',
    background: `radial-gradient(circle closest-side, ${lightOf(m, 0.62)} 0%, ${lightOf(m, 0.5)} 46%, ${lightOf(m, 0.22)} 70%, ${lightOf(m, 0.05)} 90%, ${lightOf(m, 0)} 100%)`,
  });
  poolWrap.appendChild(pool);
  bottom.arm.appendChild(poolWrap);

  // Orientation-correct marker of the lit square (tests, plaque anchoring).
  const marker = unitBox(doc, { transform: at(a.x - 50, a.y - 50) });
  marker.setAttribute('data-lock-target', '');
  hostRoot.appendChild(marker);

  // ── Plaque ─────────────────────────────────────────────────────────

  let plaque: Plaque | null = null;
  let plaqueAnchor: PlaqueAnchor | null = null;
  const placeTag = (): { x: number; y: number; anchor: PlaqueAnchor } => {
    const below = a.y + 60 <= 760;
    return below ? { x: a.x, y: a.y + 52, anchor: 'below' } : { x: a.x, y: a.y - 52, anchor: 'above' };
  };
  const showTag = (delay: number): Promise<void> => {
    if (!label) return Promise.resolve();
    const pl = placeTag();
    plaque = makePlaque(doc, m, pl.anchor, 1.6);
    plaque.set(label);
    plaqueAnchor = pl.anchor;
    plaque.wrap.style.transform = at(pl.x, pl.y);
    hostRoot.appendChild(plaque.wrap);
    return plaqueIn(scope, plaque, delay, reduced, pl.anchor === 'above' ? 1 : -1);
  };

  // ── Motion ─────────────────────────────────────────────────────────

  const swingFrames = (from: Aim, to: Aim): [Keyframe[], Keyframe[], Keyframe[]] => [
    [{ transform: `rotate(${round(from.angle)}deg)` }, { transform: `rotate(${round(to.angle)}deg)` }],
    [{ transform: `translateY(${round(from.length)}%)` }, { transform: `translateY(${round(to.length)}%)` }],
    [{ transform: `scaleY(${round(from.length / 100)})` }, { transform: `scaleY(${round(to.length / 100)})` }],
  ];

  const playSwing = (from: Aim, to: Aim, duration: number, delay: number, easing: string) => {
    const [rot, reach, stretch] = swingFrames(from, to);
    const o = { duration, delay, easing, fill: 'backwards' as FillMode };
    slots.play('swing-top', top.swing, rot, o);
    slots.play('swing-bottom', bottom.swing, rot, o);
    slots.play('arm-top', top.arm, reach, o);
    slots.play('arm-bottom', bottom.arm, reach, o);
    slots.play('beam', beamWrap, stretch, o);
  };

  const strike = (): Promise<void> => {
    if (reduced) {
      void scope.animate(hostRoot, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, fill: 'backwards' });
      void scope.animate(underRoot, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, fill: 'backwards' });
      return Promise.all([showTag(0), scope.wait(180)]).then(() => undefined);
    }
    // The operator brings the light in from the side and settles it.
    const from: Aim = { ...a, angle: a.angle + (a.x < 400 ? -15 : 15), length: a.length * 1.03 };
    playSwing(from, a, Math.round(D * 0.86), 0, 'cubic-bezier(0.25, 0.9, 0.3, 1.06)');
    // The lamp strikes: a quick catch, a dip, then full.
    void scope.animate(beamWrap, [
      { opacity: 0 },
      { opacity: 0.75, offset: 0.08 },
      { opacity: 0.4, offset: 0.16 },
      { opacity: 1, offset: 0.38 },
      { opacity: 1 },
    ], { duration: Math.round(D * 0.7), easing: 'linear', fill: 'backwards' });
    void scope.animate(haze, [{ opacity: 0 }, { opacity: 1 }], { duration: Math.round(D * 0.6), delay: Math.round(D * 0.3), fill: 'backwards' });
    void scope.animate(veil, [{ opacity: 0 }, { opacity: 1 }], { duration: Math.round(D * 0.8), easing: 'cubic-bezier(0.3, 0, 0.3, 1)', fill: 'backwards' });
    // Focus pull: the pool arrives soft and wide and sharpens as it settles.
    void scope.animate(pool, [
      { transform: 'scale(1.45)', filter: 'blur(1.4cqw)', opacity: 0 },
      { transform: 'scale(1.2)', filter: 'blur(0.9cqw)', opacity: 0.8, offset: 0.35 },
      { transform: 'scale(0.97)', filter: 'blur(0cqw)', opacity: 1, offset: 0.82 },
      { transform: 'scale(1)', filter: 'blur(0cqw)', opacity: 1 },
    ], { duration: D, easing: 'cubic-bezier(0.3, 0.6, 0.3, 1)', fill: 'backwards' });
    if (pulse) {
      scope.start(beam, [{ opacity: 1 }, { opacity: 0.86 }], { duration: 3800, delay: D, iterations: Infinity, direction: 'alternate', easing: EASE_SINE });
      scope.start(pool, [{ opacity: 1 }, { opacity: 0.9 }], { duration: 3800, delay: D + 400, iterations: Infinity, direction: 'alternate', easing: EASE_SINE });
    }
    return Promise.all([showTag(Math.round(D * 0.7)), scope.wait(D)]).then(() => undefined);
  };

  const retarget = (next: Square): Promise<void> => {
    if (cleared || life.dead() || !isSquare(next)) return Promise.resolve();
    const from = a;
    current = next;
    a = aim(next);
    top.swing.style.transform = `rotate(${round(a.angle)}deg)`;
    bottom.swing.style.transform = top.swing.style.transform;
    top.arm.style.transform = `translateY(${round(a.length)}%)`;
    bottom.arm.style.transform = top.arm.style.transform;
    beamWrap.style.transform = `scaleY(${round(a.length / 100)})`;
    marker.style.transform = at(a.x - 50, a.y - 50);
    const ms = Math.round(Math.max(380, D * 0.8));
    if (!reduced) playSwing(from, a, ms, 0, EASE_GLIDE);
    if (plaque) {
      const pl = placeTag();
      const prev = plaque.wrap.style.transform;
      plaque.wrap.style.transform = at(pl.x, pl.y);
      if (pl.anchor !== plaqueAnchor) {
        placePlaque(plaque.body, pl.anchor, 1.6);
        plaqueAnchor = pl.anchor;
      }
      if (!reduced) slots.play('plaque', plaque.wrap, [{ transform: prev }, { transform: plaque.wrap.style.transform }], { duration: ms, easing: EASE_GLIDE, fill: 'backwards' });
    }
    const done = reduced ? Promise.resolve() : scope.wait(ms);
    ready = done;
    return done;
  };

  const setLabel = (text: string | null): Promise<void> => {
    if (cleared || life.dead()) return Promise.resolve();
    label = text && text.length > 0 ? text : null;
    const prev = plaque;
    plaque = null;
    const out = prev ? (reduced ? Promise.resolve() : plaqueOut(scope, prev, 200)).then(() => prev.wrap.remove()) : Promise.resolve();
    const want = label;
    return out.then(() => {
      if (cleared || life.dead() || label !== want) return undefined;
      return showTag(0);
    });
  };

  ready = strike();

  return {
    get ready() { return ready; },
    get square() { return current; },
    retarget,
    setLabel,
    clear: (durationMs?: number) => {
      if (cleared) return Promise.resolve();
      cleared = true;
      if (life.dead()) return Promise.resolve();
      const ms = Math.max(0, durationMs ?? 460);
      if (ms === 0) {
        life.dispose();
        return Promise.resolve();
      }
      const t = reduced ? Math.min(ms, 200) : ms;
      // The lamp dims out; the house lights come back.
      const jobs = [
        scope.animate(hostRoot, [{ opacity: 1 }, { opacity: 0 }], { duration: t, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' }),
        scope.animate(underRoot, [{ opacity: 1 }, { opacity: 0 }], { duration: Math.round(t * 0.85), easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' }),
      ];
      if (plaque && !reduced) jobs.push(plaqueOut(scope, plaque, Math.round(t * 0.6)));
      return Promise.all(jobs).then(() => life.dispose());
    },
  };
}
