// Physical piece choreography for `cinematicMove`: the path-based styles
// (quiet, sacrifice, charge, rookLift, thunder, ram) and the capture effects
// (shatter, topple, knockback, dissolve), plus the dust, debris and ember
// particles they kick up.
//
// Everything here is pure: it turns a move into sampled poses and keyframes.
// CinematicLayer owns the DOM, timing and cleanup.
//
// Units. Positions are in squares on the screen grid (col, row), so one
// square is 100% of a 12.5% piece box. Height `h` is altitude in squares and
// is drawn as an upward screen offset, the same side-on convention the arc
// styles use. Scale above 1 also reads as height (the piece nears the
// camera), so the contact shadow shrinks and fades with both.

export type PlanStyle = 'quiet' | 'sacrifice' | 'charge' | 'rookLift' | 'thunder' | 'ram';

export const PLAN_STYLES: ReadonlySet<string> = new Set<PlanStyle>([
  'quiet', 'sacrifice', 'charge', 'rookLift', 'thunder', 'ram',
]);

/** One sampled moment of the approach. */
export interface Pose {
  /** Ground position (col, row) in squares. */
  x: number;
  y: number;
  /** Altitude in squares, drawn as an upward offset. */
  h: number;
  sx: number;
  sy: number;
  /** Lean in degrees (rotateZ). */
  z: number;
  /** Piece opacity. */
  o: number;
  /** Glow, 0..1 of the style's glowMaxPx. */
  glow: number;
  /** Contact shadow presence, 0..1. */
  sh: number;
  /** Defocus blur in px (a piece far up toward the lens). */
  b: number;
}

export interface PlanInput {
  style: PlanStyle;
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
  /** Touchdown square between the two hops of 'charge' (null = chord midpoint). */
  corner: [number, number] | null;
  /** Nominal height in squares (arcHeight). */
  height: number;
  /** Peak scale (liftScale). */
  peakScale: number;
}

interface Segment {
  end: number;
  f: (u: number) => Pose;
}

// ── Easing ────────────────────────────────────────────────────────────

/** A CSS cubic-bezier as a function, solved with Newton steps on x. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (u: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (u: number) => {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    let t = u;
    for (let i = 0; i < 8; i++) {
      const err = sx(t) - u;
      const d = dx(t);
      if (Math.abs(err) < 1e-5 || Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    t = Math.min(1, Math.max(0, t));
    return ((ay * t + by) * t + cy) * t;
  };
}

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const outCubic = (u: number) => 1 - (1 - u) ** 3;
const inOutSine = (u: number) => -(Math.cos(Math.PI * u) - 1) / 2;
const clamp01 = (u: number) => Math.min(1, Math.max(0, u));
/** Brisk start, a long unhurried deceleration: a weighted piece slid on felt. */
const VELVET = cubicBezier(0.3, 0, 0.12, 1);
/** Rising out of a crouch: quick off the board, then floating. */
const RISE = cubicBezier(0.2, 0.7, 0.3, 1);
/** A solemn descent that still meets the board with some speed. */
const OFFER = cubicBezier(0.45, 0, 0.75, 0.55);
const GLIDE = cubicBezier(0.45, 0, 0.55, 1);

function pose(x: number, y: number, p: Partial<Pose> = {}): Pose {
  return { x, y, h: 0, sx: 1, sy: 1, z: 0, o: 1, glow: 0, sh: 1, b: 0, ...p };
}

/** Crouch held at the end of an anticipation segment, released over `k`. */
function crouch(e: number, wide: number, low: number): { sx: number; sy: number } {
  return { sx: 1 + wide * e, sy: 1 - low * e };
}

// ── Plans ─────────────────────────────────────────────────────────────

