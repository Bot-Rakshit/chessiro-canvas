// broadcast.hologram — the piece, lifted into a museum showcase.
//
// (The name is kept for API compatibility; nothing about it is a hologram any
// more.) A replica of the piece peels up off the real one and rises above
// its square, where it comes to rest on a small turned-brass turntable under
// a warm gallery spotlight. A glass vitrine is lowered over it and settles;
// a single reflection glides across the glass. The replica turns slowly on
// its turntable — a gentle back-and-forth by default, or full turns — while
// a specular highlight slides across its silhouette and the drum's grooves
// roll with it. A gold-foil serif plaque on the plinth names it, with
// optional notes underneath. The real piece keeps a warm rim light and sits
// in a soft pool of the same light; the floating case throws a faint shadow
// onto the board. On clear the case lifts away and the replica sinks back
// into the piece.

import { resolvePieceImageSrc } from '../../defaultPieces';
import type { HologramHandle, HologramOptions, Square } from '../../types';
import { divEl, isSquare, squareCenter, type BroadcastContext } from '../context';
import { cq, Fx, pct } from './analysisKit';
import {
  EASE_LIFT, EASE_SETTLE, GOLD, GOLD_HI, GOLD_SPEC, IVORY, SERIF,
  alpha, dustMote, goldLeaf, hot, rimPiece, rng, seedOf, shade, umber,
} from './analysisLook';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

interface PieceVisualSource {
  imgSrc: string | null;
  templateEl: Element | null;
  dark: boolean;
}

function resolveVisual(ctx: BroadcastContext, square: Square, explicitPiece?: string): PieceVisualSource | null {
  const boardPiece = ctx.pieces().get(square);
  if (explicitPiece) {
    return { imgSrc: resolvePieceImageSrc(explicitPiece), templateEl: null, dark: /^b/i.test(explicitPiece) };
  }
  const dark = boardPiece?.color === 'b';
  const pieceNode = ctx.pieceEl(square);
  if (pieceNode) {
    const img = pieceNode.querySelector('img');
    if (img && img.src) return { imgSrc: img.src, templateEl: null, dark };
    const glyph = pieceNode.querySelector('[data-cc-glyph]') ?? pieceNode.firstElementChild;
    if (glyph?.firstElementChild) return { imgSrc: null, templateEl: glyph.firstElementChild, dark };
  }
  if (boardPiece) {
    return { imgSrc: resolvePieceImageSrc(`${boardPiece.color}${boardPiece.role.toUpperCase()}`), templateEl: null, dark };
  }
  return null;
}

