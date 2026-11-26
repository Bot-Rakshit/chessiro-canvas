import type { Square } from 'chessiro-canvas';
import type { BroadcastDemo, BroadcastDemoHelpers } from '../types';

// Showreel: produced sequences that chain the toolkit the way a broadcast
// would. Producer rules: one idea on screen at a time, a beat to read it,
// then clear before the next. No on-board text, no graphics: the board,
// the pieces, light and matter tell the story.

/** Greek gift: 8.Bxh7+ is on. */
const GREEK_FEN = 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 8';
/** Studio middlegame with White to move (Bb3 eyes f7). */
const STUDIO_WHITE = 'r1bq1rk1/2p1bppp/p1np1n2/1p2p3/4P3/1BP2N1P/PP1P1PP1/RNBQR1K1 w - - 0 10';
/** Sveshnikov: the d5 hole, Nc3 ready to land in it. */
const SVESHNIKOV_FEN = 'r1bqkb1r/5ppp/p1np1n2/1p2p1B1/4P3/N1N5/PPP2PPP/R2QKB1R w KQkq - 0 9';
/** Nb5 is one hop from the royal fork on c7. */
const FORK_FEN = 'r3kb1r/pp3ppp/4qn2/1N6/8/8/PPP2PPP/R1B2RK1 w kq - 0 1';

type Sq = Square;
const sq = (uci: string) => [uci.slice(0, 2) as Sq, uci.slice(2, 4) as Sq] as const;

/** A 2D cinematic move, then commit it. Returns false once cancelled. */
async function cine(
  h: BroadcastDemoHelpers,
  uci: string,
  options?: Parameters<BroadcastDemoHelpers['board']['cinematicMove']>[2],
): Promise<boolean> {
  const [from, to] = sq(uci);
  await h.board.cinematicMove(from, to, options);
  if (h.cancelled()) return false;
  h.playUci(uci);
  // Let React commit the new position before effects read it.
  await h.sleep(60);
  return !h.cancelled();
}

/** A plain animated move followed by a short beat. */
async function quick(h: BroadcastDemoHelpers, uci: string, beatMs = 520): Promise<boolean> {
  h.playUci(uci, { animate: true });
  await h.sleep(beatMs);
  return !h.cancelled();
}

/** A 3D move, then commit it so the 2D position agrees. */
async function move3d(
  h: BroadcastDemoHelpers,
  uci: string,
  options?: Parameters<BroadcastDemoHelpers['board']['three']['move']>[2],
): Promise<boolean> {
  const [from, to] = sq(uci);
  await h.board.three.move(from, to, options);
  if (h.cancelled()) return false;
  h.playUci(uci);
  return true;
}

