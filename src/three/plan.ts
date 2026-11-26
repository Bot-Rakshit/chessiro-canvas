// Pure logic for the WebGL board — no three.js here, so it is unit-testable
// in Node: how a position change maps onto piece moves, and the pose of a
// piece at any moment of a 3D move.
//
// World units: one square = 1. The board's centre is the origin, y is up and
// the board's top face is y = 0. X runs left → right and Z top → bottom AS
// THE VIEWER SEES THE 2D BOARD (visual columns/rows), so orientation never
// changes the camera, only where pieces stand and which way they face.

import type { Capture3DStyle, Move3DOptions, Move3DStyle } from '../types';

export type PieceCode3D = `${'w' | 'b'}${'K' | 'Q' | 'R' | 'B' | 'N' | 'P'}`;

/** Visual centre of a square in world units. */
export function squareXZ(square: string, asWhite: boolean): { x: number; z: number } {
  const f = square.charCodeAt(0) - 97;
  const r = square.charCodeAt(1) - 49;
  const col = asWhite ? f : 7 - f;
  const row = asWhite ? 7 - r : r;
  return { x: col - 3.5, z: row - 3.5 };
}

/** Yaw (radians) that turns a +Z-facing model toward the opponent. */
export function facingYaw(color: 'w' | 'b', asWhite: boolean): number {
  // White looks toward rank 8: up the screen (-Z) when white is at the bottom.
  const towardMinusZ = (color === 'w') === asWhite;
  return towardMinusZ ? Math.PI : 0;
}

// ── position diff ─────────────────────────────────────────────────────

export interface PlannedMove {
  from: string;
  to: string;
  code: PieceCode3D;
  /** Set when a pawn turns into this piece on landing. */
  promoteTo?: PieceCode3D;
}

export interface PlannedCapture {
  square: string;
  code: PieceCode3D;
  /** Destination square of the move that takes it (null = it simply leaves). */
  by: string | null;
}

export interface SyncPlan {
  moves: PlannedMove[];
  captures: PlannedCapture[];
  spawns: Array<{ square: string; code: PieceCode3D }>;
  /** Too many changes to animate meaningfully (a new position was loaded): re-place everything. */
  rebuild: boolean;
}

const fileOf = (sq: string) => sq.charCodeAt(0) - 97;
const rankOf = (sq: string) => sq.charCodeAt(1) - 49;
const dist2 = (a: string, b: string) => (fileOf(a) - fileOf(b)) ** 2 + (rankOf(a) - rankOf(b)) ** 2;

/**
 * Turn "what the 3D board shows" + "what the position says" into moves,
 * captures (with the move that causes them) and spawns. Pieces are matched
 * by identity code to the nearest vacated square; a pawn that disappears
 * next to a new piece on the last rank is a promotion.
 */
