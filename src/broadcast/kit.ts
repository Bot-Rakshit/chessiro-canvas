// The seam between the board and the broadcast toolkit.
//
// The toolkit (every `ref.broadcast` effect, the broadcast script steps and
// the CSS-3D stage behind `camera.stage3d/flat/orbit/flip3d`) is large, and
// most boards never use it. So the main entry only holds this registry and
// type imports; the toolkit itself ships in `chessiro-canvas/broadcast` and
// installs itself here when the app calls `enableBroadcast()`. Boards that
// never enable it carry none of its code.

import type { BroadcastController, BroadcastHandle, BroadcastStep } from '../types';
import type { BroadcastContext, EffectScope } from './context';
import type { Camera3DMethods, Stage3D } from '../cinematics/stage3d';

export interface BroadcastKit {
  createScope: () => EffectScope;
  createController: (ctx: BroadcastContext) => BroadcastController;
  runStep: (
    b: BroadcastController,
    step: BroadcastStep,
    force: boolean | undefined,
    keep: (handle: BroadcastHandle) => void,
  ) => Promise<void>;
  createCamera3d: (getRoot: () => HTMLElement | null) => Camera3DMethods;
  peekStage3d: (root: HTMLElement | null | undefined) => Stage3D | null;
}

let installed: BroadcastKit | null = null;

/** Called by `enableBroadcast()` in the broadcast entry. */
export function installBroadcastKit(kit: BroadcastKit): void {
  installed = kit;
}

/** The toolkit if `enableBroadcast()` has run, else null. */
export function broadcastKit(): BroadcastKit | null {
  return installed;
}

const HINT = "import { enableBroadcast } from 'chessiro-canvas/broadcast'; enableBroadcast();";

/** The toolkit, or a descriptive error naming the one-line fix. */
export function requireBroadcastKit(feature: string): BroadcastKit {
  if (installed) return installed;
  throw new Error(`chessiro-canvas: ${feature} needs the broadcast toolkit. Call once at startup: ${HINT}`);
}

let warned = false;
/** Warn once (dev aid) when a broadcast-only feature is used without the kit. */
export function warnNoBroadcastKit(feature: string): void {
  if (warned || typeof console === 'undefined') return;
  warned = true;
  console.warn(`chessiro-canvas: ${feature} was skipped because the broadcast toolkit is not enabled. ${HINT}`);
}
