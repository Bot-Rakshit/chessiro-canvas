// broadcast.velvetStage(): raise part of the board onto a lit stage.
//
// The rest of the board settles back under an umber velvet shade (its pieces
// dim with it); the chosen squares seem to rise: a soft contact shadow grows
// out from their lower-right edges, a gilt lip catches the light along their
// upper-left edges, and an overhead lamp pools over them. For "ignore the
// queenside, look only at this".
//
//   host     — the velvet shade with the stage's cast shadow inside it, and
//              the plaque
//   underlay — the lamp's pool on the stage and the bevelled lip (under the
//              pieces standing on the stage)

import type { Square, VelvetStageHandle, VelvetStageOptions } from '../../types';
import { boardSvg, divEl, docOf, svgEl, type BroadcastContext } from '../context';
import {
  EASE_GLIDE,
  alpha,
  at,
  clipPolygon,
  createLife,
  effectRoot,
  loopPath,
  round,
  traceIslands,
  validSquares,
  type Island,
  type Pt,
} from './zones-kit';
import { lightOf, makePlaque, metalFor, plaqueIn, plaqueOut, type Plaque } from './gilt';

const inert = (): VelvetStageHandle => ({
  ready: Promise.resolve(),
  squares: [],
  update: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

/** clip-path that covers the whole board EXCEPT the islands (evenodd). */
function outsidePolygon(islands: Island[]): string {
  const inner = clipPolygon(islands);
  if (!inner.startsWith('polygon(evenodd, ')) return 'none';
  return `polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${inner.slice('polygon(evenodd, '.length)}`;
}

interface Gen {
  veil: HTMLDivElement;
  shadow: SVGSVGElement;
  lamp: HTMLDivElement;
  lip: SVGSVGElement;
}

export function velvetStage(ctx: BroadcastContext, squaresIn: Square[], options: VelvetStageOptions = {}): VelvetStageHandle {
  const doc = docOf(ctx);
  const host = ctx.host();
  const under = ctx.underlay() ?? host;
  let squares = validSquares(squaresIn);
  if (!doc || !host || !under || squares.length === 0) return inert();

  const life = createLife(ctx);
  const { scope } = life;
  const reduced = ctx.reduced(options.force);
  const m = metalFor(options.tone);
  const D = Math.max(160, options.durationMs ?? 900);
  const veilK = Math.max(0, Math.min(0.85, options.veil ?? 0.5));
  const lift = Math.max(0, Math.min(30, options.lift ?? 6));

  const SHADOW_REST = `translate(${round(lift * 0.11)}%, ${round(lift * 0.17)}%)`;
  const hostRoot = effectRoot(doc, 'velvet-stage');
  scope.mount(host, hostRoot);
  const underRoot = effectRoot(doc, 'velvet-stage-lamp');
  scope.mount(under, underRoot);

  let islands: Island[] = [];
  let gen: Gen | null = null;
  let label: string | null = options.label ?? null;
  let plaque: Plaque | null = null;
  let cleared = false;

  const build = (delay: number): Gen => {
    // Velvet shade over everything off-stage.
    const veil = divEl(doc, {
      position: 'absolute',
      inset: '0',
      clipPath: outsidePolygon(islands),
      background: `radial-gradient(ellipse 80% 80% at 50% 45%, rgba(26, 16, 7, ${round(veilK * 0.86)}) 0%, rgba(18, 11, 5, ${round(veilK)}) 100%)`,
    });
    veil.setAttribute('data-stage-veil', '');
    // The stage's cast shadow falls down-right onto the shaded board.
    const shadow = boardSvg(doc, { filter: 'blur(0.5cqw)' });
    for (const isl of islands) {
      for (const loop of isl.loops.slice(0, 1)) {
        const p = svgEl(doc, 'path', { d: loopPath(loop, 0, 0).d });
        p.style.fill = 'rgba(10, 6, 2, 0.75)';
        shadow.appendChild(p);
      }
    }
    veil.appendChild(shadow);
    hostRoot.insertBefore(veil, hostRoot.firstChild);

    // Lamp: one soft overhead pool per island, on the stage under its pieces.
    const lamp = divEl(doc, {
      position: 'absolute',
      inset: '0',
      clipPath: clipPolygon(islands),
      background: islands.map((isl) => {
        const { x0, y0, x1, y1 } = isl.box;
        const cx = (x0 + x1) / 16;
        const cy = (y0 * 0.6 + y1 * 0.4) / 8;
        const rx = Math.max(10, ((x1 - x0) / 8) * 0.85);
        const ry = Math.max(10, ((y1 - y0) / 8) * 0.9);
        return `radial-gradient(ellipse ${round(rx)}% ${round(ry)}% at ${round(cx)}% ${round(cy)}%, ${lightOf(m, 0.42)} 0%, ${lightOf(m, 0.22)} 50%, ${lightOf(m, 0.06)} 100%)`;
      }).join(', '),
    });
    underRoot.appendChild(lamp);

    // Bevelled lip: lit on the edges that face the lamp (up, left), in
    // shade on the edges that face away (down, right).
    const lip = boardSvg(doc);
    const lit = svgEl(doc, 'g', { fill: 'none', 'stroke-linecap': 'square' });
    const dark = svgEl(doc, 'g', { fill: 'none', 'stroke-linecap': 'square' });
    const edge = (a: Pt, b: Pt, parent: SVGGElement, color: string, w: number, inset: number, nx: number, ny: number) => {
      const p = svgEl(doc, 'path', {
        d: `M${round(a.x - nx * inset)} ${round(a.y - ny * inset)}L${round(b.x - nx * inset)} ${round(b.y - ny * inset)}`,
        'stroke-width': w,
      });
      p.style.stroke = color;
      parent.appendChild(p);
    };
    for (const isl of islands) {
      for (const loop of isl.loops) {
        for (let i = 0; i < loop.length; i++) {
          const a = loop[i];
          const b = loop[(i + 1) % loop.length];
          const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          // Outward normal (the region is on the right of travel).
          const nx = (b.y - a.y) / len;
          const ny = -(b.x - a.x) / len;
          if (nx < 0 || ny < 0) {
            edge(a, b, lit, alpha(m.hi, 0.95), 3.2, 1.6, nx, ny);
            edge(a, b, lit, alpha(m.spec, 0.9), 0.9, 0.5, nx, ny);
          } else {
            edge(a, b, dark, 'rgba(28, 18, 8, 0.7)', 3.4, 1.7, nx, ny);
            edge(a, b, dark, alpha(m.deep, 0.9), 1, 3.8, nx, ny);
          }
        }
      }
    }
    lip.append(dark, lit);
    underRoot.appendChild(lip);

    if (reduced) {
      shadow.style.transform = SHADOW_REST;
      return { veil, shadow, lamp, lip };
    }
    // Rise: the shade settles, the shadow slides out from under the stage
    // as it lifts, the lip catches light, then the lamp comes up.
    void scope.animate(veil, [{ opacity: 0 }, { opacity: 1 }], { duration: Math.round(D * 0.55), delay, easing: 'cubic-bezier(0.3, 0, 0.3, 1)', fill: 'backwards' });
    void scope.animate(shadow, [
      { transform: 'translate(0%, 0%)', opacity: 0.3 },
      { transform: `translate(${round(lift * 0.14)}%, ${round(lift * 0.21)}%)`, opacity: 1, offset: 0.7 },
      { transform: SHADOW_REST, opacity: 1 },
    ], { duration: Math.round(D * 0.9), delay: delay + Math.round(D * 0.1), easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' });
    void scope.animate(lip, [{ opacity: 0 }, { opacity: 1 }], { duration: Math.round(D * 0.5), delay: delay + Math.round(D * 0.3), fill: 'backwards' });
    void scope.animate(lamp, [
      { opacity: 0 },
      { opacity: 0.7, offset: 0.25 },
      { opacity: 0.5, offset: 0.4 },
      { opacity: 1 },
    ], { duration: Math.round(D * 0.7), delay: delay + Math.round(D * 0.35), easing: 'ease-out', fill: 'backwards' });
    return { veil, shadow, lamp, lip };
  };

  const retire = (g: Gen | null, ms: number): Promise<void> => {
    if (!g) return Promise.resolve();
    const nodes: Element[] = [g.veil, g.lamp, g.lip];
    if (ms <= 0 || reduced) {
      nodes.forEach((n) => n.remove());
      return Promise.resolve();
    }
    return Promise.all([
      scope.animate(g.shadow, [
        { transform: SHADOW_REST },
        { transform: 'translate(0%, 0%)' },
      ], { duration: ms, easing: 'cubic-bezier(0.5, 0, 0.75, 0)', fill: 'forwards' }),
      ...nodes.map((n) => scope.animate(n, [{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'cubic-bezier(0.4, 0, 0.7, 0.4)', fill: 'forwards' })),
    ]).then(() => nodes.forEach((n) => n.remove()));
  };

  const placePlaque = (): { x: number; y: number; below: boolean } => {
    const box = islands[0].box;
    const below = box.y0 < 46;
    return { x: box.x0 + 8, y: below ? box.y1 + 2 : box.y0 - 2, below };
  };

  const showPlaque = (delay: number): Promise<void> => {
    if (!label) return Promise.resolve();
    const pl = placePlaque();
    plaque = makePlaque(doc, m, pl.below ? 'below-left' : 'above-left');
    plaque.set(label);
    plaque.wrap.style.transform = at(pl.x, pl.y);
    hostRoot.appendChild(plaque.wrap);
    return plaqueIn(scope, plaque, delay, reduced, pl.below ? -1 : 1);
  };

  islands = traceIslands(squares, ctx.asWhite());
  gen = build(0);
  let ready: Promise<void> = Promise.all([
    showPlaque(reduced ? 0 : Math.round(D * 0.7)),
    scope.wait(reduced ? 180 : D + 100),
  ]).then(() => undefined);

  return {
    get ready() { return ready; },
    get squares() { return squares.slice(); },
    update: (next, nextLabel) => {
      if (cleared || life.dead()) return Promise.resolve();
      const valid = validSquares(next);
      if (valid.length === 0) return Promise.resolve();
      squares = valid;
      const down = Math.round(D * 0.4);
      void retire(gen, down);
      islands = traceIslands(squares, ctx.asWhite());
      gen = build(reduced ? 0 : Math.round(down * 0.6));
      const jobs: Promise<void>[] = [scope.wait(reduced ? 0 : D + down)];
      if (nextLabel !== undefined && nextLabel !== label) {
        label = nextLabel && nextLabel.length > 0 ? nextLabel : null;
        const prev = plaque;
        plaque = null;
        if (prev) void (reduced ? Promise.resolve() : plaqueOut(scope, prev, 200)).then(() => prev.wrap.remove());
        jobs.push(showPlaque(reduced ? 0 : D));
      } else if (plaque) {
        const pl = placePlaque();
        const prevT = plaque.wrap.style.transform;
        plaque.wrap.style.transform = at(pl.x, pl.y);
        if (!reduced) void scope.animate(plaque.wrap, [{ transform: prevT }, { transform: plaque.wrap.style.transform }], { duration: D, easing: EASE_GLIDE, fill: 'backwards' });
      }
      ready = Promise.all(jobs).then(() => undefined);
      return ready;
    },
    clear: (durationMs?: number) => {
      if (cleared) return Promise.resolve();
      cleared = true;
      if (life.dead()) return Promise.resolve();
      const ms = Math.max(0, durationMs ?? 520);
      if (ms === 0) {
        life.dispose();
        return Promise.resolve();
      }
      const jobs = [retire(gen, reduced ? 0 : ms), scope.wait(reduced ? 0 : ms)];
      if (plaque && !reduced) jobs.push(plaqueOut(scope, plaque, Math.round(ms * 0.6)));
      return Promise.all(jobs).then(() => life.dispose());
    },
  };
}
