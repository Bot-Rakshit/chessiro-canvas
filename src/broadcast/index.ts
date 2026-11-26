// `chessiro-canvas/broadcast` — the opt-in broadcast toolkit.
//
//   import { enableBroadcast } from 'chessiro-canvas/broadcast';
//   enableBroadcast(); // once, before the first ref.broadcast / camera.stage3d call
//
// It can also be code-split: `import('chessiro-canvas/broadcast').then((m) => m.enableBroadcast())`.
// Types live in the main entry (`import type { ZoneOptions } from 'chessiro-canvas'`).

import { installBroadcastKit, broadcastKit } from './kit';
import { EffectScope } from './context';
import { createBroadcastController } from './controller';
import { runBroadcastStep } from './steps';
import { createCamera3d, peekStage3d } from '../cinematics/stage3d';

/**
 * Install the broadcast toolkit for every board in the app: `ref.broadcast`,
 * the broadcast `playCinematic` steps and the 3D camera
 * (`camera.stage3d / flat / orbit / flip3d`). Idempotent.
 */
export function enableBroadcast(): void {
  if (broadcastKit()) return;
  installBroadcastKit({
    createScope: () => new EffectScope(),
    createController: createBroadcastController,
    runStep: runBroadcastStep,
    createCamera3d: (getRoot) => createCamera3d(getRoot),
    peekStage3d,
  });
}

/** True once `enableBroadcast()` has run. */
export function isBroadcastEnabled(): boolean {
  return broadcastKit() !== null;
}

// Pure tactic finder (pins, skewers, forks, hanging pieces) — drive the
// tactics overlays from any analysis board.
export { detectTactics } from './effects/tactics/detect';