function planSegments(p: PlanInput): Segment[] {
  const { fromCol: fx, fromRow: fy, toCol: tx, toRow: ty } = p;
  const dx = tx - fx;
  const dy = ty - fy;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  // Lean is a rotateZ, so only the horizontal part of the travel shows it.
  const lz = Math.abs(dx) < 0.01 ? 0 : Math.sign(dx);
  const H = p.height;
  const S = p.peakScale;

  switch (p.style) {
    case 'quiet': {
      return [
        {
          end: 0.16,
          f: (u) => {
            const e = outCubic(u);
            return pose(fx, fy, { ...crouch(e, 0.025, 0.035), sh: e });
          },
        },
        {
          end: 1,
          f: (u) => {
            const m = VELVET(u);
            const s = 1 + (S - 1) * Math.sin(Math.PI * u);
            const k = outCubic(clamp01(u / 0.25));
            return pose(lerp(fx, tx, m), lerp(fy, ty, m), {
              h: H * Math.sin(Math.PI * u),
              sx: lerp(1.025, s, k),
              sy: lerp(0.965, s, k),
              // Leans into the push, counter-tilts as it decelerates.
              z: lz * 2.4 * Math.sin(2 * Math.PI * u) * (1 - 0.3 * u),
            });
          },
        },
      ];
    }
    case 'sacrifice': {
      const top = H * 0.85;
      return [
        { end: 0.08, f: (u) => pose(fx, fy, { ...crouch(outCubic(u), 0.03, 0.045), sh: outCubic(u) * 0.7 }) },
        {
          end: 0.34,
          f: (u) => {
            const e = RISE(u);
            const s = lerp(1, S, e);
            const rel = Math.max(0, 1 - u * 3);
            return pose(fx, fy, {
              h: top * e,
              sx: s * (1 + 0.03 * rel),
              sy: s * (1 - 0.045 * rel),
              glow: 0.5 * e,
              sh: 0.7 + 0.3 * e,
            });
          },
        },
        {
          end: 0.64,
          f: (u) => {
            const m = inOutSine(u);
            return pose(lerp(fx, tx, m), lerp(fy, ty, m), {
              h: top + H * 0.22 * Math.sin(Math.PI * u),
              sx: S,
              sy: S,
              z: lz * 4 * Math.sin(2 * Math.PI * u),
              glow: 0.5 + 0.3 * u,
            });
          },
        },
        {
          // The hang: a held breath above the square.
          end: 0.8,
          f: (u) => {
            const s = S + 0.02 * Math.sin(Math.PI * u);
            return pose(tx, ty, { h: top + H * 0.04 * Math.sin(2 * Math.PI * u), sx: s, sy: s, glow: 0.8 + 0.2 * u });
          },
        },
        {
          end: 1,
          f: (u) => {
            const e = OFFER(u);
            const s = lerp(S, 1, e);
            return pose(tx, ty, { h: top * (1 - e), sx: s * (1 - 0.02 * e), sy: s * (1 + 0.04 * e), glow: 1 - 0.3 * e });
          },
        },
      ];
    }
    case 'charge': {
      const [cx, cy] = p.corner ?? [(fx + tx) / 2, (fy + ty) / 2];
      const rear = -(lz || 1) * 11;
      const h1 = H * 0.7;
      return [
        {
          // Rearing: the knight coils back on its haunches.
          end: 0.15,
          f: (u) => {
            const e = outCubic(u);
            return pose(fx, fy, { ...crouch(e, 0.05, 0.08), z: rear * e, sh: e });
          },
        },
        {
          // First hop: constant ground speed, parabolic height — a projectile.
          end: 0.5,
          f: (u) => {
            const s = 1 + (S - 1) * 0.7 * Math.sin(Math.PI * u);
            const rel = Math.max(0, 1 - u * 4);
            return pose(lerp(fx, cx, u), lerp(fy, cy, u), {
              h: 4 * h1 * u * (1 - u),
              sx: s * (1 + 0.05 * rel),
              sy: s * (1 - 0.08 * rel),
              z: lerp(rear, 6 * lz, u),
            });
          },
        },
        {
          // Hoof strike: a quick squash on the corner square, then re-coil.
          end: 0.58,
          f: (u) => {
            const k = Math.sin(Math.PI * u);
            return pose(cx, cy, { sx: 1 + 0.07 * k, sy: 1 - 0.1 * k, z: lerp(6 * lz, -5 * lz, u) });
          },
        },
        {
          end: 1,
          f: (u) => {
            const s = 1 + (S - 1) * Math.sin(Math.PI * u);
            const rel = Math.max(0, 1 - u * 4);
            return pose(lerp(cx, tx, u), lerp(cy, ty, u), {
              h: 4 * H * u * (1 - u),
              sx: s * (1 + 0.04 * rel),
              sy: s * (1 - 0.06 * rel),
              z: lerp(-5 * lz, 7 * lz, u),
            });
          },
        },
      ];
    }
    case 'rookLift': {
      return [
        { end: 0.1, f: (u) => pose(fx, fy, { ...crouch(outCubic(u), 0.03, 0.05), sh: outCubic(u) }) },
        {
          end: 0.32,
          f: (u) => {
            const e = outCubic(u);
            const s = lerp(1, S, e);
            const rel = Math.max(0, 1 - u * 3);
            return pose(fx, fy, { h: H * e, sx: s * (1 + 0.03 * rel), sy: s * (1 - 0.05 * rel) });
          },
        },
        {
          end: 0.8,
          f: (u) => {
            const m = GLIDE(u);
            return pose(lerp(fx, tx, m), lerp(fy, ty, m), {
              h: H + 0.04 * Math.sin(Math.PI * u),
              sx: S,
              sy: S,
              z: lz * 5 * Math.sin(2 * Math.PI * u),
            });
          },
        },
        {
          // Gravity: released from rest, it accelerates into the board and
          // stretches along the fall.
          end: 1,
          f: (u) => {
            const e = u * u;
            const s = lerp(S, 1, e);
            return pose(tx, ty, { h: H * (1 - e), sx: s * (1 - 0.04 * e), sy: s * (1 + 0.07 * e) });
          },
        },
      ];
    }
    case 'thunder': {
      // Keep the falling piece inside the clipped layer on the top rank.
      const drop = Math.min(H, ty + 0.35);
      return [
        { end: 0.1, f: (u) => pose(fx, fy, { ...crouch(outCubic(u), 0.04, 0.07), sh: outCubic(u) }) },
        {
          // Departure: it leaves straight up toward the camera and vanishes.
          end: 0.34,
          f: (u) => {
            const e = u ** 1.6;
            const s = lerp(1, 1.9, e);
            const rel = Math.max(0, 1 - u * 4);
            return pose(fx, fy, {
              h: 0.9 * e,
              sx: s * (1 + 0.04 * rel),
              sy: s * (1 - 0.07 * rel) * (1 + 0.06 * e),
              o: 1 - clamp01((u - 0.3) / 0.7),
              sh: 1 - u,
              b: 4 * e,
            });
          },
        },
        { end: 0.5, f: () => pose(fx, fy, { h: 0.9, sx: 1.9, sy: 1.9, o: 0, sh: 0, b: 4 }) },
        {
          // The strike: its shadow lands first and grows; the piece falls
          // from rest under gravity, stretched along the fall.
          end: 1,
          f: (u) => {
            const e = u * u;
            const s = lerp(S, 1, e);
            return pose(tx, ty, {
              h: drop * (1 - e),
              sx: s * (1 - 0.05 * e),
              sy: s * (1 + 0.1 * e),
              o: clamp01(u / 0.2),
              sh: clamp01(u / 0.15),
              b: 5 * (1 - u) ** 1.5,
            });
          },
        },
      ];
    }
    case 'ram': {
      const bx = fx - ux * 0.1;
      const by = fy - uy * 0.1;
      const ax = Math.abs(ux);
      const ay = Math.abs(uy);
      return [
        {
          // Pull-back: the engine winds up, weight shifted back.
          end: 0.22,
          f: (u) => {
            const e = outCubic(u);
            return pose(lerp(fx, bx, e), lerp(fy, by, e), { z: -lz * 7 * e, sx: 1 + 0.02 * e, sy: 1 - 0.03 * e, sh: e });
          },
        },
        {
          // Grounded charge, accelerating all the way into the hit.
          end: 1,
          f: (u) => {
            const m = u ** 2.3;
            const v = u ** 1.3;
            return pose(lerp(bx, tx, m), lerp(by, ty, m), {
              h: 0.015 * Math.sin(Math.PI * u),
              sx: (1 + 0.02 * (1 - u)) * (1 + 0.1 * v * ax - 0.04 * v * ay),
              sy: (1 - 0.03 * (1 - u)) * (1 + 0.1 * v * ay - 0.04 * v * ax),
              z: lerp(-lz * 7, lz * 4, clamp01(u * 1.6)),
            });
          },
        },
      ];
    }
  }
}

