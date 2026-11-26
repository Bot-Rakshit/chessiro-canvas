// Wiring for the zone family: the `ref.broadcast` methods and the
// `playCinematic` step runner. Kept here so controller.ts / steps.ts only
// need one spread / one call.

import type { BroadcastController, BroadcastHandle, BroadcastStep } from '../../types';
import type { BroadcastContext } from '../context';
import { candidates } from './candidates';
import { corridor } from './corridor';
import { lockOn } from './lockon';
import { clearZone, zone } from './zone';
import { velvetStage } from './velvetStage';
import { coinDrop } from './coinDrop';
import { cordon } from './cordon';

type ZonesApi = Pick<BroadcastController, 'zone' | 'clearZone' | 'lockOn' | 'corridor' | 'candidates' | 'velvetStage' | 'coinDrop' | 'cordon'>;

export function createZonesApi(ctx: BroadcastContext): ZonesApi {
  return {
    zone: (squares, options) => zone(ctx, squares, options),
    clearZone: (id, durationMs) => clearZone(ctx, id, durationMs),
    lockOn: (square, options) => lockOn(ctx, square, options),
    corridor: (from, to, options) => corridor(ctx, from, to, options),
    candidates: (from, targets, options) => candidates(ctx, from, targets, options),
    velvetStage: (squares, options) => velvetStage(ctx, squares, options),
    coinDrop: (squares, options) => coinDrop(ctx, squares, options),
    cordon: (squares, options) => cordon(ctx, squares, options),
  };
}

export type ZonesStep = Extract<BroadcastStep, { type: 'zone' | 'zoneClear' | 'lockOn' | 'corridor' | 'candidates' | 'velvetStage' | 'coinDrop' | 'cordon' }>;

/** Run a zones-family step. Persistent effects are kept; only their entrance is awaited. */
export async function runZonesStep(
  b: BroadcastController,
  step: ZonesStep,
  force: boolean | undefined,
  keep: (handle: BroadcastHandle) => void,
): Promise<void> {
  switch (step.type) {
    case 'zone': {
      const h = b.zone(step.squares, { force, ...step.options });
      keep(h);
      await h.ready;
      break;
    }
    case 'zoneClear': {
      await b.clearZone(step.id, step.durationMs);
      break;
    }
    case 'lockOn': {
      const h = b.lockOn(step.square, { force, ...step.options });
      keep(h);
      await h.ready;
      break;
    }
    case 'corridor': {
      const h = b.corridor(step.from, step.to, { force, ...step.options });
      keep(h);
      await h.ready;
      break;
    }
    case 'candidates': {
      const h = b.candidates(step.from, step.targets, { force, ...step.options });
      keep(h);
      await h.ready;
      break;
    }
    case 'velvetStage': {
      const h = b.velvetStage(step.squares, { force, ...step.options });
      keep(h);
      await h.ready;
      break;
    }
    case 'coinDrop': {
      const h = b.coinDrop(step.squares, { force, ...step.options });
      keep(h);
      await h.ready;
      break;
    }
    case 'cordon': {
      const h = b.cordon(step.squares, { force, ...step.options });
      keep(h);
      await h.ready;
      break;
    }
  }
}
