// Wires the analysis overlays into the broadcast controller and the script
// runner. Kept here so the shared controller/steps files only hold one line each.

import type { BroadcastController, BroadcastHandle, BroadcastStep } from '../../types';
import type { BroadcastContext } from '../context';
import { attackWeb } from './attackWeb';
import { heatmap } from './heatmap';
import { pathTrail } from './pathTrail';
import { threatPulse } from './threatPulse';
import { pawnStructure } from './pawnStructure';
import { weakSquares } from './weakSquares';
import { outpost } from './outpost';

/** The analysis members of `ref.broadcast`. */
export function createAnalysisApi(
  ctx: BroadcastContext,
): Pick<BroadcastController, 'attackWeb' | 'heatmap' | 'threatPulse' | 'pathTrail' | 'pawnStructure' | 'weakSquares' | 'outpost'> {
  return {
    attackWeb: (squares, options) => attackWeb(ctx, squares, options),
    heatmap: (values, options) => heatmap(ctx, values, options),
    threatPulse: (square, options) => threatPulse(ctx, square, options),
    pathTrail: (squares, options) => pathTrail(ctx, squares, options),
    pawnStructure: (options) => pawnStructure(ctx, options),
    weakSquares: (squares, options) => weakSquares(ctx, squares, options),
    outpost: (square, options) => outpost(ctx, square, options),
  };
}

/**
 * Run one analysis step. Persistent effects are handed to `keep` and only
 * their entrance is awaited, so a script moves on while the graphic stays up.
 * Returns false when the step is not an analysis step.
 */
export async function runAnalysisStep(
  b: BroadcastController,
  step: BroadcastStep,
  force: boolean | undefined,
  keep: (handle: BroadcastHandle) => void,
): Promise<boolean> {
  switch (step.type) {
    case 'attackWeb': {
      const h = b.attackWeb(step.squares, { force, ...step.options });
      keep(h);
      await h.entered;
      return true;
    }
    case 'heatmap': {
      const h = b.heatmap(step.values, { force, ...step.options });
      keep(h);
      await h.entered;
      return true;
    }
    case 'threatPulse': {
      const h = b.threatPulse(step.square, { force, ...step.options });
      keep(h);
      // A looping pulse must not stall the script: wait for its first cycle only.
      await (step.options?.repeat === Infinity ? h.entered : h.finished);
      return true;
    }
    case 'pathTrail': {
      const h = b.pathTrail(step.squares, { force, ...step.options });
      keep(h);
      await h.finished;
      return true;
    }
    case 'pawnStructure': {
      const h = b.pawnStructure({ force, ...step.options });
      keep(h);
      await h.ready;
      return true;
    }
    case 'weakSquares': {
      const h = b.weakSquares(step.squares, { force, ...step.options });
      keep(h);
      await h.ready;
      return true;
    }
    case 'outpost': {
      const h = b.outpost(step.square, { force, ...step.options });
      keep(h);
      await h.ready;
      return true;
    }
    default:
      return false;
  }
}
