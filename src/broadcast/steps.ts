// Runs the broadcast variants of `CinematicStep` for the director.

import type { BroadcastController, BroadcastStep, BroadcastHandle } from '../types';
import { runZonesStep } from './effects/zonesApi';
import { runAnalysisStep } from './effects/analysisApi';
import { runTacticsStep } from './effects/tactics/api';

/**
 * Persistent effects started by a script are collected here so the script's
 * `cancel()` (and `clearCinematics`) tear them down; most are also removed by
 * `broadcast.clear()`.
 */
export async function runBroadcastStep(
  b: BroadcastController,
  step: BroadcastStep,
  force: boolean | undefined,
  keep: (handle: BroadcastHandle) => void,
): Promise<void> {
  switch (step.type) {
    // ── section: zones ──
    case 'zone':
    case 'zoneClear':
    case 'lockOn':
    case 'corridor':
    case 'candidates':
    case 'velvetStage':
    case 'coinDrop':
    case 'cordon': {
      await runZonesStep(b, step, force, keep);
      break;
    }
    // ── end section: zones ──

    // ── section: analysis ──
    case 'attackWeb':
    case 'heatmap':
    case 'threatPulse':
    case 'pathTrail':
    case 'pawnStructure':
    case 'weakSquares':
    case 'outpost': {
      await runAnalysisStep(b, step, force, keep);
      break;
    }
    // ── end section: analysis ──

    // ── section: 3d ──
    case 'stage3d': {
      await b.camera3d.stage3d({ force, ...step.options });
      break;
    }
    case 'flat': {
      await b.camera3d.flat({ force, ...step.options });
      break;
    }
    case 'orbit': {
      await b.camera3d.orbit({ force, ...step.options });
      break;
    }
    case 'flip3d': {
      await b.camera3d.flip3d({ force, ...step.options });
      break;
    }
    case 'pillars': {
      const h = b.pillars(step.squares, { force, ...step.options });
      keep(h);
      await h.entered;
      break;
    }
    case 'elevate': {
      const h = b.elevate(step.square, { force, ...step.options });
      keep(h);
      await h.entered;
      break;
    }
    case 'lower3d': {
      await b.lower3d(step.durationMs);
      break;
    }
    case 'enter3d':
    case 'exit3d':
    case 'view3d':
    case 'orbit3d':
    case 'focus3d':
    case 'move3d': {
      // WebGL steps resolve (and the board stays 2D) without enable3d().
      const three = b.board3d();
      if (!three) break;
      if (step.type === 'enter3d') await three.enter({ force, ...step.options });
      else if (step.type === 'exit3d') await three.exit({ force, ...step.options });
      else if (step.type === 'view3d') await three.view({ force, ...step.options });
      else if (step.type === 'orbit3d') await three.orbit({ force, ...step.options });
      else if (step.type === 'focus3d') await three.focus(step.square, { force, ...step.options });
      else await three.move(step.from, step.to, { force, ...step.options });
      break;
    }
    // ── end section: 3d ──

    // ── section: fx ──
    case 'hologram': {
      const h = b.hologram(step.square, { force, ...step.options });
      keep(h);
      await h.ready;
      break;
    }
    // ── end section: fx ──

    // ── section: tactics ──
    case 'pin':
    case 'skewer':
    case 'xray':
    case 'fork':
    case 'doubleCheck':
    case 'discoveredAttack':
    case 'hanging':
    case 'overloaded':
    case 'trapped':
    case 'matingNet':
    case 'backRank':
    case 'autoTactics': {
      await runTacticsStep(b, step, force, keep);
      break;
    }
    // ── end section: tactics ──

    case 'broadcastClear': {
      b.clear();
      break;
    }
    default: {
      // Unknown step types are ignored so newer scripts degrade gracefully.
      void keep;
      void force;
      break;
    }
  }
}
