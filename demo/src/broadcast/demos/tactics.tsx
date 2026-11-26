import { detectTactics } from 'chessiro-canvas/broadcast';
import type { BroadcastDemo } from '../types';

// Tactics: pins, skewers, forks, discovered attacks, loose and overloaded
// pieces, traps and mating nets — drawn as physical matter (gold wire,
// brass, embers, light) on real positions where each tactic exists.

const RUY_PIN = 'r1bqkbnr/ppp2ppp/2np4/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 1 4';
const QGD_PIN = 'rnbqkb1r/ppp2ppp/4pn2/3p2B1/2PP4/2N5/PP2PPPP/R2QKBNR b KQkq - 3 4';
const SKEWER = '3q4/8/8/3k4/8/8/5PPP/3R2K1 b - - 0 1';
const STUDIO = 'r1bq1rk1/2p1bppp/p1np1n2/1p2p3/4P3/1BP2N1P/PP1P1PP1/RNBQR1K1 b - - 0 9';
const FORK = 'r3kb1r/ppN2ppp/4qn2/8/8/8/PPP2PPP/R1B1KB1R b KQkq - 0 1';
const DOUBLE = 'r1bqkb1r/ppp2ppp/3N4/8/8/8/PPP2PPP/R1BQR1K1 b kq - 0 1';
const DISCOVERED = 'r1b2rk1/ppppqppp/2n2n2/4N3/8/8/PPP2PPP/RNBQR1K1 w - - 0 1';
const HANGING = 'r2qkbnr/ppp2ppp/2np4/4p3/2B1P1b1/5N1P/PPPP1PP1/RNBQK2R b KQkq - 0 5';
const OVERLOADED = '6k1/5ppp/2n1q3/1B6/8/8/5PPP/4R1K1 w - - 0 1';
const TRAPPED = 'r2qkbnr/B1p2ppp/1pnp4/4p3/4P1b1/5N2/PPPP1PPP/RN1QKB1R w KQkq - 0 6';
const ARABIAN = '7k/7R/5N2/8/8/8/5PPP/6K1 b - - 0 1';
const BACK_RANK = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';