/**
 * Sample a plan over the approach (t in [0, 1]; t = 1 is the impact). Uniform
 * samples plus every segment boundary, so touchdowns land on exact frames.
 */
export function samplePlan(p: PlanInput, count = 56): Array<Pose & { t: number }> {
  const segs = planSegments(p);
  const ts = new Set<number>();
  for (let i = 0; i <= count; i++) ts.add(Math.round((i / count) * 1e5) / 1e5);
  for (const s of segs) ts.add(Math.round(s.end * 1e5) / 1e5);
  const sorted = [...ts].sort((a, b) => a - b);
  const out: Array<Pose & { t: number }> = [];
  for (const t of sorted) {
    let start = 0;
    let seg = segs[segs.length - 1];
    for (const s of segs) {
      if (t <= s.end) { seg = s; break; }
      start = s.end;
    }
    const u = seg.end > start ? clamp01((t - start) / (seg.end - start)) : 1;
    out.push({ t, ...seg.f(u) });
  }
  return out;
}

/** Fraction of the approach at which 'charge' strikes the corner square. */
export const CHARGE_CORNER_AT = 0.5;

/**
 * Approach-fraction times at which a 'ram' crosses each intermediate square
 * centre (for its dust wake), with the square's position.
 */
export function ramWake(p: PlanInput): Array<{ t: number; x: number; y: number }> {
  const dx = p.toCol - p.fromCol;
  const dy = p.toRow - p.fromRow;
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  const out: Array<{ t: number; x: number; y: number }> = [];
  for (let k = 1; k < n; k++) {
    const u = (k / n) ** (1 / 2.3);
    out.push({ t: 0.22 + 0.78 * u, x: p.fromCol + (dx * k) / n, y: p.fromRow + (dy * k) / n });
  }
  return out;
}

