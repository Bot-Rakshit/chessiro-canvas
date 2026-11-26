// broadcast.heatmap — territory as late-afternoon light on the board.
//
// Positive squares (White's control, by default) are bathed in warm low sun;
// negative squares (Black's) fall into soft umber shade. Each square throws a
// wide feathered pool, so neighbours melt into one painterly wash instead of
// reading as data tiles, and the wood of the board always shows through.
// Where the light meets the shade a hand-drawn gold-leaf frontier line is
// laid along the boundary (a smoothed zero contour of the field). A few dust
// motes hang in the sunlit areas, and the reveal is a slow band of sunlight
// sweeping across the board as the pools bloom outward from `revealFrom`.
// `update()` only cross-fades opacities and re-draws the frontier.

import type { HeatmapHandle, HeatmapOptions, Square } from '../../types';
import { boardSvg, divEl, isSquare, squareColRow, svgEl } from '../context';
import type { BroadcastContext } from '../context';
import { controlMap } from './attacks';
import { cq, Fx, pct, squareBox } from './analysisKit';
import {
  EASE_SETTLE, GOLD, GOLD_HI, GOLD_SPEC, IVORY, SERIF,
  alpha, boardTone, dustMote, rng, umber,
} from './analysisLook';

type Values = Partial<Record<Square, number>>;

interface Cell {
  sq: Square;
  col: number;
  row: number;
  pos?: HTMLDivElement;
  neg?: HTMLDivElement;
  num?: HTMLDivElement;
  /** Last committed opacity of each layer. */
  cur: { pos: number; neg: number; num: number };
  anims: Partial<Record<'pos' | 'neg' | 'num', Animation>>;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function noopHandle(): HeatmapHandle {
  return { clear: () => Promise.resolve(), update: () => {}, entered: Promise.resolve() };
}

/** Feathered pool of light (or shade): bright core, long soft falloff. */
function poolGradient(core: string, mid: string, edge: string): string {
  return `radial-gradient(circle closest-side, ${alpha(core, 0.92)} 0%, ${alpha(core, 0.82)} 24%, ${alpha(mid, 0.58)} 48%, ${alpha(edge, 0.26)} 70%, ${alpha(edge, 0.08)} 88%, ${alpha(edge, 0)} 100%)`;
}

interface Pt { x: number; y: number }

/**
 * The frontier between positive and negative territory: a zero contour of
 * the (lightly blurred) field sampled at square centres, chained into
 * polylines and Chaikin-smoothed. Only edges whose ends have strictly
 * opposite signs cross, so neutral ground never grows a border of its own.
 * Coordinates are board units in VISUAL space (col/row).
 */
export function frontierPaths(field: number[][]): Pt[][] {
  // 3×3 Gaussian blur so the line meanders instead of zig-zagging.
  const W = [[1, 2, 1], [2, 4, 2], [1, 2, 1]];
  const f: number[][] = [];
  for (let c = 0; c < 8; c++) {
    f.push([]);
    for (let r = 0; r < 8; r++) {
      let s = 0;
      let w = 0;
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          const cc = c + i;
          const rr = r + j;
          if (cc < 0 || cc > 7 || rr < 0 || rr > 7) continue;
          const k = W[i + 1][j + 1];
          s += field[cc][rr] * k;
          w += k;
        }
      }
      f[c].push(w ? s / w : 0);
    }
  }
  const P = (c: number, r: number): Pt => ({ x: c * 100 + 50, y: r * 100 + 50 });
  const cross = (a: Pt, va: number, b: Pt, vb: number): Pt | null => {
    if (!((va > 1e-6 && vb < -1e-6) || (va < -1e-6 && vb > 1e-6))) return null;
    const t = va / (va - vb);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  };
  const segs: Array<[Pt, Pt]> = [];
  for (let c = 0; c < 7; c++) {
    for (let r = 0; r < 7; r++) {
      const p00 = P(c, r); const p10 = P(c + 1, r); const p11 = P(c + 1, r + 1); const p01 = P(c, r + 1);
      const v00 = f[c][r]; const v10 = f[c + 1][r]; const v11 = f[c + 1][r + 1]; const v01 = f[c][r + 1];
      const hits = [
        cross(p00, v00, p10, v10), cross(p10, v10, p11, v11),
        cross(p11, v11, p01, v01), cross(p01, v01, p00, v00),
      ].filter((p): p is Pt => p !== null);
      if (hits.length === 2) segs.push([hits[0], hits[1]]);
      else if (hits.length === 4) {
        const mid = (v00 + v10 + v11 + v01) / 4;
        // Saddle: pair the crossings so the centre's sign side stays connected.
        if ((mid > 0) === (v00 > 0)) {
          segs.push([hits[0], hits[1]]);
          segs.push([hits[2], hits[3]]);
        } else {
          segs.push([hits[0], hits[3]]);
          segs.push([hits[1], hits[2]]);
        }
      }
    }
  }
  // Chain segments into polylines by shared endpoints.
  const key = (p: Pt) => `${Math.round(p.x * 10)}:${Math.round(p.y * 10)}`;
  const ends = new Map<string, number[]>();
  segs.forEach(([a, b], i) => {
    for (const p of [a, b]) {
      const k = key(p);
      const list = ends.get(k) ?? [];
      list.push(i);
      ends.set(k, list);
    }
  });
  const used = new Set<number>();
  const lines: Pt[][] = [];
  const extend = (line: Pt[], atEnd: boolean) => {
    for (;;) {
      const tip = atEnd ? line[line.length - 1] : line[0];
      const next = (ends.get(key(tip)) ?? []).find((i) => !used.has(i));
      if (next === undefined) return;
      used.add(next);
      const [a, b] = segs[next];
      const other = key(a) === key(tip) ? b : a;
      if (atEnd) line.push(other); else line.unshift(other);
    }
  };
  segs.forEach(([a, b], i) => {
    if (used.has(i)) return;
    used.add(i);
    const line = [a, b];
    extend(line, true);
    extend(line, false);
    lines.push(line);
  });
  // Chaikin smoothing (two passes), keeping the endpoints.
  const smooth = (pts: Pt[]): Pt[] => {
    if (pts.length < 3) return pts;
    const closed = key(pts[0]) === key(pts[pts.length - 1]);
    const out: Pt[] = closed ? [] : [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    if (closed) out.push(out[0]); else out.push(pts[pts.length - 1]);
    return out;
  };
  const length = (pts: Pt[]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);
  return lines.map((l) => smooth(smooth(l))).filter((l) => length(l) >= 70);
}

