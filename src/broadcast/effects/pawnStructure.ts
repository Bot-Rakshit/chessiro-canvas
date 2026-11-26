// broadcast.pawnStructure — the skeleton of the position, drawn in metal and light.
//
// Pawns that protect each other are joined by forged gold links, struck one
// after another from the base of the chain to its tip; each link lands with
// a spark and the pawn it reaches settles a hair. The base of every chain —
// the pawn nothing protects, the one to attack — sits in an engraved ember
// ring. Isolated pawns get a thin crimson ring and a slow uneasy wobble;
// doubled pawns are bound by an ember tie along their file; passed pawns
// light a row of lanterns up the file to a small gold crown on the
// promotion square, with a slow glow travelling forward now and then.

import type { PawnStructureHandle, PawnStructureOptions, PieceColor, Square } from '../../types';
import type { BroadcastContext } from '../context';
import { divEl, fileRank, squareAt, squareCenter } from '../context';
import { cq, Fx, pct, squareBox, windowed } from './analysisKit';
import {
  COPPER, CRIMSON, EASE_SETTLE, EMBER, GOLD, GOLD_HI, GOLD_SPEC,
  alpha, ballistic, boardTone, emberSpark, glyphOf, goldLeaf, plaque, rod, umber,
} from './analysisLook';
import { readPawns } from './pawns';

const EASE_DRAW = 'cubic-bezier(0.3, 0.6, 0.35, 1)';

function noopHandle(): PawnStructureHandle {
  return {
    clear: () => Promise.resolve(),
    ready: Promise.resolve(),
    report: { chains: [], bases: [], isolated: [], doubled: [], passed: [] },
  };
}

