import { enable3d } from 'chessiro-canvas/3d';
import type { BroadcastDemo, BroadcastDemoHelpers } from '../types';

// 3D. The WebGL board (chessiro-canvas/3d + three.js): real Staunton pieces
// on a lit slab, entered from the flat board with a seamless camera flight.
// Below it, the CSS-only stage (no WebGL, no dependencies).
//
// Every demo starts from the 2D board (the studio's clearCinematics resets
// the 3D view) and ends where it is; "Back to 2D" shows the return trip.

enable3d();

/** The studio's middlegame, with White to move. */
const WHITE_TO_MOVE = 'r1bq1rk1/2p1bppp/p1np1n2/1p2p3/4P3/1BP2N1P/PP1P1PP1/RNBQR1K1 w - - 0 10';

/** The same position seen from the other side: every square turned 180°. */
function rotateFen(fen: string): string {
  const [board, ...rest] = fen.split(' ');
  const rotated = board.split('/').reverse().map((rank) => rank.split('').reverse().join('')).join('/');
  return [rotated, ...rest].join(' ');
}

/** Enter 3D or explain why not; returns false when the demo should stop. */
async function enter(h: BroadcastDemoHelpers, options?: Parameters<BroadcastDemoHelpers['board']['three']['enter']>[0]): Promise<boolean> {
  const ok = await h.board.three.enter(options);
  if (!ok && !h.cancelled()) h.setStatus('WebGL is not available in this browser, so the board stays 2D.');
  return ok && !h.cancelled();
}

/** Play a move in 3D, then commit it so the 2D position agrees. */
async function play(h: BroadcastDemoHelpers, uci: string, options?: Parameters<BroadcastDemoHelpers['board']['three']['move']>[2]): Promise<boolean> {
  const from = uci.slice(0, 2) as Parameters<BroadcastDemoHelpers['board']['three']['move']>[0];
  const to = uci.slice(2, 4) as Parameters<BroadcastDemoHelpers['board']['three']['move']>[1];
  await h.board.three.move(from, to, options);
  if (h.cancelled()) return false;
  h.playUci(uci);
  return true;
}

