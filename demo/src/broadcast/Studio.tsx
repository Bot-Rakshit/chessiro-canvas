import { useCallback, useMemo, useRef, useState } from 'react';
import { ChessiroCanvas, type BoardTheme, type ChessiroCanvasRef } from 'chessiro-canvas';
import { enableBroadcast } from 'chessiro-canvas/broadcast';
import { makeFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';

import { posFromFen } from '../chess';
import { Panel, Plate, Status, Workbench, CodeBlock } from '../ui';
import type { BroadcastDemo, BroadcastDemoHelpers } from './types';

// The toolkit is opt-in: one call installs it for every board in the app.
enableBroadcast();

/** A rich middlegame (Ruy Lopez, closed) — plenty of tension for overlays. */
export const BROADCAST_FEN = 'r1bq1rk1/2p1bppp/p1np1n2/1p2p3/4P3/1BP2N1P/PP1P1PP1/RNBQR1K1 b - - 0 9';

// Every file in ./demos exports `demos: BroadcastDemo[]`.
const modules = import.meta.glob<{ demos: BroadcastDemo[] }>('./demos/*.tsx', { eager: true });
const ALL_DEMOS: BroadcastDemo[] = Object.values(modules).flatMap((m) => m.demos ?? []);

const GROUP_ORDER = ['Showreel', 'HUD zones', 'Tactics', 'Analysis', '3D'];

const CODE = `import { enableBroadcast } from 'chessiro-canvas/broadcast';
import { enable3d } from 'chessiro-canvas/3d'; // optional, needs three
enableBroadcast(); // once, at startup
enable3d();

const b = boardRef.current!;

// A gold-leaf inlay around the king's shelter, then a pin as real wire
const zone = b.broadcast.zone(['f7', 'g7', 'h7', 'g8']);
b.broadcast.pin('b5', 'c6', 'e8');

// Script it: a sacrifice, a followspot, then into 3D
b.playCinematic([
  { type: 'move', from: 'd3', to: 'h7', options: { style: 'sacrifice' } },
  { type: 'lockOn', square: 'g8' },
  { type: 'enter3d' },
  { type: 'move3d', from: 'd1', to: 'h5', options: { style: 'meteor' } },
]);

b.clearCinematics(); // tears down every broadcast overlay too`;

export function BroadcastStudio({ theme }: { theme: BoardTheme }) {
  const boardRef = useRef<ChessiroCanvasRef>(null);
  const [fen, setFenState] = useState(BROADCAST_FEN);
  const fenRef = useRef(fen);
  fenRef.current = fen;
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [instant, setInstant] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState('Broadcast toolkit — pick an effect. Built for streamed and televised coverage.');
  const runIdRef = useRef(0);

  const grouped = useMemo(() => {
    const map = new Map<string, BroadcastDemo[]>();
    for (const d of ALL_DEMOS) {
      const list = map.get(d.group) ?? [];
      list.push(d);
      map.set(d.group, list);
    }
    for (const list of map.values()) list.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    return Array.from(map.entries()).sort(
      ([a], [b]) => (GROUP_ORDER.indexOf(a) + 1 || 99) - (GROUP_ORDER.indexOf(b) + 1 || 99),
    );
  }, []);

  const setFen = useCallback((f: string, move?: { from: string; to: string } | null, animate = false) => {
    if (!animate) setInstant(true);
    setFenState(f);
    fenRef.current = f;
    if (move !== undefined) setLastMove(move);
    if (!animate) window.setTimeout(() => setInstant(false), 80);
  }, []);

  const playUci = useCallback((uci: string, options?: { animate?: boolean }) => {
    const pos = posFromFen(fenRef.current);
    const move = parseUci(uci);
    if (!move || !pos.isLegal(move)) return;
    pos.play(move);
    setFen(makeFen(pos.toSetup()), { from: uci.slice(0, 2), to: uci.slice(2, 4) }, options?.animate);
  }, [setFen]);

  const reset = useCallback(() => {
    runIdRef.current += 1;
    boardRef.current?.clearCinematics();
    setFen(BROADCAST_FEN, null);
    setBusy(null);
    setStatus('Reset — every overlay cleared, camera restored.');
  }, [setFen]);

  const run = useCallback(async (demo: BroadcastDemo) => {
    const board = boardRef.current;
    if (!board) return;
    runIdRef.current += 1;
    const id = runIdRef.current;
    board.clearCinematics();
    setFen(demo.fen ?? BROADCAST_FEN, null);
    setBusy(demo.label);
    const helpers: BroadcastDemoHelpers = {
      board,
      setFen,
      getFen: () => fenRef.current,
      playUci,
      setStatus: (t) => { if (runIdRef.current === id) setStatus(t); },
      sleep: (ms) => new Promise<void>((resolve) => {
        const t0 = Date.now();
        const tick = () => {
          if (runIdRef.current !== id || Date.now() - t0 >= ms) resolve();
          else window.setTimeout(tick, Math.min(50, ms));
        };
        tick();
      }),
      cancelled: () => runIdRef.current !== id,
    };
    try {
      await new Promise((r) => setTimeout(r, 120));
      await demo.run(helpers);
    } catch (err) {
      console.error(err);
      setStatus(`Error: ${(err as Error).message}`);
    } finally {
      if (runIdRef.current === id) setBusy(null);
    }
  }, [setFen, playUci]);

  return (
    <Workbench
      board={
        <>
          <Plate width="92%">
            <ChessiroCanvas
              ref={boardRef}
              position={fen}
              lastMove={lastMove}
              interactive={false}
              theme={theme}
              showAnimations={!instant}
              showNotation
              showMargin
            />
          </Plate>
          <Status>{status}</Status>
        </>
      }
      controls={
        <>
          {grouped.map(([group, demos]) => (
            <Panel key={group} title={group}>
              {demos.map((d) => (
                <button
                  key={d.label}
                  onClick={() => run(d)}
                  className={`btn btn-block${d.primary ? ' btn-primary' : ''}`}
                >
                  {busy === d.label ? 'Playing…' : d.label}
                </button>
              ))}
            </Panel>
          ))}
          {grouped.length === 0 && <p className="note">No broadcast demos registered yet.</p>}
          <button onClick={reset} className="btn btn-block">Reset & clear</button>
        </>
      }
      code={
        <>
          <p className="eyebrow mb-2.5">Broadcast API</p>
          <CodeBlock code={CODE} language="tsx" />
        </>
      }
    />
  );
}
