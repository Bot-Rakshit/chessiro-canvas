import type { BroadcastDemo } from '../types';

// Zones: gold-leaf inlays, a theatre spotlight, raking light, gilded
// candidate strokes, a raised velvet stage, counting coins and a cordon.
// Studio FEN: closed Ruy Lopez, black to move (Bb3 eyes f7 and the king).

export const demos: BroadcastDemo[] = [
  {
    label: 'Gold-leaf zone',
    group: 'HUD zones',
    order: 10,
    primary: true,
    run: async (h) => {
      const b = h.board.broadcast;
      h.setStatus('zone() — a spark draws a gold-leaf inlay around the king\'s shelter.');
      const z = b.zone(['f7', 'g7', 'h7', 'g8', 'f8'], { label: 'Kingside shelter' });
      await z.ready;
      await h.sleep(1600);
      if (h.cancelled()) return;
      h.setStatus('flash() — the lamp swells and a glint runs the frame.');
      await z.flash();
      await h.sleep(700);
      if (h.cancelled()) return;
      h.setStatus('update() — the leaf lifts and is redrawn around the centre.');
      await z.update(['d4', 'e4', 'd5', 'e5', 'e6', 'f5'], 'Central tension');
      await h.sleep(2600);
      if (h.cancelled()) return;
      await z.clear();
      h.setStatus('Zone cleared.');
    },
  },
  {
    label: 'Two inlays',
    group: 'HUD zones',
    order: 20,
    run: async (h) => {
      const b = h.board.broadcast;
      h.setStatus('An ivory inlay over the queenside, and two ember holes framed together.');
      const q = b.zone(['a6', 'b6', 'a5', 'b5', 'c5', 'c4'], { label: 'Queenside space', tone: 'ivory' });
      await h.sleep(500);
      const holes = b.zone(['d5', 'f5'], { label: 'Light-square holes', tone: 'ember', labelPosition: 'bottom' });
      await Promise.all([q.ready, holes.ready]);
      await h.sleep(3200);
      if (h.cancelled()) return;
      await Promise.all([q.clear(), holes.clear()]);
    },
  },
  {
    label: 'Spotlight',
    group: 'HUD zones',
    order: 30,
    run: async (h) => {
      const b = h.board.broadcast;
      h.setStatus('lockOn() — a followspot swings onto f7, the house lights dim.');
      const lock = b.lockOn('f7', { label: 'Weak point' });
      await lock.ready;
      await h.sleep(2200);
      if (h.cancelled()) return;
      h.setStatus('retarget() — the operator swings the light through to the king.');
      await lock.retarget('g8');
      await lock.setLabel('The king');
      await h.sleep(2400);
      if (h.cancelled()) return;
      await lock.clear();
    },
  },
  {
    label: 'Raking light',
    group: 'HUD zones',
    order: 40,
    run: async (h) => {
      const b = h.board.broadcast;
      h.setStatus('corridor() — light rakes the a2–g8 diagonal; each square heats as it passes.');
      const lane = b.corridor('b3', 'g8', { label: 'The a2–g8 diagonal' });
      await lane.ready;
      await h.sleep(1600);
      if (h.cancelled()) return;
      await lane.replay();
      await h.sleep(1200);
      if (h.cancelled()) return;
      await lane.clear();
      if (h.cancelled()) return;
      h.setStatus('An ivory lane up the half-open a-file.');
      const file = b.corridor('a1', 'a8', { label: 'Half-open a-file', tone: 'ivory' });
      await file.ready;
      await h.sleep(2200);
      if (h.cancelled()) return;
      await file.clear();
    },
  },
  {
    label: 'Candidate strokes',
    group: 'HUD zones',
    order: 50,
    run: async (h) => {
      const b = h.board.broadcast;
      h.setStatus('candidates() — three knight moves written in gold ink, ranked.');
      const fan = b.candidates('c6', [
        { to: 'a5', label: 'Na5', detail: '+0.21' },
        { to: 'b8', label: 'Nb8', detail: '+0.28' },
        { to: 'd4', label: 'Nd4', detail: '+0.94' },
      ]);
      await fan.ready;
      await h.sleep(1400);
      if (h.cancelled()) return;
      h.setStatus('highlight(0) — the Chigorin, Na5, hitting the bishop.');
      fan.highlight(0);
      await h.sleep(1700);
      if (h.cancelled()) return;
      h.setStatus('highlight(1) — the Breyer re-route, Nb8.');
      fan.highlight(1);
      await h.sleep(1700);
      if (h.cancelled()) return;
      fan.highlight(null);
      await h.sleep(900);
      await fan.clear();
    },
  },
  {
    label: 'Velvet stage',
    group: 'HUD zones',
    order: 60,
    run: async (h) => {
      const b = h.board.broadcast;
      h.setStatus('velvetStage() — the rest of the board sinks into shade; the kingside rises under a lamp.');
      const stage = b.velvetStage(['e6', 'f6', 'g6', 'h6', 'e7', 'f7', 'g7', 'h7', 'e8', 'f8', 'g8', 'h8'], { label: 'Only this matters' });
      await stage.ready;
      await h.sleep(2400);
      if (h.cancelled()) return;
      h.setStatus('update() — the stage lowers and rises again over the centre.');
      await stage.update(['c4', 'd4', 'e4', 'f4', 'c5', 'd5', 'e5', 'f5'], 'The centre');
      await h.sleep(2400);
      if (h.cancelled()) return;
      await stage.clear();
    },
  },
  {
    label: 'Coin count',
    group: 'HUD zones',
    order: 70,
    run: async (h) => {
      const b = h.board.broadcast;
      h.setStatus('coinDrop() — one coin for each of the f6 knight\'s six squares.');
      const coins = b.coinDrop(['d5', 'e4', 'g4', 'h5', 'e8', 'd7']);
      await coins.ready;
      await h.sleep(1600);
      if (h.cancelled()) return;
      h.setStatus('remove() — the two retreats are flicked away: four active squares remain.');
      await coins.remove('e8');
      await coins.remove('d7');
      await h.sleep(2200);
      if (h.cancelled()) return;
      await coins.clear();
    },
  },
  {
    label: 'Velvet cordon',
    group: 'HUD zones',
    order: 80,
    run: async (h) => {
      const b = h.board.broadcast;
      h.setStatus('cordon() — brass posts and a velvet rope close off g4 and h5.');
      const c = b.cordon(['g4', 'h4', 'g5', 'h5'], { label: 'Off limits' });
      await c.ready;
      await h.sleep(2800);
      if (h.cancelled()) return;
      await c.clear();
    },
  },
  {
    label: 'Scripted: zone → spotlight → strokes',
    group: 'HUD zones',
    order: 90,
    run: async (h) => {
      h.setStatus('playCinematic — zone steps morph by id, then a spotlight and a fan.');
      const p = h.board.playCinematic([
        { type: 'zone', squares: ['f7', 'g7', 'h7', 'g8'], options: { id: 'z', label: 'Target area' } },
        { type: 'wait', ms: 700 },
        { type: 'zone', squares: ['e5', 'f7', 'g7', 'h7', 'g8', 'f8'], options: { id: 'z' } },
        { type: 'lockOn', square: 'f7', options: { label: 'Bxf7+?' } },
        { type: 'wait', ms: 1200 },
        { type: 'zoneClear', id: 'z' },
        { type: 'candidates', from: 'f3', targets: [{ to: 'g5', label: 'Ng5' }, { to: 'e5', label: 'Nxe5' }] },
        { type: 'wait', ms: 2200 },
      ]);
      await p.finished;
      if (!h.cancelled()) h.board.broadcast.clear();
    },
  },
];