const toD = (pts: Pt[]): string => `M${pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}`;

export function heatmap(
  ctx: BroadcastContext,
  valuesArg: Values | 'control',
  options: HeatmapOptions = {},
): HeatmapHandle {
  const fx = new Fx(ctx, 'underlay');
  const root = fx.dead ? null : fx.layer();
  if (!root) {
    fx.dispose();
    return noopHandle();
  }
  const doc = fx.doc;
  const asWhite = ctx.asWhite();
  const reduced = ctx.reduced(options.force);
  const tone = boardTone(ctx);
  root.style.overflow = 'hidden';

  // Warm sun must still read on cream boards, so it deepens toward amber there.
  const sunCore = options.positiveColor ?? (tone === 'light' ? '#f1bf5c' : GOLD_SPEC);
  const sunMid = tone === 'light' ? '#e0a443' : GOLD_HI;
  const sunEdge = tone === 'light' ? '#d08f32' : '#e9b45a';
  const shadeCore = options.negativeColor ?? 'rgb(28, 18, 8)';
  const maxOpacity = clamp(options.maxOpacity ?? 0.62, 0.1, 0.9);
  const showNumbers = !!options.numbers;
  const showFrontier = options.frontier !== false;
  const showMotes = options.motes !== false && !reduced;
  const waveMs = options.waveMs ?? 70;
  const entranceMs = Math.max(120, options.durationMs ?? 760);

  // Both washes are softened as a whole, so neighbouring pools melt into one
  // painterly field rather than reading as spots.
  const shadeLayer = divEl(doc, { position: 'absolute', inset: '0', filter: `blur(${cq(16)})` });
  const sunLayer = divEl(doc, { position: 'absolute', inset: '0', filter: `blur(${cq(14)})` });
  const moteLayer = divEl(doc, { position: 'absolute', inset: '0', zIndex: '2' });
  const numLayer = divEl(doc, { position: 'absolute', inset: '0', zIndex: '4' });
  root.appendChild(shadeLayer);
  root.appendChild(sunLayer);
  root.appendChild(moteLayer);
  const svg = boardSvg(doc, { zIndex: '3' });
  root.appendChild(svg);
  root.appendChild(numLayer);

  const cells = new Map<Square, Cell>();
  let signed = true;

  const resolve = (arg: Values | 'control', explicitDomain?: number): { values: Values; domain: number } => {
    const values: Values = arg === 'control' ? controlMap(ctx.pieces()) : { ...arg };
    let maxAbs = 0;
    for (const [sq, v] of Object.entries(values)) {
      if (!isSquare(sq) || typeof v !== 'number' || !Number.isFinite(v)) {
        delete (values as Record<string, number>)[sq];
        continue;
      }
      maxAbs = Math.max(maxAbs, Math.abs(v));
    }
    const domain = explicitDomain ?? (arg === 'control' ? 3 : Math.max(1, maxAbs));
    return { values, domain: domain > 0 ? domain : 1 };
  };

  const fmt = (v: number): string => {
    const abs = Math.abs(v);
    const body = Number.isInteger(v) ? String(abs) : abs.toFixed(abs < 1 ? 2 : 1).replace(/^0(?=\.)/, '');
    if (!signed) return body;
    return v > 0 ? `+${body}` : v < 0 ? `−${body}` : body;
  };

  const ensureLayer = (cell: Cell, kind: 'pos' | 'neg' | 'num'): HTMLDivElement => {
    const existing = cell[kind];
    if (existing) return existing;
    let el: HTMLDivElement;
    if (kind === 'num') {
      // Engraved serif figure tucked into the square's lower-left corner
      // (the centre belongs to the piece).
      el = squareBox(doc, cell.sq, asWhite, {
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'flex-start',
        padding: `0 0 ${cq(5)} ${cq(7)}`,
        boxSizing: 'border-box',
        font: `italic 600 ${cq(17)}/1 ${SERIF}`,
        fontVariantNumeric: 'lining-nums',
        letterSpacing: '0.02em',
      });
      numLayer.appendChild(el);
    } else {
      const sun = kind === 'pos';
      // Sun pools are wider and softer than shade pools: light scatters.
      const span = sun ? 2.6 : 2.3;
      el = divEl(doc, {
        position: 'absolute',
        left: pct((cell.col + 0.5 - span / 2) * 100),
        top: pct((cell.row + 0.5 - span / 2) * 100),
        width: pct(span * 100),
        height: pct(span * 100),
        background: sun ? poolGradient(sunCore, sunMid, sunEdge) : poolGradient(shadeCore, 'rgb(34, 22, 10)', 'rgb(44, 30, 14)'),
        willChange: 'opacity, transform',
        pointerEvents: 'none',
      });
      (sun ? sunLayer : shadeLayer).appendChild(el);
    }
    el.style.opacity = '0';
    cell[kind] = el;
    return el;
  };

  const getCell = (sq: Square): Cell => {
    let c = cells.get(sq);
    if (!c) {
      const [col, row] = squareColRow(sq, asWhite);
      c = { sq, col, row, cur: { pos: 0, neg: 0, num: 0 }, anims: {} };
      cells.set(sq, c);
    }
    return c;
  };

  /** Move one layer to `target` opacity: instant, or a cross-fade from where it is now. */
  const setLayer = (cell: Cell, kind: 'pos' | 'neg' | 'num', target: number, ms: number, delay = 0, scaleFrom?: number) => {
    const el = cell[kind];
    if (!el && target <= 0.001) return;
    const layer = ensureLayer(cell, kind);
    let from = cell.cur[kind];
    const prev = cell.anims[kind];
    if (prev) {
      try {
        const live = parseFloat(getComputedStyle(layer).opacity);
        if (Number.isFinite(live)) from = live;
      } catch { /* keep committed value */ }
      prev.cancel();
      cell.anims[kind] = undefined;
    }
    cell.cur[kind] = target;
    layer.style.opacity = String(target);
    if (ms <= 0 || Math.abs(from - target) < 0.004) return;
    const frames: Keyframe[] = scaleFrom === undefined
      ? [{ opacity: from }, { opacity: target }]
      : [{ opacity: 0, transform: `scale(${scaleFrom})` }, { opacity: target, transform: 'scale(1)' }];
    const anim = fx.loop(layer, frames, {
      duration: ms,
      delay,
      easing: scaleFrom === undefined ? 'cubic-bezier(0.4, 0, 0.2, 1)' : EASE_SETTLE,
      fill: scaleFrom === undefined ? 'none' : 'backwards',
    });
    if (anim) cell.anims[kind] = anim;
  };

  // ── Frontier ──
  let frontierGroup: SVGGElement | null = null;
  const drawFrontier = (values: Values, delay: number, ms: number) => {
    if (!showFrontier) return;
    const field: number[][] = Array.from({ length: 8 }, () => new Array<number>(8).fill(0));
    for (const [sq, v] of Object.entries(values) as Array<[Square, number]>) {
      const [c, r] = squareColRow(sq, asWhite);
      field[c][r] = v;
    }
    const lines = frontierPaths(field);
    const old = frontierGroup;
    if (old) {
      void fx.run(old, [{ opacity: 1 }, { opacity: 0 }], { duration: Math.max(200, ms * 0.6), easing: 'ease-out', fill: 'forwards' })
        .then(() => old.remove());
    }
    const g = svgEl(doc, 'g', {});
    frontierGroup = g;
    svg.appendChild(g);
    for (const pts of lines) {
      const d = toD(pts);
      // Umber bed (offset like a cast shadow), gold leaf, specular hairline.
      const bed = svgEl(doc, 'path', {
        d, fill: 'none', stroke: umber(tone === 'light' ? 0.5 : 0.6), 'stroke-width': 6,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', transform: 'translate(1.2 2)', pathLength: 1,
      });
      const leaf = svgEl(doc, 'path', {
        d, fill: 'none', stroke: tone === 'light' ? GOLD : GOLD_HI, 'stroke-width': 2.8,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1,
      });
      const spec = svgEl(doc, 'path', {
        d, fill: 'none', stroke: GOLD_SPEC, 'stroke-width': 0.9, 'stroke-opacity': 0.85,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', transform: 'translate(-0.4 -0.6)', pathLength: 1,
      });
      for (const p of [bed, leaf, spec]) {
        g.appendChild(p);
        if (reduced || ms <= 0) continue;
        p.style.strokeDasharray = '1 1';
        p.style.strokeDashoffset = '1';
        void fx.run(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
          duration: ms, delay, easing: 'cubic-bezier(0.45, 0.05, 0.25, 1)', fill: 'forwards',
        });
      }
    }
  };

  const apply = (values: Values, domain: number, ms: number, waveFrom?: [number, number]) => {
    signed = Object.values(values).some((v) => (v ?? 0) < 0);
    const touched = new Set<Square>();
    let latest = 0;
    for (const [sq, v] of Object.entries(values) as Array<[Square, number]>) {
      if (!v) continue;
      touched.add(sq);
      const cell = getCell(sq);
      const t = clamp(Math.abs(v) / domain, 0, 1);
      // A little gamma lifts mid-values so a +1 still reads next to a +3.
      const op = Math.pow(t, 0.8) * maxOpacity;
      const delay = waveFrom ? Math.hypot(cell.col - waveFrom[0], cell.row - waveFrom[1]) * waveMs : 0;
      latest = Math.max(latest, delay + ms);
      const pos = v > 0 ? op * (tone === 'dark' ? 0.85 : 0.95) : 0;
      const neg = v < 0 ? Math.min(0.9, op * (tone === 'dark' ? 1.25 : 1.05)) : 0;
      setLayer(cell, 'pos', pos, ms, delay, waveFrom ? 0.6 : undefined);
      setLayer(cell, 'neg', neg, ms, delay, waveFrom ? 0.6 : undefined);
      if (showNumbers) {
        const num = ensureLayer(cell, 'num');
        num.textContent = fmt(v);
        // Ink: umber on sunlit squares, ivory on shaded ones.
        num.style.color = v > 0 ? '#3a2410' : IVORY;
        num.style.textShadow = v > 0
          ? `0 ${cq(0.8)} 0 ${alpha(GOLD_SPEC, 0.7)}, 0 0 ${cq(4)} ${alpha(GOLD_SPEC, 0.6)}`
          : `0 ${cq(0.8)} 0 ${umber(0.85)}, 0 0 ${cq(4)} ${umber(0.6)}`;
        setLayer(cell, 'num', 0.95, ms, delay + (waveFrom ? 220 : 0));
      }
    }
    // Anything no longer covered fades out.
    for (const cell of cells.values()) {
      if (touched.has(cell.sq)) continue;
      setLayer(cell, 'pos', 0, ms);
      setLayer(cell, 'neg', 0, ms);
      if (cell.num) setLayer(cell, 'num', 0, ms);
    }
    return latest;
  };

  // Dust motes hanging in the sunlit areas.
  const placeMotes = (values: Values) => {
    if (!showMotes) return;
    const sunny = (Object.entries(values) as Array<[Square, number]>)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
    const rand = rng(sunny.length * 7919 + 11);
    sunny.forEach(([sq], i) => {
      const [c, r] = squareColRow(sq, asWhite);
      const anchor = divEl(doc, {
        position: 'absolute',
        left: pct(c * 100 + 20 + rand() * 60),
        top: pct(r * 100 + 20 + rand() * 60),
        zIndex: '2',
      });
      const mote = dustMote(doc, 3 + rand() * 2.5, tone === 'light' ? '#fff8e6' : GOLD_SPEC, 0.9);
      anchor.appendChild(mote);
      moteLayer.appendChild(anchor);
      const dx = 18 + rand() * 26;
      const dy = -14 - rand() * 22;
      const dur = 5200 + rand() * 3400;
      fx.loop(mote, [
        { transform: 'translate(0, 0)', opacity: 0 },
        { transform: `translate(${cq(dx * 0.3)}, ${cq(dy * 0.25)})`, opacity: 0.9, offset: 0.25 },
        { transform: `translate(${cq(dx * 0.75)}, ${cq(dy * 0.8)})`, opacity: 0.75, offset: 0.75 },
        { transform: `translate(${cq(dx)}, ${cq(dy)})`, opacity: 0 },
      ], { duration: dur, delay: 600 + i * 260, iterations: Infinity, easing: 'ease-in-out' });
    });
  };

  // ── Entrance ──
  const initial = resolve(valuesArg, options.domain);
  let domainOverride = options.domain;
  let waveFrom: [number, number] = [3.5, 3.5];
  if (options.revealFrom && options.revealFrom !== 'center' && isSquare(options.revealFrom)) {
    waveFrom = squareColRow(options.revealFrom, asWhite);
  }

  let entranceEnd = 0;
  if (reduced) {
    apply(initial.values, initial.domain, 0);
    drawFrontier(initial.values, 0, 0);
    root.style.opacity = '0';
    void fx.run(root, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
    entranceEnd = 180;
  } else {
    entranceEnd = apply(initial.values, initial.domain, entranceMs, waveFrom);
    const frontierMs = Math.max(500, entranceMs * 1.2);
    const frontierAt = Math.max(0, entranceEnd * 0.45);
    drawFrontier(initial.values, frontierAt, frontierMs);
    entranceEnd = Math.max(entranceEnd, frontierAt + frontierMs);
    placeMotes(initial.values);
    // A broad band of low sun sweeps once across the board as the light comes in.
    const sweep = divEl(doc, {
      position: 'absolute',
      left: '-60%',
      top: '-60%',
      width: '70%',
      height: '220%',
      background: `linear-gradient(90deg, transparent, ${alpha(GOLD_SPEC, tone === 'light' ? 0.2 : 0.16)} 40%, ${alpha(GOLD_SPEC, tone === 'light' ? 0.32 : 0.24)} 50%, ${alpha(GOLD_SPEC, tone === 'light' ? 0.2 : 0.16)} 60%, transparent)`,
      transform: 'rotate(24deg) translateX(0)',
      opacity: '0',
      zIndex: '2',
      willChange: 'transform, opacity',
    });
    root.appendChild(sweep);
    void fx.run(sweep, [
      { transform: 'rotate(24deg) translateX(0)', opacity: 0 },
      { opacity: 1, offset: 0.2 },
      { opacity: 1, offset: 0.7 },
      { transform: `rotate(24deg) translateX(${cq(1900)})`, opacity: 0 },
    ], { duration: Math.max(900, entranceEnd * 0.9), easing: 'cubic-bezier(0.45, 0, 0.35, 1)', fill: 'forwards' });
  }

  const entered = fx.wait(entranceEnd + 40);
  let cleared: Promise<void> | null = null;
  return {
    entered,
    update(arg, opts = {}) {
      if (fx.isDisposed) return;
      const next = resolve(arg, domainOverride);
      const ms = reduced ? 0 : Math.max(0, opts.durationMs ?? 650);
      apply(next.values, next.domain, ms);
      drawFrontier(next.values, ms * 0.3, Math.max(ms, reduced ? 0 : 500));
    },
    clear(durationMs = 380) {
      domainOverride = undefined;
      cleared ??= fx.retire(durationMs);
      return cleared;
    },
  };
}

