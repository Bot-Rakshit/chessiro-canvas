import type { BroadcastDemo } from '../types';

export const demos: BroadcastDemo[] = [
  {
    label: 'Museum showcase',
    group: '3D',
    order: 40,
    async run(h) {
      h.setStatus('Showcase — the f3 knight is lifted into a lit vitrine and turns on its turntable.');
      const knight = h.board.broadcast.hologram('f3', {
        label: 'The Knight on f3',
        stats: ['Mobility 5 · eyes g5 and e5'],
      });
      await knight.ready;
      if (h.cancelled()) return;
      await h.sleep(3800);
      if (h.cancelled()) return;
      knight.setText('The Knight on f3', ['Heading for g5 — and f7']);
      await h.sleep(2200);
      if (h.cancelled()) return;
      h.setStatus('The case lifts away; the replica sinks back into the piece.');
      await knight.clear();
    },
  },
];
