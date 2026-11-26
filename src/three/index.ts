// `chessiro-canvas/3d` — the optional WebGL 3D board (needs `three`).
//
//   import { enable3d } from 'chessiro-canvas/3d';
//   enable3d(); // once, at startup
//
//   await boardRef.current.three.enter();               // 2D → 3D
//   await boardRef.current.three.move('f3', 'g5', { style: 'meteor' });
//   await boardRef.current.three.orbit({ degrees: 90 });
//   await boardRef.current.three.exit();                // 3D → 2D
//
// three.js and the Staunton model load on the first `enter()` / `preload()`
// (a separate chunk), so enabling costs a few hundred bytes until used.
// Types live in the main entry (`import type { Enter3DOptions } from 'chessiro-canvas'`).

import { installThreeKit, threeKit } from './kit';
import { createBoard3dController, hasWebGL } from './controller';

/**
 * URL of the bundled Staunton set ("Chess Set" by Riley Queen, Poly Haven,
 * CC0). Bundlers (Vite, webpack 5, Parcel) see this `new URL(…, import.meta.url)`
 * and emit the file. If yours doesn't, copy `chessiro-canvas/assets/3d/staunton.glb`
 * somewhere public and pass `enable3d({ model: '/staunton.glb' })`.
 */
export const STAUNTON_MODEL_URL: string = (() => {
  try {
    return new URL('../../assets/3d/staunton.glb', import.meta.url).href;
  } catch {
    return 'staunton.glb';
  }
})();

export interface Enable3DOptions {
  /** Default piece model for every board (overridable per `enter({ model })`). Default: the bundled Staunton set. */
  model?: string;
}

/**
 * Install the WebGL 3D board for every board in the app (`ref.three`, the
 * `enter3d`/`move3d`/… script steps). Idempotent; a later call can change
 * the default model.
 */
export function enable3d(options: Enable3DOptions = {}): void {
  const modelUrl = options.model ?? STAUNTON_MODEL_URL;
  installThreeKit({
    createController: (host) => createBoard3dController(host, { modelUrl }),
  });
}

/** True once `enable3d()` has run. */
export function is3dEnabled(): boolean {
  return threeKit() !== null;
}

/** True when this browser can render WebGL (the 3D view falls back to 2D otherwise). */
export function supports3d(): boolean {
  return hasWebGL();
}

export type {
  Board3DController, Board3DState, Board3DView, Enter3DOptions, Exit3DOptions, View3DOptions,
  Orbit3DOptions, Focus3DOptions, Move3DOptions, Move3DStyle, Capture3DStyle, Shake3DOptions,
} from '../types';
