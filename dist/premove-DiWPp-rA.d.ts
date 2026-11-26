import { bz as Pieces, bc as Square, aR as PieceColor } from './types-Dh2qsj4E.js';

declare const INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
declare const INITIAL_GAME_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
declare function readFen(fen: string): Pieces;
declare function writeFen(pieces: Pieces): string;

/**
 * Compute all legal premove destinations for a piece on a given square.
 *
 * Premoves allow any geometrically reachable square. They intentionally ignore
 * the current board blockers because by the time the premove fires the
 * opponent may have moved or captured one of those blockers. The eventual
 * move is still validated against the resulting position before it is played.
 */
declare function premoveDests(square: Square, pieces: Pieces, color: PieceColor): Square[];

export { INITIAL_FEN as I, INITIAL_GAME_FEN as a, premoveDests as p, readFen as r, writeFen as w };
