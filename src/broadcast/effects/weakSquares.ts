// broadcast.weakSquares — holes as craters pressed into the board.
//
// Each weak square first cracks (fine hairlines run out from its centre),
// then caves in: the surface sinks under an inner umber shadow that falls
// from the top-left while the far lip catches the light, a few splinters on
// the rim tumble in and vanish, and a puff of dust rises out of the pit. The
// broken edge keeps a faint ember hairline. Nothing loops — a crater is a
// crater.

import type { Square, WeakSquaresHandle, WeakSquaresOptions } from '../../types';
import type { BroadcastContext } from '../context';
import { boardSvg, divEl, isSquare, squareColRow, svgEl } from '../context';
import { cq, Fx, squareBox } from './analysisKit';
import {
  EASE_SETTLE, EMBER, GOLD_SPEC,
  alpha, boardTone, plaque, rng, seedOf, smokePuff, umber,
} from './analysisLook';
import { holes } from './pawns';

function noopHandle(): WeakSquaresHandle {
  return { clear: () => Promise.resolve(), ready: Promise.resolve(), squares: [] };
}

export function weakSquares(
  ctx: BroadcastContext,
  target: Square[] | 'w' | 'b',
  options: WeakSquaresOptions = {},
): WeakSquaresHandle {
  const fx = new Fx(ctx, 'underlay');
  if (fx.dead) return noopHandle();
  const doc = fx.doc;
  const asWhite = ctx.asWhite();
  const reduced = ctx.reduced(options.force);
  const tone = boardTone(ctx);

  const squares: Square[] = target === 'w' || target === 'b'
    ? holes(ctx.pieces(), target)
    : (Array.isArray(target) ? target : []).filter(isSquare);
  const rim = options.color ?? EMBER;
  const stagger = Math.max(0, options.staggerMs ?? 140);
  const dur = Math.max(200, options.durationMs ?? 640);

  const under = fx.layer(undefined, 'underlay');
  const over = fx.layer(undefined, 'host');
  if (!under || !over) {
    fx.dispose();
    return noopHandle();
  }
  const pitA = tone === 'light' ? 0.5 : tone === 'dark' ? 0.7 : 0.6;
  const dustInk = tone === 'light' ? '#6b5338' : '#d8c9ad';
  let entranceEnd = 0;

  squares.forEach((sq, i) => {
    const rand = rng(seedOf(sq));
    const at = reduced ? 0 : i * stagger;
    const crack = at;
    const cave = at + 170;
    const [col, row] = squareColRow(sq, asWhite);

    // An organic, slightly irregular pit.
    const r = () => `${(40 + rand() * 12).toFixed(0)}%`;
    const shape = `${r()} ${r()} ${r()} ${r()} / ${r()} ${r()} ${r()} ${r()}`;
    const box = squareBox(doc, sq, asWhite, {}, 9);
    const pit = divEl(doc, {
      position: 'absolute',
      inset: '0',
      borderRadius: shape,
      background: `radial-gradient(ellipse 72% 72% at 58% 62%, rgba(16, 9, 3, ${(pitA + 0.2).toFixed(2)}) 0%, ${umber(pitA * 0.95)} 38%, ${umber(pitA * 0.6)} 72%, ${umber(pitA * 0.35)} 100%)`,
      boxShadow: [
        // Inner wall under the top-left lip: deep shadow.
        `inset ${cq(8)} ${cq(10)} ${cq(10)} rgba(12, 7, 2, ${Math.min(0.92, pitA + 0.25).toFixed(2)})`,
        // Inner wall facing the light: a warm lit band.
        `inset ${cq(-3)} ${cq(-4)} ${cq(5)} ${alpha('#e8c48a', tone === 'light' ? 0.65 : 0.45)}`,
        // The broken edge: a fine ember hairline, then the lip.
        `0 0 0 ${cq(1)} ${alpha(rim, 0.6)}`,
        `${cq(-1)} ${cq(-1.4)} ${cq(2.5)} ${umber(0.4)}`,
        `${cq(1.2)} ${cq(1.6)} ${cq(2)} ${alpha(GOLD_SPEC, tone === 'light' ? 0.6 : 0.25)}`,
      ].join(', '),
      willChange: 'transform, opacity',
    });
    box.appendChild(pit);

    // Hairline cracks running out from the centre.
    const svg = boardSvg(doc);
    svg.setAttribute('viewBox', '0 0 100 100');
    Object.assign(svg.style, { inset: '-9%', width: '118%', height: '118%' });
    const cracks: SVGPathElement[] = [];
    for (let k = 0; k < 5; k++) {
      const a0 = (k / 5) * Math.PI * 2 + rand() * 0.8;
      let x = 50;
      let y = 50;
      let d = `M${x} ${y}`;
      const segs = 3;
      for (let s = 1; s <= segs; s++) {
        const rr = (s / segs) * (40 + rand() * 9);
        const a = a0 + (rand() - 0.5) * 0.6;
        x = 50 + Math.cos(a) * rr;
        y = 50 + Math.sin(a) * rr;
        d += `L${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      const p = svgEl(doc, 'path', {
        d, fill: 'none', stroke: umber(0.75), 'stroke-width': 1.1, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1,
      });
      svg.appendChild(p);
      cracks.push(p);
    }
    box.appendChild(svg);
    under.appendChild(box);

    if (options.label && i === 0) {
      const tagBox = squareBox(doc, sq, asWhite);
      const tag = plaque(doc, options.label, 10);
      tag.style.left = '50%';
      tag.style.translate = '-50% 0';
      if (row > 0) tag.style.top = cq(-24); else tag.style.bottom = cq(-24);
      tagBox.appendChild(tag);
      over.appendChild(tagBox);
      if (!reduced) {
        tag.style.opacity = '0';
        void fx.run(tag, [{ opacity: 0, transform: `translateY(${cq(5)})` }, { opacity: 1, transform: 'translateY(0)' }], {
          duration: 460, delay: cave + dur * 0.6, easing: EASE_SETTLE, fill: 'forwards',
        });
      }
    }

    if (reduced) return;
    for (const p of cracks) {
      p.style.strokeDasharray = '1 1';
      p.style.strokeDashoffset = '1';
      void fx.run(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
        duration: 220, delay: crack + rand() * 60, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', fill: 'forwards',
      });
    }
    // The cracks are swallowed as the floor gives way.
    void fx.run(svg, [{ opacity: 1 }, { opacity: 0.35 }], { duration: dur, delay: cave + dur * 0.4, easing: 'ease-out', fill: 'forwards' });
    pit.style.opacity = '0';
    void fx.run(pit, [
      { opacity: 0, transform: 'scale(1.06)', easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
      { opacity: 1, transform: 'scale(0.95)', offset: 0.55, easing: EASE_SETTLE },
      { opacity: 1, transform: 'scale(1.01)', offset: 0.8 },
      { opacity: 1, transform: 'scale(1)' },
    ], { duration: dur, delay: cave, fill: 'forwards' });

    // Splinters on the lip tumble inward and vanish into the pit.
    const cx = col * 100 + 50;
    const cy = row * 100 + 50;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + rand() * 0.7;
      const rr = 36 + rand() * 6;
      const anchor = divEl(doc, { position: 'absolute', left: cq(cx + Math.cos(a) * rr), top: cq(cy + Math.sin(a) * rr) });
      const w = 5 + rand() * 4;
      const shard = divEl(doc, {
        position: 'absolute',
        left: cq(-w / 2),
        top: cq(-w * 0.3),
        width: cq(w),
        height: cq(w * 0.6),
        background: k % 2
          ? `linear-gradient(135deg, ${alpha(GOLD_SPEC, 0.85)}, ${alpha('#b98a52', 0.9)})`
          : `linear-gradient(135deg, ${alpha('#8a6038', 0.95)}, ${umber(0.9)})`,
        clipPath: 'polygon(0 30%, 70% 0, 100% 60%, 30% 100%)',
        opacity: '0',
        willChange: 'transform, opacity',
      });
      anchor.appendChild(shard);
      under.appendChild(anchor);
      const spin = (rand() - 0.5) * 300;
      void fx.run(shard, [
        { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 0 },
        { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1, offset: 0.12, easing: 'cubic-bezier(0.55, 0, 0.9, 0.45)' },
        { transform: `translate(${cq(-Math.cos(a) * rr * 0.8)}, ${cq(-Math.sin(a) * rr * 0.8)}) rotate(${spin.toFixed(0)}deg) scale(0.25)`, opacity: 0 },
      ], { duration: 560 + rand() * 200, delay: cave + 40 + k * 30, fill: 'forwards' });
    }

    // Dust rises out of the pit after the collapse.
    const dustAnchor = divEl(doc, { position: 'absolute', left: cq(cx), top: cq(cy) });
    over.appendChild(dustAnchor);
    for (let k = 0; k < 3; k++) {
      const puff = smokePuff(doc, 46 + k * 14, dustInk, tone === 'light' ? 0.28 : 0.24);
      dustAnchor.appendChild(puff);
      const dx = (k - 1) * 18 + (rand() - 0.5) * 8;
      void fx.run(puff, [
        { transform: 'translate(0, 0) scale(0.3)', opacity: 0 },
        { transform: `translate(${cq(dx * 0.3)}, ${cq(-6)}) scale(0.9)`, opacity: 1, offset: 0.18 },
        { transform: `translate(${cq(dx)}, ${cq(-30 - k * 8)}) scale(1.7)`, opacity: 0 },
      ], { duration: 1300, delay: cave + dur * 0.45 + k * 70, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)', fill: 'forwards' });
    }
    entranceEnd = Math.max(entranceEnd, cave + dur + 300);
  });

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
    squares,
    clear(durationMs = 400) {
      cleared ??= fx.retire(durationMs);
      return cleared;
    },
  };
}
