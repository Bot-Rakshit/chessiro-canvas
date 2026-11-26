import { bc as Square, aP as Piece, bz as Pieces, aE as Orientation, bA as BoardPoint } from './types-Dh2qsj4E.js';
export { e as AppearAnimation, f as Arrow, g as ArrowBrush, h as ArrowBrushes, q as BoardSvgOptions, r as BoardTheme, M as CaptureAnimation, a0 as DEFAULT_ARROW_BRUSHES, a1 as DEFAULT_BOARD_THEME, a2 as Dests, a8 as EASINGS, a9 as EasingFunction, aa as EasingName, bB as FILES, ag as FlipAnimation, aq as LandingAnimation, au as MOVE_ANIMATION_PRESETS, bC as MotionKeyframe, bD as MotionTrack, az as MoveAnimationOptions, aA as MoveAnimationPreset, aQ as PieceCode, aR as PieceColor, aU as PieceRole, b4 as PromotionPiece, bE as RANKS, bF as ResolveMoveAnimationContext, b7 as ResolvedMoveAnimation, bw as cubicBezier, bG as moveDurationMs, bH as planAppearTrack, bI as planCaptureTrack, bJ as planFlipFadeTrack, bK as planLandingTrack, bL as planMoveTrack, bM as planSnapBackTrack, bx as renderBoardSvg, bN as resolveEasing, by as resolveMoveAnimation, bO as sampleTrack, bP as staggerRank } from './types-Dh2qsj4E.js';
export { I as INITIAL_FEN, a as INITIAL_GAME_FEN, p as premoveDests, r as readFen, w as writeFen } from './premove-DiWPp-rA.js';
import 'react';

declare const ALL_SQUARES: readonly Square[];
declare function isLightSquare(sq: Square): boolean;

interface PlannedMove {
    from: Square;
    to: Square;
    piece: Piece;
}
interface PlannedPiece {
    square: Square;
    piece: Piece;
}
/** What changed between two positions, expressed as motion. */
interface AnimationPlan {
    /** Pieces that travel: matched by type to the nearest vacated square. */
    moves: PlannedMove[];
    /** Pieces that left without a matching arrival (captures, removals). */
    captures: PlannedPiece[];
    /** Pieces that arrived without a matching departure (setup, promotion). */
    appears: PlannedPiece[];
}
/**
 * Diff two positions into moves, captures and appearances. Each arrival is
 * paired with the nearest vacated square holding the same piece type, which
 * is exact for normal moves and castling and a good guess for position jumps.
 * Runs in O(64 + n·m) with n, m the (tiny) per-type arrival/departure counts.
 */
declare function computeAnimPlan(prevPieces: Pieces, nextPieces: Pieces): AnimationPlan;

declare const PIECE_CODES: readonly ["bb", "bk", "bn", "bp", "bq", "br", "wb", "wk", "wn", "wp", "wq", "wr"];
type PieceCode = (typeof PIECE_CODES)[number];
declare const DEFAULT_PIECE_SVGS: Record<PieceCode, string>;

/** Screen-space column/row (0..7) of a square for the given orientation. */
declare function squareToPoint(square: Square | string, orientation?: Orientation): BoardPoint;
/** Inverse of `squareToPoint`; floors fractional points. Null when off the board. */
declare function pointToSquare(x: number, y: number, orientation?: Orientation): Square | null;

export { ALL_SQUARES, type AnimationPlan, BoardPoint, DEFAULT_PIECE_SVGS, Orientation, Piece, Pieces, type PlannedMove, type PlannedPiece, Square, computeAnimPlan, isLightSquare, pointToSquare, squareToPoint };
