import { bz as Pieces, aR as PieceColor, a3 as DetectedTactic } from './types-Dh2qsj4E.js';
import 'react';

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
declare function detectTactics(position: string | Pieces, sideToMove?: PieceColor): DetectedTactic[];

/**
 * Install the broadcast toolkit for every board in the app: `ref.broadcast`,
 * the broadcast `playCinematic` steps and the 3D camera
 * (`camera.stage3d / flat / orbit / flip3d`). Idempotent.
 */
declare function enableBroadcast(): void;
/** True once `enableBroadcast()` has run. */
declare function isBroadcastEnabled(): boolean;

export { detectTactics, enableBroadcast, isBroadcastEnabled };
