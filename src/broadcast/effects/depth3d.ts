// Wires the 3D family (pillars, elevate, stage camera) into `ref.broadcast`.

import type { BroadcastController } from '../../types';
import type { BroadcastContext } from '../context';
import { createCamera3d } from '../../cinematics/stage3d';
import { pillars } from './pillars';
import { elevate, lower3d } from './elevate';
import { board3dFor } from '../../three/kit';

export function createDepthApi(
  ctx: BroadcastContext,
): Pick<BroadcastController, 'pillars' | 'elevate' | 'lower3d' | 'camera3d' | 'board3d'> {
  // A stage started through the toolkit (or a script step) belongs to the
  // effect scope: broadcast.clear() / clearCinematics() flatten it.
  const camera3d = createCamera3d(ctx.root, (engine) => {
    const gen = engine.generation;
    ctx.scope.add(() => {
      if (engine.generation === gen) engine.reset();
    });
  });
  return {
    pillars: (squares, options) => pillars(ctx, squares, options),
    elevate: (square, options) => elevate(ctx, square, options),
    lower3d: (durationMs) => lower3d(ctx, durationMs),
    camera3d,
    // The WebGL view registers itself per board root (see three/kit.ts).
    board3d: () => board3dFor(ctx.root()),
  };
}
