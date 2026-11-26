import type { BroadcastDemo } from '../types';

// Analysis overlays in the "premium physical" look: gold threads, territory
// as light, a shockwave through the board, an ember comet, the pawn skeleton,
// craters and a rising outpost. The studio FEN is a closed Ruy Lopez (Bb3
// eyes f7, black to move).

/** A Sveshnikov with the famous d5 hole (white to move, Nc3 eyes d5). */
const SVESHNIKOV_FEN = 'r1bqkb1r/5ppp/p1np1n2/1p2p1B1/4P3/N1N5/PPP2PPP/R2QKB1R w KQkq - 0 9';
/** A study position with every pawn feature: chains, bases, isolated, doubled, passed. */
const STRUCTURE_FEN = '2r3k1/5p2/2p1p3/3pP2p/P2P4/2P3P1/6P1/3R2K1 w - - 0 1';

export const demos: BroadcastDemo[] = [
  {
    label: 'Gold threads — white',
    group: 'Analysis',
    order: 10,
    primary: true,
    run: async (h) => {
      h.setStatus('Attack web — every line White controls, drawn as taut gold threads; struck pieces catch an ember rim light.');
      const web = h.board.broadcast.attackWeb('w');
      await web.entered;
      await h.sleep(5200);
      await web.clear();
    },
  },
  {
    label: 'X-ray the bishop',
    group: 'Analysis',
    order: 20,
    run: async (h) => {
      h.setStatus('X-ray — the Bb3 pulls a gold thread to f7, and a stitched hairline runs on through it to the king.');
      const web = h.board.broadcast.attackWeb('b3', { xray: true });
      await web.entered;
      await h.sleep(5200);
      await web.clear();
    },
  },
  {
    label: 'Territory in light',
    group: 'Analysis',
    order: 30,
    run: async (h) => {
      h.setStatus('Control map — White’s squares in warm low sun, Black’s in shade, a gold frontier where they meet.');
      const map = h.board.broadcast.heatmap('control');
      await map.entered;
      await h.sleep(2800);
      if (h.cancelled()) return;
      h.setStatus('…Ng4: the light shifts and the frontier is redrawn.');
      h.playUci('f6g4');
      map.update('control');
      await h.sleep(3600);
      await map.clear();
    },
  },
  {
    label: 'Shockwave on f7',
    group: 'Analysis',
    order: 40,
    run: async (h) => {
      h.setStatus('Threat — f7 drops like a weight; the board ripples, dust lifts and nearby pieces bob (repeat: Infinity).');
      const pulse = h.board.broadcast.threatPulse('f7', { repeat: Infinity });
      await h.sleep(6400);
      await pulse.clear();
    },
  },
  {
    label: 'Ember comet',
    group: 'Analysis',
    order: 50,
    run: async (h) => {
      h.setStatus('Variation — Ng5, Ne6, Nc5 as an ember: smoke, a cooling burn, scorched footprints, numbered seals.');
      const trail = h.board.broadcast.pathTrail(['f3', 'g5', 'e6', 'c5'], { piece: 'wN' });
      await trail.finished;
      await h.sleep(2800);
      await trail.clear();
    },
  },
  {
    label: 'Pawn skeleton',
    group: 'Analysis',
    order: 60,
    fen: STRUCTURE_FEN,
    run: async (h) => {
      h.setStatus('Pawn structure — chains forged from their bases, an isolated a-pawn that is also passed, doubled g-pawns.');
      const s = h.board.broadcast.pawnStructure({ labels: true });
      await s.ready;
      await h.sleep(5600);
      await s.clear();
    },
  },
  {
    label: 'Hole → outpost',
    group: 'Analysis',
    order: 70,
    fen: SVESHNIKOV_FEN,
    run: async (h) => {
      h.setStatus('Weak square — no black pawn can ever cover d5 again: the square caves in.');
      const hole = h.board.broadcast.weakSquares(['d5'], { label: 'The d5 hole' });
      await hole.ready;
      await h.sleep(2400);
      if (h.cancelled()) return;
      h.setStatus('Nd5 — the knight fills the hole, and it becomes an outpost braced by the e4 pawn.');
      h.playUci('c3d5', { animate: true });
      await h.sleep(420);
      if (h.cancelled()) return;
      void hole.clear(500);
      const post = h.board.broadcast.outpost('d5', { label: 'Outpost' });
      await post.ready;
      await h.sleep(4200);
      await post.clear();
    },
  },
];
