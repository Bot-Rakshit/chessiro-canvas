import type { ChessiroCanvasRef } from 'chessiro-canvas';

/** Helpers the Broadcast studio hands to every demo. */
export interface BroadcastDemoHelpers {
  /** Live board ref. */
  board: ChessiroCanvasRef;
  /** Replace the position (instantly unless `animate`). */
  setFen: (fen: string, lastMove?: { from: string; to: string } | null, animate?: boolean) => void;
  /** Current FEN. */
  getFen: () => string;
  /** Play a UCI move on the current position (e.g. 'e2e4'); instant unless `animate`. */
  playUci: (uci: string, options?: { animate?: boolean }) => void;
  /** Update the status line under the board. */
  setStatus: (text: string) => void;
  /** Resolves after ms; resolves early if the demo is cancelled. */
  sleep: (ms: number) => Promise<void>;
  /** True once the user hit Reset or started another demo. */
  cancelled: () => boolean;
}

/** One button in the Broadcast studio. Put files in demo/src/broadcast/demos/. */
export interface BroadcastDemo {
  /** Button label. */
  label: string;
  /** Panel the button is grouped under (e.g. 'HUD zones', 'Tactics', '3D'). */
  group: string;
  /** Lower sorts first inside its group. Default 100. */
  order?: number;
  /** FEN to load before running. Default: the studio's middlegame FEN. */
  fen?: string;
  /** Mark one demo per group as the primary (highlighted) button. */
  primary?: boolean;
  run: (h: BroadcastDemoHelpers) => Promise<void>;
}
