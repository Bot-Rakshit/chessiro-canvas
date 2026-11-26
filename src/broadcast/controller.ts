// Assembles the public `ref.broadcast` API from the individual effect modules.
// Each effect lives in its own file under ./effects; this file only wires
// them to the shared BroadcastContext.

import type { BroadcastController } from '../types';
import type { BroadcastContext } from './context';
import { createDepthApi } from './effects/depth3d';
import { createZonesApi } from './effects/zonesApi';
import { hologram } from './effects/hologram';
import { createAnalysisApi } from './effects/analysisApi';
import { createTacticsApi } from './effects/tactics/api';

export function createBroadcastController(ctx: BroadcastContext): BroadcastController {
  return {
    // ── section: zones (multi-square bounds) ──
    ...createZonesApi(ctx),
    // ── end section: zones ──

    // ── section: analysis (rays, heatmap, ripples, path trails) ──
    ...createAnalysisApi(ctx),
    // ── end section: analysis ──

    // ── section: 3d (pillars, hologram) ──
    ...createDepthApi(ctx),
    // ── end section: 3d ──

    // ── section: fx (hologram) ──
    hologram: (square, options) => hologram(ctx, square, options),
    // ── end section: fx ──

    // ── section: tactics (pins, forks, skewers, discovered attacks) ──
    ...createTacticsApi(ctx),
    // ── end section: tactics ──

    clear() {
      ctx.scope.clear();
    },
  };
}
