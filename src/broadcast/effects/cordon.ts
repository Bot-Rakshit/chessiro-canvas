// broadcast.cordon(): a velvet rope around a no-go area.
//
// Brass stanchions rise at the corners of the region (and along long edges),
// each catching a contact shadow; then a velvet rope drops between their caps,
// overshoots under its own weight and swings to rest in a catenary sag. An
// optional engraved plaque hangs from the rope. The board is seen slightly
// from the front, so a post's height reads as an upward offset of its cap and
// its shadow falls down-right of its base.
//
//   underlay — a faint shade over the roped-off squares, post and rope shadows
//   host     — posts, rope and plaque

import type { CordonHandle, CordonOptions, Square } from '../../types';
import { boardSvg, divEl, docOf, svgEl, uniqueId, type BroadcastContext } from '../context';
import {
  EASE_IN,
  EASE_SINE,
  alpha,
  at,
  clipPolygon,
  createLife,
  effectRoot,
  round,
  traceIslands,
  unitBox,
  validSquares,
  type Pt,
} from './zones-kit';
import { insetLoop, lightOf, makePlaque, metalFor, plaqueIn, plaqueOut, type Plaque } from './gilt';

const POST_H = 26;
const INSET = 11;
/** Shadow offset per unit of height (key light from the upper left). */
const SHADOW_K = { x: 0.42, y: 0.24 };

const inert = (): CordonHandle => ({
  ready: Promise.resolve(),
  squares: [],
  clear: () => Promise.resolve(),
});

