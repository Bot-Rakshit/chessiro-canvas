// broadcast.attackWeb — the attack lines of one or more pieces as taut gold
// threads laid into the board.
//
// Each line is a turned-gold wire set in a soft umber groove, with a band of
// warm light lying along it. A burnisher spark rides the tip as the thread is
// drawn out; when it pulls taut it gives a small decaying "twang". Attacked
// enemy pieces catch an ember rim light, a heat pool smoulders under their
// base and they flinch away from the attacker; defended own pieces sit in a
// sage pool. Empty end squares get a brass stud that pins the thread down.
// Squares hit by several lines carry an engraved gold coin with the count.
// With `xray` a stitched hairline continues over the blocker to the piece
// behind it. While the web is up a single specular glint occasionally runs
// along each thread — no loops that strobe.

import type { AttackWebHandle, AttackWebOptions, Square } from '../../types';
import type { BroadcastContext } from '../context';
import { divEl, isSquare, squareCenter } from '../context';
import { pieceRays } from './attacks';
import { cq, Fx, pct, squareBox, windowed } from './analysisKit';
import {
  COPPER, CRIMSON, EASE_SETTLE, EMBER, GOLD, GOLD_HI, GOLD_SPEC, SAGE,
  alpha, ballistic, boardTone, coin, emberSpark, glyphOf, metal, rimPiece, umber,
} from './analysisLook';

type RingRole = 'hit' | 'defend' | 'xray';

interface RingSpec {
  role: RingRole;
  count: number;
  delay: number;
  /** Screen-x direction of the first attacker (for the flinch). */
  dx: number;
}

const ROLE_RANK: Record<RingRole, number> = { defend: 0, xray: 1, hit: 2 };
const EASE_DRAW = 'cubic-bezier(0.3, 0.6, 0.35, 1)';

/** Resolve the `squares` argument to occupied source squares. */
function resolveSources(ctx: BroadcastContext, arg: Square | Square[] | 'w' | 'b'): Square[] {
  const pieces = ctx.pieces();
  if (arg === 'w' || arg === 'b') {
    const out: Square[] = [];
    for (const [sq, p] of pieces) if (p.color === arg) out.push(sq);
    return out.sort();
  }
  const list = Array.isArray(arg) ? arg : [arg];
  return list.filter((s) => isSquare(s) && pieces.has(s));
}

function noopHandle(): AttackWebHandle {
  return { clear: () => Promise.resolve(), entered: Promise.resolve(), targets: [] };
}