export const demos: BroadcastDemo[] = [
  {
    label: 'Pin — the nail and the wire',
    group: 'Tactics',
    order: 10,
    primary: true,
    fen: RUY_PIN,
    run: async (h) => {
      h.setStatus('Absolute pin — Bb5 nails the c6 knight to the king. It strains toward freedom; the wire yanks it back.');
      const p = h.board.broadcast.pin('b5', 'c6', 'e8', { label: 'Pinned' });
      await p.ready;
      await h.sleep(6200);
      if (h.cancelled()) return;
      await p.clear();
    },
  },
  {
    label: 'Relative pin (Bg5)',
    group: 'Tactics',
    order: 15,
    fen: QGD_PIN,
    run: async (h) => {
      h.setStatus('Relative pin — Bg5 holds the f6 knight against the queen. Ember heat, not crimson: moving is legal, just costly.');
      const p = h.board.broadcast.pin('g5', 'f6', 'd8');
      await p.ready;
      await h.sleep(5200);
      if (h.cancelled()) return;
      await p.clear();
    },
  },
  {
    label: 'Skewer — the lance',
    group: 'Tactics',
    order: 20,
    fen: SKEWER,
    run: async (h) => {
      h.setStatus('Skewer — Rd1+ strikes the king, shoves it off the file and runs through to the queen.');
      const s = h.board.broadcast.skewer('d1', 'd5', 'd8', { label: 'Skewer' });
      await s.ready;
      await h.sleep(4200);
      if (h.cancelled()) return;
      await s.clear();
    },
  },
  {
    label: 'X-ray through f7',
    group: 'Tactics',
    order: 25,
    fen: STUDIO,
    run: async (h) => {
      h.setStatus('X-ray — light from the Bb3 passes through the f7 pawn, turned to warm glass, and lands on the king.');
      const x = h.board.broadcast.xray('b3', 'f7', 'g8');
      await x.ready;
      await h.sleep(4600);
      if (h.cancelled()) return;
      await x.clear();
    },
  },
  {
    label: 'Fork — twin embers',
    group: 'Tactics',
    order: 30,
    fen: FORK,
    run: async (h) => {
      h.setStatus('Royal fork — Nc7+ plants itself; filaments split to king, queen and rook on one frame.');
      const f = h.board.broadcast.fork('c7', ['e8', 'e6', 'a8'], { label: 'Fork' });
      await f.ready;
      await h.sleep(4800);
      if (h.cancelled()) return;
      await f.clear();
    },
  },
  {
    label: 'Double check',
    group: 'Tactics',
    order: 35,
    fen: DOUBLE,
    run: async (h) => {
      h.setStatus('Double check — rook and knight strike the king on the same frame. Only a king move answers both.');
      const d = h.board.broadcast.doubleCheck('e8', ['e1', 'd6'], { label: 'Double check' });
      await d.ready;
      await h.sleep(3800);
      if (h.cancelled()) return;
      await d.clear();
    },
  },
  {
    label: 'Discovered attack — the curtain',
    group: 'Tactics',
    order: 40,
    fen: DISCOVERED,
    run: async (h) => {
      h.setStatus('Discovered attack — Nxc6 steps off the e-file; the line floods with light onto the queen.');
      const b = h.board;
      const reveal = b.broadcast.discoveredAttack('e5', 'e1', 'e7', { revealAtMs: 520 });
      await b.cinematicMove('e5', 'c6', { style: 'smooth' });
      if (h.cancelled()) return;
      h.playUci('e5c6');
      await reveal.ready;
      await h.sleep(4200);
      if (h.cancelled()) return;
      await reveal.clear();
    },
  },
  {
    label: 'Hanging piece',
    group: 'Tactics',
    order: 50,
    fen: HANGING,
    run: async (h) => {
      h.setStatus('Hanging — the g4 bishop has no defender. It teeters on embers, its shadow rocking under it.');
      const x = h.board.broadcast.hanging('g4', { label: 'Undefended' });
      await x.ready;
      await h.sleep(5600);
      if (h.cancelled()) return;
      await x.clear();
    },
  },
  {
    label: 'Overloaded queen → snap',
    group: 'Tactics',
    order: 60,
    fen: OVERLOADED,
    run: async (h) => {
      h.setStatus('Overloaded — the e6 queen must guard the c6 knight AND the e8 mating square. The tethers heat.');
      const o = h.board.broadcast.overloaded('e6', ['c6', 'e8'], { label: 'Overloaded' });
      await o.ready;
      await h.sleep(3400);
      if (h.cancelled()) return;
      h.setStatus('Bxc6! — the c6 tether snaps. Qxc6 abandons e8: Re8 is mate.');
      await o.snap('c6');
      await h.sleep(2600);
      if (h.cancelled()) return;
      await o.clear();
    },
  },
  {
    label: 'Trapped bishop',
    group: 'Tactics',
    order: 70,
    fen: TRAPPED,
    run: async (h) => {
      h.setStatus('Trapped — the a7 bishop tries b8 and b6; each exit seals with a brass stud. No way out.');
      const t = h.board.broadcast.trapped('a7', { label: 'Trapped' });
      await t.ready;
      await h.sleep(4200);
      if (h.cancelled()) return;
      await t.clear();
    },
  },
  {
    label: 'Mating net → cinch',
    group: 'Tactics',
    order: 80,
    fen: ARABIAN,
    run: async (h) => {
      h.setStatus('Mating net — the Arabian mate: threads from rook and knight seal every flight, a gold noose drops.');
      const n = h.board.broadcast.matingNet('h8');
      await n.ready;
      await h.sleep(1800);
      if (h.cancelled()) return;
      h.setStatus('cinch() — the noose pulls tight, the board\'s light drains to the king.');
      await n.cinch();
      await h.sleep(2600);
      if (h.cancelled()) return;
      await n.clear();
    },
  },
  {
    label: 'Back-rank weakness',
    group: 'Tactics',
    order: 90,
    fen: BACK_RANK,
    run: async (h) => {
      h.setStatus('Back rank — no luft. An ember fissure opens along the eighth rank; the pawns become a prison wall.');
      const br = h.board.broadcast.backRank('b', { label: 'Back rank' });
      await br.ready;
      await h.sleep(4600);
      if (h.cancelled()) return;
      await br.clear();
    },
  },
  {
    label: 'Auto-detect (detectTactics)',
    group: 'Tactics',
    order: 100,
    fen: FORK,
    run: async (h) => {
      const found = detectTactics(h.getFen(), 'w');
      h.setStatus(`detectTactics(fen, 'w') → ${found.map((t) => `${t.type} ${t.squares.join('·')}`).join(', ') || 'nothing'}. Showing the top one.`);
      const a = h.board.broadcast.autoTactics({ side: 'w', limit: 1 });
      await a.ready;
      await h.sleep(4400);
      if (h.cancelled()) return;
      await a.clear();
    },
  },
  {
    label: 'Scripted: curtain + en prise',
    group: 'Tactics',
    order: 110,
    fen: DISCOVERED,
    run: async (h) => {
      h.setStatus('playCinematic — the knight steps off the e-file as the curtain opens; the queen is left hanging.');
      const p = h.board.playCinematic([
        {
          type: 'parallel',
          steps: [
            { type: 'discoveredAttack', mover: 'e5', revealedFrom: 'e1', target: 'e7', options: { revealAtMs: 520 } },
            { type: 'move', from: 'e5', to: 'c6', options: { style: 'smooth' } },
          ],
        },
        { type: 'call', fn: () => h.playUci('e5c6') },
        { type: 'wait', ms: 1600 },
        { type: 'hanging', squares: 'e7', options: { label: 'En prise' } },
        { type: 'wait', ms: 3000 },
      ]);
      await p.finished;
      if (!h.cancelled()) h.board.broadcast.clear();
    },
  },
];