export function planSync(prev: ReadonlyMap<string, PieceCode3D>, next: ReadonlyMap<string, PieceCode3D>): SyncPlan {
  const vacated: string[] = [];
  const needs: string[] = [];
  for (const [sq, code] of prev) if (next.get(sq) !== code) vacated.push(sq);
  for (const [sq, code] of next) if (prev.get(sq) !== code) needs.push(sq);

  const pairs: Array<[number, string, string]> = [];
  for (const to of needs) {
    for (const from of vacated) {
      if (prev.get(from) === next.get(to)) pairs.push([dist2(from, to), from, to]);
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  const usedFrom = new Set<string>();
  const usedTo = new Set<string>();
  const moves: PlannedMove[] = [];
  for (const [, from, to] of pairs) {
    if (usedFrom.has(from) || usedTo.has(to)) continue;
    usedFrom.add(from);
    usedTo.add(to);
    moves.push({ from, to, code: next.get(to)! });
  }
  // Promotions: a new piece on the last rank + a vanished pawn beside it.
  for (const to of needs) {
    if (usedTo.has(to)) continue;
    const code = next.get(to)!;
    const color = code[0];
    const lastRank = color === 'w' ? 7 : 0;
    if (code[1] === 'P' || rankOf(to) !== lastRank) continue;
    const from = vacated.find((sq) => !usedFrom.has(sq)
      && prev.get(sq) === `${color}P`
      && rankOf(sq) === (color === 'w' ? 6 : 1)
      && Math.abs(fileOf(sq) - fileOf(to)) <= 1);
    if (!from) continue;
    usedFrom.add(from);
    usedTo.add(to);
    moves.push({ from, to, code: `${color}P` as PieceCode3D, promoteTo: code });
  }
  const dests = new Set(moves.map((m) => m.to));
  const captures: PlannedCapture[] = [];
  for (const sq of vacated) {
    if (usedFrom.has(sq)) continue;
    let by: string | null = dests.has(sq) ? sq : null;
    if (!by) {
      // En passant: the taker lands next to (diagonally behind) the victim.
      const near = moves.find((m) => dist2(m.to, sq) === 1 && m.code[1] === 'P');
      by = near ? near.to : null;
    }
    captures.push({ square: sq, code: prev.get(sq)!, by });
  }
  const spawns = needs.filter((sq) => !usedTo.has(sq)).map((square) => ({ square, code: next.get(square)! }));
  const rebuild = moves.length > 4 || spawns.length > 2 || captures.filter((c) => !c.by).length > 2;
  return { moves, captures, spawns, rebuild };
}

// ── move choreography ─────────────────────────────────────────────────

/** Pose of a moving piece, relative to the board (squares / radians). */
export interface Pose3D {
  x: number;
  y: number;
  z: number;
  /** Extra spin around the piece's own axis. */
  spin: number;
  /** Lean along the direction of travel (radians, + = nose forward). */
  lean: number;
  /** Horizontal / vertical scale (squash & stretch). */
  sxz: number;
  sy: number;
}

export interface MoveProfile {
  style: Move3DStyle;
  /** Approach duration (ms): from lift-off to the impact frame. */
  approachMs: number;
  /** Settle after impact (ms). */
  settleMs: number;
  apex: number;
  spins: number;
  squash: number;
  capture: Capture3DStyle;
  shake: number;
  particles: boolean;
  from: { x: number; z: number };
  to: { x: number; z: number };
  dist: number;
}

const STYLE_DEFAULTS: Record<Move3DStyle, { apex: (d: number) => number; ms: (d: number) => number; settle: number; spins: number; squash: number; capture: Capture3DStyle; shake: number }> = {
  glide: { apex: () => 0.16, ms: (d) => Math.min(940, 500 + 60 * d), settle: 180, spins: 0, squash: 0.025, capture: 'topple', shake: 0 },
  lift: { apex: (d) => Math.min(1.25, 0.3 + 0.11 * d), ms: (d) => Math.min(1600, 900 + 80 * d), settle: 340, spins: 0, squash: 0.07, capture: 'topple', shake: 0 },
  slam: { apex: () => 2.1, ms: () => 1560, settle: 460, spins: 0, squash: 0.16, capture: 'blast', shake: 0.075 },
  meteor: { apex: (d) => Math.min(3.4, 2.4 + 0.18 * d), ms: () => 2360, settle: 560, spins: 2, squash: 0.19, capture: 'blast', shake: 0.11 },
};

export function resolveMoveProfile(
  from: { x: number; z: number },
  to: { x: number; z: number },
  options: Move3DOptions = {},
  reduced = false,
): MoveProfile {
  const style: Move3DStyle = reduced ? 'glide' : options.style ?? 'lift';
  const d = STYLE_DEFAULTS[style];
  const dist = Math.hypot(to.x - from.x, to.z - from.z);
  const shake = options.shake === undefined || options.shake === true ? d.shake
    : options.shake === false ? 0 : Math.max(0, options.shake);
  const total = options.durationMs ?? d.ms(dist);
  const settleMs = Math.min(d.settle, total * 0.4);
  return {
    style,
    approachMs: Math.max(60, total - settleMs),
    settleMs,
    apex: options.arcHeight ?? d.apex(dist),
    // Whole turns only, so the piece (the knight above all) lands facing the right way.
    spins: Math.round(options.spins ?? d.spins),
    squash: reduced ? 0 : d.squash,
    capture: options.capture ?? (reduced ? 'fade' : d.capture),
    shake: reduced ? 0 : shake,
    particles: !reduced && options.particles !== false,
    from,
    to,
    dist,
  };
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const span = (a: number, b: number, v: number) => clamp01((v - a) / (b - a));

/** Pose during the approach; `u` runs 0 → 1 and u = 1 is the impact frame. */
export function approachPose(p: MoveProfile, u: number): Pose3D {
  const { from, to } = p;
  const lerpXZ = (k: number) => ({ x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k });
  const pose: Pose3D = { x: from.x, y: 0, z: from.z, spin: 0, lean: 0, sxz: 1, sy: 1 };
  switch (p.style) {
    case 'glide': {
      const k = easeInOutCubic(u);
      Object.assign(pose, lerpXZ(k));
      pose.y = p.apex * Math.sin(Math.PI * k);
      pose.lean = 0.08 * Math.sin(Math.PI * k) * Math.min(1, p.dist / 2);
      break;
    }
    case 'lift': {
      // Lift off with intent, carry in an arc, then fall the last stretch
      // (accelerating) so the landing has weight.
      const k = easeInOutCubic(span(0.1, 0.9, u));
      Object.assign(pose, lerpXZ(k));
      const hold = 0.42;
      const up = easeOutCubic(span(0, 0.16, u));
      const down = span(0.82, 1, u) ** 2;
      pose.y = hold * up * (1 - down) + p.apex * Math.sin(Math.PI * k) * (1 - down * 0.4) * (1 - down);
      // Lean into the travel, easing out before touchdown.
      pose.lean = 0.14 * Math.sin(Math.PI * k) * Math.min(1, p.dist / 2.5);
      const stretch = smooth(0.84, 1, u) * (1 - smooth(0.985, 1, u));
      pose.sy = 1 + 0.05 * stretch;
      pose.sxz = 1 - 0.025 * stretch;
      if (p.spins) pose.spin = p.spins * 2 * Math.PI * easeInOutCubic(span(0.12, 0.9, u));
      break;
    }
    case 'slam': {
      // Anticipation crouch → rise straight up → carry → hang → gravity drop.
      const crouch = Math.sin(Math.PI * span(0, 0.08, u));
      const rise = easeOutCubic(span(0.05, 0.27, u));
      const carry = easeInOutCubic(span(0.25, 0.6, u));
      const hang = span(0.6, 0.78, u);
      const drop = span(0.78, 1, u);
      Object.assign(pose, lerpXZ(carry));
      const top = p.apex + 0.12 * Math.sin(Math.PI * 0.5 * hang);
      pose.y = drop > 0 ? top * (1 - drop * drop) : p.apex * rise + 0.12 * Math.sin(Math.PI * 0.5 * hang);
      pose.sy = 1 - 0.08 * crouch + 0.1 * drop * drop;
      pose.sxz = 1 + 0.05 * crouch - 0.04 * drop * drop;
      // Leans into the carry, rocks back while hanging (wind-up), square on the drop.
      pose.lean = 0.2 * Math.sin(Math.PI * carry) * Math.min(1, p.dist / 2) - 0.1 * Math.sin(Math.PI * hang) * (1 - drop);
      break;
    }
    case 'meteor': {
      const crouch = Math.sin(Math.PI * span(0, 0.1, u));
      const s = span(0.08, 1, u);
      const q = s ** 1.3;
      Object.assign(pose, lerpXZ(q));
      const peak = 0.42;
      pose.y = s < peak
        ? p.apex * (1 - ((peak - s) / peak) ** 2)
        : p.apex * (1 - ((s - peak) / (1 - peak)) ** 2);
      pose.spin = p.spins * 2 * Math.PI * easeOutCubic(span(0.1, 0.9, u));
      // Nose down into the plunge, stretched along the fall.
      const plunge = smooth(0.55, 1, s);
      pose.lean = 0.45 * plunge - 0.12 * Math.sin(Math.PI * span(0.08, 0.4, u));
      pose.sy = 1 - 0.1 * crouch + 0.16 * plunge;
      pose.sxz = 1 + 0.06 * crouch - 0.06 * plunge;
      break;
    }
  }
  return pose;
}

/** Pose after impact; `u` runs 0 → 1 over `settleMs`. Compress fast, recover slowly. */
export function settlePose(p: MoveProfile, u: number): Pose3D {
  const sq = p.squash;
  const compress = Math.sin(Math.PI * Math.min(1, u / 0.36)) * (u < 0.36 ? 1 : 0);
  const rebound = u >= 0.36 ? Math.sin(Math.PI * span(0.36, 1, u)) * Math.exp(-2.2 * span(0.36, 1, u)) : 0;
  return {
    x: p.to.x,
    y: 0,
    z: p.to.z,
    spin: p.spins * 2 * Math.PI,
    lean: 0,
    sxz: 1 + sq * compress - sq * 0.3 * rebound,
    sy: 1 - sq * compress + sq * 0.28 * rebound,
  };
}

// ── camera ─────────────────────────────────────────────────────────────

export interface CameraPose {
  pitch: number; // degrees
  yaw: number; // degrees
  zoom: number;
  fov: number; // degrees
  tx: number;
  ty: number;
  tz: number;
}

/** The top-down pose that reproduces the flat 2D board (near-orthographic). */
export const TOP_DOWN_FOV = 1;

/** Camera distance that frames `frame` squares at `zoom` with `fov`. */
export function cameraDistance(frame: number, zoom: number, fovDeg: number): number {
  return frame / Math.max(0.05, zoom) / (2 * Math.tan((fovDeg * Math.PI) / 360));
}

/**
 * Interpolate two camera poses. Field of view opens/closes on a log scale (a
 * dolly-zoom: the board keeps its size while perspective grows) and leads the
 * pitch on the way in, trails it on the way out.
 */
export function lerpCamera(a: CameraPose, b: CameraPose, u: number, fovLead: 'in' | 'out' | 'even' = 'even'): CameraPose {
  const k = easeInOutCubic(clamp01(u));
  const kf = fovLead === 'in' ? easeInOutCubic(clamp01(u / 0.6))
    : fovLead === 'out' ? easeInOutCubic(clamp01((u - 0.4) / 0.6)) : k;
  const la = Math.log(Math.tan((a.fov * Math.PI) / 360));
  const lb = Math.log(Math.tan((b.fov * Math.PI) / 360));
  const fov = (Math.atan(Math.exp(la + (lb - la) * kf)) * 360) / Math.PI;
  return {
    pitch: a.pitch + (b.pitch - a.pitch) * k,
    yaw: a.yaw + (b.yaw - a.yaw) * k,
    zoom: a.zoom * (b.zoom / a.zoom) ** k,
    fov,
    tx: a.tx + (b.tx - a.tx) * k,
    ty: a.ty + (b.ty - a.ty) * k,
    tz: a.tz + (b.tz - a.tz) * k,
  };
}

/** `yaw` moved by whole turns to the equivalent closest to `near`. */
export function nearestYaw(yaw: number, near: number): number {
  return yaw + 360 * Math.round((near - yaw) / 360);
}