/** Corner posts plus intermediate posts on edges longer than ~2.5 squares. */
function postsFor(loop: Pt[]): Pt[] {
  const pts = insetLoop(loop, INSET);
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    out.push(a);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const extra = Math.max(0, Math.ceil(len / 250) - 1);
    for (let k = 1; k <= extra; k++) {
      const t = k / (extra + 1);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

function ropePath(a: Pt, b: Pt, sag: number): string {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2 + sag * 2; // quadratic control: the midpoint dips by `sag`
  return `M${round(a.x)} ${round(a.y)}Q${round(mx)} ${round(my)} ${round(b.x)} ${round(b.y)}`;
}

export function cordon(ctx: BroadcastContext, squaresIn: Square[], options: CordonOptions = {}): CordonHandle {
  const doc = docOf(ctx);
  const host = ctx.host();
  const under = ctx.underlay() ?? host;
  const squares = validSquares(squaresIn);
  if (!doc || !host || !under || squares.length === 0) return inert();

  const life = createLife(ctx);
  const { scope } = life;
  const reduced = ctx.reduced(options.force);
  const rope = metalFor(options.tone ?? 'crimson');
  const brass = metalFor('gold');
  const D = Math.max(200, options.durationMs ?? 1200);
  const pulse = options.pulse !== false && !reduced;
  const islands = traceIslands(squares, ctx.asWhite());

  const hostRoot = effectRoot(doc, 'cordon');
  scope.mount(host, hostRoot);
  const underRoot = effectRoot(doc, 'cordon-shade');
  scope.mount(under, underRoot);

  // Faint shade over the roped-off squares.
  const shade = divEl(doc, {
    position: 'absolute',
    inset: '0',
    clipPath: clipPolygon(islands),
    background: `linear-gradient(${lightOf(rope, 0.1)}, ${lightOf(rope, 0.1)}), rgba(28, 18, 8, 0.16)`,
  });
  underRoot.appendChild(shade);
  const shadowSvg = boardSvg(doc, { filter: 'blur(0.22cqw)' });
  underRoot.appendChild(shadowSvg);
  const ropeSvg = boardSvg(doc);
  const gradId = uniqueId('velvet');
  const defs = svgEl(doc, 'defs');
  const grad = svgEl(doc, 'linearGradient', { id: gradId, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 0, y2: 800, spreadMethod: 'repeat' });
  for (const [o, c] of [[0, rope.hi], [0.5, rope.base], [1, rope.hi]] as Array<[number, string]>) {
    const st = svgEl(doc, 'stop', { offset: o });
    st.style.stopColor = c;
    grad.appendChild(st);
  }
  defs.appendChild(grad);
  ropeSvg.appendChild(defs);
  const postLayer = divEl(doc, { position: 'absolute', inset: '0' });
  hostRoot.append(ropeSvg, postLayer);

  const jobs: Promise<void>[] = [];
  const allPosts: Pt[] = [];
  let longest: { a: Pt; b: Pt; len: number } | null = null;
  let postIndex = 0;

  for (const isl of islands) {
    const loop = isl.loops[0];
    if (!loop) continue;
    const bases = postsFor(loop);
    const caps = bases.map((p) => ({ x: p.x, y: p.y - POST_H }));
    const shadowTips = bases.map((p) => ({ x: p.x + POST_H * SHADOW_K.x, y: p.y + POST_H * SHADOW_K.y }));

    // Posts.
    bases.forEach((p, i) => {
      const delay = reduced ? 0 : postIndex * 70;
      postIndex += 1;
      allPosts.push(p);
      // Shadow on the board: a soft bar from the base toward its tip.
      const tip = shadowTips[i];
      const sh = svgEl(doc, 'path', { d: `M${round(p.x)} ${round(p.y)}L${round(tip.x)} ${round(tip.y)}`, 'stroke-width': 5.5, 'stroke-linecap': 'round' });
      sh.style.stroke = 'rgba(16, 10, 4, 0.5)';
      shadowSvg.appendChild(sh);
      const wrap = unitBox(doc, { transform: at(p.x, p.y) });
      wrap.setAttribute('data-cordon-post', '');
      const s = svgEl(doc, 'svg', { viewBox: '0 0 100 100', width: '100%', height: '100%' });
      Object.assign(s.style, { position: 'absolute', inset: '0', overflow: 'visible' });
      const pid = uniqueId('post');
      const pdefs = svgEl(doc, 'defs');
      const shaftGrad = svgEl(doc, 'linearGradient', { id: `${pid}s`, x1: 0, y1: 0, x2: 1, y2: 0 });
      for (const [o, c] of [[0, brass.deep], [0.3, brass.spec], [0.55, brass.hi], [1, brass.deep]] as Array<[number, string]>) {
        const st = svgEl(doc, 'stop', { offset: o });
        st.style.stopColor = c;
        shaftGrad.appendChild(st);
      }
      const capGrad = svgEl(doc, 'radialGradient', { id: `${pid}c`, cx: 0.38, cy: 0.32, r: 0.7 });
      for (const [o, c] of [[0, brass.spec], [0.35, brass.hi], [0.75, brass.base], [1, brass.deep]] as Array<[number, string]>) {
        const st = svgEl(doc, 'stop', { offset: o });
        st.style.stopColor = c;
        capGrad.appendChild(st);
      }
      pdefs.append(shaftGrad, capGrad);
      s.appendChild(pdefs);
      const grow = svgEl(doc, 'g');
      const foot = svgEl(doc, 'ellipse', { cx: 0, cy: 0, rx: 7.5, ry: 4.2 });
      foot.style.fill = `url(#${pid}c)`;
      foot.style.stroke = 'rgba(40, 24, 8, 0.7)';
      foot.style.strokeWidth = '0.7';
      const shaft = svgEl(doc, 'rect', { x: -2.4, y: -POST_H, width: 4.8, height: POST_H, rx: 1.2 });
      shaft.style.fill = `url(#${pid}s)`;
      const cap = svgEl(doc, 'circle', { cx: 0, cy: -POST_H, r: 4.6 });
      cap.style.fill = `url(#${pid}c)`;
      cap.style.stroke = 'rgba(40, 24, 8, 0.7)';
      cap.style.strokeWidth = '0.7';
      grow.append(shaft, cap);
      s.append(foot, grow);
      const rise = divEl(doc, { position: 'absolute', inset: '0', transformOrigin: '0 0' });
      rise.appendChild(s);
      wrap.appendChild(rise);
      postLayer.appendChild(wrap);
      if (!reduced) {
        // Set down from above, a little bounce on the foot.
        jobs.push(scope.animate(rise, [
          { transform: 'translateY(-14%) scale(1.25)', opacity: 0, easing: 'cubic-bezier(0.45, 0, 0.9, 0.55)' },
          { transform: 'translateY(0) scale(1)', opacity: 1, offset: 0.6, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
          { transform: 'translateY(0) scale(1.04, 0.95)', opacity: 1, offset: 0.75, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
          { transform: 'translateY(0) scale(1)', opacity: 1 },
        ], { duration: 420, delay, fill: 'backwards' }));
        void scope.animate(sh, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: delay + 200, fill: 'backwards' });
      }
    });

    // Rope segments between consecutive caps.
    const ropeDelay = reduced ? 0 : postIndex * 70 + Math.round(D * 0.25);
    for (let i = 0; i < caps.length; i++) {
      const a = caps[i];
      const b = caps[(i + 1) % caps.length];
      const span = Math.hypot(b.x - a.x, b.y - a.y);
      // A horizontal rope sags visibly; one running toward the camera mostly hides it.
      const horiz = Math.abs(b.x - a.x) / (span || 1);
      const sag = Math.max(6, Math.min(34, span * 0.12)) * (0.35 + 0.65 * horiz);
      if (!longest || (span * horiz > longest.len && Math.min(a.y, b.y) > 40)) longest = { a, b, len: span * horiz };
      const rest = ropePath(a, b, sag);

      const sa = shadowTips[i];
      const sb = shadowTips[(i + 1) % caps.length];
      const rs = svgEl(doc, 'path', { d: ropePath(sa, sb, sag * 0.45), fill: 'none', 'stroke-width': 5, 'stroke-linecap': 'round' });
      rs.style.stroke = 'rgba(16, 10, 4, 0.42)';
      shadowSvg.appendChild(rs);

      const g = svgEl(doc, 'g', { fill: 'none', 'stroke-linecap': 'round' });
      g.setAttribute('data-cordon-rope', '');
      const under = svgEl(doc, 'path', { d: rest, 'stroke-width': 7.6 });
      under.style.stroke = 'rgba(30, 10, 6, 0.75)';
      const body = svgEl(doc, 'path', { d: rest, 'stroke-width': 6 });
      body.style.stroke = `url(#${gradId})`;
      // Velvet nap: a soft sheen along the top of the rope and a twist pattern.
      const sheen = svgEl(doc, 'path', { d: rest, 'stroke-width': 1.8, transform: 'translate(0 -1.4)' });
      sheen.style.stroke = alpha(rope.spec, 0.42);
      const twist = svgEl(doc, 'path', { d: rest, 'stroke-width': 6 });
      twist.style.stroke = 'rgba(30, 10, 6, 0.28)';
      twist.style.strokeDasharray = '2 4.5';
      const ropes = [under, body, sheen, twist];
      g.append(...ropes);
      ropeSvg.appendChild(g);

      if (!reduced) {
        // Dropped from the caps: falls past its rest sag, swings back, settles.
        const frames = [0, 1.45, 0.8, 1.14, 0.95, 1.03, 1].map((k, j) => ({
          d: `path("${ropePath(a, b, sag * k)}")`,
          offset: [0, 0.22, 0.42, 0.6, 0.76, 0.89, 1][j],
          easing: j === 0 ? 'cubic-bezier(0.45, 0, 0.9, 0.55)' : 'cubic-bezier(0.37, 0, 0.63, 1)',
        })) as unknown as Keyframe[];
        for (const p of ropes) {
          jobs.push(scope.animate(p, frames, { duration: Math.round(D * 0.95), delay: ropeDelay + i * 40, fill: 'backwards' }));
          void scope.animate(p, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: ropeDelay + i * 40, fill: 'backwards' });
          if (pulse) {
            scope.start(p, [
              { d: `path("${rest}")` },
              { d: `path("${ropePath(a, b, sag * 1.05)}")` },
            ] as unknown as Keyframe[], { duration: 2600 + (i % 3) * 300, delay: ropeDelay + D + i * 200, iterations: Infinity, direction: 'alternate', easing: EASE_SINE });
          }
        }
        void scope.animate(rs, [{ opacity: 0 }, { opacity: 1 }], { duration: Math.round(D * 0.6), delay: ropeDelay, fill: 'backwards' });
      }
    }
  }

  if (!reduced) {
    void scope.animate(shade, [{ opacity: 0 }, { opacity: 1 }], { duration: Math.round(D * 0.6), delay: Math.round(D * 0.3), fill: 'backwards' });
  }

  // Plaque hung from the middle of the longest, most horizontal rope.
  let plaque: Plaque | null = null;
  if (options.label && longest) {
    const seg = longest;
    const mx = (seg.a.x + seg.b.x) / 2;
    const my = (seg.a.y + seg.b.y) / 2 + Math.max(6, Math.min(34, Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y) * 0.12));
    plaque = makePlaque(doc, brass, 'below', 1.45);
    plaque.set(options.label);
    plaque.body.style.transformOrigin = '50% -0.6cqw';
    plaque.wrap.style.transform = at(Math.max(70, Math.min(730, mx)), my - 6);
    hostRoot.appendChild(plaque.wrap);
    const delay = reduced ? 0 : postIndex * 70 + Math.round(D * 0.8);
    jobs.push(plaqueIn(scope, plaque, delay, reduced, -1));
    if (!reduced) {
      // It swings from the rope and comes to rest.
      void scope.animate(plaque.body, [
        { transform: 'translateX(-50%) rotate(6deg)' },
        { transform: 'translateX(-50%) rotate(-3.5deg)', offset: 0.3 },
        { transform: 'translateX(-50%) rotate(1.8deg)', offset: 0.6 },
        { transform: 'translateX(-50%) rotate(0deg)' },
      ], { duration: 1400, delay: delay + 80, easing: EASE_SINE });
    }
  }

  if (reduced) jobs.push(scope.animate(hostRoot, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, fill: 'backwards' }));
  const ready = Promise.all(jobs).then(() => undefined);
  let cleared = false;

  return {
    ready,
    squares,
    clear: (durationMs?: number) => {
      if (cleared) return Promise.resolve();
      cleared = true;
      if (life.dead()) return Promise.resolve();
      const ms = Math.max(0, durationMs ?? 480);
      if (ms === 0) {
        life.dispose();
        return Promise.resolve();
      }
      const t = reduced ? Math.min(ms, 200) : ms;
      const out = [
        scope.animate(hostRoot, [{ opacity: 1 }, { opacity: 0 }], { duration: t, easing: EASE_IN, fill: 'forwards' }),
        scope.animate(underRoot, [{ opacity: 1 }, { opacity: 0 }], { duration: t, easing: EASE_IN, fill: 'forwards' }),
      ];
      if (plaque && !reduced) out.push(plaqueOut(scope, plaque, Math.round(t * 0.6)));
      return Promise.all(out).then(() => life.dispose());
    },
  };
}