export function pawnStructure(ctx: BroadcastContext, options: PawnStructureOptions = {}): PawnStructureHandle {
  const fx = new Fx(ctx, 'underlay');
  if (fx.dead) return noopHandle();
  const doc = fx.doc;
  const asWhite = ctx.asWhite();
  const pieces = ctx.pieces();
  const reduced = ctx.reduced(options.force);
  const tone = boardTone(ctx);

  const side = options.side ?? 'both';
  const showChains = options.chains !== false;
  const showBases = options.bases !== false;
  const showIsolated = options.isolated !== false;
  const showDoubled = options.doubled !== false;
  const showPassed = options.passed !== false;
  const showLabels = !!options.labels;
  const metalOf = (c: PieceColor) => (c === 'w' ? options.color ?? GOLD : options.blackColor ?? COPPER);
  const linkMs = Math.max(120, options.linkMs ?? 380);

  const full = readPawns(pieces, side);
  const { links, color } = full;
  const report = {
    chains: showChains ? full.chains : [],
    bases: showChains && showBases ? full.bases : [],
    isolated: showIsolated ? full.isolated : [],
    doubled: showDoubled ? full.doubled : [],
    passed: showPassed ? full.passed : [],
  };

  const under = fx.layer(undefined, 'underlay');
  const over = fx.layer(undefined, 'host');
  if (!under || !over) {
    fx.dispose();
    return noopHandle();
  }
  let entranceEnd = 0;
  const groove = tone === 'light' ? 0.5 : 0.48;
  // Labels are collected per square and drawn once, so a pawn that is both
  // isolated and passed reads 'Isolated · Passed' instead of stacking plaques.
  const labels = new Map<Square, { texts: string[]; delay: number }>();
  const labelAt = (sq: Square, text: string, delay: number) => {
    if (!showLabels) return;
    const prev = labels.get(sq);
    if (prev) {
      if (!prev.texts.includes(text)) prev.texts.push(text);
      prev.delay = Math.min(prev.delay, delay);
    } else {
      labels.set(sq, { texts: [text], delay });
    }
  };
  const drawLabels = () => {
    for (const [sq, { texts, delay }] of labels) {
      const box = squareBox(doc, sq, asWhite);
      const tag = plaque(doc, texts.join(' · '), 9.5);
      tag.style.left = '50%';
      tag.style.bottom = cq(-6);
      tag.style.translate = '-50% 0';
      box.appendChild(tag);
      over.appendChild(box);
      if (reduced) continue;
      tag.style.opacity = '0';
      void fx.run(tag, [
        { opacity: 0, transform: `translateY(${cq(6)})` },
        { opacity: 1, transform: 'translateY(0)' },
      ], { duration: 420, delay, easing: EASE_SETTLE, fill: 'forwards' });
    }
  };
  /** An engraved ring on the floor around a pawn's base. */
  const floorRing = (sq: Square, ringColor: string, delay: number, heat: boolean) => {
    const box = squareBox(doc, sq, asWhite, {}, 8);
    if (heat) {
      box.appendChild(divEl(doc, {
        position: 'absolute',
        inset: '-10%',
        borderRadius: '50%',
        background: `radial-gradient(ellipse 50% 40% at 50% 60%, ${alpha(ringColor, 0.42)} 0%, ${alpha(ringColor, 0.12)} 60%, ${alpha(ringColor, 0)} 100%)`,
      }));
    }
    const ring = divEl(doc, {
      position: 'absolute',
      inset: '0',
      borderRadius: '50%',
      boxSizing: 'border-box',
      border: `${cq(2.2)} solid ${alpha(ringColor, 0.95)}`,
      boxShadow: `0 0 0 ${cq(1.1)} ${umber(0.55)}, inset 0 0 0 ${cq(1.1)} ${umber(0.45)}, inset ${cq(1)} ${cq(1.4)} ${cq(3)} ${umber(0.4)}`,
      willChange: 'transform, opacity',
    });
    box.appendChild(ring);
    under.appendChild(box);
    if (reduced) return;
    box.style.opacity = '0';
    void fx.run(box, [
      { opacity: 0, transform: 'scale(1.35)' },
      { opacity: 1, transform: 'scale(0.97)', offset: 0.6 },
      { opacity: 1, transform: 'scale(1)' },
    ], { duration: 560, delay, easing: EASE_SETTLE, fill: 'forwards' });
    entranceEnd = Math.max(entranceEnd, delay + 560);
  };

  // ── Chains: links forged from the base up ──
  if (showChains) {
    for (const link of links) {
      const c = color.get(link.from) ?? 'w';
      const a = squareCenter(link.from, asWhite);
      const b = squareCenter(link.to, asWhite);
      const ux = b.x - a.x;
      const uy = b.y - a.y;
      const ul = Math.hypot(ux, uy) || 1;
      const trim = 26;
      const { wrap, g, len } = rod(doc,
        a.x + (ux / ul) * trim, a.y + (uy / ul) * trim,
        b.x - (ux / ul) * trim, b.y - (uy / ul) * trim,
        { color: metalOf(c), width: tone === 'light' ? 5 : 4.6, groove });
      under.appendChild(wrap);
      // Rivets where the link meets each pawn.
      for (const end of [0, 1]) {
        const rivet = divEl(doc, {
          position: 'absolute',
          left: end ? '100%' : '0',
          top: cq(-4),
          width: cq(8),
          height: cq(8),
          marginLeft: cq(-4),
          borderRadius: '50%',
          background: `radial-gradient(circle at 35% 30%, ${GOLD_SPEC} 0 14%, ${GOLD_HI} 32%, ${metalOf(c)} 64%, #4a3110 100%)`,
          boxShadow: `0 ${cq(0.8)} ${cq(1.6)} ${umber(0.6)}`,
        });
        g.appendChild(rivet);
      }
      if (reduced) continue;
      const delay = 120 + link.depth * linkMs * 0.9 + (link.from.charCodeAt(0) - 97) * 18;
      g.style.transform = 'scaleX(0)';
      void fx.run(g, [
        { transform: 'scaleX(0)', opacity: 0 },
        { transform: 'scaleX(0.08)', opacity: 1, offset: 0.1 },
        { transform: 'scaleX(1)', opacity: 1 },
      ], { duration: linkMs, delay, easing: EASE_DRAW, fill: 'forwards' });
      // The forging spark at the tip, and a shower of sparks as it lands.
      const tip = divEl(doc, { position: 'absolute', left: '0', top: '0', willChange: 'transform' });
      const spark = emberSpark(doc, 14);
      tip.appendChild(spark);
      wrap.appendChild(tip);
      void fx.run(tip, [{ transform: 'translateX(0)' }, { transform: `translateX(${cq(len)})` }], {
        duration: linkMs, delay, easing: EASE_DRAW, fill: 'forwards',
      });
      void fx.run(spark, [
        { opacity: 0, transform: 'scale(0.5)' },
        { opacity: 1, transform: 'scale(1)', offset: 0.1 },
        { opacity: 1, transform: 'scale(1)', offset: 0.85 },
        { opacity: 0, transform: 'scale(0.3)' },
      ], { duration: linkMs + 60, delay, easing: 'linear', fill: 'forwards' });
      const land = delay + linkMs;
      const burst = divEl(doc, { position: 'absolute', left: cq(b.x - (ux / ul) * trim), top: cq(b.y - (uy / ul) * trim) });
      over.appendChild(burst);
      for (let i = 0; i < 4; i++) {
        const s = emberSpark(doc, 4 + (i % 2) * 2);
        burst.appendChild(s);
        const ang = (-140 + i * 34) * (Math.PI / 180);
        const v = 110 + i * 25;
        void fx.run(s, ballistic(Math.cos(ang) * v, Math.sin(ang) * v, 600, 460, { endScale: 0.25 }), {
          duration: 460, delay: land - 20, easing: 'linear', fill: 'forwards',
        });
      }
      // The pawn it reaches takes the weight: a small settle.
      const glyph = glyphOf(ctx.pieceEl(link.to));
      if (glyph) {
        void fx.run(glyph, [
          { scale: '1 1' },
          { scale: '1.06 0.93', offset: 0.3 },
          { scale: '0.99 1.01', offset: 0.65 },
          { scale: '1 1' },
        ], { duration: 340, delay: land - 10, easing: 'ease-out' });
      }
      entranceEnd = Math.max(entranceEnd, land + 460);
    }
  }
  const chainsDone = showChains && links.length ? Math.max(...links.map((l) => 120 + l.depth * linkMs * 0.9)) + linkMs : 0;

  // ── Bases ──
  report.bases.forEach((sq, i) => {
    const at = reduced ? 0 : chainsDone + 80 + i * 90;
    floorRing(sq, EMBER, at, true);
    labelAt(sq, 'Base', at + 200);
  });

  // ── Isolated pawns ──
  report.isolated.forEach((sq, i) => {
    const at = reduced ? 0 : chainsDone + 220 + i * 110;
    floorRing(sq, CRIMSON, at, false);
    labelAt(sq, 'Isolated', at + 220);
    const glyph = glyphOf(ctx.pieceEl(sq));
    if (glyph && !reduced) {
      // An uneasy rock on its base: two slow sways, then still.
      void fx.run(glyph, [
        { rotate: '0deg' },
        { rotate: '-3.2deg', offset: 0.18 },
        { rotate: '2.4deg', offset: 0.45 },
        { rotate: '-1.2deg', offset: 0.7 },
        { rotate: '0deg' },
      ], { duration: 1400, delay: at + 200, easing: 'ease-in-out' });
    }
  });

  // ── Doubled pawns: an ember tie along the file ──
  report.doubled.forEach((group, gi) => {
    const at = reduced ? 0 : chainsDone + 300 + gi * 120;
    for (let i = 0; i < group.length - 1; i++) {
      const a = squareCenter(group[i], asWhite);
      const b = squareCenter(group[i + 1], asWhite);
      const dir = Math.sign(b.y - a.y) || 1;
      // Tie runs along the file slightly to the side, so pawns don't hide it.
      const x = a.x + 34;
      const { wrap, g } = rod(doc, x, a.y + dir * 6, x, b.y - dir * 6, { color: EMBER, width: 3, groove });
      under.appendChild(wrap);
      for (const end of [0, 1]) {
        g.appendChild(divEl(doc, {
          position: 'absolute',
          left: end ? '100%' : '0',
          top: cq(-6),
          width: cq(3),
          height: cq(12),
          marginLeft: cq(-1.5),
          borderRadius: cq(1.5),
          background: goldLeaf(EMBER, 90),
          boxShadow: `0 ${cq(0.8)} ${cq(1.5)} ${umber(0.55)}`,
        }));
      }
      if (!reduced) {
        g.style.transform = 'scaleX(0)';
        void fx.run(g, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
          duration: 420, delay: at, easing: EASE_DRAW, fill: 'forwards',
        });
      }
    }
    labelAt(group[group.length - 1], 'Doubled', at + 260);
    entranceEnd = Math.max(entranceEnd, at + 420);
  });

  // ── Passed pawns: lanterns up the file to a crown ──
  report.passed.forEach((sq, pi) => {
    const c = color.get(sq) ?? 'w';
    const [f, r] = fileRank(sq);
    const step = c === 'w' ? 1 : -1;
    const lane: Square[] = [];
    for (let rr = r + step; rr >= 0 && rr <= 7; rr += step) {
      const s = squareAt(f, rr);
      if (s) lane.push(s);
    }
    if (!lane.length) return;
    const at0 = reduced ? 0 : chainsDone + 260 + pi * 160;
    labelAt(sq, 'Passed', at0 + 160);
    lane.forEach((s, k) => {
      const box = squareBox(doc, s, asWhite, {}, -4);
      const lamp = divEl(doc, {
        position: 'absolute',
        inset: '0',
        borderRadius: '50%',
        background: `radial-gradient(circle closest-side, ${alpha('#ffe2a0', tone === 'light' ? 0.55 : 0.45)} 0%, ${alpha('#f6c766', 0.26)} 30%, ${alpha('#eab04e', 0.08)} 64%, ${alpha('#eab04e', 0)} 100%)`,
        willChange: 'transform, opacity',
      });
      // The lantern itself: a small bright flame sitting in its own halo.
      const flame = divEl(doc, {
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: cq(14),
        height: cq(14),
        marginLeft: cq(-7),
        marginTop: cq(-7),
        borderRadius: '50%',
        background: `radial-gradient(circle, #fffaf0 0 18%, ${GOLD_SPEC} 34%, ${alpha(GOLD_HI, 0.85)} 52%, ${alpha(GOLD, 0)} 74%)`,
      });
      lamp.appendChild(flame);
      box.appendChild(lamp);
      under.appendChild(box);
      const fadeTo = Math.max(0.45, 1 - k * 0.08);
      if (reduced) {
        lamp.style.opacity = String(fadeTo);
        return;
      }
      lamp.style.opacity = '0';
      const at = at0 + k * 110;
      void fx.run(lamp, [
        { opacity: 0, transform: 'scale(0.5)' },
        { opacity: 1, transform: 'scale(1.1)', offset: 0.35 },
        { opacity: fadeTo, transform: 'scale(1)' },
      ], { duration: 700, delay: at, easing: EASE_SETTLE, fill: 'forwards' });
      entranceEnd = Math.max(entranceEnd, at + 700);
    });
    // The crown on the promotion square.
    const promo = lane[lane.length - 1];
    const pc = squareCenter(promo, asWhite);
    const crownW = 34;
    const crown = divEl(doc, {
      position: 'absolute',
      left: pct(pc.x - crownW / 2),
      top: pct(pc.y - crownW * 0.36),
      width: pct(crownW),
      height: pct(crownW * 0.72),
      background: goldLeaf(GOLD, 120),
      clipPath: 'polygon(0% 100%, 0% 22%, 22% 52%, 34% 8%, 50% 44%, 66% 8%, 78% 52%, 100% 22%, 100% 100%)',
      filter: `drop-shadow(0 ${cq(1.5)} ${cq(1.5)} ${umber(0.6)})`,
      opacity: pieces.has(promo) ? '0.35' : '0.95',
      willChange: 'transform, opacity',
    });
    under.appendChild(crown);
    if (!reduced) {
      const at = at0 + lane.length * 110 + 80;
      void fx.run(crown, [
        { opacity: 0, transform: `translateY(${cq(-10)}) scale(1.2)`, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
        { opacity: 1, transform: 'translateY(0) scale(1.05, 0.94)', offset: 0.55, easing: EASE_SETTLE },
        { opacity: 1, transform: 'translateY(0) scale(1)' },
      ], { duration: 520, delay: at, fill: 'backwards' });
      entranceEnd = Math.max(entranceEnd, at + 520);
      // Now and then a slow warm glow travels up the lane toward the crown.
      const from = squareCenter(sq, asWhite);
      const runner = divEl(doc, {
        position: 'absolute',
        left: pct(from.x - 55),
        top: pct(from.y - 55),
        width: pct(110),
        height: pct(110),
        borderRadius: '50%',
        background: `radial-gradient(circle closest-side, ${alpha(GOLD_SPEC, 0.55)} 0%, ${alpha(GOLD_HI, 0.18)} 55%, ${alpha(GOLD_HI, 0)} 100%)`,
        opacity: '0',
        willChange: 'transform, opacity',
      });
      under.appendChild(runner);
      const cycle = 3400 + pi * 300;
      const travel = 900 + lane.length * 120;
      fx.loop(runner, windowed(cycle, 0, travel, [
        { t: 0, transform: 'translate(0, 0)', opacity: 0 },
        { t: 0.2, opacity: 1 },
        { t: 0.8, opacity: 1 },
        { t: 1, transform: `translate(${cq(pc.x - from.x)}, ${cq(pc.y - from.y)})`, opacity: 0 },
      ]), { duration: cycle, delay: at + 900, iterations: Infinity, easing: 'cubic-bezier(0.45, 0, 0.4, 1)' });
    }
  });

  drawLabels();

  if (reduced) {
    for (const layer of [under, over]) {
      layer.style.opacity = '0';
      void fx.run(layer, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
    }
    entranceEnd = 180;
  }

  const ready = fx.wait(entranceEnd + 40);
  let cleared: Promise<void> | null = null;
  return {
    ready,
    report,
    clear(durationMs = 400) {
      cleared ??= fx.retire(durationMs);
      return cleared;
    },
  };
}
