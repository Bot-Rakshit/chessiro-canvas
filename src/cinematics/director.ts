import type {
  CameraController, CameraShakeOptions, CameraTiltOptions, CameraZoomOptions,
  CinematicPlayback, CinematicStep, PlayCinematicOptions, SpotlightHandle,
} from '../types';
import type { CinematicLayerRef } from '../render/CinematicLayer';
import type { BroadcastController, BroadcastHandle, BroadcastStep } from '../types';
import { broadcastKit, warnNoBroadcastKit } from '../broadcast/kit';

export interface DirectorContext {
  getLayer: () => CinematicLayerRef | null;
  /** Creates the camera on first use. */
  getCamera: () => CameraController;
  /** Returns the camera only if it was already created. */
  peekCamera: () => CameraController | null;
  /** Broadcast toolkit (created lazily). */
  getBroadcast?: () => BroadcastController;
  /** Tear down broadcast overlays without creating the toolkit. */
  clearBroadcast?: () => void;
}

/**
 * Run a cinematic script: each step awaits the previous one ('parallel' runs
 * children concurrently). `cancel()` stops mid-sequence, clears all cinematic
 * effects and resets the camera. The caller is responsible for cancelling any
 * previous playback before starting a new one.
 */
export function playCinematicScript(
  ctx: DirectorContext,
  steps: CinematicStep[],
  options?: PlayCinematicOptions,
): CinematicPlayback {
  let cancelled = false;
  const cancelHooks = new Set<() => void>();
  const force = options?.force;
  let activeSpotlight: SpotlightHandle | null = null;
  const broadcastHandles = new Set<BroadcastHandle>();

  const wait = (ms: number): Promise<void> => new Promise<void>((resolve) => {
    const hook = () => {
      clearTimeout(tid);
      resolve();
    };
    const tid = setTimeout(() => {
      cancelHooks.delete(hook);
      resolve();
    }, ms);
    cancelHooks.add(hook);
  });

  const runStep = async (step: CinematicStep): Promise<void> => {
    if (cancelled) return;
    switch (step.type) {
      case 'move': {
        await ctx.getLayer()?.cinematicMove(step.from, step.to, { force, ...step.options });
        break;
      }
      case 'camera': {
        const opts = step.options as Record<string, unknown> | undefined;
        switch (step.action) {
          case 'zoomTo':
            if (step.square) {
              await ctx.getCamera().zoomTo(step.square, { force, ...opts } as CameraZoomOptions);
            }
            break;
          case 'zoomOut':
            await ctx.getCamera().zoomOut({ force, ...opts } as CameraZoomOptions);
            break;
          case 'tilt':
            await ctx.getCamera().tilt({ force, ...opts } as CameraTiltOptions);
            break;
          case 'shake':
            await ctx.getCamera().shake({ force, ...opts } as CameraShakeOptions);
            break;
          case 'reset':
            ctx.peekCamera()?.reset();
            break;
        }
        break;
      }
      case 'burst': {
        await ctx.getLayer()?.squareBurst(step.square, { force, ...step.options });
        break;
      }
      case 'badge': {
        await ctx.getLayer()?.popBadge(step.square, { force, ...step.options });
        break;
      }
      case 'celebrate': {
        await ctx.getLayer()?.celebrate({ force, ...step.options });
        break;
      }
      case 'banner': {
        await ctx.getLayer()?.popBanner({ force, ...step.options });
        break;
      }
      case 'promotionBeam': {
        await ctx.getLayer()?.promotionBeam(step.square, { force, ...step.options });
        break;
      }
      case 'implode': {
        await ctx.getLayer()?.implode(step.square, { force, ...step.options });
        break;
      }
      case 'checkmate': {
        await ctx.getLayer()?.checkmate(step.square, { force, ...step.options });
        break;
      }
      case 'annotate': {
        // Annotations persist by design; a script step fires and moves on, and
        // clearCinematics removes them at the end of the sequence.
        ctx.getLayer()?.annotate(step.square, step.text, { force, ...step.options });
        break;
      }
      case 'castleSwap': {
        await ctx.getLayer()?.castleSwap(step.kingFrom, step.kingTo, step.rookFrom, step.rookTo, { force, ...step.options });
        break;
      }
      case 'spotlight': {
        activeSpotlight = ctx.getLayer()?.spotlight(step.squares, { force, ...step.options }) ?? null;
        break;
      }
      case 'clearSpotlight': {
        await activeSpotlight?.clear();
        activeSpotlight = null;
        break;
      }
      case 'laser': {
        await ctx.getLayer()?.drawLaser(step.from, step.to, { force, ...step.options });
        break;
      }
      case 'drawArrow': {
        await ctx.getLayer()?.drawArrow(step.from, step.to, { force, ...step.options });
        break;
      }
      case 'wait': {
        await wait(step.ms);
        break;
      }
      case 'parallel': {
        await Promise.all(step.steps.map(runStep));
        break;
      }
      case 'call': {
        await step.fn();
        break;
      }
      default: {
        // Broadcast steps run through the opt-in toolkit (`enableBroadcast()`).
        const kit = broadcastKit();
        if (!kit) {
          warnNoBroadcastKit(`playCinematic step '${(step as { type: string }).type}'`);
          break;
        }
        const b = ctx.getBroadcast?.();
        if (b) {
          await kit.runStep(b, step as BroadcastStep, force, (h) => { broadcastHandles.add(h); });
        }
        break;
      }
    }
  };

  const finished = (async () => {
    for (const step of steps) {
      if (cancelled) break;
      await runStep(step);
    }
  })();

  const cancel = (): void => {
    if (cancelled) return;
    cancelled = true;
    for (const hook of Array.from(cancelHooks)) hook();
    cancelHooks.clear();
    activeSpotlight?.clear();
    activeSpotlight = null;
    for (const h of Array.from(broadcastHandles)) void h.clear(0);
    broadcastHandles.clear();
    ctx.clearBroadcast?.();
    ctx.getLayer()?.clearCinematics();
    ctx.peekCamera()?.reset();
  };

  return { finished, cancel };
}