function createVisualNode(doc: Document, source: PieceVisualSource): HTMLElement {
  if (source.imgSrc) {
    const img = doc.createElement('img');
    img.src = source.imgSrc;
    img.alt = '';
    img.draggable = false;
    Object.assign(img.style, {
      position: 'absolute', inset: '0', width: '100%', height: '100%',
      objectFit: 'contain', pointerEvents: 'none', userSelect: 'none',
    });
    return img;
  }
  const wrap = divEl(doc, { position: 'absolute', inset: '0', pointerEvents: 'none' });
  const clone = source.templateEl!.cloneNode(true) as HTMLElement;
  if (clone.style) Object.assign(clone.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
  wrap.appendChild(clone);
  return wrap;
}

function noopHandle(): HologramHandle {
  return { ready: Promise.resolve(), clear: () => Promise.resolve(), setText: () => {} };
}

/**
 * Lift a replica of the piece on `square` into a lit museum showcase above
 * it. Persistent until `handle.clear()` or `broadcast.clear()`.
 */
export function hologram(ctx: BroadcastContext, square: Square, options: HologramOptions = {}): HologramHandle {
  if (!isSquare(square)) return noopHandle();
  const source = resolveVisual(ctx, square, options.piece);
  if (!source) return noopHandle();
  const fx = new Fx(ctx, 'host');
  if (fx.dead) return noopHandle();
  const over = fx.layer();
  const under = fx.layer(undefined, 'underlay');
  if (!over || !under) {
    fx.dispose();
    return noopHandle();
  }
  const doc = fx.doc;
  const asWhite = ctx.asWhite();
  const reduced = ctx.reduced(options.force);

  const metal = options.color ?? GOLD;
  const lightTint = options.accent ?? GOLD_SPEC;
  const rise = clamp(Number.isFinite(options.rise) ? (options.rise as number) : 1.0, 0.15, 3.5);
  const scale = clamp(Number.isFinite(options.scale) ? (options.scale as number) : 1.35, 0.5, 2.5);
  const spin = options.spin !== false && !reduced;
  const turntable = options.turntable ?? 'sway';
  const period = Math.max(1200, options.spinPeriodMs ?? 9000);
  const showLight = options.cone !== false;
  const showCase = options.vitrine !== false;

  // ── Geometry (board units) ──
  const c = squareCenter(square, asWhite);
  const size = scale * 100; // replica box (a square-sized piece glyph scaled)
  const caseW = size * 0.98;
  const caseH = size * 1.12;
  const discW = size * 0.74;
  const discH = discW * 0.26;
  const drumH = size * 0.1;
  // Plinth top where the replica's feet stand. The glyph's feet sit ~8% above
  // the bottom of its box, so the box bottom hangs just below the disc top.
  let baseY = c.y - rise * 100 + size * 0.2;
  const minBase = caseH + 10;
  if (baseY < minBase) baseY = Math.min(c.y - 30, minBase);
  const cx = clamp(c.x, caseW / 2 + 6, 800 - caseW / 2 - 6);
  const boxTop = baseY - size * 0.9;

  // ── Underlay: a pool of warm light round the real piece, and the case's shadow ──
  const pool = divEl(doc, {
    position: 'absolute',
    left: pct(c.x - 90), top: pct(c.y - 90), width: pct(180), height: pct(180),
    borderRadius: '50%',
    background: `radial-gradient(circle closest-side, ${alpha(lightTint, 0.5)} 0%, ${alpha(GOLD_HI, 0.2)} 50%, ${alpha(GOLD_HI, 0)} 100%)`,
    willChange: 'transform, opacity',
  });
  under.appendChild(pool);
  const groundShadow = divEl(doc, {
    position: 'absolute',
    left: pct(cx - caseW * 0.5 + 18), top: pct(c.y + 6), width: pct(caseW), height: pct(caseW * 0.3),
    borderRadius: '50%',
    background: `radial-gradient(ellipse closest-side, ${umber(0.32)} 0%, ${umber(0.12)} 60%, ${umber(0)} 100%)`,
    willChange: 'transform, opacity',
  });
  under.appendChild(groundShadow);

  // ── Host: spotlight ──
  const cone = divEl(doc, {
    position: 'absolute',
    left: pct(cx - caseW * 0.62), top: '0', width: pct(caseW * 1.24), height: pct(baseY + drumH),
    background: `linear-gradient(180deg, ${alpha(lightTint, 0.0)} 0%, ${alpha(lightTint, 0.07)} 40%, ${alpha(lightTint, 0.2)} 100%)`,
    clipPath: 'polygon(41% 0, 59% 0, 100% 100%, 0 100%)',
    filter: `blur(${cq(5)})`,
    willChange: 'opacity',
  });
  if (showLight) over.appendChild(cone);

  // ── Host: plinth (drum + turntable disc) ──
  const plinth = divEl(doc, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', willChange: 'transform, opacity' });
  const drum = divEl(doc, {
    position: 'absolute',
    left: pct(cx - discW / 2), top: pct(baseY), width: pct(discW), height: pct(drumH + discH / 2),
    borderRadius: `0 0 50% 50% / 0 0 ${cq(discH)} ${cq(discH)}`,
    background: [
      `repeating-linear-gradient(90deg, ${umber(0.0)} 0 ${cq(5)}, ${umber(0.22)} ${cq(5)} ${cq(6)})`,
      `linear-gradient(90deg, ${shade(metal, 0.55)} 0%, ${hot(metal, 0.2)} 30%, ${GOLD_SPEC} 42%, ${metal} 60%, ${shade(metal, 0.6)} 100%)`,
    ].join(', '),
    backgroundSize: `${cq(48)} 100%, 100% 100%`,
    boxShadow: `0 ${cq(4)} ${cq(8)} ${umber(0.5)}`,
  });
  const disc = divEl(doc, {
    position: 'absolute',
    left: pct(cx - discW / 2), top: pct(baseY - discH / 2), width: pct(discW), height: pct(discH),
    borderRadius: '50%',
    background: `radial-gradient(ellipse at 40% 35%, ${GOLD_SPEC} 0%, ${hot(metal, 0.35)} 24%, ${metal} 55%, ${shade(metal, 0.35)} 100%)`,
    boxShadow: `inset 0 0 0 ${cq(1.4)} ${alpha(shade(metal, 0.45), 0.9)}, inset 0 ${cq(-1.5)} ${cq(3)} ${umber(0.35)}`,
  });
  // A contact shadow where the replica stands.
  const foot = divEl(doc, {
    position: 'absolute',
    left: pct(cx - discW * 0.3), top: pct(baseY - discH * 0.32), width: pct(discW * 0.6), height: pct(discH * 0.55),
    borderRadius: '50%',
    background: `radial-gradient(ellipse closest-side, ${umber(0.55)} 0%, ${umber(0)} 100%)`,
  });
  plinth.appendChild(drum);
  plinth.appendChild(disc);
  plinth.appendChild(foot);
  over.appendChild(plinth);

  // ── Host: the replica on its turntable ──
  const stage = divEl(doc, {
    position: 'absolute',
    left: pct(cx - size / 2), top: pct(boxTop), width: pct(size), height: pct(size),
    perspective: cq(520),
    willChange: 'transform, opacity',
  });
  const turn = divEl(doc, { position: 'absolute', inset: '0', transformStyle: 'preserve-3d', transformOrigin: '50% 50%' });
  const replica = divEl(doc, {
    position: 'absolute',
    inset: '0',
    filter: source.dark
      ? `sepia(0.3) brightness(1.12) contrast(1.05) drop-shadow(0 0 ${cq(1.2)} ${alpha(GOLD_SPEC, 0.95)}) drop-shadow(0 ${cq(2)} ${cq(4)} ${umber(0.45)})`
      : `sepia(0.32) saturate(0.85) brightness(1.06) drop-shadow(0 0 ${cq(1.2)} ${alpha(hot(metal, 0.3), 0.9)}) drop-shadow(0 ${cq(2)} ${cq(4)} ${umber(0.45)})`,
  });
  replica.appendChild(createVisualNode(doc, source));
  turn.appendChild(replica);
  // A specular band sliding across the silhouette (masked to the piece).
  let sheen: HTMLDivElement | null = null;
  if (source.imgSrc && spin) {
    sheen = divEl(doc, {
      position: 'absolute',
      inset: '0',
      background: `linear-gradient(100deg, transparent 30%, ${alpha('#ffffff', 0.55)} 46%, ${alpha(GOLD_SPEC, 0.35)} 52%, transparent 66%)`,
      backgroundSize: '300% 100%',
      backgroundPosition: '100% 0',
      mixBlendMode: 'soft-light',
    });
    const mask = `url("${source.imgSrc}") center / contain no-repeat`;
    sheen.style.setProperty('mask', mask);
    sheen.style.setProperty('-webkit-mask', mask);
    turn.appendChild(sheen);
  }
  stage.appendChild(turn);
  over.appendChild(stage);

  // ── Host: glass vitrine ──
  const vitrine = divEl(doc, {
    position: 'absolute',
    left: pct(cx - caseW / 2), top: pct(baseY - caseH + discH * 0.1), width: pct(caseW), height: pct(caseH),
    willChange: 'transform, opacity',
  });
  if (showCase) {
    const glass = divEl(doc, {
      position: 'absolute',
      inset: '0',
      borderRadius: cq(2),
      background: `linear-gradient(180deg, ${alpha(IVORY, 0.1)} 0%, ${alpha(IVORY, 0.04)} 60%, ${alpha(IVORY, 0.1)} 100%)`,
      boxShadow: `inset 0 0 0 ${cq(0.9)} ${alpha(IVORY, 0.55)}, inset ${cq(2)} 0 ${cq(3)} ${alpha(IVORY, 0.12)}, 0 0 0 ${cq(0.6)} ${umber(0.3)}`,
    });
    // Static reflection, and the one that glides across on arrival.
    const reflect = divEl(doc, {
      position: 'absolute', inset: '0', overflow: 'hidden',
      background: `linear-gradient(118deg, transparent 12%, ${alpha('#ffffff', 0.16)} 16%, transparent 24%, transparent 70%, ${alpha('#ffffff', 0.08)} 74%, transparent 78%)`,
    });
    const glide = divEl(doc, {
      position: 'absolute', inset: '0',
      background: `linear-gradient(118deg, transparent 40%, ${alpha('#ffffff', 0.4)} 50%, transparent 60%)`,
      backgroundSize: '300% 100%',
      backgroundPosition: '100% 0',
      opacity: '0',
    });
    reflect.appendChild(glide);
    const lid = divEl(doc, {
      position: 'absolute', left: cq(-3), right: cq(-3), top: cq(-5), height: cq(6),
      borderRadius: cq(1.5),
      background: goldLeaf(metal, 180),
      boxShadow: `0 ${cq(1.2)} ${cq(2)} ${umber(0.45)}`,
    });
    vitrine.appendChild(glass);
    vitrine.appendChild(reflect);
    vitrine.appendChild(lid);
    // Brass corner posts.
    for (const side of ['left', 'right'] as const) {
      vitrine.appendChild(divEl(doc, {
        position: 'absolute', top: '0', bottom: '0', [side]: cq(-1.2), width: cq(2.4),
        background: goldLeaf(metal, 90),
        opacity: '0.85',
      } as Partial<CSSStyleDeclaration>));
    }
    over.appendChild(vitrine);
    if (!reduced) {
      void fx.run(glide, [
        { opacity: 0, backgroundPosition: '100% 0' },
        { opacity: 1, backgroundPosition: '50% 0', offset: 0.5 },
        { opacity: 0, backgroundPosition: '0% 0' },
      ], { duration: 1100, delay: 1250, easing: 'ease-in-out', fill: 'forwards' });
    }
  }

  // ── Host: plaque on the plinth ──
  const plaqueEl = divEl(doc, {
    position: 'absolute',
    // A header card above the vitrine, so it never covers the real piece.
    left: pct(cx), top: pct(baseY - caseH - 9),
    translate: '-50% -100%',
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: cq(2.5),
    padding: `${cq(4)} ${cq(11)} ${cq(4.5)}`,
    borderRadius: cq(4),
    background: 'linear-gradient(180deg, rgba(36, 25, 13, 0.88), rgba(18, 12, 6, 0.92))',
    boxShadow: `inset 0 0 0 ${cq(0.9)} ${alpha(metal, 0.8)}, inset 0 ${cq(1)} 0 ${alpha(GOLD_SPEC, 0.18)}, 0 ${cq(2.5)} ${cq(7)} ${umber(0.45)}`,
    whiteSpace: 'nowrap',
    willChange: 'transform, opacity',
  } as Partial<CSSStyleDeclaration>);
  let hasText = false;
  const fillPlaque = (label?: string, stats?: string[]) => {
    plaqueEl.textContent = '';
    hasText = !!label || !!(stats && stats.length);
    if (label) {
      const t = divEl(doc, {
        font: `600 ${cq(11)}/1.1 ${SERIF}`, fontVariant: 'small-caps', letterSpacing: '0.16em',
        color: GOLD_HI, textShadow: `0 ${cq(0.6)} 0 ${umber(0.8)}`,
      });
      t.textContent = label;
      plaqueEl.appendChild(t);
    }
    if (stats && stats.length) {
      if (label) {
        plaqueEl.appendChild(divEl(doc, { width: cq(26), height: cq(0.8), background: alpha(metal, 0.7) }));
      }
      for (const line of stats) {
        const s = divEl(doc, { font: `italic 500 ${cq(9)}/1.15 ${SERIF}`, letterSpacing: '0.04em', color: alpha(IVORY, 0.92) });
        s.textContent = line;
        plaqueEl.appendChild(s);
      }
    }
    plaqueEl.style.display = hasText ? 'flex' : 'none';
  };
  fillPlaque(options.label, options.stats);
  over.appendChild(plaqueEl);

  // The real piece keeps a warm rim light while it is on show.
  rimPiece(fx, square, hot(metal, 0.35), { delay: reduced ? 0 : 60, strength: 0.8, durationMs: reduced ? 1 : 360 });

  // ── Motion ──
  const restStage = 'translate(0, 0) scale(1)';
  const fromStage = `translate(${cq(c.x - cx)}, ${cq(c.y - (boxTop + size / 2))}) scale(${(1 / scale).toFixed(3)})`;
  let entranceEnd = 200;
  if (reduced) {
    for (const layer of [over, under]) {
      layer.style.opacity = '0';
      void fx.run(layer, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out', fill: 'forwards' });
    }
  } else {
    // The pool and the rim light come up first.
    void fx.run(pool, [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }], {
      duration: 600, easing: EASE_SETTLE, fill: 'backwards',
    });
    // The replica peels off the piece and rises, slowing at the top.
    void fx.run(stage, [
      { transform: fromStage, opacity: 0, easing: 'linear' },
      { transform: fromStage, opacity: 0.9, offset: 0.12, easing: EASE_LIFT },
      { transform: `translate(0, ${cq(-6)}) scale(1.02)`, offset: 0.78, easing: EASE_SETTLE },
      { transform: restStage, opacity: 1 },
    ], { duration: 900, delay: 120, fill: 'backwards' });
    void fx.run(groundShadow, [
      { opacity: 0, transform: 'scale(0.6)' },
      { opacity: 1, transform: 'scale(1)' },
    ], { duration: 900, delay: 200, easing: EASE_SETTLE, fill: 'backwards' });
    // The plinth slides in under its feet.
    void fx.run(plinth, [
      { opacity: 0, transform: `translateY(${cq(10)})` },
      { opacity: 1, transform: 'translateY(0)' },
    ], { duration: 620, delay: 560, easing: EASE_SETTLE, fill: 'backwards' });
    if (showLight) {
      void fx.run(cone, [{ opacity: 0 }, { opacity: 1 }], { duration: 900, delay: 420, easing: 'ease-out', fill: 'backwards' });
    }
    // The vitrine is lowered over it: falls the last few units, bumps, settles.
    if (showCase) {
      void fx.run(vitrine, [
        { opacity: 0, transform: `translateY(${cq(-34)})`, easing: 'cubic-bezier(0.3, 0, 0.7, 0.4)' },
        { opacity: 1, transform: `translateY(${cq(1.6)})`, offset: 0.7, easing: 'ease-out' },
        { opacity: 1, transform: `translateY(${cq(-0.6)})`, offset: 0.85, easing: 'ease-in-out' },
        { opacity: 1, transform: 'translateY(0)' },
      ], { duration: 620, delay: 820, fill: 'backwards' });
    }
    if (hasText) {
      void fx.run(plaqueEl, [
        { opacity: 0, transform: `translateY(${cq(-6)})` },
        { opacity: 1, transform: 'translateY(0)' },
      ], { duration: 460, delay: 1150, easing: EASE_SETTLE, fill: 'backwards' });
    }
    entranceEnd = 1450;

    if (spin) {
      // The turntable: a slow, weighted back-and-forth (or full turns).
      const t0 = 1100;
      if (turntable === 'spin') {
        fx.loop(turn, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(360deg)' }], {
          duration: period, delay: t0, iterations: Infinity, easing: 'linear',
        });
      } else {
        fx.loop(turn, [
          { transform: 'rotateY(0deg)', easing: 'ease-in-out' },
          { transform: 'rotateY(38deg)', offset: 0.25, easing: 'ease-in-out' },
          { transform: 'rotateY(0deg)', offset: 0.5, easing: 'ease-in-out' },
          { transform: 'rotateY(-38deg)', offset: 0.75, easing: 'ease-in-out' },
          { transform: 'rotateY(0deg)' },
        ], { duration: period, delay: t0, iterations: Infinity });
      }
      if (sheen) {
        fx.loop(sheen, [
          { backgroundPosition: '100% 0', easing: 'ease-in-out' },
          { backgroundPosition: '0% 0', offset: 0.5, easing: 'ease-in-out' },
          { backgroundPosition: '100% 0' },
        ], { duration: period, delay: t0, iterations: Infinity });
      }
      fx.loop(drum, [
        { backgroundPosition: `0 0, 0 0` },
        { backgroundPosition: `${cq(turntable === 'spin' ? 96 : 24)} 0, 0 0`, offset: 0.25 },
        { backgroundPosition: `0 0, 0 0`, offset: 0.5 },
        { backgroundPosition: `${cq(turntable === 'spin' ? 192 : -24)} 0, 0 0`, offset: 0.75 },
        { backgroundPosition: `${turntable === 'spin' ? cq(256) : '0'} 0, 0 0` },
      ], { duration: period, delay: t0, iterations: Infinity, easing: turntable === 'spin' ? 'linear' : 'ease-in-out' });
      // Motes drifting down through the spotlight.
      if (showLight) {
        const rand = rng(seedOf(square) ^ 0x5eed);
        for (let i = 0; i < 6; i++) {
          const anchor = divEl(doc, {
            position: 'absolute',
            left: pct(cx + (rand() - 0.5) * caseW * 0.6),
            top: pct(baseY * (0.15 + rand() * 0.45)),
          });
          const mote = dustMote(doc, 2.4 + rand() * 2, GOLD_SPEC, 0.85);
          anchor.appendChild(mote);
          over.insertBefore(anchor, plinth);
          fx.loop(mote, [
            { transform: 'translate(0, 0)', opacity: 0 },
            { transform: `translate(${cq((rand() - 0.5) * 12)}, ${cq(14)})`, opacity: 0.85, offset: 0.35 },
            { transform: `translate(${cq((rand() - 0.5) * 20)}, ${cq(46)})`, opacity: 0 },
          ], { duration: 4600 + rand() * 2600, delay: 900 + i * 520, iterations: Infinity, easing: 'ease-in-out' });
        }
      }
    }
  }

  const ready = fx.wait(entranceEnd + 40);
  let clearing: Promise<void> | null = null;
  const clear = (durationMs = 700): Promise<void> => {
    if (clearing) return clearing;
    if (fx.isDisposed || durationMs <= 0 || reduced) {
      clearing = fx.retire(reduced ? Math.min(durationMs, 220) : 0);
      return clearing;
    }
    const d = durationMs;
    clearing = (async () => {
      // The case lifts away; the replica sinks back into the piece.
      const exits: Array<Promise<void>> = [
        fx.run(vitrine, [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: `translateY(${cq(-30)})` }], {
          duration: d * 0.55, easing: 'cubic-bezier(0.5, 0, 0.75, 0)', fill: 'forwards',
        }),
        fx.run(plaqueEl, [{ opacity: 1 }, { opacity: 0 }], { duration: d * 0.4, easing: 'ease-out', fill: 'forwards' }),
        fx.run(plinth, [{ opacity: 1 }, { opacity: 0 }], { duration: d * 0.5, delay: d * 0.2, easing: 'ease-out', fill: 'forwards' }),
        fx.run(cone, [{ opacity: 1 }, { opacity: 0 }], { duration: d * 0.6, easing: 'ease-out', fill: 'forwards' }),
        fx.run(stage, [
          { transform: restStage, opacity: 1, easing: 'cubic-bezier(0.55, 0, 0.85, 0.4)' },
          { transform: fromStage, opacity: 0 },
        ], { duration: d * 0.75, delay: d * 0.25, fill: 'forwards' }),
        fx.run(under, [{ opacity: 1 }, { opacity: 0 }], { duration: d, easing: 'ease-out', fill: 'forwards' }),
      ];
      await Promise.all(exits);
      await fx.retire(Math.min(160, d * 0.2));
    })();
    return clearing;
  };

  const setText = (label?: string, stats?: string[]): void => {
    if (clearing || fx.isDisposed) return;
    fillPlaque(label, stats);
    if (!reduced && hasText) {
      void fx.run(plaqueEl, [
        { opacity: 0, transform: `translateY(${cq(-4)})` },
        { opacity: 1, transform: 'translateY(0)' },
      ], { duration: 360, easing: EASE_SETTLE });
    }
  };

  return { ready, clear, setText };
}
