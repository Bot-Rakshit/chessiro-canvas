// Pure pawn-structure reading for the analysis overlays (pawnStructure,
// weakSquares, outpost). Works on the committed `Pieces` map only.

import type { Pieces, PieceColor, PawnStructureReport, Square } from '../../types';
import { fileRank, squareAt } from '../context';

const fwd = (c: PieceColor) => (c === 'w' ? 1 : -1);

/** Squares of every pawn of `color`. */
export function pawnsOf(pieces: Pieces, color: PieceColor): Square[] {
  const out: Square[] = [];
  for (const [sq, p] of pieces) if (p.role === 'p' && p.color === color) out.push(sq);
  return out.sort();
}

/** Pawns of `color` that protect `square` (stand diagonally behind it). */
export function pawnSupporters(pieces: Pieces, square: Square, color: PieceColor): Square[] {
  const [f, r] = fileRank(square);
  const out: Square[] = [];
  for (const df of [-1, 1]) {
    const sq = squareAt(f + df, r - fwd(color));
    if (!sq) continue;
    const p = pieces.get(sq);
    if (p && p.role === 'p' && p.color === color) out.push(sq);
  }
  return out;
}

/** One protecting link: `from` defends `to`. */
export interface PawnLink {
  from: Square;
  to: Square;
  /** Distance (in links) from the chain's base. */
  depth: number;
}

/** Full reading of one side (or both) plus the protecting links to draw. */
export function readPawns(pieces: Pieces, side: 'w' | 'b' | 'both' = 'both'): PawnStructureReport & { links: PawnLink[]; color: Map<Square, PieceColor> } {
  const report: PawnStructureReport & { links: PawnLink[]; color: Map<Square, PieceColor> } = {
    chains: [], bases: [], isolated: [], doubled: [], passed: [], links: [], color: new Map(),
  };
  const colors: PieceColor[] = side === 'both' ? ['w', 'b'] : [side];
  for (const c of colors) {
    const mine = pawnsOf(pieces, c);
    const theirs = pawnsOf(pieces, c === 'w' ? 'b' : 'w');
    const set = new Set(mine);
    for (const sq of mine) report.color.set(sq, c);

    // Protection graph.
    const protects = new Map<Square, Square[]>();
    const protectedBy = new Map<Square, Square[]>();
    for (const sq of mine) {
      const [f, r] = fileRank(sq);
      for (const df of [-1, 1]) {
        const t = squareAt(f + df, r + fwd(c));
        if (t && set.has(t)) {
          protects.set(sq, [...(protects.get(sq) ?? []), t]);
          protectedBy.set(t, [...(protectedBy.get(t) ?? []), sq]);
        }
      }
    }
    // Connected components (undirected) of size >= 2, walked from their bases.
    const seen = new Set<Square>();
    for (const sq of mine) {
      if (seen.has(sq)) continue;
      const comp: Square[] = [];
      const stack = [sq];
      seen.add(sq);
      while (stack.length) {
        const cur = stack.pop() as Square;
        comp.push(cur);
        for (const n of [...(protects.get(cur) ?? []), ...(protectedBy.get(cur) ?? [])]) {
          if (!seen.has(n)) {
            seen.add(n);
            stack.push(n);
          }
        }
      }
      if (comp.length < 2) continue;
      const bases = comp.filter((s) => !(protectedBy.get(s)?.length)).sort();
      // Breadth-first from the bases so links forge base → tip.
      const depth = new Map<Square, number>();
      const order: Square[] = [];
      const queue = [...bases];
      for (const b of bases) depth.set(b, 0);
      while (queue.length) {
        const cur = queue.shift() as Square;
        order.push(cur);
        for (const n of protects.get(cur) ?? []) {
          report.links.push({ from: cur, to: n, depth: depth.get(cur) ?? 0 });
          if (!depth.has(n)) {
            depth.set(n, (depth.get(cur) ?? 0) + 1);
            queue.push(n);
          }
        }
      }
      report.chains.push(order);
      report.bases.push(...bases);
    }

    // Isolated, doubled, passed.
    const byFile = new Map<number, Square[]>();
    for (const sq of mine) {
      const [f] = fileRank(sq);
      byFile.set(f, [...(byFile.get(f) ?? []), sq]);
    }
    for (const sq of mine) {
      const [f, r] = fileRank(sq);
      if (!byFile.has(f - 1) && !byFile.has(f + 1)) report.isolated.push(sq);
      const blocked = theirs.some((t) => {
        const [tf, tr] = fileRank(t);
        return Math.abs(tf - f) <= 1 && (c === 'w' ? tr > r : tr < r);
      });
      if (!blocked) report.passed.push(sq);
    }
    for (const list of byFile.values()) {
      if (list.length >= 2) report.doubled.push([...list].sort((a, b) => fileRank(a)[1] - fileRank(b)[1]));
    }
  }
  report.chains.sort((a, b) => b.length - a.length);
  return report;
}

/**
 * Holes in `color`'s camp: squares on its 3rd and 4th ranks that no pawn of
 * its own can ever guard again (no friendly pawn on a neighbouring file far
 * enough back to advance and cover it). Squares holding one of its own
 * pawns are skipped.
 */
export function holes(pieces: Pieces, color: PieceColor): Square[] {
  const mine = pawnsOf(pieces, color);
  const out: Square[] = [];
  const ranks = color === 'w' ? [2, 3] : [5, 4];
  for (const r of ranks) {
    for (let f = 0; f < 8; f++) {
      const sq = squareAt(f, r);
      if (!sq) continue;
      const p = pieces.get(sq);
      if (p && p.role === 'p' && p.color === color) continue;
      const guardable = mine.some((m) => {
        const [mf, mr] = fileRank(m);
        if (Math.abs(mf - f) !== 1) return false;
        return color === 'w' ? mr <= r - 1 : mr >= r + 1;
      });
      if (!guardable) out.push(sq);
    }
  }
  return out;
}