// ── Ballistics ────────────────────────────────────────────────────────

export interface BallisticSample {
  t: number;
  x: number;
  y: number;
  rot: number;
}

/**
 * Integrate a body under gravity that bounces on a floor `floor` squares below
 * its start (screen-down), losing energy each bounce and sliding with
 * friction afterwards. Velocities are squares/second.
 */
export function ballistic(
  vx: number, vy: number, spin: number, floor: number, seconds: number, steps = 22,
  restitution = 0.32,
): BallisticSample[] {
  const g = 7;
  const dt = seconds / (steps * 6);
  let x = 0;
  let y = 0;
  let rot = 0;
  let bounces = 0;
  const out: BallisticSample[] = [{ t: 0, x: 0, y: 0, rot: 0 }];
  for (let i = 1; i <= steps * 6; i++) {
    if (bounces < 3) {
      vy += g * dt;
      y += vy * dt;
      if (y >= floor && vy > 0) {
        y = floor;
        vy = -vy * restitution;
        vx *= 0.55;
        spin *= 0.45;
        bounces += 1;
        if (Math.abs(vy) < 0.25) bounces = 3;
      }
    } else {
      // Resting on the board: sliding friction.
      vx *= 0.9;
      spin *= 0.85;
      y = floor;
    }
    x += vx * dt;
    rot += spin * dt;
    if (i % 6 === 0) out.push({ t: i / (steps * 6), x, y, rot });
  }
  return out;
}

// ── Shatter ───────────────────────────────────────────────────────────

