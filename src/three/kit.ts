// The seam between the board and the optional WebGL 3D add-on.
//
// The 3D view (three.js, the Staunton model, the camera rig and the move
// choreography) ships in `chessiro-canvas/3d`, which apps opt into with
// `enable3d()`. The main entry only carries this registry and type imports,
// so boards that never use 3D pay nothing and never import three.js.

import type { BoardTheme, Board3DController, Pieces } from '../types';

/** What a board exposes to its 3D view. Every getter reads the latest commit. */
export interface Board3DHost {
  /** The component's outer element (board + margin); the WebGL canvas covers it. */
  container: () => HTMLElement | null;
  /** The squares box (8×8, no margin). */
  board: () => HTMLElement | null;
  /** Elements hidden while the 3D view is shown (margin frame, board wrapper). */
  boardLayers: () => HTMLElement[];
  /** Committed position. */
  pieces: () => Pieces;
  /** White at the bottom. */
  asWhite: () => boolean;
  /** Active board theme (merged with defaults). */
  theme: () => BoardTheme;
  /** Margin thickness in CSS px (0 without a margin). */
  marginPx: () => number;
  /** Corner radius of the frame (or board) in CSS px. */
  radiusPx: () => number;
  /** The board without pieces as an SVG string `sizePx` wide (squares, frame, coordinates, highlights, arrows). */
  boardSvg: (sizePx: number) => string;
  /** User prefers reduced motion. */
  reducedMotion: () => boolean;
  /** Stop CSS camera work (zoom/tilt/stage3d) so the canvas lines up with an untransformed board. */
  resetCssCamera: () => void;
}

export interface ThreeKit {
  createController: (host: Board3DHost) => Board3DController & {
    /** The board committed a new position / theme / highlight: follow it. */
    sync: () => void;
    /** The board is unmounting: release everything. */
    dispose: () => void;
  };
}

export type Board3DInternal = ReturnType<ThreeKit['createController']>;

let installed: ThreeKit | null = null;

/** Called by `enable3d()` in the 3d entry. */
export function installThreeKit(kit: ThreeKit): void {
  installed = kit;
}

/** The add-on if `enable3d()` has run, else null. */
export function threeKit(): ThreeKit | null {
  return installed;
}

const HINT = "import { enable3d } from 'chessiro-canvas/3d'; enable3d();  (needs: npm i three)";

/** The add-on, or a descriptive error naming the one-line fix. */
export function requireThreeKit(feature: string): ThreeKit {
  if (installed) return installed;
  throw new Error(`chessiro-canvas: ${feature} needs the WebGL 3D add-on. Call once at startup: ${HINT}`);
}

// Board root element → its 3D view, so broadcast script steps (which only
// see the board's DOM) can reach the same controller as `ref.three`.
const registry = new WeakMap<Element, () => Board3DController | null>();

export function registerBoard3d(root: Element, get: () => Board3DController | null): () => void {
  registry.set(root, get);
  return () => {
    if (registry.get(root) === get) registry.delete(root);
  };
}

/** The 3D view of the board whose root is `root`, or null (no add-on / unknown board). */
export function board3dFor(root: Element | null | undefined): Board3DController | null {
  if (!root) return null;
  return registry.get(root)?.() ?? null;
}
