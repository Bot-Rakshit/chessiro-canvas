// Tiny pure attack-geometry helpers for the analysis overlays.
//
// Everything works on the committed `Pieces` map (no chess rules beyond
// "who attacks what"): pawns attack diagonally forward, knights and kings hit
// their fixed offsets, sliders cast rays that stop at the first blocker. The
// x-ray variant keeps going through ONE blocker. Pins, checks and legality
// are deliberately out of scope — this is influence, not move generation.

import type { Pieces, Square, PieceColor, PieceRole } from '../../types';
import { fileRank, squareAt } from '../context';

const KNIGHT: ReadonlyArray<[number, number]> = [
  [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2],
];
const KING: ReadonlyArray<[number, number]> = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
];
const ORTHO: ReadonlyArray<[number, number]> = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const DIAG: ReadonlyArray<[number, number]> = [[1, 1], [-1, 1], [-1, -1], [1, -1]];

/** One line of attack out of a piece. */
export interface AttackRayInfo {
  /** Square the piece stands on. */
  from: Square;
  /** Step direction in (file, rank) — knight rays carry their jump offset. */
  dir: [number, number];
  /** Attacked squares in travel order, INCLUDING the first blocker (if any). */
  squares: Square[];
  /** First occupied square on the ray, or null when it ran to the board edge. */
  blocker: Square | null;
  /** X-ray only: squares beyond the first blocker, up to and including the next blocker. */
  through: Square[];
  /** X-ray only: the second blocker (last of `through`) or null. */
  throughBlocker: Square | null;
  /** True for bishop / rook / queen rays. */
  slider: boolean;
}

export interface AttackOptions {
  /** Continue sliding rays through one blocker. Default false. */
  xray?: boolean;
}

function slide(
  from: Square,
  dir: readonly [number, number],
  pieces: Pieces,
  xray: boolean,
): AttackRayInfo {
  const [f0, r0] = fileRank(from);
  const squares: Square[] = [];
  const through: Square[] = [];
  let blocker: Square | null = null;
  let throughBlocker: Square | null = null;
  for (let i = 1; i < 8; i++) {
    const sq = squareAt(f0 + dir[0] * i, r0 + dir[1] * i);
    if (!sq) break;
    const occupied = pieces.has(sq);
    if (blocker === null) {
      squares.push(sq);
      if (occupied) {
        blocker = sq;
        if (!xray) break;
      }
    } else {
      through.push(sq);
      if (occupied) {
        throughBlocker = sq;
        break;
      }
    }
  }
  return { from, dir: [dir[0], dir[1]], squares, blocker, through, throughBlocker, slider: true };
}

function step(from: Square, dir: readonly [number, number], pieces: Pieces): AttackRayInfo | null {
  const [f0, r0] = fileRank(from);
  const sq = squareAt(f0 + dir[0], r0 + dir[1]);
  if (!sq) return null;
  return {
    from,
    dir: [dir[0], dir[1]],
    squares: [sq],
    blocker: pieces.has(sq) ? sq : null,
    through: [],
    throughBlocker: null,
    slider: false,
  };
}

/** Every attack line of the piece standing on `from` (empty for an empty square). */
export function pieceRays(from: Square, pieces: Pieces, options: AttackOptions = {}): AttackRayInfo[] {
  const piece = pieces.get(from);
  if (!piece) return [];
  const xray = !!options.xray;
  const out: AttackRayInfo[] = [];
  const role: PieceRole = piece.role;
  if (role === 'p') {
    const fwd = piece.color === 'w' ? 1 : -1;
    for (const df of [-1, 1] as const) {
      const r = step(from, [df, fwd], pieces);
      if (r) out.push(r);
    }
  } else if (role === 'n' || role === 'k') {
    for (const d of role === 'n' ? KNIGHT : KING) {
      const r = step(from, d, pieces);
      if (r) out.push(r);
    }
  } else {
    const dirs = role === 'b' ? DIAG : role === 'r' ? ORTHO : [...ORTHO, ...DIAG];
    for (const d of dirs) {
      const r = slide(from, d, pieces, xray);
      if (r.squares.length) out.push(r);
    }
  }
  return out;
}

/** Unique squares attacked by the piece on `from` (with `xray`, also the squares behind one blocker). */
export function attackedSquares(from: Square, pieces: Pieces, options: AttackOptions = {}): Square[] {
  const seen = new Set<Square>();
  for (const ray of pieceRays(from, pieces, options)) {
    for (const s of ray.squares) seen.add(s);
    for (const s of ray.through) seen.add(s);
  }
  return Array.from(seen);
}

/** Number of pieces of each colour attacking every square. */
export function attackCounts(pieces: Pieces): Record<PieceColor, Map<Square, number>> {
  const out: Record<PieceColor, Map<Square, number>> = { w: new Map(), b: new Map() };
  for (const [sq, piece] of pieces) {
    const map = out[piece.color];
    for (const target of attackedSquares(sq, pieces)) map.set(target, (map.get(target) ?? 0) + 1);
  }
  return out;
}

/** White attackers minus black attackers per square (zero squares omitted). */
export function controlMap(pieces: Pieces): Partial<Record<Square, number>> {
  const { w, b } = attackCounts(pieces);
  const out: Partial<Record<Square, number>> = {};
  const all = new Set<Square>([...w.keys(), ...b.keys()]);
  for (const sq of all) {
    const v = (w.get(sq) ?? 0) - (b.get(sq) ?? 0);
    if (v !== 0) out[sq] = v;
  }
  return out;
}