export interface Shard {
  /** clip-path polygon in percent of the square. */
  clip: string;
  /** Centroid in percent (the shard's rotation origin). */
  cx: number;
  cy: number;
  path: BallisticSample[];
  /** Outward unit direction (for the crack gap). */
  dx: number;
  dy: number;
}

export interface ShatterPlan {
  shards: Shard[];
  /** Crack lines in percent coordinates, drawn over the intact piece. */
  cracks: Array<Array<[number, number]>>;
}

function rayToBox(cx: number, cy: number, a: number): [number, number] {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  let t = Infinity;
  if (dx > 1e-6) t = Math.min(t, (100 - cx) / dx);
  if (dx < -1e-6) t = Math.min(t, -cx / dx);
  if (dy > 1e-6) t = Math.min(t, (100 - cy) / dy);
  if (dy < -1e-6) t = Math.min(t, -cy / dy);
  return [cx + dx * t, cy + dy * t];
}

/**
 * Break the piece box into `n` wedge shards radiating from an impact point,
 * with jagged cut lines shared by neighbours so the pieces fit together.
 * `bias` (unit vector) pushes the shards along the attacker's momentum.
 */
export function makeShatter(n: number, bias: [number, number], seconds: number, rand = Math.random): ShatterPlan {
  const cx = 50 + (rand() - 0.5) * 10;
  const cy = 46 + (rand() - 0.5) * 10;
  const base = rand() * Math.PI * 2;
  const angles: number[] = [];
  for (let i = 0; i < n; i++) angles.push(base + ((i + (rand() - 0.5) * 0.5) / n) * Math.PI * 2);
  // Each cut: centre -> jag -> box edge.
  const cuts = angles.map((a) => {
    const r = 18 + rand() * 14;
    const perp = (rand() - 0.5) * 10;
    const jx = cx + Math.cos(a) * r - Math.sin(a) * perp;
    const jy = cy + Math.sin(a) * r + Math.cos(a) * perp;
    return { a, jag: [jx, jy] as [number, number], edge: rayToBox(cx, cy, a) };
  });
  const corners: Array<[number, number]> = [[0, 0], [100, 0], [100, 100], [0, 100]];
  const norm = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const shards: Shard[] = [];
  for (let i = 0; i < n; i++) {
    const c0 = cuts[i];
    const c1 = cuts[(i + 1) % n];
    const a0 = norm(c0.a);
    let span = norm(c1.a) - a0;
    if (span <= 0) span += Math.PI * 2;
    const inner = corners
      .map((p) => ({ p, d: norm(Math.atan2(p[1] - cy, p[0] - cx)) - a0 }))
      .map((c) => ({ ...c, d: c.d < 0 ? c.d + Math.PI * 2 : c.d }))
      .filter((c) => c.d > 0 && c.d < span)
      .sort((a, b) => a.d - b.d)
      .map((c) => c.p);
    const poly: Array<[number, number]> = [[cx, cy], c0.jag, c0.edge, ...inner, c1.edge, c1.jag];
    const gx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    const gy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    const ox = gx - cx;
    const oy = gy - cy;
    const ol = Math.hypot(ox, oy) || 1;
    const dx = ox / ol;
    const dy = oy / ol;
    const speed = 0.7 + rand() * 0.7;
    const vx = dx * speed + bias[0] * 0.7 + (rand() - 0.5) * 0.3;
    // Upward kick (screen-up is negative), stronger for the upper shards.
    const vy = -(0.9 + rand() * 0.9) + dy * 0.5 + bias[1] * 0.4;
    // Floor: the piece's base line, give or take, so shards come to rest on
    // the board around where the piece stood.
    const floor = (88 - gy) / 100 + (rand() - 0.3) * 0.18;
    const spin = (rand() < 0.5 ? -1 : 1) * (240 + rand() * 420);
    shards.push({
      clip: `polygon(${poly.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(', ')})`,
      cx: gx,
      cy: gy,
      path: ballistic(vx, vy, spin, Math.max(0.05, floor), seconds),
      dx,
      dy,
    });
  }
  const cracks = cuts.map((c) => [[cx, cy], c.jag, [
    c.jag[0] + (c.edge[0] - c.jag[0]) * 0.45,
    c.jag[1] + (c.edge[1] - c.jag[1]) * 0.45,
  ]] as Array<[number, number]>);
  return { shards, cracks };
}