export const demos: BroadcastDemo[] = [
  {
    label: 'The Greek gift',
    group: 'Showreel',
    order: 10,
    primary: true,
    fen: GREEK_FEN,
    run: async (h) => {
      const b = h.board.broadcast;

      // Beat 1: where the game will be decided.
      h.setStatus('The king has castled into a quiet corner. The h7 pawn is guarded only by the king.');
      const shelter = b.zone(['f7', 'g7', 'h7', 'f8', 'g8', 'h8'], { tone: 'gold' });
      await shelter.ready;
      await h.sleep(1500);
      if (h.cancelled()) return;
      await shelter.clear();

      // Beat 2: the sacrifice.
      h.setStatus('8.Bxh7+! The bishop is given away: the light dims as the price is paid.');
      if (!(await cine(h, 'd3h7', { style: 'sacrifice' }))) return;
      await h.sleep(500);
      if (h.cancelled()) return;
      h.setStatus('8…Kxh7. The king has to take.');
      if (!(await cine(h, 'g8h7', { style: 'smooth' }))) return;
      await h.sleep(350);
      if (h.cancelled()) return;

      // Beat 3: the cavalry.
      h.setStatus('9.Ng5+. The knight charges in with check.');
      if (!(await cine(h, 'f3g5', { style: 'charge' }))) return;
      await h.sleep(300);
      if (h.cancelled()) return;
      if (!(await quick(h, 'h7g8', 650))) return;
      h.setStatus('10.Qh5. The queen glides across, and h7 is the threat.');
      if (!(await cine(h, 'd1h5', { style: 'quiet' }))) return;
      if (h.cancelled()) return;

      // Beat 4: the threat. A followspot finds h7; the house lights dim.
      const threat = b.lockOn('h7');
      await threat.ready;
      await h.sleep(2600);
      if (h.cancelled()) return;
      await threat.clear();

      // Beat 5: the hunt, at pace.
      h.setStatus('10…Re8 11.Qxf7+ Kh8 12.Qh5+ Kg8 13.Qh7+ Kf8 14.Qh8+ Ke7. The king is driven into the open.');
      for (const uci of ['f8e8', 'h5f7', 'g8h8', 'f7h5', 'h8g8', 'h5h7', 'g8f8', 'h7h8', 'f8e7']) {
        if (!(await quick(h, uci, 560))) return;
      }
      await h.sleep(300);
      if (h.cancelled()) return;

      // Beat 6: the strike, and the king falls.
      h.setStatus('15.Qxg7#. The queen falls on g7 like thunder.');
      if (!(await cine(h, 'h8g7', { style: 'thunder' }))) return;
      await h.sleep(250);
      if (h.cancelled()) return;
      await h.board.checkmate('e7', { banner: null });
      h.setStatus('Checkmate. Seven moves after the bishop was given away.');
    },
  },
  {
    label: 'Into the third dimension',
    group: 'Showreel',
    order: 20,
    fen: STUDIO_WHITE,
    run: async (h) => {
      const three = h.board.three;
      h.setStatus('A flat board…');
      await h.sleep(900);
      if (h.cancelled()) return;
      h.setStatus('…becomes a real one. Staunton pieces on a lacquered slab, under a warm key light.');
      const ok = await three.enter({ durationMs: 2600 });
      if (!ok) {
        if (!h.cancelled()) h.setStatus('WebGL is not available in this browser, so the board stays 2D.');
        return;
      }
      if (h.cancelled()) return;
      await three.orbit({ degrees: 26, pitch: 56, durationMs: 3600 });
      if (h.cancelled()) return;

      h.setStatus('Bxf7+! The bishop comes down like a meteor.');
      await three.focus('e6', { zoom: 1.4, pitch: 48, yaw: -22, durationMs: 1200 });
      if (h.cancelled()) return;
      if (!(await move3d(h, 'b3f7', { style: 'meteor', capture: 'blast' }))) return;
      await h.sleep(900);
      if (h.cancelled()) return;

      h.setStatus('…Rxf7. The rook rises, hangs, and slams down. The bishop topples.');
      if (!(await move3d(h, 'f8f7', { style: 'slam', capture: 'topple' }))) return;
      await h.sleep(1400);
      if (h.cancelled()) return;

      h.setStatus('And back to the flat board, without a seam.');
      await three.view({ target: 'center', zoom: 1, pitch: 54, yaw: -16, durationMs: 1400 });
      if (h.cancelled()) return;
      await three.exit();
      if (h.cancelled()) return;
      h.setStatus('Back in 2D. The WebGL canvas and its GPU memory have been released.');
    },
  },
  {
    label: 'Positional squeeze',
    group: 'Showreel',
    order: 30,
    fen: SVESHNIKOV_FEN,
    run: async (h) => {
      const b = h.board.broadcast;
      const cam = h.board.camera;

      h.setStatus('Who owns the board? White’s squares in warm sun, Black’s in shade.');
      const map = b.heatmap('control', { frontier: false });
      await map.entered;
      await h.sleep(2600);
      if (h.cancelled()) return;
      await map.clear();

      h.setStatus('…b5 and …e5 left a hole on d5: no black pawn can ever cover it again.');
      const hole = b.weakSquares(['d5']);
      await hole.ready;
      await h.sleep(2000);
      if (h.cancelled()) return;

      h.setStatus('Nd5. The knight settles into the hole.');
      void hole.clear(500);
      if (!(await cine(h, 'c3d5', { style: 'quiet' }))) return;
      await h.sleep(200);
      if (h.cancelled()) return;
      const post = b.outpost('d5', { supporters: [] });
      await post.ready;
      await h.sleep(2600);
      if (h.cancelled()) return;
      await post.clear();

      h.setStatus('From the side: the outpost and the pawn that holds it up.');
      await cam.stage3d({ pitch: 50, yaw: -18, durationMs: 1500 });
      if (h.cancelled()) return;
      const cols = b.pillars(['d5', 'e4'], { heights: { d5: 120, e4: 70 } });
      await cols.entered;
      await h.sleep(2400);
      if (h.cancelled()) return;
      await cols.clear();
      await cam.flat();
      h.setStatus('A knight Black can never chase away.');
    },
  },
  {
    label: 'Fork!',
    group: 'Showreel',
    order: 40,
    fen: FORK_FEN,
    run: async (h) => {
      const b = h.board.broadcast;

      h.setStatus('The knight on b5 is one hop from c7.');
      await h.sleep(1100);
      if (h.cancelled()) return;
      h.setStatus('Nc7+! The knight charges in.');
      if (!(await cine(h, 'b5c7', { style: 'charge' }))) return;

      // Straight gold threads from the knight; the struck pieces heat and flinch.
      const fork = b.attackWeb('c7', { counts: false });
      await fork.entered;
      h.setStatus('King, queen and rook, all hit at once.');
      await h.sleep(2600);
      if (h.cancelled()) return;
      await fork.clear();

      h.setStatus('…Kd8. The king steps aside…');
      if (!(await quick(h, 'e8d8', 700))) return;
      h.setStatus('Nxe6+. …and the queen shatters.');
      if (!(await cine(h, 'c7e6', { style: 'slam', captureEffect: 'shatter' }))) return;
      await h.sleep(600);
      if (h.cancelled()) return;
      h.setStatus('White is a queen up.');
    },
  },
];