export function attackWeb(
  ctx: BroadcastContext,
  squaresArg: Square | Square[] | 'w' | 'b',
  options: AttackWebOptions = {},
): AttackWebHandle {
  const fx = new Fx(ctx, 'underlay');
  if (fx.dead) return noopHandle();
  const doc = fx.doc;
  const asWhite = ctx.asWhite();
  const pieces = ctx.pieces();
  const reduced = ctx.reduced(options.force);
  const tone = boardTone(ctx);

  const colorW = options.color ?? GOLD;
  const colorB = options.blackColor ?? COPPER;
  const hitColor = options.hitColor ?? EMBER;
  const defendColor = options.defendColor ?? SAGE;
  const xrayColor = options.xrayColor ?? EMBER;
  const xray = !!options.xray;
  const stagger = options.staggerMs ?? 38;
  const pieceStagger = options.pieceStaggerMs ?? 90;
  const grow = Math.max(120, options.durationMs ?? 520);
  const flow = options.flow !== false && !reduced;
  const showRings = options.rings !== false;
  const showCounts = options.counts !== false;

  const sources = resolveSources(ctx, squaresArg);
  // A full-army web is busy enough: keep the per-piece touches for focused webs.
  const focused = sources.length <= 3;
  const under = fx.layer(undefined, 'underlay');
  const over = fx.layer(undefined, 'host');
  if (!under || !over) {
    fx.dispose();
    return noopHandle();
  }

  const lightBoard = tone === 'light';
  const grooveA = lightBoard ? 0.55 : tone === 'dark' ? 0.6 : 0.5;
  const washA = lightBoard ? 0.16 : tone === 'dark' ? 0.3 : 0.24;
  // Focused webs (a piece or two) carry a heavier wire than a whole army's.
  const threadW = (lightBoard ? 4.4 : 4) * (focused ? 1.25 : 1);

  const rings = new Map<Square, RingSpec>();
  const studs = new Map<Square, { color: string; delay: number }>();
  const targets = new Set<Square>();
  let entranceEnd = 0;
  let rayCounter = 0;

  const noteRing = (sq: Square, role: RingRole, delay: number, dx: number) => {
    const prev = rings.get(sq);
    if (!prev) {
      rings.set(sq, { role, count: 1, delay, dx });
      return;
    }
    prev.count += 1;
    prev.delay = Math.min(prev.delay, delay);
    if (ROLE_RANK[role] > ROLE_RANK[prev.role]) prev.role = role;
  };

  /** One taut thread from a to b (board units). `stitched` = x-ray hairline. */
  const addThread = (
    ax: number, ay: number, bx: number, by: number,
    color: string, delay: number, dur: number, stitched: boolean, phase: number,
    parent: HTMLElement = under,
  ) => {
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 4) return;
    const ang = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    const wrap = divEl(doc, {
      position: 'absolute',
      left: pct(ax),
      top: pct(ay),
      width: pct(len),
      height: '0',
      transformOrigin: '0 0',
      transform: `rotate(${ang.toFixed(3)}deg)`,
    });
    const g = divEl(doc, { position: 'absolute', inset: '0', transformOrigin: '0 50%', willChange: 'transform, opacity' });
    const vib = divEl(doc, { position: 'absolute', inset: '0' });
    g.appendChild(vib);

    if (stitched) {
      // X-ray: a fine stitched hairline over the blocker, with a soft shadow.
      vib.appendChild(divEl(doc, {
        position: 'absolute',
        left: '0',
        width: '100%',
        top: cq(-1.2 + 1.4),
        height: cq(2.4),
        background: `repeating-linear-gradient(90deg, ${umber(0.45)} 0 ${cq(7)}, transparent ${cq(7)} ${cq(12)})`,
      }));
      vib.appendChild(divEl(doc, {
        position: 'absolute',
        left: '0',
        width: '100%',
        top: cq(-1.1),
        height: cq(2.2),
        background: `repeating-linear-gradient(90deg, ${alpha(GOLD_SPEC, 0.95)} 0 ${cq(1.2)}, ${color} ${cq(1.2)} ${cq(7)}, transparent ${cq(7)} ${cq(12)})`,
        opacity: '0.92',
      }));
    } else {
      // Warm light lying along the line, fading toward the far end.
      const wash = divEl(doc, {
        position: 'absolute',
        left: '0',
        width: '100%',
        top: cq(-17),
        height: cq(34),
        background: `linear-gradient(180deg, transparent 0%, ${alpha(GOLD_HI, washA * 0.45)} 30%, ${alpha(GOLD_SPEC, washA)} 50%, ${alpha(GOLD_HI, washA * 0.45)} 70%, transparent 100%)`,
      });
      wash.style.setProperty('mask-image', 'linear-gradient(90deg, #000 0%, rgba(0,0,0,0.75) 65%, rgba(0,0,0,0.15) 100%)');
      wash.style.setProperty('-webkit-mask-image', 'linear-gradient(90deg, #000 0%, rgba(0,0,0,0.75) 65%, rgba(0,0,0,0.15) 100%)');
      vib.appendChild(wash);
      // The groove the wire sits in: an umber shadow offset down-right.
      vib.appendChild(divEl(doc, {
        position: 'absolute',
        left: '0',
        width: '100%',
        top: cq(-4.4 + 1.6),
        height: cq(8.8),
        borderRadius: cq(5),
        background: `linear-gradient(180deg, transparent 0%, ${umber(grooveA)} 38%, ${umber(grooveA)} 62%, transparent 100%)`,
      }));
      // The wire itself.
      vib.appendChild(divEl(doc, {
        position: 'absolute',
        left: '0',
        width: '100%',
        top: cq(-threadW / 2),
        height: cq(threadW),
        borderRadius: cq(threadW),
        background: metal(color),
      }));
    }
    wrap.appendChild(g);
    parent.appendChild(wrap);

    if (reduced) return;
    g.style.transform = 'scaleX(0)';
    void fx.run(g, [
      { transform: 'scaleX(0)', opacity: 0 },
      { transform: 'scaleX(0.06)', opacity: 1, offset: 0.08 },
      { transform: 'scaleX(1)', opacity: 1 },
    ], { duration: dur, delay, easing: EASE_DRAW, fill: 'forwards' });

    // Burnisher spark riding the tip while the thread is drawn out.
    const tip = divEl(doc, {
      position: 'absolute',
      left: cq(-7),
      top: cq(-7),
      width: cq(14),
      height: cq(14),
      borderRadius: '50%',
      background: `radial-gradient(circle, #fff 0 12%, ${alpha(GOLD_SPEC, 0.95)} 22%, ${alpha(GOLD_HI, 0.5)} 42%, ${alpha(GOLD_HI, 0)} 70%)`,
      opacity: '0',
      willChange: 'transform, opacity',
    });
    wrap.appendChild(tip);
    void fx.run(tip, [
      { transform: 'translateX(0) scale(0.6)', opacity: 0 },
      { transform: `translateX(${cq(len * 0.06)}) scale(1)`, opacity: 1, offset: 0.08 },
      { transform: `translateX(${cq(len * 0.97)}) scale(1)`, opacity: 1, offset: 0.92 },
      { transform: `translateX(${cq(len)}) scale(0.4)`, opacity: 0 },
    ], { duration: dur, delay, easing: EASE_DRAW, fill: 'forwards' });

    if (!stitched) {
      // Pulled taut: a quick transverse twang that decays.
      const amp = Math.min(2.2, 0.8 + len / 260);
      void fx.run(vib, [
        { transform: 'translateY(0)' },
        { transform: `translateY(${cq(amp)})`, offset: 0.18 },
        { transform: `translateY(${cq(-amp * 0.55)})`, offset: 0.42 },
        { transform: `translateY(${cq(amp * 0.25)})`, offset: 0.66 },
        { transform: 'translateY(0)' },
      ], { duration: 360, delay: delay + dur * 0.92, easing: 'ease-out' });
    }

    if (flow && !stitched) {
      // A single specular glint now and then — never a strobe.
      const glint = divEl(doc, {
        position: 'absolute',
        left: cq(-16),
        top: cq(-2.6),
        width: cq(32),
        height: cq(5.2),
        borderRadius: cq(3),
        background: `linear-gradient(90deg, transparent, ${alpha(GOLD_SPEC, 0.95)} 45%, #fff 50%, ${alpha(GOLD_SPEC, 0.95)} 55%, transparent)`,
        opacity: '0',
        willChange: 'transform, opacity',
      });
      wrap.appendChild(glint);
      const cycle = 5200 + (phase % 7) * 430;
      const travel = Math.min(1400, 420 + len * 1.4);
      fx.loop(glint, windowed(cycle, 0, travel, [
        { t: 0, transform: 'translateX(0)', opacity: 0 },
        { t: 0.15, transform: `translateX(${cq(len * 0.15)})`, opacity: 1 },
        { t: 0.85, transform: `translateX(${cq(len * 0.85)})`, opacity: 1 },
        { t: 1, transform: `translateX(${cq(len)})`, opacity: 0 },
      ]), { duration: cycle, delay: delay + dur + 900 + (phase % 5) * 610, iterations: Infinity, easing: 'linear' });
    }
  };

  sources.forEach((src, pi) => {
    const piece = pieces.get(src);
    if (!piece) return;
    const color = piece.color === 'w' ? colorW : colorB;
    const c0 = squareCenter(src, asWhite);
    const rays = pieceRays(src, pieces, { xray });
    rays.forEach((ray, ri) => {
      const last = ray.squares[ray.squares.length - 1];
      const delay = pi * pieceStagger + ri * stagger;
      const c1 = squareCenter(last, asWhite);
      const ux = c1.x - c0.x;
      const uy = c1.y - c0.y;
      const ul = Math.hypot(ux, uy) || 1;
      // Start at the piece's base edge; stop at the target piece's base.
      const s0 = 22;
      const s1 = pieces.has(last) ? 30 : 0;
      const sliding = ray.squares.length;
      rayCounter += 1;
      addThread(
        c0.x + (ux / ul) * s0, c0.y + (uy / ul) * s0,
        c1.x - (ux / ul) * s1, c1.y - (uy / ul) * s1,
        color, delay, grow, false, rayCounter,
      );
      entranceEnd = Math.max(entranceEnd, delay + grow);

      ray.squares.forEach((sq, k) => {
        targets.add(sq);
        const at = delay + grow * Math.pow((k + 1) / sliding, 0.8);
        const occupant = pieces.get(sq);
        if (occupant) {
          noteRing(sq, occupant.color !== piece.color ? 'hit' : 'defend', at, ux);
        } else if (k === sliding - 1 && !studs.has(sq)) {
          studs.set(sq, { color, delay: at });
        }
      });

      // X-ray: a stitched hairline over the blocker through to the next piece.
      if (xray && ray.blocker && ray.through.length) {
        const endSq = ray.through[ray.through.length - 1];
        const cb = squareCenter(ray.blocker, asWhite);
        const ce = squareCenter(endSq, asWhite);
        const xDelay = delay + grow * 0.95;
        const xDur = Math.max(300, grow * 0.9);
        const vx = ce.x - cb.x;
        const vy = ce.y - cb.y;
        const vl = Math.hypot(vx, vy) || 1;
        const trimEnd = pieces.has(endSq) ? 34 : 0;
        addThread(
          cb.x + (vx / vl) * 36, cb.y + (vy / vl) * 36,
          ce.x - (vx / vl) * trimEnd, ce.y - (vy / vl) * trimEnd,
          xrayColor, xDelay, xDur, true, rayCounter, over,
        );
        entranceEnd = Math.max(entranceEnd, xDelay + xDur);
        ray.through.forEach((sq, k) => {
          targets.add(sq);
          const at = xDelay + xDur * Math.pow((k + 1) / ray.through.length, 0.85);
          if (pieces.has(sq)) noteRing(sq, 'xray', at, vx);
        });
      }
    });

    // The source piece itself catches a warm gold rim light (focused webs only).
    if (focused && !reduced) {
      rimPiece(fx, src, GOLD_HI, { delay: pi * pieceStagger, strength: 0.8, durationMs: 420 });
    }
  });

  // ── Brass studs pinning the threads on empty end squares (underlay) ──
  for (const [sq, { color, delay }] of studs) {
    const box = squareBox(doc, sq, asWhite);
    const shadow = divEl(doc, {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: cq(13),
      height: cq(13),
      marginLeft: cq(-6.5 + 1.2),
      marginTop: cq(-6.5 + 1.8),
      borderRadius: '50%',
      background: `radial-gradient(circle, ${umber(0.55)} 0 40%, ${umber(0)} 72%)`,
    });
    const stud = divEl(doc, {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: cq(9),
      height: cq(9),
      marginLeft: cq(-4.5),
      marginTop: cq(-4.5),
      borderRadius: '50%',
      background: `radial-gradient(circle at 35% 30%, ${GOLD_SPEC} 0 14%, ${GOLD_HI} 30%, ${color} 62%, ${alpha('#5a3d15', 1)} 100%)`,
      boxShadow: `0 0 0 ${cq(0.7)} ${umber(0.5)}`,
      willChange: 'transform, opacity',
    });
    box.appendChild(shadow);
    box.appendChild(stud);
    under.appendChild(box);
    if (reduced) continue;
    stud.style.opacity = '0';
    shadow.style.opacity = '0';
    // Dropped in: falls from above, its shadow tightening as it lands.
    void fx.run(stud, [
      { transform: `translateY(${cq(-10)}) scale(1.35)`, opacity: 0, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
      { transform: 'translateY(0) scale(1.08, 0.9)', opacity: 1, offset: 0.62, easing: EASE_SETTLE },
      { transform: 'translateY(0) scale(1)', opacity: 1 },
    ], { duration: 360, delay: delay - 120, fill: 'forwards' });
    void fx.run(shadow, [
      { transform: 'scale(1.8)', opacity: 0 },
      { transform: 'scale(1)', opacity: 1, offset: 0.62 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: 360, delay: delay - 120, easing: 'ease-in', fill: 'forwards' });
  }

  // ── Pieces the threads land on ──
  if (showRings) {
    for (const [sq, spec] of rings) {
      const defend = spec.role === 'defend';
      const color = spec.role === 'hit' ? hitColor : spec.role === 'xray' ? xrayColor : defendColor;

      // A light pool under the piece's base (underlay).
      const poolBox = squareBox(doc, sq, asWhite, {}, -14);
      const pool = divEl(doc, {
        position: 'absolute',
        inset: '0',
        background: defend
          ? `radial-gradient(ellipse 46% 34% at 50% 62%, ${alpha(color, 0.6)} 0%, ${alpha(color, 0.26)} 52%, ${alpha(color, 0)} 100%)`
          : `radial-gradient(ellipse 48% 36% at 50% 62%, ${alpha('#ffb066', 0.75)} 0%, ${alpha(color, 0.55)} 30%, ${alpha(CRIMSON, 0.3)} 60%, ${alpha(CRIMSON, 0)} 100%)`,
        willChange: 'transform, opacity',
      });
      poolBox.appendChild(pool);
      under.appendChild(poolBox);

      // Count coin on the host plane (over pieces), bottom-right of the square.
      if (showCounts && spec.count >= 2 && !defend) {
        const box = squareBox(doc, sq, asWhite);
        const c = coin(doc, String(spec.count), 22, spec.role === 'hit' ? GOLD : GOLD);
        c.style.right = cq(3);
        c.style.bottom = cq(3);
        box.appendChild(c);
        over.appendChild(box);
        if (!reduced) {
          c.style.opacity = '0';
          void fx.run(c, [
            { transform: `translateY(${cq(-12)}) scale(1.3)`, opacity: 0, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
            { transform: 'translateY(0) scale(1.06, 0.92)', opacity: 1, offset: 0.55, easing: EASE_SETTLE },
            { transform: 'translateY(0) scale(1)', opacity: 1 },
          ], { duration: 440, delay: spec.delay + 200, fill: 'forwards' });
        }
      }

      if (reduced) continue;
      pool.style.opacity = '0';
      void fx.run(pool, [
        { transform: 'scale(0.55)', opacity: 0 },
        { transform: 'scale(1.06)', opacity: 1, offset: 0.5 },
        { transform: 'scale(1)', opacity: 1 },
      ], { duration: 620, delay: spec.delay, easing: EASE_SETTLE, fill: 'forwards' });
      entranceEnd = Math.max(entranceEnd, spec.delay + 620);
      if (!defend) {
        // Smoulder: a slow, slight breathing of the heat — never a strobe.
        fx.loop(pool, [
          { opacity: 1 }, { opacity: 0.78 }, { opacity: 1 },
        ], { duration: 2900 + (spec.delay % 7) * 110, delay: spec.delay + 640, iterations: Infinity, easing: 'ease-in-out' });
      }

      const el = ctx.pieceEl(sq);
      if (!el || defend) continue;
      // Rim light on the struck piece, and a small flinch away from the attacker.
      rimPiece(fx, sq, color, { delay: spec.delay, durationMs: 260 });
      const glyph = glyphOf(el);
      if (glyph && focused) {
        const dir = spec.dx >= 0 ? 1 : -1;
        void fx.run(glyph, [
          { rotate: '0deg' },
          { rotate: `${4.5 * dir}deg`, offset: 0.22 },
          { rotate: `${-1.6 * dir}deg`, offset: 0.55 },
          { rotate: `${0.5 * dir}deg`, offset: 0.8 },
          { rotate: '0deg' },
        ], { duration: 520, delay: spec.delay, easing: 'ease-out' });
        // A few sparks jump off the contact point.
        const sparkBox = squareBox(doc, sq, asWhite, {}, 0);
        const sparkOrigin = divEl(doc, { position: 'absolute', left: '50%', top: '62%' });
        sparkBox.appendChild(sparkOrigin);
        over.appendChild(sparkBox);
        for (let i = 0; i < 5; i++) {
          const s = emberSpark(doc, 5 + (i % 2) * 2);
          sparkOrigin.appendChild(s);
          const a = (-150 + i * 30 + (spec.dx >= 0 ? 10 : -10)) * (Math.PI / 180);
          const v = 150 + (i % 3) * 45;
          void fx.run(s, ballistic(Math.cos(a) * v, Math.sin(a) * v, 520, 520 + i * 40, { endScale: 0.3 }), {
            duration: 520 + i * 40, delay: spec.delay, easing: 'linear', fill: 'forwards',
          });
        }
      }
    }
  }

  // Reduced motion: one quick fade of both layers, nothing loops.
  if (reduced) {
    for (const layer of [under, over]) {
      layer.style.opacity = '0';
      void fx.run(layer, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
    }
    entranceEnd = 180;
  }

  const entered = fx.wait(entranceEnd + 40);
  let cleared: Promise<void> | null = null;
  return {
    entered,
    targets: Array.from(targets),
    clear(durationMs = 360) {
      cleared ??= fx.retire(durationMs);
      return cleared;
    },
  };
}