// ── Particles ─────────────────────────────────────────────────────────

export type DustKind = 'ring' | 'wake' | 'ash' | 'gather' | 'debris';

export interface DustParticle {
  /** Keyframes in percent of the particle's own box. */
  frames: Keyframe[];
  /** Diameter (or chip size) in percent of the square. */
  size: number;
  delayMs: number;
  durationMs: number;
  /** Visual variant index (colour / shape). */
  variant: number;
}

const tr = (x: number, y: number) => `translate(${x.toFixed(2)}%, ${y.toFixed(2)}%)`;

/**
 * Particles for a dust/ember/debris effect centred on a square. Offsets are
 * in percent of the particle's own box (size% of the square), so they are
 * converted from square units here.
 */
export function makeParticles(kind: DustKind, dir: [number, number], intensity = 1, rand = Math.random): DustParticle[] {
  const out: DustParticle[] = [];
  if (kind === 'ring') {
    // A low puff spreading out from under the base: flattened for
    // perspective, slowed by air drag, rising a little as it thins.
    const count = Math.round(12 * intensity);
    const spin = rand() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const a = spin + ((i + rand() * 0.6) / count) * Math.PI * 2;
      const size = (30 + rand() * 18) * Math.sqrt(intensity);
      const reach = (0.4 + rand() * 0.3) * (0.8 + 0.2 * intensity);
      const ex = (Math.cos(a) * reach * 100) / (size / 100);
      const ey = (Math.sin(a) * reach * 0.42 * 100) / (size / 100);
      const rise = (-0.12 - rand() * 0.1) * 100 / (size / 100);
      out.push({
        size,
        delayMs: rand() * 40,
        durationMs: 700 + rand() * 300,
        variant: i % 3,
        frames: [
          { offset: 0, transform: `${tr(0, 0)} scale(0.35)`, opacity: 0, easing: 'cubic-bezier(0.1, 0.8, 0.2, 1)' },
          { offset: 0.12, transform: `${tr(ex * 0.35, ey * 0.35)} scale(0.75)`, opacity: 0.8, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' },
          { offset: 1, transform: `${tr(ex, ey + rise)} scale(1.6)`, opacity: 0 },
        ],
      });
    }
  } else if (kind === 'wake') {
    // Kicked up behind a grounded charge, thrown back against the travel.
    const count = Math.round(6 * intensity);
    for (let i = 0; i < count; i++) {
      const size = 34 + rand() * 16;
      // Thrown out to both sides of the track and back against the travel.
      const side = (i % 2 ? 1 : -1) * (0.12 + rand() * 0.3);
      const bx = (-dir[0] * (0.2 + rand() * 0.3) - dir[1] * side) * 100 / (size / 100);
      const by = (-dir[1] * (0.2 + rand() * 0.3) + dir[0] * side) * 0.6 * 100 / (size / 100);
      const rise = (-0.12 - rand() * 0.1) * 100 / (size / 100);
      out.push({
        size,
        delayMs: rand() * 50,
        durationMs: 800 + rand() * 350,
        variant: i % 3,
        frames: [
          { offset: 0, transform: `${tr(0, 0)} scale(0.45)`, opacity: 0, easing: 'cubic-bezier(0.1, 0.8, 0.2, 1)' },
          { offset: 0.12, transform: `${tr(bx * 0.4, by * 0.4)} scale(0.9)`, opacity: 0.85, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' },
          { offset: 1, transform: `${tr(bx, by + rise)} scale(1.8)`, opacity: 0 },
        ],
      });
    }
  } else if (kind === 'ash') {
    // Warm gold specks rising off a dissolving piece, swaying as they cool.
    const count = Math.round(16 * intensity);
    for (let i = 0; i < count; i++) {
      const size = 3.5 + rand() * 4;
      const sx = (rand() - 0.5) * 0.7;
      const k = 100 / (size / 100);
      const x0 = sx * k;
      const y0 = (0.1 + rand() * 0.25) * k;
      const sway = (rand() - 0.5) * 0.35 * k;
      const rise = -(0.7 + rand() * 0.6) * k;
      out.push({
        size,
        delayMs: rand() * 380,
        durationMs: 1000 + rand() * 500,
        variant: i % 3,
        frames: [
          { offset: 0, transform: `${tr(x0, y0)} scale(0.4)`, opacity: 0 },
          { offset: 0.15, transform: `${tr(x0 + sway * 0.2, y0 + rise * 0.12)} scale(1)`, opacity: 1 },
          { offset: 0.55, transform: `${tr(x0 - sway * 0.6, y0 + rise * 0.55)} scale(0.85)`, opacity: 0.8 },
          { offset: 1, transform: `${tr(x0 + sway, y0 + rise)} scale(0.3)`, opacity: 0 },
        ],
      });
    }
  } else if (kind === 'gather') {
    // Embers drawn in toward the square from all around, arriving together.
    const count = Math.round(12 * intensity);
    const spin = rand() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const a = spin + (i / count) * Math.PI * 2;
      const size = 4 + rand() * 3.5;
      const k = 100 / (size / 100);
      const r = (0.95 + rand() * 0.6) * k;
      // A slight swirl: the embers come in on a curve, not a straight line.
      const a2 = a + 0.9;
      out.push({
        size,
        delayMs: rand() * 160,
        durationMs: 1,
        variant: i % 3,
        frames: [
          { offset: 0, transform: `${tr(Math.cos(a) * r, Math.sin(a) * r * 0.7)} scale(0.5)`, opacity: 0, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
          { offset: 0.3, transform: `${tr(Math.cos(a2) * r * 0.6, Math.sin(a2) * r * 0.42)} scale(1)`, opacity: 1, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
          { offset: 1, transform: `${tr(0, 6 * k / 100)} scale(0.3)`, opacity: 0.3 },
        ],
      });
    }
  } else {
    // Debris: wood chips and splinters thrown up ballistically, bouncing.
    const count = Math.round(12 * intensity);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand() * 0.5;
      const size = 6.5 + rand() * 6.5;
      const k = 100 / (size / 100);
      const vx = Math.cos(a) * (0.9 + rand() * 1.3);
      const vy = -(1.6 + rand() * 1.4);
      // Chips thrown toward the back of the board land higher on screen.
      const peak = (vy * vy) / 14;
      const floor = Math.min(0.5, Math.max(-peak * 0.5, 0.1 + Math.sin(a) * 0.28 + rand() * 0.08));
      const spin = (rand() < 0.5 ? -1 : 1) * (360 + rand() * 720);
      const secs = 0.9 + rand() * 0.3;
      const path = ballistic(vx, vy, spin, floor, secs, 16, 0.38);
      out.push({
        size,
        delayMs: rand() * 30,
        durationMs: secs * 1000,
        variant: i % 4,
        frames: path.map((s) => ({
          offset: s.t,
          transform: `${tr(s.x * k, s.y * k)} rotate(${s.rot.toFixed(1)}deg)`,
          opacity: s.t < 0.7 ? 1 : Math.max(0, 1 - (s.t - 0.7) / 0.3),
        })),
      });
    }
  }
  return out;
}

// ── Victim reactions ──────────────────────────────────────────────────

/**
 * Topple: the struck piece pivots about its base edge with gravity, slaps the
 * board, bounces once, then slides away with friction and fades.
 */
export function toppleFrames(side: 1 | -1, dir: [number, number]): Keyframe[] {
  const fall = 'cubic-bezier(0.5, 0, 0.9, 0.5)';
  const bounce = 'cubic-bezier(0.2, 0.7, 0.4, 1)';
  const sx = (k: number) => (dir[0] * k).toFixed(2);
  const sy = (k: number) => (dir[1] * k).toFixed(2);
  return [
    { offset: 0, transform: `translate(0%, 0%) rotate(0deg)`, opacity: 1, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
    { offset: 0.07, transform: `translate(${sx(5)}%, ${sy(5)}%) rotate(${side * 7}deg)`, opacity: 1, easing: fall },
    { offset: 0.38, transform: `translate(${sx(16)}%, ${sy(16)}%) rotate(${side * 90}deg)`, opacity: 1, easing: bounce },
    { offset: 0.46, transform: `translate(${sx(19)}%, ${sy(19)}%) rotate(${side * 79}deg)`, opacity: 1, easing: fall },
    { offset: 0.54, transform: `translate(${sx(22)}%, ${sy(22)}%) rotate(${side * 90}deg)`, opacity: 1, easing: 'cubic-bezier(0.15, 0.7, 0.3, 1)' },
    { offset: 0.72, transform: `translate(${sx(46)}%, ${sy(46)}%) rotate(${side * 94}deg)`, opacity: 0.9, easing: 'cubic-bezier(0.3, 0.5, 0.5, 1)' },
    { offset: 1, transform: `translate(${sx(58)}%, ${sy(58)}%) rotate(${side * 96}deg)`, opacity: 0 },
  ];
}

/** Knockback: shoved along the line of travel, tipping as friction bites. */
export function knockbackFrames(side: 1 | -1, dir: [number, number]): Keyframe[] {
  const at = (k: number) => `translate(${(dir[0] * k).toFixed(2)}%, ${(dir[1] * k).toFixed(2)}%)`;
  return [
    { offset: 0, transform: `${at(0)} rotate(0deg)`, opacity: 1, easing: 'cubic-bezier(0.12, 0.75, 0.3, 1)' },
    { offset: 0.42, transform: `${at(92)} rotate(${side * 18}deg)`, opacity: 1, easing: 'cubic-bezier(0.4, 0, 0.8, 0.6)' },
    { offset: 0.62, transform: `${at(112)} rotate(${side * 84}deg)`, opacity: 0.95, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
    { offset: 0.7, transform: `${at(116)} rotate(${side * 76}deg)`, opacity: 0.85, easing: 'cubic-bezier(0.3, 0, 0.7, 1)' },
    { offset: 1, transform: `${at(126)} rotate(${side * 88}deg)`, opacity: 0 },
  ];
}

/** Dissolve: the piece warms to gold, sinks a touch and fades into ash. */
export function dissolveFrames(): Keyframe[] {
  return [
    { offset: 0, transform: 'translateY(0%) scale(1)', opacity: 1, filter: 'sepia(0) saturate(1) brightness(1)' },
    { offset: 0.28, transform: 'translateY(-2%) scale(1.02)', opacity: 1, filter: 'sepia(0.85) saturate(1.6) brightness(1.3)' },
    { offset: 1, transform: 'translateY(-7%) scale(0.92)', opacity: 0, filter: 'sepia(1) saturate(1.8) brightness(1.6)' },
  ];
}

/** Shard keyframes: a crack gap first, then the ballistic path. */
export function shardFrames(s: Shard): Keyframe[] {
  const crackAt = 0.07;
  const frames: Keyframe[] = [
    { offset: 0, transform: 'translate(0%, 0%) rotate(0deg)', opacity: 1 },
    { offset: crackAt, transform: `translate(${(s.dx * 2.2).toFixed(2)}%, ${(s.dy * 2.2).toFixed(2)}%) rotate(0deg)`, opacity: 1 },
  ];
  for (const p of s.path) {
    if (p.t === 0) continue;
    const t = crackAt + (1 - crackAt) * p.t;
    frames.push({
      offset: Math.min(1, t),
      transform: `translate(${(s.dx * 2.2 + p.x * 100).toFixed(2)}%, ${(s.dy * 2.2 + p.y * 100).toFixed(2)}%) rotate(${p.rot.toFixed(1)}deg)`,
      opacity: t < 0.6 ? 1 : Math.max(0, 1 - (t - 0.6) / 0.4),
    });
  }
  return frames;
}
