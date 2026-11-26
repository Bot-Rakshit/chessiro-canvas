export { n as Board3DController, o as Board3DState, p as Board3DView, L as Capture3DStyle, ad as Enter3DOptions, ae as Exit3DOptions, ah as Focus3DOptions, ax as Move3DOptions, ay as Move3DStyle, aD as Orbit3DOptions, b8 as Shake3DOptions, bo as View3DOptions } from '../types-Dh2qsj4E.js';
import 'react';

/**
 * URL of the bundled Staunton set ("Chess Set" by Riley Queen, Poly Haven,
 * CC0). Bundlers (Vite, webpack 5, Parcel) see this `new URL(…, import.meta.url)`
 * and emit the file. If yours doesn't, copy `chessiro-canvas/assets/3d/staunton.glb`
 * somewhere public and pass `enable3d({ model: '/staunton.glb' })`.
 */
declare const STAUNTON_MODEL_URL: string;
interface Enable3DOptions {
    /** Default piece model for every board (overridable per `enter({ model })`). Default: the bundled Staunton set. */
    model?: string;
}
/**
 * Install the WebGL 3D board for every board in the app (`ref.three`, the
 * `enter3d`/`move3d`/… script steps). Idempotent; a later call can change
 * the default model.
 */
declare function enable3d(options?: Enable3DOptions): void;
/** True once `enable3d()` has run. */
declare function is3dEnabled(): boolean;
/** True when this browser can render WebGL (the 3D view falls back to 2D otherwise). */
declare function supports3d(): boolean;

export { type Enable3DOptions, STAUNTON_MODEL_URL, enable3d, is3dEnabled, supports3d };
