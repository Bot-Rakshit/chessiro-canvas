// `ref.three`: the state machine in front of the WebGL engine. It holds no
// three.js code — the engine (and three.js) is imported on the first
// enter()/preload(), so this file stays tiny and testable without WebGL.

import type {
  Board3DState, Enter3DOptions, Exit3DOptions, Focus3DOptions, Move3DOptions, Orbit3DOptions,
  Shake3DOptions, Square, View3DOptions,
} from '../types';
import type { Board3DHost, Board3DInternal } from './kit';
import type { Engine, PieceSet } from './engine';

type EngineModule = typeof import('./engine');

export interface Runtime3DConfig {
  /** Default piece model URL. */
  modelUrl: string;
  /** Overrides the WebGL probe (tests). */
  webgl?: () => boolean;
}

// ── shared, per page ───────────────────────────────────────────────────

let engineModule: Promise<EngineModule | null> | null = null;
function loadEngineModule(): Promise<EngineModule | null> {
  if (!engineModule) {
    engineModule = import('./engine').catch((err) => {
      if (typeof console !== 'undefined') console.warn('chessiro-canvas/3d: could not load three.js — staying 2D.', err);
      engineModule = null;
      return null;
    });
  }
  return engineModule;
}

const models = new Map<string, Promise<ArrayBuffer | null>>();
function loadModel(url: string): Promise<ArrayBuffer | null> {
  let p = models.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .catch((err) => {
        if (typeof console !== 'undefined') console.warn(`chessiro-canvas/3d: could not load the piece model (${url}) — staying 2D.`, err);
        models.delete(url);
        return null;
      });
    models.set(url, p);
  }
  return p;
}

let webglOk: boolean | null = null;
/** True when this browser can create a WebGL context (probed once). */
export function hasWebGL(): boolean {
  if (webglOk !== null) return webglOk;
  webglOk = false;
  try {
    if (typeof document === 'undefined') return false;
    const c = document.createElement('canvas');
    if (typeof c.getContext !== 'function') return false;
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    webglOk = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webglOk = false;
  }
  return webglOk;
}

// ── controller ─────────────────────────────────────────────────────────

export function createBoard3dController(host: Board3DHost, config: Runtime3DConfig): Board3DInternal {
  let state: Board3DState = 'flat';
  let engine: Engine | null = null;
  let token = 0;
  let exiting: Promise<void> | null = null;
  const webgl = config.webgl ?? hasWebGL;
  const reduced = (force?: boolean) => !force && host.reducedMotion();
  const live = () => engine !== null && (state === 'entering' || state === '3d');

  async function runtime(model?: string): Promise<{ mod: EngineModule; buffer: ArrayBuffer } | null> {
    if (!webgl()) return null;
    const [mod, buffer] = await Promise.all([loadEngineModule(), loadModel(model ?? config.modelUrl)]);
    return mod && buffer ? { mod, buffer } : null;
  }

  function teardown(): void {
    token += 1;
    exiting = null;
    const e = engine;
    engine = null;
    state = 'flat';
    e?.dispose();
  }

  const api: Board3DInternal = {
    get state() { return state; },
    get active() { return state === 'entering' || state === '3d' || state === 'exiting'; },

    async preload(options) {
      return (await runtime(options?.model)) !== null;
    },

    async enter(options: Enter3DOptions = {}) {
      if (state === '3d' || state === 'entering') {
        // Already in: treat the options as a camera move.
        const { pitch, yaw, zoom, fov, target, durationMs, force } = options;
        if ([pitch, yaw, zoom, fov, target].some((v) => v !== undefined)) {
          await api.view({ pitch, yaw, zoom, fov, target, durationMs, force });
        }
        return true;
      }
      if (exiting) await exiting;
      const my = ++token;
      state = 'loading';
      const rt = await runtime(options.model);
      if (my !== token) return false;
      if (!rt || !host.container()) { state = 'flat'; return false; }
      let set: PieceSet;
      let e: Engine;
      try {
        host.resetCssCamera();
        set = await rt.mod.parsePieceSet(rt.buffer.slice(0), 16);
        if (my !== token) { set.dispose(); return false; }
        e = rt.mod.createEngine(host, set, options);
      } catch (err) {
        if (typeof console !== 'undefined') console.warn('chessiro-canvas/3d: WebGL setup failed — staying 2D.', err);
        if (my === token) state = 'flat';
        return false;
      }
      engine = e;
      state = 'entering';
      try {
        await e.enter(options, reduced(options.force));
      } catch (err) {
        if (typeof console !== 'undefined') console.warn('chessiro-canvas/3d: enter failed — back to 2D.', err);
        if (my === token) teardown();
        return false;
      }
      if (my !== token) return false;
      state = '3d';
      return true;
    },

    async exit(options: Exit3DOptions = {}) {
      if (exiting) return exiting;
      if (!engine || state === 'flat' || state === 'loading') {
        token += 1;
        if (state === 'loading') state = 'flat';
        return;
      }
      const my = ++token;
      const e = engine;
      state = 'exiting';
      exiting = (async () => {
        try {
          await e.exit(options, reduced(options.force));
        } catch { /* tear down regardless */ }
        if (my === token) teardown();
      })();
      return exiting;
    },

    view(options: View3DOptions) {
      return live() ? engine!.view(options, reduced(options.force)) : Promise.resolve();
    },
    orbit(options: Orbit3DOptions = {}) {
      return live() ? engine!.orbit(options, reduced(options.force)) : Promise.resolve();
    },
    focus(square: Square, options: Focus3DOptions = {}) {
      return live() ? engine!.focus(square, options, reduced(options.force)) : Promise.resolve();
    },
    move(from: Square, to: Square, options: Move3DOptions = {}) {
      return live() ? engine!.move(from, to, options, reduced(options.force)) : Promise.resolve();
    },
    shake(options: Shake3DOptions = {}) {
      return live() ? engine!.shake(options, reduced(options.force)) : Promise.resolve();
    },

    reset() {
      if (state === 'flat' && !engine) { token += 1; return; }
      teardown();
    },

    sync() {
      if (engine && state !== 'flat' && state !== 'exiting') engine.sync();
    },

    dispose() {
      teardown();
    },
  };
  return api;
}
