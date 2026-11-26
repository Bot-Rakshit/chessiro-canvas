// Wires the tactics family into `ref.broadcast` and `playCinematic`.

import type {
  AutoTacticsOptions, BroadcastController, BroadcastHandle, BroadcastStep, DetectedTactic, TacticHandle,
} from '../../../types';
import type { BroadcastContext } from '../../context';
import { detectTactics } from './detect';
import { discoveredAttack, doubleCheck, fork } from './fork';
import { hanging, overloaded } from './loose';
import { backRank, matingNet, trapped } from './net';
import { pin, skewer, xray } from './pin';

type TacticsKeys =
  | 'pin' | 'skewer' | 'xray' | 'fork' | 'doubleCheck' | 'discoveredAttack' | 'hanging'
  | 'overloaded' | 'trapped' | 'matingNet' | 'backRank' | 'autoTactics';

/** Show the most significant tactics `detectTactics` finds in the current position. */
function autoTactics(ctx: BroadcastContext, options: AutoTacticsOptions = {}): TacticHandle & { found: DetectedTactic[] } {
  const all = detectTactics(ctx.pieces(), options.side);
  const found = all.filter((t) => !options.types || options.types.includes(t.type)).slice(0, Math.max(0, options.limit ?? 1));
  const base = { force: options.force, label: options.label };
  const handles: TacticHandle[] = found.map((t) => {
    const [a, b, c] = t.squares;
    switch (t.type) {
      case 'pin': return pin(ctx, a, b, c, { ...base, kind: t.absolute ? 'absolute' : 'relative' });
      case 'skewer': return skewer(ctx, a, b, c, base);
      case 'fork': return fork(ctx, a, t.squares.slice(1), base);
      default: return hanging(ctx, t.squares, base);
    }
  });
  return {
    found,
    ready: Promise.all(handles.map((h) => h.ready)).then(() => undefined),
    clear: (ms) => Promise.all(handles.map((h) => h.clear(ms))).then(() => undefined),
  };
}

/** The tactics members of `ref.broadcast`. */
export function createTacticsApi(ctx: BroadcastContext): Pick<BroadcastController, TacticsKeys> {
  return {
    pin: (pinner, pinned, behind, options) => pin(ctx, pinner, pinned, behind, options),
    skewer: (attacker, front, back, options) => skewer(ctx, attacker, front, back, options),
    xray: (attacker, through, target, options) => xray(ctx, attacker, through, target, options),
    fork: (forker, targets, options) => fork(ctx, forker, targets, options),
    doubleCheck: (king, checkers, options) => doubleCheck(ctx, king, checkers, options),
    discoveredAttack: (mover, revealedFrom, target, options) => discoveredAttack(ctx, mover, revealedFrom, target, options),
    hanging: (squares, options) => hanging(ctx, squares, options),
    overloaded: (defender, duties, options) => overloaded(ctx, defender, duties, options),
    trapped: (square, options) => trapped(ctx, square, options),
    matingNet: (kingSquare, options) => matingNet(ctx, kingSquare, options),
    backRank: (color, options) => backRank(ctx, color, options),
    autoTactics: (options) => autoTactics(ctx, options),
  };
}

/**
 * Run one tactics step. Every tactic persists: the handle goes to `keep`
 * and only the entrance is awaited. Returns false for other step types.
 */
export async function runTacticsStep(
  b: BroadcastController,
  step: BroadcastStep,
  force: boolean | undefined,
  keep: (handle: BroadcastHandle) => void,
): Promise<boolean> {
  let h: TacticHandle | null = null;
  switch (step.type) {
    case 'pin': h = b.pin(step.pinner, step.pinned, step.behind, { force, ...step.options }); break;
    case 'skewer': h = b.skewer(step.attacker, step.front, step.back, { force, ...step.options }); break;
    case 'xray': h = b.xray(step.attacker, step.through, step.target, { force, ...step.options }); break;
    case 'fork': h = b.fork(step.forker, step.targets, { force, ...step.options }); break;
    case 'doubleCheck': h = b.doubleCheck(step.king, step.checkers, { force, ...step.options }); break;
    case 'discoveredAttack': h = b.discoveredAttack(step.mover, step.revealedFrom, step.target, { force, ...step.options }); break;
    case 'hanging': h = b.hanging(step.squares, { force, ...step.options }); break;
    case 'overloaded': h = b.overloaded(step.defender, step.duties, { force, ...step.options }); break;
    case 'trapped': h = b.trapped(step.square, { force, ...step.options }); break;
    case 'matingNet': h = b.matingNet(step.kingSquare, { force, ...step.options }); break;
    case 'backRank': h = b.backRank(step.color, { force, ...step.options }); break;
    case 'autoTactics': h = b.autoTactics({ force, ...step.options }); break;
    default: return false;
  }
  keep(h);
  await h.ready;
  return true;
}
