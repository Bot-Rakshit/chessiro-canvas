// broadcast.outpost — the square rises as a plinth.
//
// The outpost square lifts out of the board as a gold-rimmed slab: its sides
// show as it rises, the shadow it casts grows across the neighbouring
// squares, and the piece standing on it rises with it and catches a warm
// rim light. Sage buttresses arc in from the pawns that hold it up, each
// pawn glowing faintly, and a soft shaft of light falls on the plinth with
// a few motes drifting through it. On clear the piece is set back down.

import type { OutpostHandle, OutpostOptions, PieceColor, Square } from '../../types';
import type { BroadcastContext } from '../context';
import { boardSvg, divEl, isSquare, squareCenter, squareColRow, svgEl } from '../context';
import { cq, Fx, pct, squareBox } from './analysisKit';
import {
  EASE_SETTLE, GOLD, GOLD_HI, GOLD_SPEC, SAGE,
  alpha, boardTone, dustMote, plaque, rimPiece, rng, seedOf, shade, umber, hot,
} from './analysisLook';
import { pawnSupporters } from './pawns';

function noopHandle(): OutpostHandle {
  return { clear: () => Promise.resolve(), ready: Promise.resolve(), supporters: [] };
}

export function outpost(ctx: BroadcastContext, square: Square, options: OutpostOptions = {}): OutpostHandle {
  const fx = new Fx(ctx, 'underlay');
  if (fx.dead || !isSquare(square)) {
    fx.dispose();
    return noopHandle();
  }
  const doc = fx.doc;
  const asWhite = ctx.asWhite();
  const pieces = ctx.pieces();
  const reduced = ctx.reduced(options.force);
  const tone = boardTone(ctx);

  const occupant = pieces.get(square);
  const side: PieceColor = options.side ?? occupant?.color ?? 'w';
  const supporters = (options.supporters ?? pawnSupporters(pieces, square, side)).filter(isSquare);
  const rimColor = options.color ?? GOLD;
  const support = options.supportColor ?? SAGE;
  const h = Math.max(2, Math.min(30, options.height ?? 12));
  const showLight = options.light !== false;
  const dur = Math.max(300, options.durationMs ?? 900);

  const under = fx.layer(undefined, 'underlay');
  const over = fx.layer(undefined, 'host');
  if (!under || !over) {
    fx.dispose();
    return noopHandle();
  }

  // Light from the top-left: the slab lifts up-left, its shadow falls down-right.
  const lift = { x: -h * 0.35, y: -h * 0.6 };
  const c = squareCenter(square, asWhite);
  const [col, row] = squareColRow(square, asWhite);
  const t0 = reduced ? 0 : 60;

  // ── Cast shadow on the neighbouring squares ──
  const shadowBox = squareBox(doc, square, asWhite, {}, 3);
  const shadow = divEl(doc, {
    position: 'absolute',
    inset: '0',
    borderRadius: cq(6),
    background: umber(tone === 'light' ? 0.42 : 0.55),
    filter: `blur(${cq(4 + h * 0.3)})`,
    transform: `translate(${cq(h * 0.55)}, ${cq(h * 0.8)})`,
    willChange: 'transform, opacity',
  });
  shadowBox.appendChild(shadow);
  under.appendChild(shadowBox);

  // ── The slab: sides (thickness) and top ──
  const slab = squareBox(doc, square, asWhite, {}, 3);
  const sides = divEl(doc, {
    position: 'absolute',
    inset: '0',
    borderRadius: cq(4),
    background: `linear-gradient(135deg, ${shade(rimColor, 0.2)} 0%, ${shade(rimColor, 0.5)} 55%, ${shade(rimColor, 0.72)} 100%)`,
    boxShadow: `inset 0 0 0 ${cq(0.8)} ${umber(0.55)}`,
  });
  const top = divEl(doc, {
    position: 'absolute',
    inset: '0',
    borderRadius: cq(4),
    // Translucent polished top so the square's own colour shows through,
    // with a bevelled gold edge: lit along the top-left, dark bottom-right.
    background: `linear-gradient(135deg, ${alpha(GOLD_SPEC, tone === 'dark' ? 0.26 : 0.34)} 0%, ${alpha(GOLD_SPEC, 0.08)} 42%, ${umber(0.06)} 70%, ${umber(0.16)} 100%)`,
    boxShadow: [
      `inset 0 0 0 ${cq(1.8)} ${alpha(rimColor, 0.95)}`,
      `inset ${cq(1.4)} ${cq(1.4)} 0 ${cq(1.8)} ${alpha(hot(rimColor, 0.6), 0.9)}`,
      `inset ${cq(-1.4)} ${cq(-1.4)} 0 ${cq(1.8)} ${alpha(shade(rimColor, 0.45), 0.9)}`,
      `inset ${cq(3)} ${cq(3)} ${cq(6)} ${alpha(GOLD_SPEC, 0.25)}`,
    ].join(', '),
  });
  const glint = divEl(doc, {
    position: 'absolute',
    inset: '0',
    borderRadius: cq(5),
    background: `linear-gradient(115deg, transparent 35%, ${alpha(GOLD_SPEC, 0.55)} 48%, transparent 60%)`,
    backgroundSize: '300% 100%',
    backgroundPosition: '100% 0',
    opacity: '0',
  });
  const topWrap = divEl(doc, { position: 'absolute', inset: '0', willChange: 'transform' });
  topWrap.appendChild(top);
  topWrap.appendChild(glint);
  slab.appendChild(sides);
  slab.appendChild(topWrap);
  under.appendChild(slab);

  const restTop = `translate(${cq(lift.x)}, ${cq(lift.y)})`;
  const restSides = `translate(${cq(lift.x * 0.5)}, ${cq(lift.y * 0.5)})`;
  topWrap.style.transform = restTop;
  sides.style.transform = restSides;

  // The piece rides the plinth (translate in % of a square = board units).
  const pieceEl = ctx.pieceEl(square);
  const pieceRest = `${lift.x.toFixed(2)}% ${lift.y.toFixed(2)}%`;
  if (pieceEl) {
    if (reduced) {
      void fx.run(pieceEl, [{ translate: pieceRest }, { translate: pieceRest }], { duration: 1, fill: 'forwards' });
    } else {
      void fx.run(pieceEl, [
        { translate: '0 0', easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
        { translate: `${(lift.x * 1.12).toFixed(2)}% ${(lift.y * 1.12).toFixed(2)}%`, offset: 0.7, easing: EASE_SETTLE },
        { translate: pieceRest },
      ], { duration: dur, delay: t0, fill: 'forwards' });
    }
    fx.onExit((ms) => fx.run(pieceEl, [{ translate: pieceRest }, { translate: '0 0' }], {
      duration: ms, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards',
    }));
    rimPiece(fx, square, GOLD_HI, { delay: t0 + dur * 0.5, strength: 0.85, durationMs: 500 });
  }

  // ── Buttresses from the supporting pawns ──
  const svg = boardSvg(doc);
  under.appendChild(svg);
  const struts: SVGPathElement[] = [];
  supporters.forEach((sp) => {
    const a = squareCenter(sp, asWhite);
    const dx = c.x - a.x;
    const dy = c.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    // Start at the pawn's base edge, end on the plinth's near corner.
    const sx = a.x + (dx / len) * 28;
    const sy = a.y + (dy / len) * 28;
    const ex = c.x - (dx / len) * 46 + lift.x * 0.5;
    const ey = c.y - (dy / len) * 46 + lift.y * 0.5;
    // Bow outward, away from the centre line, like a corbel arc.
    const bow = 0.12;
    const mx = (sx + ex) / 2 - (dy / len) * len * bow * Math.sign(dx || 1) * (dy > 0 ? -1 : 1);
    const my = (sy + ey) / 2 + (dx / len) * len * bow * Math.sign(dx || 1) * (dy > 0 ? -1 : 1);
    const d = `M${sx.toFixed(1)} ${sy.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
    const bed = svgEl(doc, 'path', { d, fill: 'none', stroke: umber(0.5), 'stroke-width': 11, 'stroke-linecap': 'round', transform: 'translate(1.8 2.6)', pathLength: 1 });
    const edge = svgEl(doc, 'path', { d, fill: 'none', stroke: shade(support, 0.45), 'stroke-width': 8, 'stroke-linecap': 'round', pathLength: 1 });
    const body = svgEl(doc, 'path', { d, fill: 'none', stroke: support, 'stroke-width': 5.6, 'stroke-linecap': 'round', pathLength: 1 });
    const hi = svgEl(doc, 'path', { d, fill: 'none', stroke: GOLD_HI, 'stroke-opacity': 0.85, 'stroke-width': 1.3, 'stroke-linecap': 'round', transform: 'translate(-1 -1.4)', pathLength: 1 });
    for (const p of [bed, edge, body, hi]) {
      svg.appendChild(p);
      struts.push(p);
    }
    // A soft sage pool under the supporting pawn.
    const poolBox = squareBox(doc, sp, asWhite, {}, -10);
    const pool = divEl(doc, {
      position: 'absolute',
      inset: '0',
      background: `radial-gradient(ellipse 46% 34% at 50% 62%, ${alpha(support, 0.6)} 0%, ${alpha(support, 0.22)} 55%, ${alpha(support, 0)} 100%)`,
    });
    poolBox.appendChild(pool);
    under.appendChild(poolBox);
    if (!reduced) {
      pool.style.opacity = '0';
      void fx.run(pool, [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }], {
        duration: 600, delay: t0 + dur * 0.45, easing: EASE_SETTLE, fill: 'forwards',
      });
    }
  });

  // ── Shaft of light (host: it falls over the piece too) ──
  if (showLight) {
    const beamLen = 520;
    const beam = divEl(doc, {
      position: 'absolute',
      left: pct(c.x - 70),
      top: pct(c.y - beamLen),
      width: pct(140),
      height: pct(beamLen + 40),
      transformOrigin: '50% 100%',
      transform: 'rotate(-28deg)',
      background: `linear-gradient(180deg, ${alpha(GOLD_SPEC, 0)} 0%, ${alpha(GOLD_SPEC, 0.1)} 45%, ${alpha(GOLD_SPEC, tone === 'light' ? 0.26 : 0.22)} 88%, ${alpha(GOLD_SPEC, 0)} 100%)`,
      clipPath: 'polygon(38% 0, 62% 0, 100% 100%, 0 100%)',
      filter: `blur(${cq(7)})`,
      willChange: 'opacity',
    });
    over.appendChild(beam);
    const pool = divEl(doc, {
      position: 'absolute',
      left: pct(c.x - 80 + lift.x),
      top: pct(c.y - 80 + lift.y),
      width: pct(160),
      height: pct(160),
      borderRadius: '50%',
      background: `radial-gradient(circle closest-side, ${alpha(GOLD_SPEC, 0.32)} 0%, ${alpha(GOLD_HI, 0.12)} 55%, ${alpha(GOLD_HI, 0)} 100%)`,
    });
    under.appendChild(pool);
    // Motes drifting down through the beam.
    const rand = rng(seedOf(square));
    if (!reduced) {
      for (let i = 0; i < 7; i++) {
        // A point up the beam (it leans up-left from the plinth), jittered across it.
        const L = beamLen * (0.12 + rand() * 0.55);
        const across = (rand() - 0.5) * 50;
        const bx = c.x - 0.469 * L + 0.883 * across;
        const by = c.y + 40 - 0.883 * L + 0.469 * across;
        const anchor = divEl(doc, { position: 'absolute', left: cq(bx), top: cq(by) });
        const mote = dustMote(doc, 2.6 + rand() * 2, GOLD_SPEC, 0.9);
        anchor.appendChild(mote);
        over.appendChild(anchor);
        fx.loop(mote, [
          { transform: 'translate(0, 0)', opacity: 0 },
          { transform: `translate(${cq(0.469 * 16)}, ${cq(0.883 * 16)})`, opacity: 0.9, offset: 0.3 },
          { transform: `translate(${cq(0.469 * 50)}, ${cq(0.883 * 50)})`, opacity: 0 },
        ], { duration: 4200 + rand() * 2400, delay: t0 + dur * 0.6 + i * 380, iterations: Infinity, easing: 'ease-in-out' });
      }
      beam.style.opacity = '0';
      pool.style.opacity = '0';
      void fx.run(beam, [{ opacity: 0 }, { opacity: 1 }], { duration: 900, delay: t0 + dur * 0.3, easing: 'ease-out', fill: 'forwards' });
      void fx.run(pool, [{ opacity: 0 }, { opacity: 1 }], { duration: 900, delay: t0 + dur * 0.3, easing: 'ease-out', fill: 'forwards' });
    }
  }

  if (options.label) {
    const tagBox = squareBox(doc, square, asWhite);
    const tag = plaque(doc, options.label, 10.5);
    tag.style.left = '50%';
    tag.style.translate = '-50% 0';
    if (row < 7) tag.style.bottom = cq(-26); else tag.style.top = cq(-26);
    tagBox.appendChild(tag);
    over.appendChild(tagBox);
    if (!reduced) {
      tag.style.opacity = '0';
      void fx.run(tag, [{ opacity: 0, transform: `translateY(${cq(-5)})` }, { opacity: 1, transform: 'translateY(0)' }], {
        duration: 460, delay: t0 + dur * 0.8, easing: EASE_SETTLE, fill: 'forwards',
      });
    }
  }
  void col;

  let entranceEnd = 180;
  if (reduced) {
    for (const layer of [under, over]) {
      layer.style.opacity = '0';
      void fx.run(layer, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
    }
  } else {
    // Rise: slab top lifts with a touch of overshoot, sides and shadow follow.
    void fx.run(topWrap, [
      { transform: 'translate(0, 0)', easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
      { transform: `translate(${cq(lift.x * 1.12)}, ${cq(lift.y * 1.12)})`, offset: 0.7, easing: EASE_SETTLE },
      { transform: restTop },
    ], { duration: dur, delay: t0, fill: 'backwards' });
    void fx.run(sides, [{ transform: 'translate(0, 0)' }, { transform: restSides }], {
      duration: dur * 0.7, delay: t0, easing: 'cubic-bezier(0.3, 0, 0.6, 1)', fill: 'backwards',
    });
    void fx.run(shadow, [
      { transform: 'translate(0, 0)', opacity: 0.2 },
      { transform: `translate(${cq(h * 0.55)}, ${cq(h * 0.8)})`, opacity: 1 },
    ], { duration: dur * 0.8, delay: t0, easing: EASE_SETTLE, fill: 'backwards' });
    slab.style.opacity = '0';
    void fx.run(slab, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: t0, fill: 'forwards' });
    void fx.run(glint, [
      { opacity: 0, backgroundPosition: '100% 0' },
      { opacity: 1, backgroundPosition: '50% 0', offset: 0.5 },
      { opacity: 0, backgroundPosition: '0% 0' },
    ], { duration: 900, delay: t0 + dur * 0.75, easing: 'ease-in-out', fill: 'forwards' });
    for (const p of struts) {
      p.style.strokeDasharray = '1 1';
      p.style.strokeDashoffset = '1';
      void fx.run(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
        duration: 560, delay: t0 + dur * 0.35, easing: 'cubic-bezier(0.3, 0.6, 0.35, 1)', fill: 'forwards',
      });
    }
    entranceEnd = t0 + dur + 600;
  }

  const ready = fx.wait(entranceEnd + 40);
  let cleared: Promise<void> | null = null;
  return {
    ready,
    supporters,
    clear(durationMs = 420) {
      cleared ??= fx.retire(durationMs);
      return cleared;
    },
  };
}