export const demos: BroadcastDemo[] = [
  {
    label: '2D → 3D Staunton reveal',
    group: '3D',
    order: 10,
    primary: true,
    run: async (h) => {
      const three = h.board.three;
      h.setStatus('The flat board becomes a real one: the pieces turn to marble, then the camera lifts away.');
      if (!(await enter(h))) return;
      await h.sleep(700);
      if (h.cancelled()) return;
      h.setStatus('Staunton pieces on a lacquered slab, under a warm studio key light.');
      await three.orbit({ degrees: 34, pitch: 58, durationMs: 4200 });
      if (h.cancelled()) return;
      h.setStatus('The 3D board follows the game. …Na5 goes after the bishop.');
      if (!(await play(h, 'c6a5'))) return;
      await h.sleep(500);
      if (h.cancelled()) return;
      h.setStatus('Bc2 steps back.');
      if (!(await play(h, 'b3c2'))) return;
      await h.sleep(300);
      if (h.cancelled()) return;
      await three.view({ yaw: -16, pitch: 54, zoom: 1, durationMs: 2200 });
      h.setStatus('Still the same board: “Back to 2D” returns to it pixel for pixel.');
    },
  },
  {
    label: 'Orbit in 3D',
    group: '3D',
    order: 20,
    run: async (h) => {
      const three = h.board.three;
      h.setStatus('Into 3D…');
      if (!(await enter(h, { durationMs: 1600 }))) return;
      h.setStatus('A full turn around the table. Highlights glide across the lacquer as the light changes angle.');
      await three.orbit({ degrees: 360, pitch: 62, durationMs: 11000 });
      if (h.cancelled()) return;
      h.setStatus('A close look at the black king and the shield around it.');
      await three.focus('g8', { zoom: 2.4, pitch: 52, yaw: 160, durationMs: 2200 });
      if (h.cancelled()) return;
      await h.sleep(1400);
      if (h.cancelled()) return;
      await three.view({ target: 'center', zoom: 1, pitch: 54, yaw: 344, durationMs: 2200 });
      h.setStatus('Orbit can also loop: three.orbit({ loop: true }) keeps circling until the next camera move.');
    },
  },
  {
    label: '3D sacrifice (meteor)',
    group: '3D',
    order: 30,
    fen: WHITE_TO_MOVE,
    run: async (h) => {
      const three = h.board.three;
      h.setStatus('White sacrifices on f7.');
      if (!(await enter(h, { durationMs: 1700, yaw: -24, pitch: 50 }))) return;
      await three.focus('e6', { zoom: 1.45, pitch: 46, yaw: -24, durationMs: 1100 });
      if (h.cancelled()) return;
      h.setStatus('Bxf7+! The bishop comes down like a meteor: embers, a dust ring and the pawn sent flying.');
      if (!(await play(h, 'b3f7', { style: 'meteor' }))) return;
      await h.sleep(900);
      if (h.cancelled()) return;
      h.setStatus('…Rxf7 takes it back: a slam. The rook rises, waits above the square, then drops.');
      if (!(await play(h, 'f8f7', { style: 'slam' }))) return;
      await h.sleep(900);
      if (h.cancelled()) return;
      await three.view({ target: 'center', zoom: 1, pitch: 54, yaw: -16, durationMs: 1800 });
    },
  },
  {
    label: '3D capture topple',
    group: '3D',
    order: 40,
    fen: WHITE_TO_MOVE,
    run: async (h) => {
      const three = h.board.three;
      h.setStatus('Low and close on e5…');
      if (!(await enter(h, { durationMs: 1500 }))) return;
      await three.focus('e5', { zoom: 2.1, pitch: 64, yaw: -32, durationMs: 1500 });
      if (h.cancelled()) return;
      h.setStatus('Nxe5: the knight lands with a thud and the pawn topples over.');
      if (!(await play(h, 'f3e5'))) return;
      await h.sleep(1200);
      if (h.cancelled()) return;
      h.setStatus('…dxe5: the recapture knocks the knight down in turn.');
      if (!(await play(h, 'd6e5'))) return;
      await h.sleep(1500);
      if (h.cancelled()) return;
      await three.view({ target: 'center', zoom: 1, pitch: 54, yaw: -16, durationMs: 2000 });
    },
  },
  {
    label: 'Back to 2D',
    group: '3D',
    order: 50,
    run: async (h) => {
      const three = h.board.three;
      h.setStatus('Into 3D…');
      if (!(await enter(h, { durationMs: 1500 }))) return;
      await h.sleep(900);
      if (h.cancelled()) return;
      h.setStatus('…and back: the camera returns overhead, the light flattens and the 2D board takes over again.');
      await three.exit();
      if (h.cancelled()) return;
      h.setStatus('Back on the 2D board. The WebGL canvas and all its GPU resources have been released.');
    },
  },

  // ── CSS 3D: no WebGL, no dependencies ──
  {
    label: 'CSS stage: pieces stand up',
    group: '3D',
    order: 110,
    run: async (h) => {
      const cam = h.board.camera;
      h.setStatus('The lightweight CSS stage needs no WebGL: the board tilts into a tabletop shot and every piece stands up.');
      await cam.stage3d({ pitch: 52, yaw: -14 });
      if (h.cancelled()) return;
      await h.sleep(900);
      h.setStatus('The pieces turn to face the camera as it moves.');
      await cam.orbit({ toYaw: 16, durationMs: 3200 });
      if (h.cancelled()) return;
      h.setStatus('zoomTo frames a square on the stage.');
      await cam.zoomTo('e5', { scale: 1.55 });
      await h.sleep(1200);
      if (h.cancelled()) return;
      await cam.zoomOut();
      await h.sleep(500);
      if (h.cancelled()) return;
      await cam.flat();
    },
  },
  {
    label: 'CSS board flip',
    group: '3D',
    order: 130,
    run: async (h) => {
      const cam = h.board.camera;
      const start = h.getFen();
      h.setStatus('Flip: the board turns over and the app switches sides at the midpoint.');
      await cam.flip3d({
        onMidpoint: () => {
          // A real app flips `orientation` here; the studio board is fixed
          // to white, so show the far side by turning the position instead.
          h.setFen(rotateFen(start));
          h.setStatus('Now from Black’s side.');
        },
      });
      if (h.cancelled()) return;
      await h.sleep(1400);
      if (h.cancelled()) return;
      await cam.stage3d({ pitch: 46, durationMs: 1200 });
      if (h.cancelled()) return;
      await cam.flip3d({ direction: -1, durationMs: 1500, onMidpoint: () => h.setFen(start) });
      if (h.cancelled()) return;
      await h.sleep(900);
      await cam.flat();
    },
  },
  {
    label: 'CSS pillars (king safety)',
    group: '3D',
    order: 140,
    run: async (h) => {
      const cam = h.board.camera;
      const b = h.board.broadcast;
      h.setStatus('King safety. The camera swings behind Black’s king.');
      await cam.stage3d({ pitch: 47, yaw: 142, durationMs: 1700 });
      if (h.cancelled()) return;
      h.setStatus('The pawn shield as marble columns: the taller the column, the more that square shelters the king.');
      const shield = b.pillars(['f7', 'g7', 'h7', 'f8', 'g8', 'h8'], {
        heights: { g7: 150, f7: 118, h7: 104, g8: 62, f8: 48, h8: 40 },
      });
      await shield.entered;
      await h.sleep(1600);
      if (h.cancelled()) return;
      h.setStatus('The attackers, White’s bishop and knight, in ember.');
      const attack = b.pillars(['b3', 'f3'], { height: 70, color: '#e0662f' });
      await attack.entered;
      await h.sleep(1800);
      if (h.cancelled()) return;
      await Promise.all([shield.clear(), attack.clear()]);
      await cam.flat();
    },
  },
  {
    label: 'CSS elevate piece',
    group: '3D',
    order: 150,
    run: async (h) => {
      const cam = h.board.camera;
      const b = h.board.broadcast;
      h.setStatus('Elevate: the bishop on b3 rises from the board. It eyes f7 and the king behind it.');
      const lift = b.elevate('b3');
      await lift.entered;
      await h.sleep(2000);
      if (h.cancelled()) return;
      await lift.clear();
      h.setStatus('On the stage the lift has real depth, and the shadow stays on the board.');
      await cam.stage3d({ pitch: 54, yaw: -10, durationMs: 1300 });
      if (h.cancelled()) return;
      const lift2 = b.elevate('b3', { height: 44 });
      const knight = b.elevate('f6', { height: 30, color: '#7d9a5a' });
      await Promise.all([lift2.entered, knight.entered]);
      await h.sleep(2600);
      if (h.cancelled()) return;
      await b.lower3d();
      await cam.flat();
    },
  },
];
