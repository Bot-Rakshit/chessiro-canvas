// detectTactics — a small, pure, rules-light tactic finder.
//
// It reads geometry only (who attacks what, what stands behind what): no
// legality, no search, no exchange evaluation. That is exactly what a
// broadcast or analysis board needs to decide which overlay to fire —
// "there is a pin on the e-file", "the knight forks king and rook" — and it
// runs in well under a millisecond.

import type { DetectedTactic, DetectedTacticType, Piece, PieceColor, PieceRole, Pieces, Square } from '../../../types';
import { readFen } from '../../../utils/fen';
import { attackCounts, attackedSquares, pieceRays } from '../attacks';

const VALUE: Record<PieceRole, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

const ORDER: Record<DetectedTacticType, number> = { pin: 0, skewer: 1, fork: 2, hanging: 3 };

function value(p: Piece | undefined): number {
  return p ? VALUE[p.role] : 0;
}

/**
 * Find pins, skewers, forks and hanging pieces in a position.
 *
 * @param position FEN (only the placement field is read) or a `Pieces` map.
 * @param sideToMove When given, only tactics this side can EXPLOIT are
 *   returned (its pins / skewers / forks, and the opponent's hanging
 *   pieces). Default: both sides.
 * @returns Most significant first: absolute pins and royal forks lead, then
 *   by material at stake.
 */
export function detectTactics(position: string | Pieces, sideToMove?: PieceColor): DetectedTactic[] {
  const pieces: Pieces = typeof position === 'string' ? readFen(position) : position;
  const counts = attackCounts(pieces);
  const out: DetectedTactic[] = [];
  const defended = (sq: Square, color: PieceColor) => (counts[color].get(sq) ?? 0) > 0;

  for (const [from, piece] of pieces) {
    const by = piece.color;
    const foe: PieceColor = by === 'w' ? 'b' : 'w';
    if (sideToMove && by !== sideToMove) continue;

    // Pins and skewers: a slider's ray hits an enemy piece and, through it,
    // another enemy piece.
    if (piece.role === 'b' || piece.role === 'r' || piece.role === 'q') {
      for (const ray of pieceRays(from, pieces, { xray: true })) {
        const front = ray.blocker;
        const back = ray.throughBlocker;
        if (!front || !back) continue;
        const pf = pieces.get(front);
        const pb = pieces.get(back);
        if (!pf || !pb || pf.color !== foe || pb.color !== foe) continue;
        const vf = value(pf);
        const vb = value(pb);
        if (pb.role === 'k' || vb > vf) {
          // The front piece shields something worth more (or the king).
          // A pawn pinned by a queen to a rook is not worth a broadcast.
          if (pf.role === 'k') continue;
          if (vb - vf < 3 && pb.role !== 'k' && defended(back, foe)) continue;
          out.push({
            type: 'pin',
            by,
            squares: [from, front, back],
            absolute: pb.role === 'k',
            value: pb.role === 'k' ? vf + 50 : vb,
          });
        } else if (pf.role === 'k' || vf > vb) {
          // The front piece must step aside and expose the one behind.
          if (pb.role === 'p' && pf.role !== 'k') continue;
          if (pf.role !== 'k' && vb <= value(piece) && defended(back, foe)) continue;
          out.push({ type: 'skewer', by, squares: [from, front, back], value: vb + (pf.role === 'k' ? 40 : 0) });
        }
      }
    }

    // Forks: one piece hits two or more targets that each matter.
    const targets: Square[] = [];
    for (const sq of attackedSquares(from, pieces)) {
      const t = pieces.get(sq);
      if (!t || t.color !== foe) continue;
      if (t.role === 'k' || (t.role !== 'p' && (value(t) > value(piece) || !defended(sq, foe)))) targets.push(sq);
    }
    if (targets.length >= 2 && piece.role !== 'k') {
      // A fork from a square the opponent can simply take for free is a blunder, not a fork.
      const safe = !defended(from, foe) || defended(from, by) || targets.some((t) => pieces.get(t)?.role === 'k');
      if (safe) {
        targets.sort((a, b) => value(pieces.get(b)) - value(pieces.get(a)));
        const royal = targets.some((t) => pieces.get(t)?.role === 'k');
        out.push({
          type: 'fork',
          by,
          squares: [from, ...targets],
          value: targets.reduce((s, t) => s + Math.min(20, value(pieces.get(t))), 0) + (royal ? 30 : 0),
        });
      }
    }
  }

  // Hanging pieces: attacked and not defended (kings excluded).
  for (const [sq, piece] of pieces) {
    if (piece.role === 'k') continue;
    const foe: PieceColor = piece.color === 'w' ? 'b' : 'w';
    if (sideToMove && foe !== sideToMove) continue;
    if (defended(sq, foe) && !defended(sq, piece.color)) {
      out.push({ type: 'hanging', by: foe, squares: [sq], value: value(piece) });
    }
  }

  out.sort((a, b) => b.value - a.value || ORDER[a.type] - ORDER[b.type]);
  return out;
}
