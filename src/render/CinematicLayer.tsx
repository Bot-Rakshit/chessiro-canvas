import {
  memo,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { RefObject } from 'react';
import type {
  Pieces, PieceSet, PieceRenderer, Square,
  CinematicMoveOptions, CinematicStyle, CaptureEffect, SquareBurstOptions, PopBadgeOptions,
  CelebrateOptions, PopBannerOptions, PromotionBeamOptions, ImplodeOptions,
  CheckmateOptions, AnnotationOptions, AnnotationHandle, SquareCorner,
  CastleSwapOptions, SpotlightOptions, SpotlightHandle, LaserOptions, DrawArrowOptions,
} from '../types';
import { PieceGlyph } from './PieceGlyph';
import { canAnimate, prefersReducedMotion, waitForAnimation } from '../cinematics/motion';
import {
  samplePlan, ramWake, makeShatter, makeParticles, shardFrames, toppleFrames, knockbackFrames,
  dissolveFrames, CHARGE_CORNER_AT,
} from './choreography';
import type { PlanStyle, Pose, ShatterPlan, DustKind, DustParticle } from './choreography';

export interface CinematicLayerRef {
  cinematicMove: (from: Square, to: Square, options?: CinematicMoveOptions) => Promise<void>;
  squareBurst: (square: Square, options?: SquareBurstOptions) => Promise<void>;
  popBadge: (square: Square, options: PopBadgeOptions) => Promise<void>;
  celebrate: (options?: CelebrateOptions) => Promise<void>;
  popBanner: (options: PopBannerOptions) => Promise<void>;
  promotionBeam: (square: Square, options?: PromotionBeamOptions) => Promise<void>;
  implode: (square: Square, options?: ImplodeOptions) => Promise<void>;
  checkmate: (square: Square, options?: CheckmateOptions) => Promise<void>;
  annotate: (square: Square, text: string, options?: AnnotationOptions) => AnnotationHandle;
  castleSwap: (kingFrom: Square, kingTo: Square, rookFrom: Square, rookTo: Square, options?: CastleSwapOptions) => Promise<void>;
  spotlight: (squares: Square[], options?: SpotlightOptions) => SpotlightHandle;
  drawLaser: (from: Square, to: Square, options?: LaserOptions) => Promise<void>;
  drawArrow: (from: Square, to: Square, options?: DrawArrowOptions) => Promise<void>;
  clearCinematics: () => void;
}

interface CinematicLayerProps {
  /** Squares to hold invisible while a clone covers them. See finishMove. */
  suppressedSquaresRef?: React.RefObject<Set<string>>;
  boardStateRef: RefObject<{ pieces: Pieces; asWhite: boolean }>;
  pieceSet?: PieceSet;
  customPieces?: PieceRenderer;
  flipPieces?: boolean;
  getPieceElement: (square: string) => HTMLDivElement | null;
  /** Fired at the exact impact moment when a move requests a camera shake. */
  onImpactShake?: (options: { intensity?: number; durationMs?: number }) => void;
}

interface ShakeSpec {
  intensity: number;
  durationMs: number;
}

interface ResolvedMoveOpts {
  durationMs: number;
  spins: number;
  arcHeight: number;
  liftScale: number;
  glowColor: string;
  glowMaxPx: number;
  sparkles: boolean;
  shockwave: boolean;
  badge?: string;
  badgeColor?: string;
  slowMoLanding: boolean;
  plunge: boolean;
  squash: number;
  liftEnd: number;
  landStart: number;
  slam: boolean;
  trailCount: number;
  flash: boolean;
  victimBlast: boolean;
  impactShake: ShakeSpec | null;
  onImpact?: () => void;
  reduced: boolean;
  /** Path-based choreography (quiet, sacrifice, charge, ...); null = the arc engine. */
  plan: PlanStyle | null;
  captureEffect: CaptureEffect;
  dust: boolean;
  glint: boolean;
  decor: DecorKind | null;
  debris: boolean;
  /** Lean in degrees the piece rocks through as it settles. */
  rock: number;
  /** Squares the piece slides past the square before settling back. */
  overshoot: number;
  /** Shake only when the move actually captures. */
  shakeOnCaptureOnly: boolean;
  flashColor: string;
}

interface MoveEntry {
  id: number;
  pieceKey: string;
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
  toSquare: Square;
  hiddenSquare: string | null;
  opts: ResolvedMoveOpts;
  /** Square of the captured piece (the destination, or captureSquare for en passant). */
  victimSquare: Square;
  /** Unit vector (screen squares) of the momentum the victim receives; [0, 0] for a drop. */
  dir: [number, number];
  /** 'charge' touchdown square between the hops. */
  corner: [number, number] | null;
  /** Sampled plan poses, computed once on first use. */
  samples?: Array<Pose & { t: number }>;
}

type DecorKind = 'whisper' | 'gold' | 'crater';

interface VictimEntry {
  id: number;
  pieceKey: string;
  col: number;
  row: number;
  effect: Exclude<CaptureEffect, 'blast'>;
  /** Which way the piece tips: +1 clockwise (to the right). */
  side: 1 | -1;
  dir: [number, number];
  durationMs: number;
  shatter?: ShatterPlan;
}

interface DustEntry {
  id: number;
  col: number;
  row: number;
  kind: DustKind;
  delayMs: number;
  /** Overrides every particle's own duration (used to time 'gather' to an impact). */
  durationMs?: number;
  particles: DustParticle[];
}

interface DecorEntry {
  id: number;
  col: number;
  row: number;
  kind: DecorKind | 'shaft' | 'veil';
  delayMs: number;
  durationMs: number;
  /** For shaft/veil: ms from the start (after delay) to the impact. */
  impactAtMs: number;
  cracks?: string[];
}

interface Particle {
  /** 'ember': a velocity-aligned streak; 'star': a four-point twinkle. */
  kind: 'ember' | 'star';
  dx: number;
  dy: number;
  /** Ember length / star diameter, in percent of the square. */
  size: number;
  /** Direction of travel in degrees (embers are drawn along it). */
  angleDeg: number;
  delayMs: number;
  rotateDeg: number;
}

interface BurstEntry {
  id: number;
  col: number;
  row: number;
  kind: 'sparkles' | 'shockwave' | 'both';
  color: string;
  durationMs: number;
  particles: Particle[];
}

interface BadgeEntry {
  id: number;
  col: number;
  row: number;
  text: string;
  color: string;
  background: string;
  durationMs: number;
  corner: 'topRight' | 'center';
}

interface BlastEntry {
  id: number;
  pieceKey: string;
  col: number;
  row: number;
  dxPct: number;
  risePct: number;
  rotateDeg: number;
  durationMs: number;
}

interface FlashEntry {
  id: number;
  cxPct: number;
  cyPct: number;
  color: string;
  durationMs: number;
}

interface Flake {
  leftPct: number;
  delayMs: number;
  fallMs: number;
  color: string;
  wPct: number;
  hPct: number;
  swayPct: number;
  rotateDeg: number;
  /** Total end-over-end tumble in degrees (rotateX): the flutter. */
  tumbleDeg: number;
  /** Sway cycles over the fall. */
  swayCycles: number;
  /** Sway phase in radians. */
  phase: number;
  shape: 'rect' | 'round' | 'ribbon';
}

interface ConfettiEntry {
  id: number;
  flakes: Flake[];
}

interface BannerEntry {
  id: number;
  text: string;
  color: string;
  background?: string;
  glowColor: string;
  durationMs: number;
}

interface PromoEntry {
  id: number;
  col: number;
  row: number;
  color: string;
  durationMs: number;
  fromPieceKey?: string;
  toPieceKey?: string;
  /** Light motes drawn into the square before the morph (percent of a square). */
  motes: Array<{ dx: number; dy: number; delayMs: number; size: number }>;
}

interface ImplodeEntry {
  id: number;
  col: number;
  row: number;
  color: string;
  durationMs: number;
  pieceKey?: string;
}

interface CheckmateEntry {
  id: number;
  col: number;
  row: number;
  /** +1 topples to the right, -1 to the left. */
  dir: 1 | -1;
  color: string;
  durationMs: number;
  dim: boolean;
  pieceKey?: string;
}

interface AnnotationEntry {
  id: number;
  col: number;
  row: number;
  text: string;
  color: string;
  background: string;
  corner: SquareCorner;
  fontSize?: string;
  enter: 'pop' | 'fade' | 'rise';
  reduced: boolean;
}

interface SpotHole {
  cx: number;
  cy: number;
  r: number;
}

interface SpotlightEntry {
  id: number;
  holes: SpotHole[];
  color: string;
  durationMs: number;
}

interface LaserEntry {
  id: number;
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  dist: number;
  angle: number;
  color: string;
  glowColor: string;
  widthPx: number;
  durationMs: number;
  persist: boolean;
  holdMs: number;
}

interface DrawnArrowEntry {
  id: number;
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  color: string;
  glowColor: string;
  widthPx: number;
  headLengthPx: number;
  headWidthPx: number;
  durationMs: number;
  persist: boolean;
  holdMs: number;
}

const BRILLIANT_TEAL = '#26c2a3';
const DEFAULT_BURST_COLOR = '#ffd65a';
const DEFAULT_BURST_DURATION_MS = 650;
const SHOCKWAVE_DURATION_MS = 500;
const DEFAULT_BADGE_DURATION_MS = 1600;
const MOVE_BADGE_DURATION_MS = 1400;
const VICTIM_BLAST_DURATION_MS = 700;
const FLASH_DURATION_MS = 420;
const DEFAULT_CELEBRATE_DURATION_MS = 2200;
const DEFAULT_BANNER_DURATION_MS = 1800;
const DEFAULT_PROMOTION_BEAM_DURATION_MS = 1500;
const DEFAULT_PROMOTION_BEAM_COLOR = '#ffe27a';
const ANNOTATION_POSITIONS: Record<SquareCorner, { align: string; justify: string }> = {
  topLeft: { align: 'flex-start', justify: 'flex-start' },
  topRight: { align: 'flex-start', justify: 'flex-end' },
  bottomLeft: { align: 'flex-end', justify: 'flex-start' },
  bottomRight: { align: 'flex-end', justify: 'flex-end' },
  center: { align: 'center', justify: 'center' },
};
const DEFAULT_CHECKMATE_DURATION_MS = 1600;
const DEFAULT_CHECKMATE_COLOR = '#c0392b';
const DEFAULT_ANNOTATION_BG = 'rgba(17, 24, 39, 0.92)';
const ANNOTATION_ENTER_MS = 260;
const ANNOTATION_EXIT_MS = 200;
const DEFAULT_IMPLODE_DURATION_MS = 750;
const DEFAULT_IMPLODE_COLOR = '#b07bff';
const DEFAULT_CASTLE_SWAP_DURATION_MS = 1100;
const DEFAULT_CASTLE_SWAP_GLOW = '#8fd0ff';
const DEFAULT_SPOTLIGHT_DURATION_MS = 420;
const DEFAULT_SPOTLIGHT_COLOR = 'rgba(3, 7, 15, 0.74)';
const DEFAULT_SPOTLIGHT_RADIUS = 0.72;
const DEFAULT_LASER_COLOR = '#ff3b3b';
const DEFAULT_LASER_DURATION_MS = 500;
const DEFAULT_LASER_WIDTH_PX = 4;
const DEFAULT_LASER_HOLD_MS = 400;
const LASER_FADE_MS = 250;
const DEFAULT_DRAW_ARROW_COLOR = '#ff3b3b';
const DEFAULT_DRAW_ARROW_DURATION_MS = 700;
const DEFAULT_DRAW_ARROW_WIDTH_PX = 4;
const DEFAULT_DRAW_ARROW_HEAD_LENGTH_PX = 14;
const DEFAULT_DRAW_ARROW_HEAD_WIDTH_PX = 12;
const DEFAULT_DRAW_ARROW_HOLD_MS = 400;
const DRAW_ARROW_FADE_MS = 250;
const HEX6 = /^#[0-9a-f]{6}$/i;
const HEX3 = /^#[0-9a-f]{3}$/i;
/** Fraction of the checkmate fall at which the king hits the board. */
const CHECKMATE_THUD_AT = 0.7;
const BANNER_GLINT_WINDOW = 0.28;
const TRAIL_GAP_MS = 55;
const FLIGHT_SAMPLES = 32;
const CELEBRATE_COLORS = [BRILLIANT_TEAL, '#ffd65a', '#ff6b6b', '#5ea2d9', '#b78bff', '#7ee081'];
// p(u) = 1 - (1-u)^k with k chosen so the last 20% of the flight distance
// takes the final 40% of the flight time (slow-motion landing).
const SLOWMO_EXPONENT = Math.log(0.2) / Math.log(0.4);

// ── Easing vocabulary ────────────────────────────────────────────────
// The position track is sampled densely (FLIGHT_SAMPLES) with its pacing baked
// into the sample offsets, so it interpolates linearly between samples. The
// attitude and settle tracks have only a handful of keyframes, and linear
// interpolation between them produced a visible velocity break at every
// keyframe — that constant-speed, stop-start quality is what read as robotic.
// These curves give each segment its own acceleration.
/** Lift off the board: quick out of the gate, then float. */
const EASE_LIFT = 'cubic-bezier(0.16, 0.84, 0.34, 1)';
/** Mid-flight attitude: no acceleration break at either end. */
const EASE_FLIGHT = 'cubic-bezier(0.37, 0, 0.63, 1)';
/** Gravity: slow to leave, fast to arrive. */
const EASE_GRAVITY = 'cubic-bezier(0.45, 0, 0.9, 0.55)';
/** Compression on contact — the piece takes the hit fast. */
const EASE_COMPRESS = 'cubic-bezier(0.5, 0, 0.9, 0.5)';
/** Recovery out of the squash — decelerates smoothly, no elastic wobble. */
const EASE_RECOVER = 'cubic-bezier(0.16, 1, 0.3, 1)';

interface StylePreset {
  durationMs: number;
  spins: number;
  arcHeight: number;
  liftScale: number;
  glowColor: string;
  glowMaxPx: number;
  sparkles: boolean;
  shockwave: boolean;
  slowMoLanding: boolean;
  plunge: boolean;
  squash: number;
  liftEnd: number;
  landStart: number;
  slam: boolean;
  trailCount: number;
  flash: boolean;
  victimBlast: boolean;
  impactShake: ShakeSpec | null;
}

interface StyleExtras {
  plan?: PlanStyle;
  captureEffect: CaptureEffect;
  dust: boolean;
  glint: boolean;
  decor: DecorKind | null;
  debris: boolean;
  rock: number;
  overshoot: number;
  shakeOnCaptureOnly: boolean;
  flashColor?: string;
}

const ARC_EXTRAS: StyleExtras = {
  captureEffect: 'blast', dust: false, glint: false, decor: null, debris: false,
  rock: 0, overshoot: 0, shakeOnCaptureOnly: false,
};

// Premium-physical palette for the path styles: warm gold, ivory, umber.
const GOLD = '#c9973f';
const GOLD_HI = '#f3d27a';
const GOLD_SPEC = '#fff3c4';
const NO_GLOW = 'rgba(0, 0, 0, 0)';

const STYLE_PRESETS: Record<CinematicStyle, StylePreset & StyleExtras> = {
  brilliant: {
    ...ARC_EXTRAS,
    durationMs: 2000, spins: 1.5, arcHeight: 1.6, liftScale: 1.35,
    glowColor: BRILLIANT_TEAL, glowMaxPx: 18, sparkles: true, shockwave: true,
    slowMoLanding: true, plunge: false, squash: 0.11, liftEnd: 0.15, landStart: 0.7, slam: false,
    trailCount: 4, flash: true, victimBlast: true, impactShake: { intensity: 3, durationMs: 300 },
  },
  great: {
    ...ARC_EXTRAS,
    durationMs: 1400, spins: 1, arcHeight: 0.9, liftScale: 1.26,
    glowColor: '#5ea2d9', glowMaxPx: 10, sparkles: true, shockwave: false,
    slowMoLanding: false, plunge: false, squash: 0.09, liftEnd: 0.15, landStart: 0.72, slam: false,
    trailCount: 0, flash: false, victimBlast: false, impactShake: null,
  },
  smooth: {
    ...ARC_EXTRAS,
    durationMs: 900, spins: 0, arcHeight: 0.35, liftScale: 1.12,
    glowColor: 'rgba(0, 0, 0, 0)', glowMaxPx: 0, sparkles: false, shockwave: false,
    slowMoLanding: false, plunge: false, squash: 0.04, liftEnd: 0.15, landStart: 0.85, slam: false,
    trailCount: 0, flash: false, victimBlast: false, impactShake: null,
  },
  slam: {
    ...ARC_EXTRAS,
    durationMs: 1050, spins: 0, arcHeight: 0, liftScale: 1.48,
    glowColor: DEFAULT_BURST_COLOR, glowMaxPx: 12, sparkles: false, shockwave: true,
    slowMoLanding: false, plunge: false, squash: 0.17, liftEnd: 0.25, landStart: 0.72, slam: true,
    trailCount: 0, flash: true, victimBlast: true, impactShake: { intensity: 7, durationMs: 380 },
  },
  meteor: {
    ...ARC_EXTRAS,
    durationMs: 1800, spins: 1.5, arcHeight: 2.4, liftScale: 1.44,
    glowColor: '#ff7a3d', glowMaxPx: 26, sparkles: true, shockwave: true,
    slowMoLanding: false, plunge: true, squash: 0.18, liftEnd: 0.12, landStart: 0.74, slam: false,
    trailCount: 5, flash: true, victimBlast: true, impactShake: { intensity: 9, durationMs: 450 },
  },
  // ── Path styles (see choreography.ts). arcHeight is the nominal height in
  // squares and liftScale the peak scale; liftEnd/slam/plunge are unused.
  quiet: {
    durationMs: 1300, spins: 0, arcHeight: 0.06, liftScale: 1.04,
    glowColor: NO_GLOW, glowMaxPx: 0, sparkles: false, shockwave: false,
    slowMoLanding: false, plunge: false, squash: 0, liftEnd: 0.1, landStart: 0.62, slam: false,
    trailCount: 0, flash: false, victimBlast: true, impactShake: null,
    plan: 'quiet', captureEffect: 'dissolve', dust: false, glint: true, decor: 'whisper', debris: false,
    rock: 0, overshoot: 0, shakeOnCaptureOnly: false,
  },
  sacrifice: {
    durationMs: 2300, spins: 0, arcHeight: 0.5, liftScale: 1.2,
    glowColor: GOLD_HI, glowMaxPx: 7, sparkles: false, shockwave: false,
    slowMoLanding: false, plunge: false, squash: 0.06, liftEnd: 0.1, landStart: 0.66, slam: false,
    trailCount: 0, flash: false, victimBlast: true, impactShake: { intensity: 2, durationMs: 220 },
    plan: 'sacrifice', captureEffect: 'dissolve', dust: false, glint: true, decor: 'gold', debris: false,
    rock: 0, overshoot: 0, shakeOnCaptureOnly: false,
  },
  charge: {
    durationMs: 1250, spins: 0, arcHeight: 0.55, liftScale: 1.18,
    glowColor: NO_GLOW, glowMaxPx: 0, sparkles: false, shockwave: false,
    slowMoLanding: false, plunge: false, squash: 0.12, liftEnd: 0.1, landStart: 0.8, slam: false,
    trailCount: 0, flash: false, victimBlast: true, impactShake: { intensity: 3, durationMs: 260 },
    plan: 'charge', captureEffect: 'topple', dust: true, glint: false, decor: null, debris: false,
    rock: 6, overshoot: 0.04, shakeOnCaptureOnly: true,
  },
  rookLift: {
    durationMs: 1450, spins: 0, arcHeight: 0.5, liftScale: 1.16,
    glowColor: NO_GLOW, glowMaxPx: 0, sparkles: false, shockwave: false,
    slowMoLanding: false, plunge: false, squash: 0.15, liftEnd: 0.1, landStart: 0.8, slam: false,
    trailCount: 0, flash: false, victimBlast: true, impactShake: { intensity: 4, durationMs: 300 },
    plan: 'rookLift', captureEffect: 'topple', dust: true, glint: false, decor: null, debris: false,
    rock: 0, overshoot: 0, shakeOnCaptureOnly: true,
  },
  thunder: {
    durationMs: 1500, spins: 0, arcHeight: 1.6, liftScale: 2.1,
    glowColor: GOLD_HI, glowMaxPx: 0, sparkles: false, shockwave: false,
    slowMoLanding: false, plunge: false, squash: 0.2, liftEnd: 0.1, landStart: 0.76, slam: false,
    trailCount: 0, flash: true, victimBlast: true, impactShake: { intensity: 10, durationMs: 480 },
    plan: 'thunder', captureEffect: 'shatter', dust: true, glint: false, decor: 'crater', debris: true,
    rock: 0, overshoot: 0, shakeOnCaptureOnly: false, flashColor: GOLD_HI,
  },
  ram: {
    durationMs: 1150, spins: 0, arcHeight: 0, liftScale: 1,
    glowColor: NO_GLOW, glowMaxPx: 0, sparkles: false, shockwave: false,
    slowMoLanding: false, plunge: false, squash: 0.1, liftEnd: 0.1, landStart: 0.78, slam: false,
    trailCount: 0, flash: false, victimBlast: true, impactShake: { intensity: 6, durationMs: 360 },
    plan: 'ram', captureEffect: 'knockback', dust: true, glint: false, decor: null, debris: false,
    rock: 9, overshoot: 0.08, shakeOnCaptureOnly: true,
  },
};

function squareColRow(sq: string, asWhite: boolean): [number, number] {
  const f = sq.charCodeAt(0) - 97;
  const r = sq.charCodeAt(1) - 49;
  return [asWhite ? f : 7 - f, asWhite ? 7 - r : r];
}

function isValidSquare(sq: string): sq is Square {
  return typeof sq === 'string' && /^[a-h][1-8]$/.test(sq);
}

function positionTransform(col: number, row: number): string {
  return `translate(${col * 100}%, ${row * 100}%)`;
}

function easeInOutQuad(u: number): number {
  return u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * `color` at `alpha` opacity, for layered glows and gradient falloffs. Hex
 * colors become rgba(); anything else (named colors, rgb(), hsl()) is returned
 * unchanged (or 'transparent' at zero alpha), which keeps the effect valid,
 * just without the partial falloff.
 */
function withAlpha(color: string, alpha: number): string {
  let hex = color.trim();
  if (HEX3.test(hex)) hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  if (!HEX6.test(hex)) return alpha <= 0 ? 'transparent' : color;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.round(alpha * 1000) / 1000})`;
}

function resolveShake(
  option: CinematicMoveOptions['impactShake'],
  preset: ShakeSpec | null,
): ShakeSpec | null {
  if (option === false) return null;
  if (option === undefined) return preset;
  const base = preset ?? { intensity: 5, durationMs: 350 };
  if (option === true) return base;
  return {
    intensity: option.intensity ?? base.intensity,
    durationMs: option.durationMs ?? base.durationMs,
  };
}

function resolveMoveOptions(options: CinematicMoveOptions | undefined, reduced: boolean): ResolvedMoveOpts {
  const preset = STYLE_PRESETS[options?.style ?? 'brilliant'];
  const trailOpt = options?.trail;
  const base: ResolvedMoveOpts = {
    durationMs: Math.max(100, options?.durationMs ?? preset.durationMs),
    spins: Math.max(0, options?.spins ?? preset.spins),
    arcHeight: Math.max(0, options?.arcHeight ?? preset.arcHeight),
    liftScale: options?.liftScale ?? preset.liftScale,
    glowColor: options?.glowColor ?? preset.glowColor,
    glowMaxPx: options?.glowColor ? Math.max(preset.glowMaxPx, 12) : preset.glowMaxPx,
    sparkles: options?.sparkles ?? preset.sparkles,
    shockwave: options?.shockwave ?? preset.shockwave,
    badge: options?.badge,
    badgeColor: options?.badgeColor,
    slowMoLanding: options?.slowMoLanding ?? preset.slowMoLanding,
    plunge: preset.plunge && !(options?.slowMoLanding),
    squash: preset.squash,
    liftEnd: preset.liftEnd,
    landStart: preset.landStart,
    slam: preset.slam,
    trailCount: trailOpt === undefined
      ? preset.trailCount
      : trailOpt === false ? 0 : trailOpt === true ? Math.max(preset.trailCount, 4) : clamp(Math.round(trailOpt), 0, 8),
    flash: options?.flash ?? preset.flash,
    victimBlast: options?.victimBlast
      ?? (options?.captureEffect || options?.captureSquare ? true : preset.victimBlast),
    impactShake: resolveShake(options?.impactShake, preset.impactShake),
    onImpact: options?.onImpact,
    reduced: false,
    plan: preset.plan ?? null,
    captureEffect: options?.captureEffect ?? preset.captureEffect,
    dust: options?.dust ?? preset.dust,
    glint: options?.glint ?? preset.glint,
    decor: preset.decor,
    debris: preset.debris,
    rock: preset.rock,
    overshoot: preset.overshoot,
    // An explicit impactShake means "shake", capture or not.
    shakeOnCaptureOnly: preset.shakeOnCaptureOnly && options?.impactShake === undefined,
    flashColor: preset.flashColor
      ?? (options?.glowColor || preset.glowMaxPx > 0 ? options?.glowColor ?? preset.glowColor : '#ffffff'),
  };
  if (!reduced) return base;
  // Reduced motion: plain teaching-style glide — no spins, arc, glow or
  // impact effects.
  return {
    ...base,
    durationMs: Math.min(base.durationMs, 900),
    spins: 0,
    arcHeight: 0,
    liftScale: 1.18,
    glowMaxPx: 0,
    sparkles: false,
    shockwave: false,
    badge: undefined,
    slowMoLanding: false,
    plunge: false,
    squash: 0,
    slam: false,
    trailCount: 0,
    flash: false,
    victimBlast: false,
    impactShake: null,
    reduced: true,
    plan: null,
    dust: false,
    glint: false,
    decor: null,
    debris: false,
    rock: 0,
    overshoot: 0,
  };
}

function flightPacing(o: ResolvedMoveOpts, u: number): number {
  if (o.slowMoLanding) return 1 - (1 - u) ** SLOWMO_EXPONENT;
  if (o.plunge) return u ** 2.2;
  return easeInOutQuad(u);
}

// The flight path is a quadratic bezier sampled into WAAPI keyframes,
// covering the approach phase only: the last keyframe is the touchdown pose,
// so the animation's finish IS the impact moment. Translate percentages are
// relative to the 12.5% piece box, so one square equals 100%.
//
// `ground` drops the arc and returns the path's projection onto the board:
// the track the contact shadow follows while the piece is airborne.
function buildApproachPositionKeyframes(e: MoveEntry, ground = false): Keyframe[] {
  const o = e.opts;
  const L = o.landStart;
  const liftFrac = o.liftEnd / L;
  // Slam travels early, then hangs over the destination before the drop.
  const arriveFrac = o.slam ? 0.6 : 1;
  const frames: Keyframe[] = [{ transform: positionTransform(e.fromCol, e.fromRow), offset: 0 }];
  if (o.liftEnd > 0) {
    frames.push({ transform: positionTransform(e.fromCol, e.fromRow), offset: liftFrac });
  }
  const cx = (e.fromCol + e.toCol) / 2;
  const cy = ground ? (e.fromRow + e.toRow) / 2 : arcControlRow(e);
  for (let i = 1; i <= FLIGHT_SAMPLES; i++) {
    const u = i / FLIGHT_SAMPLES;
    const p = flightPacing(o, u);
    const inv = 1 - p;
    const x = inv * inv * e.fromCol + 2 * inv * p * cx + p * p * e.toCol;
    const y = inv * inv * e.fromRow + 2 * inv * p * cy + p * p * e.toRow;
    frames.push({
      transform: positionTransform(x, y),
      offset: liftFrac + (arriveFrac - liftFrac) * u,
    });
  }
  if (arriveFrac < 1) {
    frames.push({ transform: positionTransform(e.toCol, e.toRow), offset: 1 });
  }
  return frames;
}

// Control point placed so the arc peak bulges arcHeight squares above the
// chord midpoint (peak at t=0.5 is (P0 + 2C + P2) / 4). Clamped so the peak
// stays inside the clipped layer.
function arcControlRow(e: MoveEntry): number {
  const cy = (e.fromRow + e.toRow) / 2 - 2 * e.opts.arcHeight;
  return Math.max(cy, (-0.6 - e.fromRow - e.toRow) / 2);
}

function buildReducedGlideKeyframes(e: MoveEntry): Keyframe[] {
  return [
    { transform: positionTransform(e.fromCol, e.fromRow), offset: 0, easing: 'ease-in-out' },
    { transform: positionTransform(e.toCol, e.toRow), offset: 1 },
  ];
}

/** Peak opacity of the contact shadow when the piece sits on the board. */
const SHADOW_OPACITY = 0.75;

// The contact shadow stays on the board while the piece flies: it shrinks and
// fades with altitude, which is what makes the flight read as airborne rather
// than as a piece sliding along a curve. Height is in squares; the lift scale
// counts as height too, since a piece growing toward the viewer is rising.
function shadowPose(offset: number, height: number, easing?: string, fade = 1): Keyframe {
  const frame: Keyframe = {
    offset,
    transform: `scale(${(1 / (1 + 0.22 * height)).toFixed(4)})`,
    opacity: Number(((fade * SHADOW_OPACITY) / (1 + 0.35 * height)).toFixed(4)),
  };
  if (easing) frame.easing = easing;
  return frame;
}

function buildApproachShadowKeyframes(e: MoveEntry): Keyframe[] {
  const o = e.opts;
  const liftFrac = o.liftEnd / o.landStart;
  const lifted = Math.max(0, o.liftScale - 1) * 2.2;
  // The resting piece has no shadow of its own, so it fades in as the
  // piece leaves the board rather than popping on at the first frame.
  const frames: Keyframe[] = [shadowPose(0, 0, EASE_LIFT, 0)];
  if (o.slam) {
    frames.push(shadowPose(liftFrac, lifted, EASE_FLIGHT));
    frames.push(shadowPose(0.78, lifted, EASE_GRAVITY));
    frames.push(shadowPose(1, 0.05));
    return frames;
  }
  if (o.liftEnd > 0) frames.push(shadowPose(liftFrac, lifted));
  const bulge = ((e.fromRow + e.toRow) / 2 - arcControlRow(e)) / 2;
  // The altitude curve is smooth, so every other position sample is plenty.
  for (let i = 2; i <= FLIGHT_SAMPLES; i += 2) {
    const u = i / FLIGHT_SAMPLES;
    const p = flightPacing(o, u);
    const height = lifted * (1 - p) + 4 * p * (1 - p) * bulge;
    frames.push(shadowPose(liftFrac + (1 - liftFrac) * u, height));
  }
  return frames;
}

// Contact: the shadow spreads under the squash, then fades before the clone
// hands over to the real piece, which has no shadow of its own.
function buildSettleShadowKeyframes(e: MoveEntry): Keyframe[] {
  const s = 1 + e.opts.squash * 0.8;
  return [
    { offset: 0, transform: 'scale(1)', opacity: SHADOW_OPACITY, easing: EASE_COMPRESS },
    { offset: 0.2, transform: `scale(${s.toFixed(4)})`, opacity: SHADOW_OPACITY, easing: EASE_RECOVER },
    { offset: 0.7, transform: 'scale(1)', opacity: 0 },
    { offset: 1, transform: 'scale(1)', opacity: 0 },
  ];
}

interface AttPose {
  z?: number;
  ry?: number;
  rx?: number;
  sx?: number;
  sy?: number;
  glow?: number;
}

// Every keyframe uses the same transform/filter function lists so WAAPI
// interpolates each component directly instead of falling back to matrices.
// The glow is two stacked drop-shadows — a tight hot core and a wide bloom —
// so it reads as emitted light rather than a single soft halo. The contact
// shadow lives on its own element on the board (see buildApproachShadowKeyframes),
// so it no longer spins and tilts with the piece. A null color (no glow,
// e.g. the 'smooth' style) leaves the filter off entirely: transform only.
function att(offset: number, pose: AttPose, glowColor: string | null, easing?: string): Keyframe {
  const { z = 0, ry = 0, rx = 0, sx = 1, sy = 1, glow = 0 } = pose;
  const frame: Keyframe = {
    offset,
    transform: `rotateZ(${z}deg) rotateY(${ry}deg) rotateX(${rx}deg) scaleX(${sx}) scaleY(${sy})`,
  };
  if (glowColor) {
    const core = Math.round(glow * 0.3 * 100) / 100;
    const bloom = Math.round(glow * 100) / 100;
    frame.filter = `drop-shadow(0 0 ${core}px ${glowColor}) drop-shadow(0 0 ${bloom}px ${withAlpha(glowColor, 0.7)})`;
  }
  if (easing) frame.easing = easing;
  return frame;
}

interface AttitudePlan {
  flightRy: number;
  restRy: number;
}

function attitudePlan(o: ResolvedMoveOpts): AttitudePlan {
  const flightRy = o.slam ? 0 : o.spins * 360;
  // Settle on a full turn so the piece art never rests mirrored; any
  // remaining half turn completes during the landing squash.
  const restRy = Math.ceil(flightRy / 360 - 0.001) * 360;
  return { flightRy, restRy };
}

function glowOf(o: ResolvedMoveOpts): string | null {
  return o.glowMaxPx > 0 ? o.glowColor : null;
}

// Attitude during the approach: lift, spin and glow, ending exactly at the
// touchdown pose. For slam the hard drop happens at the end of this phase so
// the impact lines up with the animation's finish.
function buildApproachAttitudeKeyframes(e: MoveEntry, glowColor = glowOf(e.opts)): Keyframe[] {
  const o = e.opts;
  const g = o.glowMaxPx;
  const c = glowColor;
  const lift = o.liftScale;
  const L = o.landStart;
  const liftFrac = o.liftEnd / L;
  const { flightRy } = attitudePlan(o);
  // The lift segment eases out so the piece leaves the board with intent
  // instead of ramping up at constant speed.
  const frames: Keyframe[] = [att(0, {}, c, EASE_LIFT)];
  if (o.slam) {
    frames.push(att(liftFrac, { sx: lift, sy: lift, glow: g * 0.5 }, c, EASE_FLIGHT));
    // Hang above the destination, then accelerate hard into the drop; the
    // drop ends at the last frame = the impact moment.
    frames.push(att(0.78, { sx: lift, sy: lift, glow: g }, c, EASE_GRAVITY));
    frames.push(att(1, { sx: 1.03, sy: 0.97, glow: g }, c));
    return frames;
  }
  const tiltZ = o.spins > 0 ? -6 : 0;
  const wobble = o.spins > 0 ? 14 : 0;
  frames.push(att(liftFrac, { z: tiltZ, sx: lift, sy: lift, glow: g * 0.35 }, c, EASE_FLIGHT));
  const flight = 1 - liftFrac;
  for (const [u, w] of [[0.25, 1], [0.5, 0], [0.75, -1]] as const) {
    frames.push(att(liftFrac + flight * u, {
      z: tiltZ * (1 - u),
      ry: flightRy * u,
      rx: wobble * w,
      sx: lift,
      sy: lift,
      glow: g * (0.35 + 0.65 * u),
    }, c, EASE_FLIGHT));
  }
  if (o.plunge) {
    // Velocity stretch: in the last stretch of a plunge the piece elongates
    // along its fall, so the contact squash lands with real weight.
    frames.push(att(liftFrac + flight * 0.9, {
      ry: flightRy * 0.9, sx: lift * 0.9, sy: lift * 1.12, glow: g,
    }, c, EASE_FLIGHT));
  }
  frames.push(att(1, { ry: flightRy, sx: lift, sy: lift, glow: g }, c));
  return frames;
}

// Attitude after impact: the squash begins on the very first frame so the
// piece visibly slams the instant it touches the square, then rebounds.
function buildSettleAttitudeKeyframes(e: MoveEntry): Keyframe[] {
  const o = e.opts;
  const g = o.glowMaxPx;
  const c = glowOf(o);
  const { flightRy, restRy } = attitudePlan(o);
  const contact = o.slam
    ? att(0, { sx: 1.04, sy: 0.96, glow: g }, c)
    : att(0, { ry: flightRy, sx: o.liftScale, sy: o.liftScale, glow: g }, c);
  if (o.squash <= 0) {
    return [contact, att(1, { ry: restRy }, c, EASE_RECOVER)];
  }
  // Weight comes from an asymmetric rebound: compress fast on contact, then
  // release slowly. A symmetric squash/stretch at constant speed is what makes
  // an impact read as rubber instead of mass, so the counter-stretch is kept
  // to a third of the compression and decays rather than oscillating.
  const compressAt = o.slam ? 0.18 : 0.24;
  return [
    { ...contact, easing: EASE_COMPRESS },
    att(compressAt, { ry: restRy, sx: 1 + o.squash, sy: 1 - o.squash, glow: g * 0.6 }, c, EASE_RECOVER),
    att(0.58, { ry: restRy, sx: 1 - o.squash * 0.33, sy: 1 + o.squash * 0.28, glow: g * 0.3 }, c, EASE_RECOVER),
    att(1, { ry: restRy }, c),
  ];
}

// ── Path styles ──────────────────────────────────────────────────────
// quiet, sacrifice, charge, rookLift, thunder and ram are sampled poses
// (choreography.ts) rather than a bezier arc: each pose carries ground
// position, altitude, scale, lean, opacity and shadow presence, so one sample
// set drives the piece, its attitude and its contact shadow in lockstep.

const r4 = (v: number) => Math.round(v * 10000) / 10000;

function planOf(e: MoveEntry): Array<Pose & { t: number }> {
  if (!e.samples) {
    e.samples = samplePlan({
      style: e.opts.plan!,
      fromCol: e.fromCol,
      fromRow: e.fromRow,
      toCol: e.toCol,
      toRow: e.toRow,
      corner: e.corner,
      height: e.opts.arcHeight,
      peakScale: e.opts.liftScale,
    });
  }
  return e.samples;
}

function buildPlanPositionKeyframes(e: MoveEntry, ground: boolean): Keyframe[] {
  const samples = planOf(e);
  // Depth of field: a piece far up toward the lens is out of focus.
  const focus = !ground && samples.some((s) => s.b > 0);
  return samples.map((s) => {
    const frame: Keyframe = { offset: s.t, transform: positionTransform(r4(s.x), r4(ground ? s.y : s.y - s.h)) };
    if (!ground) frame.opacity = r4(s.o);
    if (focus) frame.filter = `blur(${s.b.toFixed(2)}px)`;
    return frame;
  });
}

function buildPlanAttitudeKeyframes(e: MoveEntry, glowColor: string | null): Keyframe[] {
  const g = e.opts.glowMaxPx;
  return planOf(e).map((s) => att(s.t, { z: r4(s.z), sx: r4(s.sx), sy: r4(s.sy), glow: s.glow * g }, glowColor));
}

function buildPlanShadowKeyframes(e: MoveEntry): Keyframe[] {
  return planOf(e).map((s) => shadowPose(s.t, s.h + Math.max(0, (s.sx + s.sy) / 2 - 1) * 2.2, undefined, s.sh));
}

// Contact for the path styles: compress fast, release slow, and (for the
// heavy chargers) rock forward on the momentum and back. A ram squashes along
// its line of travel; everything else squashes into the board.
function buildPlanSettleAttitudeKeyframes(e: MoveEntry): Keyframe[] {
  const o = e.opts;
  const c = glowOf(o);
  const g = o.glowMaxPx;
  const last = planOf(e)[planOf(e).length - 1];
  const contact = att(0, { z: r4(last.z), sx: r4(last.sx), sy: r4(last.sy), glow: last.glow * g }, c);
  const q = o.squash;
  const lz = Math.abs(e.dir[0]) < 0.01 ? 0 : Math.sign(e.dir[0]);
  const rock = o.rock * lz;
  if (q <= 0 && rock === 0) return [{ ...contact, easing: EASE_RECOVER }, att(1, {}, c)];
  let csx = 1 + q;
  let csy = 1 - q;
  if (o.plan === 'ram') {
    const ax = Math.abs(e.dir[0]);
    const ay = Math.abs(e.dir[1]);
    csx = 1 - q * ax + q * 0.6 * ay;
    csy = 1 - q * ay + q * 0.6 * ax;
  }
  return [
    { ...contact, easing: EASE_COMPRESS },
    att(0.16, { sx: r4(csx), sy: r4(csy), z: rock, glow: last.glow * g * 0.6 }, c, EASE_RECOVER),
    att(0.48, { sx: r4(1 - (csx - 1) * 0.3), sy: r4(1 - (csy - 1) * 0.28), z: r4(-rock * 0.45), glow: last.glow * g * 0.3 }, c, EASE_RECOVER),
    att(0.74, { z: r4(rock * 0.15) }, c, EASE_RECOVER),
    att(1, {}, c),
  ];
}

function approachPositionKeyframes(e: MoveEntry, ground = false): Keyframe[] {
  return e.opts.plan ? buildPlanPositionKeyframes(e, ground) : buildApproachPositionKeyframes(e, ground);
}

function approachAttitudeKeyframes(e: MoveEntry, glowColor = glowOf(e.opts)): Keyframe[] {
  return e.opts.plan ? buildPlanAttitudeKeyframes(e, glowColor) : buildApproachAttitudeKeyframes(e, glowColor);
}

function approachShadowKeyframes(e: MoveEntry): Keyframe[] {
  return e.opts.plan ? buildPlanShadowKeyframes(e) : buildApproachShadowKeyframes(e);
}

function settleAttitudeKeyframes(e: MoveEntry): Keyframe[] {
  return e.opts.plan ? buildPlanSettleAttitudeKeyframes(e) : buildSettleAttitudeKeyframes(e);
}

const SQUARE_FILES = 'abcdefgh';

function colRowSquare(col: number, row: number, asWhite: boolean): Square {
  const f = asWhite ? col : 7 - col;
  const r = asWhite ? 7 - row : row;
  return `${SQUARE_FILES[f]}${r + 1}` as Square;
}

function unit(dx: number, dy: number): [number, number] {
  const l = Math.hypot(dx, dy);
  return l > 1e-6 ? [dx / l, dy / l] : [0, 0];
}

const DECOR_MS: Record<DecorKind, number> = { whisper: 950, gold: 1250, crater: 1400 };

/** Clamp keyframe offsets so they never decrease (short durations squeeze phases together). */
function monotonic(frames: Keyframe[]): Keyframe[] {
  let prev = 0;
  return frames.map((f) => {
    const offset = Math.min(1, Math.max(prev, (f.offset as number) ?? prev));
    prev = offset;
    return { ...f, offset };
  });
}

const VICTIM_MS: Record<Exclude<CaptureEffect, 'blast'>, number> = {
  shatter: 1050,
  topple: 1050,
  knockback: 950,
  dissolve: 1100,
};

/** Dust tones: warm ivory to umber, so a puff reads on cream and on walnut. */
// Each puff falls off monotonically from its core (no rim), so it reads as a
// soft cloud: the mid tones show on light and dark squares alike.
const DUST_FILLS = [
  'radial-gradient(closest-side, rgba(160, 130, 92, 0.55), rgba(160, 130, 92, 0.28) 45%, rgba(160, 130, 92, 0) 100%)',
  'radial-gradient(closest-side, rgba(232, 218, 190, 0.66), rgba(232, 218, 190, 0.3) 45%, rgba(232, 218, 190, 0) 100%)',
  'radial-gradient(closest-side, rgba(118, 92, 60, 0.46), rgba(118, 92, 60, 0.22) 45%, rgba(118, 92, 60, 0) 100%)',
];
const SPECK_FILLS = [
  `radial-gradient(closest-side, ${GOLD_SPEC} 0%, ${GOLD_HI} 38%, rgba(201, 151, 63, 0) 100%)`,
  `radial-gradient(closest-side, #ffffff 0%, ${GOLD_SPEC} 35%, rgba(243, 210, 122, 0) 100%)`,
  'radial-gradient(closest-side, #ffd9a8 0%, #e0662f 40%, rgba(224, 102, 47, 0) 100%)',
];
const CHIP_SHAPES = [
  'polygon(0% 20%, 100% 0%, 70% 100%)',
  'polygon(10% 0%, 100% 30%, 80% 100%, 0% 70%)',
  'polygon(0% 0%, 100% 45%, 15% 100%)',
  'polygon(30% 0%, 100% 60%, 40% 100%, 0% 40%)',
];
const CHIP_FILLS = [
  'linear-gradient(135deg, #c9a27a, #8a5a33)',
  'linear-gradient(135deg, #e3c9a2, #a8784a)',
  'linear-gradient(135deg, #8a5a33, #4a2f1a)',
  'linear-gradient(135deg, #f5efe2, #c9b48f)',
];

/** Jagged crack polylines for the thunder crater (viewBox -100..100 = two squares). */
function craterCracks(): string[] {
  const out: string[] = [];
  const n = 7;
  const base = Math.random() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a = base + ((i + (Math.random() - 0.5) * 0.6) / n) * Math.PI * 2;
    const len = 72 + Math.random() * 32;
    const pts: string[] = [];
    let ang = a;
    for (let k = 0; k <= 4; k++) {
      const rr = 30 + (len - 30) * (k / 4);
      ang += (Math.random() - 0.5) * 0.35;
      pts.push(`${(Math.cos(ang) * rr).toFixed(1)},${(Math.sin(ang) * rr * 0.62).toFixed(1)}`);
    }
    out.push(pts.join(' '));
  }
  return out;
}

/**
 * Cinematic replay effects layered over the board — the primitives behind a
 * "share game" screen where brilliant moves fly with 3D stunts, sparkles and
 * badges. Renders null when idle: no DOM, no listeners, no rAF loops. All
 * animation runs through WAAPI using only transform/opacity/filter.
 *
 * Flights run in two phases: an approach animation whose finish IS the
 * touchdown, so impact effects (shockwave, sparkles, flash, victim blast,
 * camera shake, onImpact) fire frame-accurately the instant the piece drops,
 * while a settle animation squashes and rebounds the piece.
 */
export const CinematicLayer = memo(forwardRef<CinematicLayerRef, CinematicLayerProps>(function CinematicLayer({
  boardStateRef,
  suppressedSquaresRef: suppressedSquaresRefProp,
  pieceSet,
  customPieces,
  flipPieces = false,
  getPieceElement,
  onImpactShake,
}, ref) {
  const [moves, setMoves] = useState<MoveEntry[]>([]);
  const [bursts, setBursts] = useState<BurstEntry[]>([]);
  const [badges, setBadges] = useState<BadgeEntry[]>([]);
  const [blasts, setBlasts] = useState<BlastEntry[]>([]);
  const [flashes, setFlashes] = useState<FlashEntry[]>([]);
  const [confetti, setConfetti] = useState<ConfettiEntry[]>([]);
  const [banners, setBanners] = useState<BannerEntry[]>([]);
  const [promos, setPromos] = useState<PromoEntry[]>([]);
  const [implodes, setImplodes] = useState<ImplodeEntry[]>([]);
  const [checkmates, setCheckmates] = useState<CheckmateEntry[]>([]);
  const [annotations, setAnnotations] = useState<AnnotationEntry[]>([]);
  const [spotlights, setSpotlights] = useState<SpotlightEntry[]>([]);
  const [lasers, setLasers] = useState<LaserEntry[]>([]);
  const [drawnArrows, setDrawnArrows] = useState<DrawnArrowEntry[]>([]);
  const [victims, setVictims] = useState<VictimEntry[]>([]);
  const [dusts, setDusts] = useState<DustEntry[]>([]);
  const [decors, setDecors] = useState<DecorEntry[]>([]);
  const movesRef = useRef<MoveEntry[]>(moves);
  movesRef.current = moves;

  const idRef = useRef(0);
  const getPieceElementRef = useRef(getPieceElement);
  getPieceElementRef.current = getPieceElement;
  const onImpactShakeRef = useRef(onImpactShake);
  onImpactShakeRef.current = onImpactShake;

  const resolversRef = useRef<Map<number, () => void>>(new Map());
  const animationsRef = useRef<Map<number, Animation[]>>(new Map());
  const timeoutsRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const hiddenVictimsRef = useRef<Map<number, string>>(new Map());
  // The overlay wrapper per in-flight move, so cleanup can hide the clone
  // imperatively in the same frame it un-hides the real piece.
  const moveElsRef = useRef<Map<number, HTMLElement>>(new Map());
  const hiddenSquaresRef = useRef<Map<number, string>>(new Map());
  const spotlightElsRef = useRef<Map<number, HTMLElement>>(new Map());
  // Annotations outlive the call that created them, so their nodes and
  // auto-dismiss timers are tracked separately from the one-shot effects.
  const annotationElsRef = useRef<Map<number, HTMLElement>>(new Map());
  const annotationTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const startedRef = useRef<Set<number>>(new Set());
  const finishedRef = useRef<Set<number>>(new Set());

  const finishMove = useCallback((entry: MoveEntry) => {
    if (finishedRef.current.has(entry.id)) return;
    finishedRef.current.add(entry.id);

    // Claim the destination BEFORE resolving. React commits the caller's move
    // in a task that lands after our rAF but before paint, so hiding the piece
    // afterwards is always one frame late — it gets painted twice. Suppressing
    // up front means PiecesLayer's layout effect hides it in the same commit
    // that creates it.
    const suppressed = suppressedSquaresRefProp?.current;
    suppressed?.add(entry.toSquare);

    // Resolve first so callers can commit the real move while the cinematic
    // piece (fill: forwards) still covers the destination square; cleanup a
    // couple of frames later avoids a flash of the piece back at origin.
    const resolve = resolversRef.current.get(entry.id);
    resolversRef.current.delete(entry.id);
    resolve?.();

    // The caller commits the move inside resolve(), so the real piece pops in at
    // the destination while the cinematic copy is still parked there by
    // fill:forwards. Painting both for even one frame reads as the piece
    // "appearing twice". Hide the freshly committed piece for the handoff
    // frame; the clone is already covering that square, and cleanup below
    // un-hides it in the same commit that unmounts the clone, so the swap is
    // atomic and neither a doubled piece nor a gap is ever painted.
    let handoffHidden: HTMLElement | null = null;
    const hideHandoffPiece = () => {
      if (cleaned || handoffHidden) return;
      const el = getPieceElementRef.current(entry.toSquare);
      // An element already at opacity 0 is a capture victim hidden by the
      // blast path, not a newly committed piece — leave it to its owner.
      if (el && el.style.opacity !== '0') {
        handoffHidden = el;
        el.style.opacity = '0';
      }
    };

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      const anims = animationsRef.current.get(entry.id);
      if (anims) for (const anim of anims) anim.cancel();
      animationsRef.current.delete(entry.id);
      startedRef.current.delete(entry.id);
      finishedRef.current.delete(entry.id);
      // Hide the clone imperatively FIRST. Unmounting it goes through React
      // state, which does not land until the next commit — restoring the real
      // piece here while the clone is still in the DOM is exactly what painted
      // the piece twice for one frame.
      const wrapper = moveElsRef.current.get(entry.id);
      moveElsRef.current.delete(entry.id);
      if (wrapper) wrapper.style.display = 'none';
      // Release the destination in the same synchronous block, so the clone
      // vanishes and the real piece appears within one frame.
      if (suppressed?.delete(entry.toSquare)) {
        const el = getPieceElementRef.current(entry.toSquare);
        if (el) el.style.opacity = '';
      }
      if (handoffHidden) handoffHidden.style.opacity = '';
      if (entry.hiddenSquare) {
        const orig = getPieceElementRef.current(entry.hiddenSquare);
        if (orig) orig.style.opacity = '';
      }
      const victimSquare = hiddenVictimsRef.current.get(entry.id);
      if (victimSquare) {
        hiddenVictimsRef.current.delete(entry.id);
        const el = getPieceElementRef.current(victimSquare);
        if (el) el.style.opacity = '';
      }
      setMoves(prev => prev.filter(m => m.id !== entry.id));
    };
    if (typeof requestAnimationFrame === 'function') {
      // We cannot know which frame the caller's commit lands on: a flushSync
      // caller lands before the next frame, a plain setState may take a few.
      // So retry the hide each frame until the new piece exists, then clean up
      // on the following frame. rAF callbacks run after tasks and before paint,
      // so whichever frame React commits on, the hide still beats the paint.
      let attempts = 4;
      const step = () => {
        if (cleaned) return;
        hideHandoffPiece();
        if (handoffHidden || --attempts <= 0) {
          requestAnimationFrame(cleanup);
          return;
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      // rAF freezes in backgrounded tabs and frameless captures; without
      // this fallback the fill-forwards animations and overlay would leak.
      setTimeout(cleanup, 150);
    } else {
      cleanup();
    }
  }, []);

  const makeFinisher = useCallback(<T extends { id: number },>(
    setEntries: (updater: (prev: T[]) => T[]) => void,
  ) => (entry: T) => {
    const resolve = resolversRef.current.get(entry.id);
    resolversRef.current.delete(entry.id);
    animationsRef.current.delete(entry.id);
    startedRef.current.delete(entry.id);
    setEntries(prev => prev.filter(b => b.id !== entry.id));
    resolve?.();
  }, []);

  // Like makeFinisher but for effects that hide a real board piece: resolves
  // first, then restores the hidden piece a couple of frames later (double
  // rAF + timer fallback + cleaned guard) so frameless/backgrounded captures
  // never leak the hidden piece — mirrors finishMove's cleanup.
  const makeHiddenFinisher = useCallback(<T extends { id: number },>(
    setEntries: (updater: (prev: T[]) => T[]) => void,
  ) => (entry: T) => {
    if (finishedRef.current.has(entry.id)) return;
    finishedRef.current.add(entry.id);

    const resolve = resolversRef.current.get(entry.id);
    resolversRef.current.delete(entry.id);
    resolve?.();

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      const anims = animationsRef.current.get(entry.id);
      if (anims) for (const anim of anims) anim.cancel();
      animationsRef.current.delete(entry.id);
      startedRef.current.delete(entry.id);
      finishedRef.current.delete(entry.id);
      const square = hiddenSquaresRef.current.get(entry.id);
      if (square) {
        hiddenSquaresRef.current.delete(entry.id);
        const el = getPieceElementRef.current(square);
        if (el) el.style.opacity = '';
      }
      setEntries(prev => prev.filter(e => e.id !== entry.id));
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(cleanup));
      setTimeout(cleanup, 150);
    } else {
      cleanup();
    }
  }, []);

  const finishBurst = useRef(makeFinisher<BurstEntry>(setBursts)).current;
  const finishBadge = useRef(makeFinisher<BadgeEntry>(setBadges)).current;
  const finishBlast = useRef(makeFinisher<BlastEntry>(setBlasts)).current;
  const finishFlash = useRef(makeFinisher<FlashEntry>(setFlashes)).current;
  const finishConfetti = useRef(makeFinisher<ConfettiEntry>(setConfetti)).current;
  const finishBanner = useRef(makeFinisher<BannerEntry>(setBanners)).current;
  const finishPromo = useRef(makeHiddenFinisher<PromoEntry>(setPromos)).current;
  const finishImplode = useRef(makeHiddenFinisher<ImplodeEntry>(setImplodes)).current;
  const finishCheckmate = useRef(makeHiddenFinisher<CheckmateEntry>(setCheckmates)).current;
  const finishLaser = useRef(makeFinisher<LaserEntry>(setLasers)).current;
  const finishDrawArrow = useRef(makeFinisher<DrawnArrowEntry>(setDrawnArrows)).current;
  const finishVictim = useRef(makeFinisher<VictimEntry>(setVictims)).current;
  const finishDust = useRef(makeFinisher<DustEntry>(setDusts)).current;
  const finishDecor = useRef(makeFinisher<DecorEntry>(setDecors)).current;

  const spawnBurst = useCallback((square: Square, options?: SquareBurstOptions): Promise<void> => {
    const { asWhite } = boardStateRef.current;
    const [col, row] = squareColRow(square, asWhite);
    const kind = options?.kind ?? 'both';
    const durationMs = Math.max(100, options?.durationMs ?? DEFAULT_BURST_DURATION_MS);
    const particles: Particle[] = [];
    if (kind !== 'shockwave') {
      const count = clamp(Math.round(options?.particleCount ?? 12), 4, 24);
      // Stratified angles: an even spray with a little jitter, never the
      // clumps and holes pure random angles produce at a dozen particles.
      const spin = Math.random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const angle = spin + ((i + 0.5 + (Math.random() - 0.5) * 0.7) / count) * Math.PI * 2;
        // sqrt biases toward the far end: most sparks fly, a few linger close.
        const reach = 0.45 + 0.8 * Math.sqrt(Math.random());
        const dist = reach * 100;
        const star = i % 3 === 0;
        particles.push({
          kind: star ? 'star' : 'ember',
          dx: Math.cos(angle) * dist,
          dy: Math.sin(angle) * dist,
          // Faster sparks streak longer; stars vary in size for depth.
          size: star ? 11 + Math.random() * 9 : 12 + reach * 16,
          angleDeg: (angle * 180) / Math.PI,
          delayMs: Math.random() * 70,
          rotateDeg: (Math.random() < 0.5 ? -1 : 1) * (90 + Math.random() * 120),
        });
      }
    }
    const entry: BurstEntry = {
      id: ++idRef.current,
      col,
      row,
      kind,
      color: options?.color ?? DEFAULT_BURST_COLOR,
      durationMs,
      particles,
    };
    return new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setBursts(prev => [...prev, entry]);
    });
  }, []);

  const spawnBadge = useCallback((square: Square, options: PopBadgeOptions): Promise<void> => {
    const { asWhite } = boardStateRef.current;
    const [col, row] = squareColRow(square, asWhite);
    const entry: BadgeEntry = {
      id: ++idRef.current,
      col,
      row,
      text: options.text,
      color: options.color ?? '#ffffff',
      background: options.background ?? BRILLIANT_TEAL,
      durationMs: Math.max(400, options.durationMs ?? DEFAULT_BADGE_DURATION_MS),
      corner: options.corner ?? 'topRight',
    };
    return new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setBadges(prev => [...prev, entry]);
    });
  }, []);

  const spawnFlash = useCallback((col: number, row: number, color: string): Promise<void> => {
    const entry: FlashEntry = {
      id: ++idRef.current,
      cxPct: (col + 0.5) * 12.5,
      cyPct: (row + 0.5) * 12.5,
      color,
      durationMs: FLASH_DURATION_MS,
    };
    return new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setFlashes(prev => [...prev, entry]);
    });
  }, []);

  const spawnVictimBlast = useCallback((moveId: number, square: Square): Promise<void> | null => {
    const { pieces, asWhite } = boardStateRef.current;
    const victim = pieces.get(square);
    if (!victim) return null;
    const el = getPieceElementRef.current(square);
    if (el) {
      el.style.opacity = '0';
      hiddenVictimsRef.current.set(moveId, square);
    }
    const [col, row] = squareColRow(square, asWhite);
    const dir = col < 4 ? -1 : 1;
    const entry: BlastEntry = {
      id: ++idRef.current,
      pieceKey: `${victim.color}${victim.role.toUpperCase()}`,
      col,
      row,
      dxPct: dir * (120 + Math.random() * 100),
      risePct: -(90 + Math.random() * 60),
      rotateDeg: dir * (360 + Math.random() * 360),
      durationMs: VICTIM_BLAST_DURATION_MS,
    };
    return new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setBlasts(prev => [...prev, entry]);
    });
  }, []);

  const spawnDust = useCallback((
    col: number, row: number, kind: DustKind, dir: [number, number],
    intensity = 1, delayMs = 0, durationMs?: number,
  ): Promise<void> => {
    const entry: DustEntry = {
      id: ++idRef.current,
      col,
      row,
      kind,
      delayMs: Math.max(0, Math.round(delayMs)),
      durationMs: durationMs === undefined ? undefined : Math.max(60, Math.round(durationMs)),
      particles: makeParticles(kind, dir, intensity),
    };
    return new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setDusts(prev => [...prev, entry]);
    });
  }, []);

  const spawnDecor = useCallback((
    col: number, row: number, kind: DecorEntry['kind'], delayMs: number, durationMs: number, impactAtMs = 0,
  ): Promise<void> => {
    const entry: DecorEntry = {
      id: ++idRef.current,
      col,
      row,
      kind,
      delayMs: Math.max(0, Math.round(delayMs)),
      durationMs: Math.max(100, Math.round(durationMs)),
      impactAtMs: Math.max(0, Math.round(impactAtMs)),
      cracks: kind === 'crater' ? craterCracks() : undefined,
    };
    return new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setDecors(prev => [...prev, entry]);
    });
  }, []);

  // Physical capture reactions (everything but the classic 'blast'). The real
  // victim is hidden for the move's lifetime, like the blast path.
  const spawnVictim = useCallback((
    moveId: number, square: Square, effect: Exclude<CaptureEffect, 'blast'>, dir: [number, number],
  ): Promise<void> | null => {
    const { pieces, asWhite } = boardStateRef.current;
    const victim = pieces.get(square);
    if (!victim) return null;
    const el = getPieceElementRef.current(square);
    if (el) {
      el.style.opacity = '0';
      hiddenVictimsRef.current.set(moveId, square);
    }
    const [col, row] = squareColRow(square, asWhite);
    const side: 1 | -1 = Math.abs(dir[0]) > 0.01 ? (dir[0] > 0 ? 1 : -1) : (col < 4 ? -1 : 1);
    // A drop has no sideways momentum: the victim falls away from the centre.
    const push: [number, number] = dir[0] === 0 && dir[1] === 0 ? [side, 0] : dir;
    const durationMs = VICTIM_MS[effect];
    const entry: VictimEntry = {
      id: ++idRef.current,
      pieceKey: `${victim.color}${victim.role.toUpperCase()}`,
      col,
      row,
      effect,
      side,
      dir: push,
      durationMs,
      shatter: effect === 'shatter' ? makeShatter(7, dir, (durationMs / 1000) * 0.93) : undefined,
    };
    const fx: Promise<void>[] = [new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setVictims(prev => [...prev, entry]);
    })];
    if (effect === 'dissolve') fx.push(spawnDust(col, row, 'ash', push));
    // Dust where the toppled piece slaps the board; a scuff where the shoved one starts sliding.
    if (effect === 'topple') fx.push(spawnDust(col + push[0] * 0.2, row + push[1] * 0.2, 'ring', push, 0.55, durationMs * 0.38));
    if (effect === 'knockback') fx.push(spawnDust(col, row, 'wake', push, 1.2));
    return Promise.all(fx).then(() => undefined);
  }, [spawnDust]);

  // Effects a path style plays before touchdown, timed off the approach.
  const schedulePlanFx = useCallback((entry: MoveEntry, approachMs: number): Promise<void>[] => {
    const o = entry.opts;
    const fx: Promise<void>[] = [];
    if (o.plan === 'charge') {
      const [cx, cy] = entry.corner ?? [(entry.fromCol + entry.toCol) / 2, (entry.fromRow + entry.toRow) / 2];
      fx.push(spawnDust(cx, cy, 'ring', entry.dir, 0.55, approachMs * CHARGE_CORNER_AT));
    } else if (o.plan === 'ram') {
      fx.push(spawnDust(entry.fromCol, entry.fromRow, 'wake', entry.dir, 0.8, approachMs * 0.24));
      for (const w of ramWake({
        style: 'ram', fromCol: entry.fromCol, fromRow: entry.fromRow, toCol: entry.toCol, toRow: entry.toRow,
        corner: null, height: 0, peakScale: 1,
      })) {
        fx.push(spawnDust(w.x, w.y, 'wake', entry.dir, 1, approachMs * w.t));
      }
    } else if (o.plan === 'sacrifice') {
      // The altar: the board dims and a shaft of warm light opens over the
      // target square while the piece rises; embers gather beneath it during
      // the hang; on the offering the dimming deepens, then lifts.
      const lightAt = approachMs * 0.2;
      const toImpact = approachMs - lightAt;
      fx.push(spawnDecor(entry.toCol, entry.toRow, 'veil', lightAt, toImpact + 1350, toImpact));
      fx.push(spawnDecor(entry.toCol, entry.toRow, 'shaft', lightAt, toImpact + 700, toImpact));
      const gatherAt = approachMs * 0.48;
      fx.push(spawnDust(entry.toCol, entry.toRow, 'gather', [0, 0], 1, gatherAt, approachMs - gatherAt - 160));
    }
    return fx;
  }, [spawnDust, spawnDecor]);

  // Fired the instant the approach animation finishes — the piece is
  // touching the square on this exact frame.
  const runImpact = useCallback((entry: MoveEntry): Promise<void>[] => {
    const o = entry.opts;
    const fx: Promise<void>[] = [];
    o.onImpact?.();
    const capturing = o.victimBlast && boardStateRef.current.pieces.has(entry.victimSquare);
    if (o.impactShake && (!o.shakeOnCaptureOnly || capturing)) {
      onImpactShakeRef.current?.({ intensity: o.impactShake.intensity, durationMs: o.impactShake.durationMs });
    }
    if (o.victimBlast) {
      const victim = o.captureEffect === 'blast'
        ? spawnVictimBlast(entry.id, entry.victimSquare)
        : spawnVictim(entry.id, entry.victimSquare, o.captureEffect, entry.dir);
      if (victim) fx.push(victim);
    }
    if (o.flash) {
      fx.push(spawnFlash(entry.toCol, entry.toRow, o.flashColor));
    }
    if (o.dust) {
      const amount = o.plan === 'thunder' ? 1.5 : o.plan === 'rookLift' ? 1.15 : 1;
      fx.push(spawnDust(entry.toCol, entry.toRow, 'ring', entry.dir, amount));
    }
    if (o.debris) fx.push(spawnDust(entry.toCol, entry.toRow, 'debris', entry.dir));
    if (o.decor) fx.push(spawnDecor(entry.toCol, entry.toRow, o.decor, 0, DECOR_MS[o.decor]));
    if (o.sparkles || o.shockwave) {
      fx.push(spawnBurst(entry.toSquare, {
        kind: o.sparkles && o.shockwave ? 'both' : o.sparkles ? 'sparkles' : 'shockwave',
        color: o.glowMaxPx > 0 ? o.glowColor : undefined,
      }));
    }
    if (o.badge) {
      fx.push(spawnBadge(entry.toSquare, {
        text: o.badge,
        background: o.badgeColor,
        durationMs: MOVE_BADGE_DURATION_MS,
      }));
    }
    return fx;
  }, [spawnVictimBlast, spawnVictim, spawnFlash, spawnBurst, spawnBadge, spawnDust, spawnDecor]);

  const startMoveAnimation = useCallback((wrapper: HTMLDivElement, entry: MoveEntry) => {
    moveElsRef.current.set(entry.id, wrapper);
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    const hero = wrapper.querySelector<HTMLElement>('[data-cine-hero]');
    if (!hero || !canAnimate(hero)) {
      entry.opts.onImpact?.();
      finishMove(entry);
      return;
    }

    const o = entry.opts;
    const anims: Animation[] = [];

    if (o.reduced) {
      const glide = hero.animate(buildReducedGlideKeyframes(entry), {
        duration: o.durationMs, fill: 'forwards',
      });
      animationsRef.current.set(entry.id, [glide]);
      waitForAnimation(glide, o.durationMs).then(() => finishMove(entry));
      return;
    }

    const approachMs = Math.max(50, Math.round(o.durationMs * o.landStart));
    const settleMs = Math.max(50, o.durationMs - approachMs);
    const tailWaits: Promise<void>[] = [];

    const posApproach = hero.animate(approachPositionKeyframes(entry), {
      duration: approachMs, easing: 'linear', fill: 'forwards',
    });
    anims.push(posApproach);

    const attitude = hero.firstElementChild?.firstElementChild;
    if (attitude && canAnimate(attitude)) {
      const attApproach = attitude.animate(approachAttitudeKeyframes(entry), {
        duration: approachMs, easing: 'linear', fill: 'forwards',
      });
      anims.push(attApproach);
      tailWaits.push(waitForAnimation(attApproach, approachMs));
    }

    const ghosts = wrapper.querySelectorAll<HTMLElement>('[data-cine-trail]');
    ghosts.forEach((ghost, i) => {
      if (!canAnimate(ghost)) return;
      const delay = (i + 1) * TRAIL_GAP_MS;
      const peak = 0.32 * (1 - i / (ghosts.length + 1));
      const posGhost = ghost.animate(approachPositionKeyframes(entry), {
        duration: approachMs, delay, easing: 'linear', fill: 'both',
      });
      const fade = ghost.animate(
        [
          { opacity: 0, offset: 0 },
          { opacity: peak, offset: Math.min(0.35, o.liftEnd / o.landStart + 0.12) },
          { opacity: peak * 0.7, offset: 0.85 },
          { opacity: 0, offset: 1 },
        ],
        { duration: approachMs, delay, easing: 'linear', fill: 'both' },
      );
      anims.push(posGhost, fade);
      tailWaits.push(waitForAnimation(posGhost, approachMs + delay));
      // Ghosts replay the hero's spin and lift (transform only, no glow
      // filter), so the echo stays attached to the piece through the turn
      // instead of trailing as a small flat copy.
      const ghostAtt = ghost.querySelector<HTMLElement>('[data-cine-trail-att]');
      if (ghostAtt && canAnimate(ghostAtt)) {
        anims.push(ghostAtt.animate(approachAttitudeKeyframes(entry, null), {
          duration: approachMs, delay, easing: 'linear', fill: 'both',
        }));
      }
    });

    // Contact shadow: rides the ground projection of the flight path, then
    // spreads under the landing squash and fades before the handoff.
    const shadow = wrapper.querySelector<HTMLElement>('[data-cine-shadow]');
    const blob = shadow?.firstElementChild as HTMLElement | null | undefined;
    if (shadow && blob && canAnimate(shadow) && canAnimate(blob)) {
      anims.push(
        shadow.animate(approachPositionKeyframes(entry, true), {
          duration: approachMs, easing: 'linear', fill: 'forwards',
        }),
        blob.animate(approachShadowKeyframes(entry), {
          duration: approachMs, easing: 'linear', fill: 'forwards',
        }),
      );
    }

    animationsRef.current.set(entry.id, anims);
    const preFx = o.plan ? schedulePlanFx(entry, approachMs) : [];

    waitForAnimation(posApproach, approachMs).then(() => {
      // Cleared mid-flight: clearCinematics already resolved the caller.
      if (!animationsRef.current.has(entry.id) || finishedRef.current.has(entry.id)) return;

      const fxWaits = [...preFx, ...runImpact(entry)];

      // Inertia: a charging piece slides a touch past the square and eases back.
      if (o.overshoot > 0 && (entry.dir[0] !== 0 || entry.dir[1] !== 0)) {
        const rest = positionTransform(entry.toCol, entry.toRow);
        anims.push(hero.animate([
          { offset: 0, transform: rest, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
          {
            offset: 0.3,
            transform: positionTransform(
              r4(entry.toCol + entry.dir[0] * o.overshoot), r4(entry.toRow + entry.dir[1] * o.overshoot),
            ),
            easing: 'cubic-bezier(0.45, 0, 0.3, 1)',
          },
          { offset: 0.78, transform: rest },
          { offset: 1, transform: rest },
        ], { duration: settleMs, easing: 'linear', fill: 'forwards' }));
      }

      // One specular glint across the piece at rest: a warm silhouette copy
      // revealed through a narrow travelling mask band.
      const glint = wrapper.querySelector<HTMLElement>('[data-cine-glint]');
      if (o.glint && glint && canAnimate(glint)) {
        const delay = Math.round(Math.min(180, settleMs * 0.18));
        const dur = Math.max(160, Math.min(640, settleMs - delay - 30));
        const sweep = glint.animate([
          { offset: 0, opacity: 0, maskPosition: '100% 0%', webkitMaskPosition: '100% 0%' } as Keyframe,
          { offset: 0.3, opacity: 0.85 },
          { offset: 0.75, opacity: 0.6 },
          { offset: 1, opacity: 0, maskPosition: '0% 0%', webkitMaskPosition: '0% 0%' } as Keyframe,
        ], { duration: dur, delay, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'both' });
        anims.push(sweep);
        tailWaits.push(waitForAnimation(sweep, dur + delay));
      }

      if (attitude && canAnimate(attitude)) {
        const settle = attitude.animate(settleAttitudeKeyframes(entry), {
          duration: settleMs, easing: 'linear', fill: 'forwards',
        });
        anims.push(settle);
        tailWaits.push(waitForAnimation(settle, settleMs));
      }
      if (blob && canAnimate(blob)) {
        anims.push(blob.animate(buildSettleShadowKeyframes(entry), {
          duration: settleMs, easing: 'linear', fill: 'forwards',
        }));
      }

      Promise.all([...tailWaits, ...fxWaits]).then(() => finishMove(entry));
    });
  }, [finishMove, runImpact, schedulePlanFx]);

  const startVictimAnimation = useCallback((container: HTMLDivElement, entry: VictimEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);
    const anims: Animation[] = [];
    const waits: Promise<void>[] = [];
    const d = entry.durationMs;
    const track = (el: Element | null, frames: Keyframe[], opts: KeyframeAnimationOptions) => {
      if (!el || !canAnimate(el)) return;
      const anim = el.animate(frames, { duration: d, easing: 'linear', fill: 'both', ...opts });
      anims.push(anim);
      waits.push(waitForAnimation(anim, ((opts.duration as number) ?? d) + ((opts.delay as number) ?? 0)));
    };
    if (entry.effect === 'shatter' && entry.shatter) {
      const shardEls = container.querySelectorAll<HTMLElement>('[data-cine-shard]');
      entry.shatter.shards.forEach((shard, i) => track(shardEls[i] ?? null, shardFrames(shard), {}));
      // Hairline cracks flash across the piece on the impact frame, then the
      // shards separate along them.
      track(container.querySelector('[data-cine-cracks]'), [
        { offset: 0, opacity: 1 },
        { offset: 0.06, opacity: 1 },
        { offset: 0.16, opacity: 0 },
        { offset: 1, opacity: 0 },
      ], {});
    } else {
      const frames = entry.effect === 'topple'
        ? toppleFrames(entry.side, entry.dir)
        : entry.effect === 'knockback' ? knockbackFrames(entry.side, entry.dir) : dissolveFrames();
      track(container.querySelector('[data-cine-victim]'), frames, {});
      if (entry.effect !== 'dissolve') {
        // The contact shadow lengthens as the piece goes down on its side.
        const k = entry.effect === 'topple' ? 58 : 120;
        track(container.querySelector('[data-cine-victim-shadow]'), [
          { offset: 0, transform: 'translate(0%, 0%) scaleX(1)', opacity: 0.55 },
          { offset: 0.4, transform: `translate(${(entry.dir[0] * k * 0.35 + entry.side * 18).toFixed(1)}%, ${(entry.dir[1] * k * 0.35).toFixed(1)}%) scaleX(1.7)`, opacity: 0.5 },
          { offset: 1, transform: `translate(${(entry.dir[0] * k + entry.side * 24).toFixed(1)}%, ${(entry.dir[1] * k).toFixed(1)}%) scaleX(1.8)`, opacity: 0 },
        ], { easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' });
      }
    }
    if (anims.length === 0) {
      finishVictim(entry);
      return;
    }
    animationsRef.current.set(entry.id, anims);
    Promise.all(waits).then(() => finishVictim(entry));
  }, [finishVictim]);

  const startDustAnimation = useCallback((container: HTMLDivElement, entry: DustEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);
    const anims: Animation[] = [];
    const waits: Promise<void>[] = [];
    const els = container.querySelectorAll<HTMLElement>('[data-cine-dust-p]');
    entry.particles.forEach((p, i) => {
      const el = els[i];
      if (!el || !canAnimate(el)) return;
      const duration = entry.durationMs ?? p.durationMs;
      const delay = entry.delayMs + p.delayMs;
      const anim = el.animate(p.frames, { duration, delay, easing: 'linear', fill: 'both' });
      anims.push(anim);
      waits.push(waitForAnimation(anim, duration + delay));
    });
    if (anims.length === 0) {
      finishDust(entry);
      return;
    }
    animationsRef.current.set(entry.id, anims);
    Promise.all(waits).then(() => finishDust(entry));
  }, [finishDust]);

  const startDecorAnimation = useCallback((container: HTMLDivElement, entry: DecorEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);
    const anims: Animation[] = [];
    const waits: Promise<void>[] = [];
    const d = entry.durationMs;
    const at = (ms: number) => clamp(ms / d, 0, 1);
    const play = (el: Element | null | undefined, frames: Keyframe[], delayMs = 0, duration = d) => {
      if (!el || !canAnimate(el)) return;
      const anim = el.animate(monotonic(frames), {
        duration, delay: entry.delayMs + delayMs, easing: 'linear', fill: 'both',
      });
      anims.push(anim);
      waits.push(waitForAnimation(anim, duration + entry.delayMs + delayMs));
    };
    const rings = container.querySelectorAll<HTMLElement>('[data-decor-ring]');
    const pool = container.querySelector<HTMLElement>('[data-decor-pool]');
    if (entry.kind === 'whisper') {
      // A whisper-thin gold ring breathes out across the square and is gone.
      play(rings[0], [
        { offset: 0, transform: 'scale(0.42)', opacity: 0, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
        { offset: 0.14, transform: 'scale(0.58)', opacity: 0.95, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        { offset: 1, transform: 'scale(1)', opacity: 0 },
      ]);
      play(pool, [
        { offset: 0, opacity: 0, easing: EASE_RECOVER },
        { offset: 0.18, opacity: 0.55, easing: EASE_FLIGHT },
        { offset: 1, opacity: 0 },
      ]);
    } else if (entry.kind === 'gold') {
      // Gold-leaf rings ripple out across the 3x3 zone, stately and slow.
      rings.forEach((ring, i) => play(ring, [
        { offset: 0, transform: `scale(${i === 0 ? 0.16 : 0.2})`, opacity: 0, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
        { offset: 0.1, transform: `scale(${i === 0 ? 0.3 : 0.32})`, opacity: i === 0 ? 1 : 0.85, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        { offset: 1, transform: 'scale(1)', opacity: 0 },
      ], i * 150, d - i * 150));
      play(pool, [
        { offset: 0, opacity: 0, easing: EASE_RECOVER },
        { offset: 0.1, opacity: 1, easing: EASE_FLIGHT },
        { offset: 1, opacity: 0 },
      ]);
    } else if (entry.kind === 'crater') {
      // The board takes the hit: a scorched dent opens with a lip of light,
      // hairline cracks run out through the wood, then both settle away.
      play(container.querySelector('[data-decor-scorch]'), [
        { offset: 0, transform: 'scale(0.6)', opacity: 0, easing: 'cubic-bezier(0.1, 0.9, 0.2, 1)' },
        { offset: 0.06, transform: 'scale(1)', opacity: 1 },
        { offset: 0.5, transform: 'scale(1.02)', opacity: 0.85, easing: EASE_FLIGHT },
        { offset: 1, transform: 'scale(1.04)', opacity: 0 },
      ]);
      play(container.querySelector('[data-decor-cracks]'), [
        { offset: 0, transform: 'scale(0.4)', opacity: 0, easing: 'cubic-bezier(0.1, 0.9, 0.2, 1)' },
        { offset: 0.07, transform: 'scale(1)', opacity: 1 },
        { offset: 0.55, transform: 'scale(1)', opacity: 0.8, easing: EASE_FLIGHT },
        { offset: 1, transform: 'scale(1)', opacity: 0 },
      ]);
    } else if (entry.kind === 'shaft') {
      const hit = entry.impactAtMs;
      play(container.querySelector('[data-decor-beam]'), [
        { offset: 0, transform: 'scaleX(0.2)', opacity: 0, easing: EASE_RECOVER },
        { offset: at(Math.min(hit, 520)), transform: 'scaleX(1)', opacity: 1 },
        { offset: at(hit), transform: 'scaleX(1)', opacity: 1, easing: EASE_FLIGHT },
        { offset: at(hit + 140), transform: 'scaleX(1.06)', opacity: 1, easing: EASE_FLIGHT },
        { offset: 1, transform: 'scaleX(0.6)', opacity: 0 },
      ]);
      play(pool, [
        { offset: 0, opacity: 0, transform: 'scale(0.7)', easing: EASE_RECOVER },
        { offset: at(Math.min(hit, 600)), opacity: 0.75, transform: 'scale(1)' },
        { offset: at(hit), opacity: 0.8, transform: 'scale(1)', easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
        { offset: at(hit + 120), opacity: 1, transform: 'scale(1.12)', easing: EASE_FLIGHT },
        { offset: 1, opacity: 0, transform: 'scale(1.2)' },
      ]);
    } else {
      // veil: the room dims as the offering is made, deepens on contact (the
      // price is paid), then the light returns.
      const hit = entry.impactAtMs;
      play(container.querySelector('[data-decor-veil]'), [
        { offset: 0, opacity: 0, easing: EASE_FLIGHT },
        { offset: at(Math.min(hit, 520)), opacity: 0.26 },
        { offset: at(hit), opacity: 0.26, easing: 'cubic-bezier(0.3, 0, 0.3, 1)' },
        { offset: at(hit + 320), opacity: 0.52 },
        { offset: at(hit + 680), opacity: 0.52, easing: 'cubic-bezier(0.45, 0, 0.55, 1)' },
        { offset: 1, opacity: 0 },
      ]);
    }
    if (anims.length === 0) {
      finishDecor(entry);
      return;
    }
    animationsRef.current.set(entry.id, anims);
    Promise.all(waits).then(() => finishDecor(entry));
  }, [finishDecor]);

  const startBurstAnimation = useCallback((container: HTMLDivElement, entry: BurstEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    const anims: Animation[] = [];
    const waits: Promise<void>[] = [];

    if (entry.kind !== 'sparkles') {
      // Two rings: a crisp leading edge and a soft pressure wave trailing it.
      const rings: Array<[HTMLElement | null, number, number]> = [
        [container.querySelector<HTMLElement>('[data-burst-ring]'), 0, SHOCKWAVE_DURATION_MS],
        [container.querySelector<HTMLElement>('[data-burst-wave]'), 50, SHOCKWAVE_DURATION_MS + 120],
      ];
      for (const [ring, delay, duration] of rings) {
        if (!ring || !canAnimate(ring)) continue;
        const anim = ring.animate(
          [
            { transform: 'scale(0.25)', opacity: 0, offset: 0, easing: 'cubic-bezier(0.2, 0, 0.4, 1)' },
            { transform: 'scale(0.55)', opacity: 1, offset: 0.08, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
            { transform: 'scale(2.4)', opacity: 0, offset: 1 },
          ],
          { duration, delay, easing: 'linear', fill: 'both' },
        );
        anims.push(anim);
        waits.push(waitForAnimation(anim, duration + delay));
      }
    }
    if (entry.kind !== 'shockwave') {
      const els = container.querySelectorAll<HTMLElement>('[data-burst-p]');
      entry.particles.forEach((p, i) => {
        const el = els[i];
        if (!el || !canAnimate(el)) return;
        // A touch of gravity: sparks arc down as they slow.
        const g = 22;
        const at = (k: number, drop: number) => `translate(${(p.dx * k).toFixed(2)}%, ${(p.dy * k + g * drop).toFixed(2)}%)`;
        const frames: Keyframe[] = p.kind === 'ember'
          ? [
              // Embers point along their velocity and shorten as they slow:
              // launched as a long streak, burned out as a spark.
              { transform: `${at(0, 0)} rotate(${p.angleDeg}deg) scaleX(0.3)`, opacity: 1, offset: 0, easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)' },
              { transform: `${at(0.4, 0.02)} rotate(${p.angleDeg}deg) scaleX(1)`, opacity: 1, offset: 0.14, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' },
              { transform: `${at(0.86, 0.35)} rotate(${p.angleDeg + 8}deg) scaleX(0.45)`, opacity: 0.85, offset: 0.6, easing: 'cubic-bezier(0.4, 0, 0.7, 1)' },
              { transform: `${at(1, 1)} rotate(${p.angleDeg + 14}deg) scaleX(0.08)`, opacity: 0, offset: 1 },
            ]
          : [
              // Stars twinkle: flare, dip, flare again, then wink out.
              { transform: `${at(0, 0)} rotate(0deg) scale(0)`, opacity: 1, offset: 0, easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)' },
              { transform: `${at(0.5, 0.03)} rotate(${p.rotateDeg * 0.35}deg) scale(1.2)`, opacity: 1, offset: 0.2, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
              { transform: `${at(0.74, 0.15)} rotate(${p.rotateDeg * 0.55}deg) scale(0.5)`, opacity: 0.75, offset: 0.42, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
              { transform: `${at(0.9, 0.45)} rotate(${p.rotateDeg * 0.8}deg) scale(1)`, opacity: 1, offset: 0.66, easing: 'cubic-bezier(0.4, 0, 0.7, 1)' },
              { transform: `${at(1, 1)} rotate(${p.rotateDeg}deg) scale(0)`, opacity: 0, offset: 1 },
            ];
        const anim = el.animate(frames, {
          duration: entry.durationMs, delay: p.delayMs, easing: 'linear', fill: 'both',
        });
        anims.push(anim);
        waits.push(waitForAnimation(anim, entry.durationMs + p.delayMs));
      });
    }

    if (anims.length === 0) {
      finishBurst(entry);
      return;
    }
    animationsRef.current.set(entry.id, anims);
    Promise.all(waits).then(() => finishBurst(entry));
  }, [finishBurst]);

  const startBadgeAnimation = useCallback((el: HTMLElement, entry: BadgeEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    if (!canAnimate(el)) {
      finishBadge(entry);
      return;
    }

    const duration = entry.durationMs;
    const pop = Math.min(0.4, 350 / duration);
    const fadeStart = Math.max(pop, 1 - 300 / duration);
    const anim = el.animate(
      [
        { transform: 'scale(0)', opacity: 0, offset: 0, easing: 'cubic-bezier(0.28, 1.18, 0.5, 1)' },
        { transform: 'scale(1.25)', opacity: 1, offset: pop * 0.6 },
        { transform: 'scale(0.95)', opacity: 1, offset: pop * 0.85 },
        { transform: 'scale(1)', opacity: 1, offset: pop },
        { transform: 'scale(1)', opacity: 1, offset: fadeStart },
        { transform: 'scale(0.85)', opacity: 0, offset: 1 },
      ],
      { duration, easing: 'ease-out', fill: 'forwards' },
    );
    animationsRef.current.set(entry.id, [anim]);
    waitForAnimation(anim, duration).then(() => finishBadge(entry));
  }, [finishBadge]);

  const startBlastAnimation = useCallback((el: HTMLElement, entry: BlastEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    if (!canAnimate(el)) {
      finishBlast(entry);
      return;
    }
    const anim = el.animate(
      [
        { transform: 'translate(0%, 0%) rotate(0deg) scale(1)', opacity: 1, offset: 0 },
        {
          transform: `translate(${entry.dxPct * 0.5}%, ${entry.risePct}%) rotate(${entry.rotateDeg * 0.45}deg) scale(0.8)`,
          opacity: 0.95,
          offset: 0.4,
        },
        {
          transform: `translate(${entry.dxPct}%, ${entry.risePct * 0.15}%) rotate(${entry.rotateDeg}deg) scale(0.25)`,
          opacity: 0,
          offset: 1,
        },
      ],
      { duration: entry.durationMs, easing: 'cubic-bezier(0.3, 0.5, 0.5, 1)', fill: 'forwards' },
    );
    animationsRef.current.set(entry.id, [anim]);
    waitForAnimation(anim, entry.durationMs).then(() => finishBlast(entry));
  }, [finishBlast]);

  const startFlashAnimation = useCallback((el: HTMLElement, entry: FlashEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    const bloom = el.querySelector<HTMLElement>('[data-flash-bloom]');
    if (!bloom || !canAnimate(bloom)) {
      finishFlash(entry);
      return;
    }
    const d = entry.durationMs;
    // Light, not haze: a near-instant attack, then an exponential-looking
    // decay (a steep bezier on one long segment) while the bloom keeps
    // expanding, so the hit flares and dissipates instead of fading evenly.
    const anim = bloom.animate(
      [
        { opacity: 0, transform: 'scale(0.55)', offset: 0, easing: 'cubic-bezier(0.2, 0, 0.4, 1)' },
        { opacity: 1, transform: 'scale(0.9)', offset: 0.07, easing: 'cubic-bezier(0.05, 0.7, 0.1, 1)' },
        { opacity: 0, transform: 'scale(1.18)', offset: 1 },
      ],
      { duration: d, easing: 'linear', fill: 'forwards' },
    );
    const anims: Animation[] = [anim];
    // Anamorphic streak through the impact point: the broadcast-lens tell.
    const streak = el.querySelector<HTMLElement>('[data-flash-streak]');
    if (streak && canAnimate(streak)) {
      anims.push(streak.animate(
        [
          { opacity: 0, transform: 'scaleX(0.15) scaleY(1.4)', offset: 0, easing: 'cubic-bezier(0.2, 0, 0.4, 1)' },
          { opacity: 0.95, transform: 'scaleX(0.75) scaleY(1)', offset: 0.08, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
          { opacity: 0, transform: 'scaleX(1.25) scaleY(0.35)', offset: 1 },
        ],
        { duration: Math.round(d * 0.9), easing: 'linear', fill: 'forwards' },
      ));
    }
    animationsRef.current.set(entry.id, anims);
    waitForAnimation(anim, d).then(() => finishFlash(entry));
  }, [finishFlash]);

  const startConfettiAnimation = useCallback((container: HTMLDivElement, entry: ConfettiEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    const children = Array.from(container.children) as HTMLElement[];
    const anims: Animation[] = [];
    const waits: Promise<void>[] = [];
    // Air drag: each flake accelerates out of the launch, then settles at
    // terminal velocity — y(t) = t - (1 - e^(-kt)) / k, normalised. Sway is a
    // sine, and the end-over-end tumble (rotateX, no perspective) foreshortens
    // the flake the way real paper flickers as it falls.
    const k = 4;
    const norm = 1 - (1 - Math.exp(-k)) / k;
    const fallAt = (t: number) => (t - (1 - Math.exp(-k * t)) / k) / norm;
    const STEPS = 10;
    entry.flakes.forEach((f, i) => {
      const el = children[i];
      if (!el || !canAnimate(el)) return;
      const fall = (112 / f.hPct) * 100;
      const sway = (f.swayPct / f.wPct) * 100;
      const sway0 = Math.sin(f.phase);
      const frames: Keyframe[] = [];
      for (let j = 0; j <= STEPS; j++) {
        const t = j / STEPS;
        const x = sway * (Math.sin(f.phase + t * f.swayCycles * Math.PI * 2) - sway0);
        // Banking: a flake leans into its sway, like a leaf.
        const bank = Math.cos(f.phase + t * f.swayCycles * Math.PI * 2) * 18;
        frames.push({
          offset: t,
          transform: `translate(${x.toFixed(2)}%, ${(fall * fallAt(t)).toFixed(2)}%) `
            + `rotateZ(${(f.rotateDeg * t + bank).toFixed(1)}deg) rotateX(${(f.tumbleDeg * t).toFixed(1)}deg)`,
          opacity: t < 0.82 ? 1 : 1 - (t - 0.82) / 0.18,
        });
      }
      const anim = el.animate(frames, { duration: f.fallMs, delay: f.delayMs, easing: 'linear', fill: 'both' });
      anims.push(anim);
      waits.push(waitForAnimation(anim, f.fallMs + f.delayMs));
    });

    if (anims.length === 0) {
      finishConfetti(entry);
      return;
    }
    animationsRef.current.set(entry.id, anims);
    Promise.all(waits).then(() => finishConfetti(entry));
  }, [finishConfetti]);

  const startBannerAnimation = useCallback((el: HTMLElement, entry: BannerEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    if (!canAnimate(el)) {
      finishBanner(entry);
      return;
    }
    const duration = entry.durationMs;
    const popIn = Math.min(0.35, 520 / duration);
    const popInMs = duration * popIn;
    const holdEnd = Math.max(popIn, 1 - Math.min(0.3, 480 / duration));
    const anims: Animation[] = [];
    // The plate: settles in from a slight overscale, then a slow push-in
    // through the hold keeps it alive, and it lifts away on the way out.
    const anim = el.animate(
      [
        { transform: 'scale(1.12)', opacity: 0, offset: 0, easing: EASE_RECOVER },
        { transform: 'scale(1)', opacity: 1, offset: popIn * 0.8, easing: 'linear' },
        { transform: 'scale(1.025)', opacity: 1, offset: holdEnd, easing: 'cubic-bezier(0.5, 0, 0.75, 0)' },
        { transform: 'scale(1.07)', opacity: 0, offset: 1 },
      ],
      { duration, easing: 'linear', fill: 'forwards' },
    );
    anims.push(anim);

    // Tracking-in: letters start spread wide and collapse onto their final
    // spacing, outermost last. Done with per-letter translateX — animating
    // letter-spacing itself would re-layout the text on every frame.
    const letters = el.querySelectorAll<HTMLElement>('[data-banner-letter]');
    const center = (letters.length - 1) / 2;
    letters.forEach((letter, i) => {
      if (!canAnimate(letter)) return;
      const spread = center > 0 ? Math.abs(i - center) / center : 0;
      anims.push(letter.animate(
        [
          { transform: `translateX(${((i - center) * 0.3).toFixed(3)}em)`, opacity: 0, offset: 0 },
          { opacity: 1, offset: 0.4 },
          { transform: 'translateX(0em)', opacity: 1, offset: 1 },
        ],
        { duration: popInMs * 1.15, delay: spread * 70, easing: EASE_RECOVER, fill: 'both' },
      ));
    });

    el.querySelectorAll<HTMLElement>('[data-banner-rule]').forEach((rule) => {
      if (!canAnimate(rule)) return;
      anims.push(rule.animate(
        [{ transform: 'scaleX(0)', opacity: 0 }, { transform: 'scaleX(1)', opacity: 1 }],
        { duration: popInMs * 1.3, delay: popInMs * 0.2, easing: EASE_RECOVER, fill: 'both' },
      ));
    });

    const scrim = el.querySelector<HTMLElement>('[data-banner-scrim]');
    if (scrim && canAnimate(scrim)) {
      anims.push(scrim.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: popInMs, easing: EASE_FLIGHT, fill: 'both',
      }));
    }

    // Specular glint once the letters have landed: a window sweeps across
    // while its contents counter-translate, so a white-hot copy of the text
    // is revealed in place — a sweep clipped to the glyphs, transform only.
    const glint = el.querySelector<HTMLElement>('[data-banner-glint]');
    const glintInner = glint?.firstElementChild as HTMLElement | null | undefined;
    if (glint && glintInner && canAnimate(glint) && canAnimate(glintInner)) {
      const glintMs = Math.min(720, duration * 0.35);
      const glintDelay = popInMs + Math.min(120, duration * 0.06);
      const across = (100 / BANNER_GLINT_WINDOW).toFixed(3);
      const timing: KeyframeAnimationOptions = {
        duration: glintMs, delay: glintDelay, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'both',
      };
      anims.push(
        glint.animate([{ transform: 'translateX(-100%)' }, { transform: `translateX(${across}%)` }], timing),
        glintInner.animate(
          [{ transform: `translateX(${BANNER_GLINT_WINDOW * 100}%)` }, { transform: 'translateX(-100%)' }],
          timing,
        ),
      );
    }

    animationsRef.current.set(entry.id, anims);
    waitForAnimation(anim, duration).then(() => finishBanner(entry));
  }, [finishBanner]);

  const startPromotionAnimation = useCallback((container: HTMLDivElement, entry: PromoEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    const c = entry.color;
    const d = entry.durationMs;
    const anims: Animation[] = [];
    const waits: Promise<void>[] = [];

    const pillar = container.querySelector<HTMLElement>('[data-promo-pillar]');
    if (pillar && canAnimate(pillar)) {
      const anim = pillar.animate(
        [
          // The shaft opens vertically from the square, flares wide on the
          // morph flash, then narrows to a thread as it fades.
          { transform: 'scaleX(0.35) scaleY(0)', opacity: 0, offset: 0, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
          { transform: 'scaleX(0.8) scaleY(1)', opacity: 0.9, offset: 0.3, easing: 'cubic-bezier(0.3, 0, 0.7, 1)' },
          { transform: 'scaleX(1.15) scaleY(1.04)', opacity: 1, offset: 0.46, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
          { transform: 'scaleX(0.85) scaleY(1)', opacity: 0.8, offset: 0.7, easing: 'cubic-bezier(0.5, 0, 0.75, 0)' },
          { transform: 'scaleX(0.15) scaleY(1.02)', opacity: 0, offset: 1 },
        ],
        { duration: d, fill: 'forwards' },
      );
      anims.push(anim);
      waits.push(waitForAnimation(anim, d));
    }

    // Anticipation: motes of light are drawn into the square and arrive
    // just as the flash hits, so the morph reads as charged, not cut.
    container.querySelectorAll<HTMLElement>('[data-promo-mote]').forEach((mote, i) => {
      const m = entry.motes[i];
      if (!m || !canAnimate(mote)) return;
      const travel = Math.max(50, Math.round(d * 0.42) - m.delayMs);
      const anim = mote.animate(
        [
          { transform: `translate(${m.dx}%, ${m.dy}%) scale(0.4)`, opacity: 0, offset: 0, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
          { transform: `translate(${m.dx * 0.7}%, ${m.dy * 0.7}%) scale(1)`, opacity: 1, offset: 0.3, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
          { transform: 'translate(0%, 0%) scale(0.3)', opacity: 0.2, offset: 1 },
        ],
        { duration: travel, delay: m.delayMs, easing: 'linear', fill: 'both' },
      );
      anims.push(anim);
      waits.push(waitForAnimation(anim, travel + m.delayMs));
    });

    const ring = container.querySelector<HTMLElement>('[data-promo-ring]');
    if (ring && canAnimate(ring)) {
      const ringMs = Math.max(50, Math.round(d * 0.55));
      const anim = ring.animate(
        [
          { transform: 'scale(0.3)', opacity: 0.95, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
          { transform: 'scale(2.3)', opacity: 0 },
        ],
        { duration: ringMs, fill: 'forwards' },
      );
      anims.push(anim);
      waits.push(waitForAnimation(anim, ringMs));
    }

    const flash = container.querySelector<HTMLElement>('[data-promo-flash]');
    if (flash && canAnimate(flash)) {
      const anim = flash.animate(
        [
          { opacity: 0, offset: 0 },
          { opacity: 0, offset: 0.38 },
          { opacity: 0.6, offset: 0.46 },
          { opacity: 0, offset: 0.6 },
          { opacity: 0, offset: 1 },
        ],
        { duration: d, easing: 'ease-out', fill: 'forwards' },
      );
      anims.push(anim);
      waits.push(waitForAnimation(anim, d));
    }

    const oldPiece = container.querySelector<HTMLElement>('[data-promo-old]');
    if (oldPiece && canAnimate(oldPiece)) {
      const oldMs = Math.max(50, Math.round(d * 0.5));
      const anim = oldPiece.animate(
        [
          { transform: 'scaleX(1) scaleY(1) rotateZ(0deg)', opacity: 1, offset: 0, easing: 'ease-in' },
          { transform: 'scaleX(0.6) scaleY(0.6) rotateZ(90deg)', opacity: 0.6, offset: 0.45, easing: 'ease-in' },
          { transform: 'scaleX(0.15) scaleY(0.15) rotateZ(180deg)', opacity: 0, offset: 1 },
        ],
        { duration: oldMs, fill: 'forwards' },
      );
      anims.push(anim);
      waits.push(waitForAnimation(anim, oldMs));
    }

    const newPiece = container.querySelector<HTMLElement>('[data-promo-new]');
    if (newPiece && canAnimate(newPiece)) {
      const newDelay = Math.round(d * 0.28);
      const newMs = Math.max(50, d - newDelay);
      const anim = newPiece.animate(
        [
          { transform: 'scale(0) rotateY(0deg)', opacity: 0, filter: `drop-shadow(0 0 0px ${c})`, offset: 0, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
          { transform: 'scale(0.3) rotateY(180deg)', opacity: 0.5, filter: `drop-shadow(0 0 8px ${c})`, offset: 0.25, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
          { transform: 'scale(1.15) rotateY(540deg)', opacity: 1, filter: `drop-shadow(0 0 18px ${c})`, offset: 0.6, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
          { transform: 'scale(1) rotateY(720deg)', opacity: 1, filter: `drop-shadow(0 0 6px ${c})`, offset: 1 },
        ],
        { duration: newMs, delay: newDelay, fill: 'both' },
      );
      anims.push(anim);
      waits.push(waitForAnimation(anim, newMs + newDelay));
    }

    if (anims.length === 0) {
      finishPromo(entry);
      return;
    }
    animationsRef.current.set(entry.id, anims);
    Promise.all(waits).then(() => finishPromo(entry));
  }, [finishPromo]);

  /**
   * The king topples. It pivots on its base like a real piece being tipped
   * over: a moment of tension, then gravity takes it, then it thuds flat and
   * kicks up dust. Timing is split 18% tension / 52% fall / 30% settle.
   */
  const startCheckmateAnimation = useCallback((container: HTMLDivElement, entry: CheckmateEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    const total = entry.durationMs;
    const waits: Promise<void>[] = [];
    const anims: Animation[] = [];
    const d = entry.dir;

    const piece = container.querySelector<HTMLElement>('[data-mate-piece]');
    if (piece && canAnimate(piece)) {
      // transformOrigin is the base of the piece, so rotateZ reads as tipping
      // rather than spinning about the middle.
      const fall = piece.animate(
        [
          { transform: 'rotateZ(0deg) translateY(0px)', offset: 0, easing: 'cubic-bezier(0.3, 0, 0.7, 0.2)' },
          // Rock back very slightly against the fall — the beat that sells it.
          { transform: `rotateZ(${-d * 4}deg) translateY(0px)`, offset: 0.18, easing: EASE_GRAVITY },
          // Gravity: most of the arc happens in the last third of the fall.
          { transform: `rotateZ(${d * 46}deg) translateY(0px)`, offset: 0.5, easing: 'cubic-bezier(0.6, 0, 0.9, 0.4)' },
          { transform: `rotateZ(${d * 88}deg) translateY(0px)`, offset: CHECKMATE_THUD_AT, easing: EASE_RECOVER },
          // Bounce once off the board, small and damped.
          { transform: `rotateZ(${d * 80}deg) translateY(-2%)`, offset: 0.79, easing: 'cubic-bezier(0.4, 0, 0.8, 0.5)' },
          { transform: `rotateZ(${d * 86}deg) translateY(0px)`, offset: 0.88, easing: EASE_RECOVER },
          { transform: `rotateZ(${d * 84}deg) translateY(0px)`, offset: 1 },
        ],
        { duration: total, easing: 'linear', fill: 'forwards' },
      );
      anims.push(fall);
      waits.push(waitForAnimation(fall, total));
    }

    const dust = container.querySelector<HTMLElement>('[data-mate-dust]');
    if (dust && canAnimate(dust)) {
      const dustMs = Math.round(total * 0.34);
      const a = dust.animate(
        [
          { transform: `translateX(${d * 8}%) scale(0.3)`, opacity: 0, offset: 0, easing: 'ease-out' },
          { transform: `translateX(${d * 26}%) scale(0.9)`, opacity: 0.5, offset: 0.35, easing: 'ease-out' },
          { transform: `translateX(${d * 44}%) scale(1.35)`, opacity: 0, offset: 1 },
        ],
        { duration: dustMs, delay: Math.round(total * 0.68), easing: 'linear', fill: 'both' },
      );
      anims.push(a);
      waits.push(waitForAnimation(a, dustMs + total * 0.68));
    }

    const dim = container.querySelector<HTMLElement>('[data-mate-dim]');
    if (dim && canAnimate(dim)) {
      const a = dim.animate(
        [
          { opacity: 0, offset: 0, easing: EASE_FLIGHT },
          { opacity: 1, offset: 0.7 },
          { opacity: 1, offset: 1 },
        ],
        { duration: total, easing: 'linear', fill: 'forwards' },
      );
      anims.push(a);
    }

    animationsRef.current.set(entry.id, anims);
    if (waits.length === 0) {
      finishCheckmate(entry);
      return;
    }
    Promise.all(waits).then(() => finishCheckmate(entry));
  }, [finishCheckmate]);

  /** Annotations animate in once, then persist until cleared. */
  const startAnnotationAnimation = useCallback((container: HTMLDivElement, entry: AnnotationEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);
    if (!canAnimate(container)) return;
    if (entry.reduced) {
      container.style.opacity = '1';
      return;
    }
    const frames: Keyframe[] = entry.enter === 'fade'
      ? [{ opacity: 0 }, { opacity: 1 }]
      : entry.enter === 'rise'
        ? [
            { transform: 'translateY(35%)', opacity: 0, easing: EASE_RECOVER },
            { transform: 'translateY(0)', opacity: 1 },
          ]
        : [
            { transform: 'scale(0.7)', opacity: 0, easing: 'cubic-bezier(0.28, 1.18, 0.5, 1)' },
            { transform: 'scale(1)', opacity: 1 },
          ];
    const anim = container.animate(frames, {
      duration: ANNOTATION_ENTER_MS, easing: 'linear', fill: 'forwards',
    });
    animationsRef.current.set(entry.id, [anim]);
  }, []);

  const startImplodeAnimation = useCallback((container: HTMLDivElement, entry: ImplodeEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    const d = entry.durationMs;
    const anims: Animation[] = [];
    const waits: Promise<void>[] = [];

    const rings = container.querySelectorAll<HTMLElement>('[data-implode-ring]');
    rings.forEach((ringEl, i) => {
      if (!canAnimate(ringEl)) return;
      const dir = i % 2 === 0 ? 1 : -1;
      const ringDelay = i * Math.round(d * 0.08);
      const anim = ringEl.animate(
        [
          { transform: `scale(1.6) rotateZ(0deg)`, opacity: 0, offset: 0, easing: 'cubic-bezier(0.42, 0, 0.58, 1)' },
          { transform: `scale(1.3) rotateZ(${dir * 90}deg)`, opacity: 0.7, offset: 0.2, easing: 'cubic-bezier(0.42, 0, 0.58, 1)' },
          { transform: `scale(1) rotateZ(${dir * 200}deg)`, opacity: 0.9, offset: 0.5, easing: 'cubic-bezier(0.55, 0, 0.7, 0.6)' },
          { transform: `scale(0) rotateZ(${dir * 360}deg)`, opacity: 0, offset: 1 },
        ],
        { duration: d - ringDelay, delay: ringDelay, fill: 'forwards' },
      );
      anims.push(anim);
      waits.push(waitForAnimation(anim, d));
    });

    const core = container.querySelector<HTMLElement>('[data-implode-core]');
    if (core && canAnimate(core)) {
      const anim = core.animate(
        [
          { transform: 'scale(0)', opacity: 0, offset: 0, easing: 'cubic-bezier(0.42, 0, 0.58, 1)' },
          { transform: 'scale(0.6)', opacity: 0.7, offset: 0.35, easing: 'cubic-bezier(0.42, 0, 0.58, 1)' },
          { transform: 'scale(1.4)', opacity: 0.95, offset: 0.7, easing: 'ease-in' },
          { transform: 'scale(0)', opacity: 0, offset: 1 },
        ],
        { duration: d, fill: 'forwards' },
      );
      anims.push(anim);
      waits.push(waitForAnimation(anim, d));
    }

    const piece = container.querySelector<HTMLElement>('[data-implode-piece]');
    if (piece && canAnimate(piece)) {
      const anim = piece.animate(
        [
          { transform: 'scaleX(1) scaleY(1) rotateZ(0deg)', opacity: 1, offset: 0, easing: 'cubic-bezier(0.42, 0, 0.58, 1)' },
          { transform: 'scaleX(0.8) scaleY(0.85) rotateZ(150deg)', opacity: 0.95, offset: 0.25, easing: 'cubic-bezier(0.55, 0, 0.7, 0.6)' },
          { transform: 'scaleX(0.4) scaleY(0.5) rotateZ(420deg)', opacity: 0.7, offset: 0.6, easing: 'cubic-bezier(0.55, 0, 0.7, 0.6)' },
          { transform: 'scaleX(0.05) scaleY(0.2) rotateZ(720deg)', opacity: 0, offset: 1 },
        ],
        { duration: d, fill: 'forwards' },
      );
      anims.push(anim);
      waits.push(waitForAnimation(anim, d));
    }

    const flash = container.querySelector<HTMLElement>('[data-implode-flash]');
    if (flash && canAnimate(flash)) {
      const anim = flash.animate(
        [
          { opacity: 0, offset: 0 },
          { opacity: 0, offset: 0.8 },
          { opacity: 0.5, offset: 0.9 },
          { opacity: 0, offset: 1 },
        ],
        { duration: d, easing: 'ease-out', fill: 'forwards' },
      );
      anims.push(anim);
      waits.push(waitForAnimation(anim, d));
    }

    if (anims.length === 0) {
      finishImplode(entry);
      return;
    }
    animationsRef.current.set(entry.id, anims);
    Promise.all(waits).then(() => finishImplode(entry));
  }, [finishImplode]);

  const startSpotlightAnimation = useCallback((el: HTMLDivElement, entry: SpotlightEntry) => {
    spotlightElsRef.current.set(entry.id, el);
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    if (!canAnimate(el)) return;
    const anim = el.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: entry.durationMs, easing: 'ease-out', fill: 'forwards' },
    );
    animationsRef.current.set(entry.id, [anim]);
  }, []);

  const startLaserAnimation = useCallback((container: HTMLDivElement, entry: LaserEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    const beam = container.querySelector<HTMLElement>('[data-laser-beam]');
    const tip = container.querySelector<HTMLElement>('[data-laser-tip]');
    if (!beam || !canAnimate(beam)) {
      finishLaser(entry);
      return;
    }
    const drawMs = entry.durationMs;
    const anims: Animation[] = [];
    const beamDraw = beam.animate(
      [
        { transform: `rotate(${entry.angle}deg) scaleX(0)`, opacity: 0, offset: 0 },
        { transform: `rotate(${entry.angle}deg) scaleX(0)`, opacity: 1, offset: 0.08, easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' },
        { transform: `rotate(${entry.angle}deg) scaleX(1)`, opacity: 1, offset: 1 },
      ],
      { duration: drawMs, fill: 'forwards' },
    );
    anims.push(beamDraw);
    if (tip && canAnimate(tip)) {
      const dxPx = (entry.sx - entry.ex) / 100 * container.clientWidth;
      const dyPx = (entry.sy - entry.ey) / 100 * container.clientHeight;
      const tipAnim = tip.animate(
        [
          { transform: `translate(${dxPx}px, ${dyPx}px)`, opacity: 0, offset: 0, easing: 'linear' },
          { transform: `translate(${dxPx}px, ${dyPx}px)`, opacity: 1, offset: 0.08, easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' },
          { transform: 'translate(0px, 0px)', opacity: 1, offset: 0.95, easing: 'ease-out' },
          { transform: 'translate(0px, 0px)', opacity: 0.85, offset: 1 },
        ],
        { duration: drawMs, fill: 'forwards' },
      );
      anims.push(tipAnim);
    }
    animationsRef.current.set(entry.id, anims);

    waitForAnimation(beamDraw, drawMs).then(() => {
      // Cleared mid-draw: clearCinematics already resolved the caller.
      if (!animationsRef.current.has(entry.id) || finishedRef.current.has(entry.id)) return;
      if (entry.persist) {
        // Resolve now but leave the beam on the board until clearCinematics.
        const resolve = resolversRef.current.get(entry.id);
        resolversRef.current.delete(entry.id);
        resolve?.();
        return;
      }
      const fadeBeam = beam.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        { duration: LASER_FADE_MS, delay: entry.holdMs, easing: 'ease-out', fill: 'forwards' },
      );
      const current = animationsRef.current.get(entry.id) ?? [];
      current.push(fadeBeam);
      if (tip && canAnimate(tip)) {
        const fadeTip = tip.animate(
          [{ opacity: 0.85 }, { opacity: 0 }],
          { duration: LASER_FADE_MS, delay: entry.holdMs, easing: 'ease-out', fill: 'forwards' },
        );
        current.push(fadeTip);
      }
      animationsRef.current.set(entry.id, current);
      waitForAnimation(fadeBeam, LASER_FADE_MS + entry.holdMs).then(() => finishLaser(entry));
    });
  }, [finishLaser]);

  const startDrawArrowAnimation = useCallback((svg: SVGSVGElement, entry: DrawnArrowEntry) => {
    if (startedRef.current.has(entry.id)) return;
    startedRef.current.add(entry.id);

    const shaft = svg.querySelector<SVGPathElement>('[data-draw-arrow-shaft]');
    const head = svg.querySelector<SVGPathElement>('[data-draw-arrow-head]');
    if (!shaft || !head) {
      finishDrawArrow(entry);
      return;
    }

    // Head size is given in board pixels, so measure the untransformed board
    // (offsetWidth ignores CSS transforms). getBoundingClientRect would include
    // a camera zoom/tilt and shrink the head relative to the shaft.
    const host = svg.parentElement as HTMLElement | null;
    const boardPx = host?.offsetWidth || svg.clientWidth || svg.getBoundingClientRect().width;
    const scale = 8 / Math.max(boardPx, 1);
    const sx = -4 + (entry.sx * 8) / 100;
    const sy = -4 + (entry.sy * 8) / 100;
    const ex = -4 + (entry.ex * 8) / 100;
    const ey = -4 + (entry.ey * 8) / 100;
    const hl = entry.headLengthPx * scale;
    const hw = entry.headWidthPx * scale;
    const angle = Math.atan2(ey - sy, ex - sx);

    const shaftEndX = ex - Math.cos(angle) * hl;
    const shaftEndY = ey - Math.sin(angle) * hl;
    const base1X = shaftEndX - Math.sin(angle) * (hw / 2);
    const base1Y = shaftEndY + Math.cos(angle) * (hw / 2);
    const base2X = shaftEndX + Math.sin(angle) * (hw / 2);
    const base2Y = shaftEndY - Math.cos(angle) * (hw / 2);

    shaft.setAttribute('d', `M${sx.toFixed(4)},${sy.toFixed(4)} L${shaftEndX.toFixed(4)},${shaftEndY.toFixed(4)}`);
    head.setAttribute('d', `M${base1X.toFixed(4)},${base1Y.toFixed(4)} L${ex.toFixed(4)},${ey.toFixed(4)} L${base2X.toFixed(4)},${base2Y.toFixed(4)} Z`);

    const pathLength = shaft.getTotalLength();
    if (!Number.isFinite(pathLength) || pathLength <= 0) {
      finishDrawArrow(entry);
      return;
    }

    shaft.style.strokeDasharray = `${pathLength}`;
    shaft.style.strokeDashoffset = `${pathLength}`;

    const anims: Animation[] = [];
    const drawMs = entry.durationMs;

    // A pen stroke: eases in, then glides onto the target.
    const shaftDraw = shaft.animate(
      [{ strokeDashoffset: pathLength }, { strokeDashoffset: 0 }],
      { duration: drawMs, easing: 'cubic-bezier(0.45, 0, 0.15, 1)', fill: 'forwards' },
    );
    anims.push(shaftDraw);

    if (canAnimate(head)) {
      // The head stamps on as the shaft arrives: a small overshoot pop about
      // its own box, not a slow fade.
      const headMs = Math.max(120, drawMs * 0.32);
      const headDelay = Math.max(0, drawMs * 0.82 - headMs * 0.35);
      head.style.transformBox = 'fill-box';
      head.style.transformOrigin = 'center';
      const headAppear = head.animate(
        [
          { opacity: 0, transform: 'scale(0.4)', offset: 0, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' },
          { opacity: 1, transform: 'scale(1)', offset: 1 },
        ],
        { duration: headMs, delay: headDelay, fill: 'forwards' },
      );
      anims.push(headAppear);
    }

    animationsRef.current.set(entry.id, anims);

    waitForAnimation(shaftDraw, drawMs).then(() => {
      if (!animationsRef.current.has(entry.id) || finishedRef.current.has(entry.id)) return;
      if (entry.persist) {
        const resolve = resolversRef.current.get(entry.id);
        resolversRef.current.delete(entry.id);
        resolve?.();
        return;
      }
      const fadeShaft = shaft.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        { duration: DRAW_ARROW_FADE_MS, delay: entry.holdMs, easing: 'ease-out', fill: 'forwards' },
      );
      const fadeHead = head.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        { duration: DRAW_ARROW_FADE_MS, delay: entry.holdMs, easing: 'ease-out', fill: 'forwards' },
      );
      const current = animationsRef.current.get(entry.id) ?? [];
      current.push(fadeShaft, fadeHead);
      animationsRef.current.set(entry.id, current);
      waitForAnimation(fadeShaft, DRAW_ARROW_FADE_MS + entry.holdMs).then(() => finishDrawArrow(entry));
    });
  }, [finishDrawArrow]);

  /**
   * Choreographed flight of the piece on `from` to `to`. The real piece on
   * `from` is hidden during the flight and restored on cleanup. Resolves
   * after the landing effects finish — commit the real move then (same
   * contract as the teaching animateMove).
   */
  const cinematicMove = useCallback((from: Square, to: Square, options?: CinematicMoveOptions): Promise<void> => {
    if (!isValidSquare(from) || !isValidSquare(to) || from === to) {
      return Promise.resolve();
    }
    const { pieces, asWhite } = boardStateRef.current;
    const existing = pieces.get(from);
    const pieceKey = options?.piece
      ?? (existing ? `${existing.color}${existing.role.toUpperCase()}` : undefined);
    if (!pieceKey) return Promise.resolve();

    const reduced = prefersReducedMotion() && !options?.force;
    const [fromCol, fromRow] = squareColRow(from, asWhite);
    const [toCol, toRow] = squareColRow(to, asWhite);
    const opts = resolveMoveOptions(options, reduced);
    const victimSquare = options?.captureSquare && isValidSquare(options.captureSquare)
      ? options.captureSquare
      : to;

    // 'charge' hops along the knight's L: long leg first, unless a piece
    // stands on that corner (then the short leg first, else the chord midpoint).
    let corner: [number, number] | null = null;
    if (opts.plan === 'charge') {
      const adx = Math.abs(toCol - fromCol);
      const ady = Math.abs(toRow - fromRow);
      if ((adx === 1 && ady === 2) || (adx === 2 && ady === 1)) {
        const longFirst: [number, number] = ady > adx ? [fromCol, toRow] : [toCol, fromRow];
        const shortFirst: [number, number] = ady > adx ? [toCol, fromRow] : [fromCol, toRow];
        const free = (c: [number, number]) => !pieces.has(colRowSquare(c[0], c[1], asWhite));
        corner = free(longFirst) ? longFirst : free(shortFirst) ? shortFirst : null;
      }
    }
    // Momentum the victim receives: along the last leg of travel, toward an
    // en-passant victim, or none for a strike from above.
    let dir: [number, number];
    if (victimSquare !== to) {
      const [vc, vr] = squareColRow(victimSquare, asWhite);
      dir = unit(vc - fromCol, vr - fromRow);
    } else if (opts.plan === 'thunder' || opts.plan === 'rookLift') {
      // Strikes from above: no momentum along the board.
      dir = [0, 0];
    } else if (corner) {
      dir = unit(toCol - corner[0], toRow - corner[1]);
    } else {
      dir = unit(toCol - fromCol, toRow - fromRow);
    }

    const entry: MoveEntry = {
      id: ++idRef.current,
      pieceKey,
      fromCol,
      fromRow,
      toCol,
      toRow,
      toSquare: to,
      hiddenSquare: existing ? from : null,
      opts,
      victimSquare,
      dir,
      corner,
    };

    if (entry.hiddenSquare) {
      const orig = getPieceElementRef.current(entry.hiddenSquare);
      if (orig) orig.style.opacity = '0';
    }

    return new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setMoves(prev => [...prev, entry]);
    });
  }, []);

  const squareBurst = useCallback((square: Square, options?: SquareBurstOptions): Promise<void> => {
    if (!isValidSquare(square)) return Promise.resolve();
    if (prefersReducedMotion() && !options?.force) return Promise.resolve();
    return spawnBurst(square, options);
  }, [spawnBurst]);

  const popBadge = useCallback((square: Square, options: PopBadgeOptions): Promise<void> => {
    if (!isValidSquare(square) || !options?.text) return Promise.resolve();
    if (prefersReducedMotion() && !options?.force) return Promise.resolve();
    return spawnBadge(square, options);
  }, [spawnBadge]);

  const celebrate = useCallback((options?: CelebrateOptions): Promise<void> => {
    if (prefersReducedMotion() && !options?.force) return Promise.resolve();
    const kind = options?.kind ?? 'both';
    const durationMs = Math.max(400, options?.durationMs ?? DEFAULT_CELEBRATE_DURATION_MS);
    const colors = options?.colors && options.colors.length > 0 ? options.colors : CELEBRATE_COLORS;
    const scale = durationMs / DEFAULT_CELEBRATE_DURATION_MS;
    const parts: Promise<void>[] = [];

    if (kind !== 'fireworks') {
      const flakes: Flake[] = [];
      for (let i = 0; i < 48; i++) {
        const r = Math.random();
        const shape: Flake['shape'] = r < 0.2 ? 'ribbon' : r < 0.42 ? 'round' : 'rect';
        // Depth: nearer flakes are larger and fall faster.
        const depth = 0.85 + Math.random() * 0.3;
        const wPct = (shape === 'ribbon' ? 0.45 : shape === 'round' ? 1 : 1.2) * depth;
        const hPct = (shape === 'ribbon' ? 2.1 : shape === 'round' ? 1 : 0.7) * depth;
        flakes.push({
          // Stratified columns so the rain covers the board evenly.
          leftPct: ((i % 24) + Math.random()) * (98 / 24),
          delayMs: Math.random() * 450 * scale,
          fallMs: (1400 + Math.random() * 500) * scale / depth,
          color: colors[i % colors.length],
          wPct,
          hPct,
          swayPct: (2.5 + Math.random() * 4.5) * (Math.random() < 0.5 ? -1 : 1),
          rotateDeg: (Math.random() * 2 - 1) * 260,
          tumbleDeg: (Math.random() < 0.5 ? -1 : 1) * (540 + Math.random() * 720),
          swayCycles: 0.8 + Math.random() * 1.2,
          phase: Math.random() * Math.PI * 2,
          shape,
        });
      }
      const entry: ConfettiEntry = { id: ++idRef.current, flakes };
      parts.push(new Promise<void>((resolve) => {
        resolversRef.current.set(entry.id, resolve);
        setConfetti(prev => [...prev, entry]);
      }));
    }

    if (kind !== 'confetti') {
      const files = 'abcdefgh';
      const burstCount = 5;
      for (let i = 0; i < burstCount; i++) {
        const square = `${files[1 + Math.floor(Math.random() * 6)]}${2 + Math.floor(Math.random() * 6)}` as Square;
        const color = colors[i % colors.length];
        parts.push(new Promise<void>((resolve) => {
          const fwId = ++idRef.current;
          resolversRef.current.set(fwId, resolve);
          const tid = setTimeout(() => {
            timeoutsRef.current.delete(fwId);
            // Cleared while pending: the sweep already resolved us.
            if (!resolversRef.current.has(fwId)) return;
            spawnBurst(square, { kind: 'both', color, particleCount: 16 }).then(() => {
              resolversRef.current.delete(fwId);
              resolve();
            });
          }, i * 170 * scale);
          timeoutsRef.current.set(fwId, tid);
        }));
      }
    }

    if (parts.length === 0) return Promise.resolve();
    return Promise.all(parts).then(() => undefined);
  }, [spawnBurst]);

  const popBanner = useCallback((options: PopBannerOptions): Promise<void> => {
    if (!options?.text) return Promise.resolve();
    if (prefersReducedMotion() && !options.force) return Promise.resolve();
    const entry: BannerEntry = {
      id: ++idRef.current,
      text: options.text,
      color: options.color ?? '#ffffff',
      background: options.background,
      glowColor: options.glowColor ?? BRILLIANT_TEAL,
      durationMs: Math.max(500, options.durationMs ?? DEFAULT_BANNER_DURATION_MS),
    };
    return new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setBanners(prev => [...prev, entry]);
    });
  }, []);

  /**
   * "Evolution" pillar of light that morphs the piece on `square` into a new
   * one. The real piece is hidden and restored on cleanup; the promise
   * resolves while the revealed piece (fill: forwards) still covers the
   * square — commit the real promotion then (same contract as cinematicMove).
   */
  const promotionBeam = useCallback((square: Square, options?: PromotionBeamOptions): Promise<void> => {
    if (!isValidSquare(square)) return Promise.resolve();
    if (prefersReducedMotion() && !options?.force) return Promise.resolve();

    const { pieces, asWhite } = boardStateRef.current;
    const existing = pieces.get(square);
    const fromPieceKey = options?.fromPiece
      ?? (existing ? `${existing.color}${existing.role.toUpperCase()}` : undefined);
    const toPieceKey = options?.piece;

    const [col, row] = squareColRow(square, asWhite);
    const entry: PromoEntry = {
      id: ++idRef.current,
      col,
      row,
      color: options?.color ?? DEFAULT_PROMOTION_BEAM_COLOR,
      durationMs: Math.max(100, options?.durationMs ?? DEFAULT_PROMOTION_BEAM_DURATION_MS),
      fromPieceKey,
      toPieceKey,
      motes: Array.from({ length: 9 }, (_, i) => {
        const a = ((i + Math.random() * 0.6) / 9) * Math.PI * 2;
        const r = 120 + Math.random() * 90;
        return {
          dx: Math.cos(a) * r,
          dy: Math.sin(a) * r,
          delayMs: Math.random() * 160,
          size: 5 + Math.random() * 5,
        };
      }),
    };

    if (existing) {
      const orig = getPieceElementRef.current(square);
      if (orig) {
        orig.style.opacity = '0';
        hiddenSquaresRef.current.set(entry.id, square);
      }
    }

    return new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setPromos(prev => [...prev, entry]);
    });
  }, []);

  /**
   * Collapse the piece on `square` into a swirling black-hole vortex. The real
   * piece is hidden and restored on cleanup; commit the capture/removal when
   * the promise resolves.
   */
  const implode = useCallback((square: Square, options?: ImplodeOptions): Promise<void> => {
    if (!isValidSquare(square)) return Promise.resolve();
    if (prefersReducedMotion() && !options?.force) return Promise.resolve();

    const { pieces, asWhite } = boardStateRef.current;
    const existing = pieces.get(square);
    const pieceKey = options?.piece
      ?? (existing ? `${existing.color}${existing.role.toUpperCase()}` : undefined);

    const [col, row] = squareColRow(square, asWhite);
    const entry: ImplodeEntry = {
      id: ++idRef.current,
      col,
      row,
      color: options?.color ?? DEFAULT_IMPLODE_COLOR,
      durationMs: Math.max(100, options?.durationMs ?? DEFAULT_IMPLODE_DURATION_MS),
      pieceKey,
    };

    if (existing) {
      const orig = getPieceElementRef.current(square);
      if (orig) {
        orig.style.opacity = '0';
        hiddenSquaresRef.current.set(entry.id, square);
      }
    }

    return new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setImplodes(prev => [...prev, entry]);
    });
  }, []);

  /**
   * Topple the king on `square`. Does not change the position — the game is
   * already over; this is the closing beat.
   */
  const checkmate = useCallback((square: Square, options?: CheckmateOptions): Promise<void> => {
    if (!isValidSquare(square)) return Promise.resolve();
    const reduced = prefersReducedMotion() && !options?.force;

    const { pieces, asWhite } = boardStateRef.current;
    const existing = pieces.get(square);
    const pieceKey = options?.piece
      ?? (existing ? `${existing.color}${existing.role.toUpperCase()}` : undefined);
    const color = options?.color ?? DEFAULT_CHECKMATE_COLOR;
    const bannerText = options?.banner === undefined ? 'CHECKMATE' : options.banner;

    // Reduced motion: skip the fall, keep the announcement.
    if (reduced) {
      return bannerText ? popBanner({ text: bannerText, glowColor: color, force: options?.force }) : Promise.resolve();
    }

    const [col, row] = squareColRow(square, asWhite);
    // 'auto' tips the king away from the middle of the board, so it falls into
    // open space instead of over its own defenders.
    const dir: 1 | -1 = options?.direction === 'left'
      ? -1
      : options?.direction === 'right'
        ? 1
        : col <= 3 ? -1 : 1;

    const entry: CheckmateEntry = {
      id: ++idRef.current,
      col,
      row,
      dir,
      color,
      durationMs: Math.max(200, options?.durationMs ?? DEFAULT_CHECKMATE_DURATION_MS),
      dim: options?.dim ?? true,
      pieceKey,
    };

    if (existing) {
      const orig = getPieceElementRef.current(square);
      if (orig) {
        orig.style.opacity = '0';
        hiddenSquaresRef.current.set(entry.id, square);
      }
    }

    const toppled = new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setCheckmates(prev => [...prev, entry]);
    });

    if (!bannerText) return toppled;
    // The banner lands with the king: it is cued on the thud frame (the fall
    // reaches the board at CHECKMATE_THUD_AT), not after the settle bounce and
    // dust have played out. The cue is a tracked timeout with its own
    // resolver, so clearCinematics and unmount cancel it and still resolve.
    const cueId = ++idRef.current;
    const announced = new Promise<void>((resolve) => {
      resolversRef.current.set(cueId, resolve);
      const tid = setTimeout(() => {
        timeoutsRef.current.delete(cueId);
        if (!resolversRef.current.has(cueId)) return;
        popBanner({ text: bannerText, glowColor: color, force: options?.force }).then(() => {
          resolversRef.current.delete(cueId);
          resolve();
        });
      }, Math.round(entry.durationMs * CHECKMATE_THUD_AT));
      timeoutsRef.current.set(cueId, tid);
    });
    return Promise.all([toppled, announced]).then(() => undefined);
  }, [popBanner]);

  /**
   * Pin animated text over a square. Returns a handle: `setText` swaps the
   * text without replaying the entry animation, `clear` fades it out.
   */
  const annotate = useCallback((
    square: Square, text: string, options?: AnnotationOptions,
  ): AnnotationHandle => {
    const noop: AnnotationHandle = { setText: () => {}, clear: () => Promise.resolve() };
    if (!isValidSquare(square)) return noop;

    const { asWhite } = boardStateRef.current;
    const [col, row] = squareColRow(square, asWhite);
    const id = ++idRef.current;
    const size = options?.fontSize;
    const entry: AnnotationEntry = {
      id,
      col,
      row,
      text,
      color: options?.color ?? '#ffffff',
      background: options?.background ?? DEFAULT_ANNOTATION_BG,
      corner: options?.corner ?? 'center',
      fontSize: typeof size === 'number' ? `${size}px` : size,
      enter: options?.enter ?? 'pop',
      reduced: prefersReducedMotion() && !options?.force,
    };
    setAnnotations(prev => [...prev, entry]);

    let cleared = false;
    const remove = () => {
      annotationTimersRef.current.delete(id);
      setAnnotations(prev => prev.filter(a => a.id !== id));
      startedRef.current.delete(id);
      animationsRef.current.delete(id);
    };

    if (options?.durationMs !== undefined) {
      const tid = setTimeout(() => { void handle.clear(); }, Math.max(0, options.durationMs));
      annotationTimersRef.current.set(id, tid);
    }

    const handle: AnnotationHandle = {
      setText: (next: string) => {
        if (cleared) return;
        setAnnotations(prev => prev.map(a => (a.id === id ? { ...a, text: next } : a)));
      },
      clear: (durationMs?: number) => {
        if (cleared) return Promise.resolve();
        cleared = true;
        const tid = annotationTimersRef.current.get(id);
        if (tid !== undefined) clearTimeout(tid);
        annotationTimersRef.current.delete(id);
        const el = annotationElsRef.current.get(id);
        const ms = Math.max(0, durationMs ?? ANNOTATION_EXIT_MS);
        if (!el || !canAnimate(el) || ms === 0) {
          remove();
          return Promise.resolve();
        }
        const out = el.animate(
          [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.85)' }],
          { duration: ms, easing: EASE_FLIGHT, fill: 'forwards' },
        );
        return waitForAnimation(out, ms).then(remove);
      },
    };
    return handle;
  }, []);

  /**
   * 3D teleport-swap of a castle: king and rook fly simultaneously (the rook
   * arcs lower so they pass without colliding). A thin wrapper over two
   * concurrent cinematicMove flights. Commit the real castle when it resolves.
   */
  const castleSwap = useCallback((
    kingFrom: Square, kingTo: Square, rookFrom: Square, rookTo: Square, options?: CastleSwapOptions,
  ): Promise<void> => {
    if (![kingFrom, kingTo, rookFrom, rookTo].every(isValidSquare)) return Promise.resolve();
    if (prefersReducedMotion() && !options?.force) return Promise.resolve();

    if (options?.style === 'vault') {
      // The king walks the back rank with dignified weight while the rook
      // rises and vaults over it. Durations are solved so both touch down on
      // the same frame (each style's impact sits at durationMs * landStart).
      const rookMs = Math.max(300, options.durationMs ?? 1500);
      const touchdown = rookMs * STYLE_PRESETS.rookLift.landStart;
      const kingMs = touchdown / STYLE_PRESETS.quiet.landStart;
      const shared: CinematicMoveOptions = { victimBlast: false, impactShake: false, force: options.force };
      const king = cinematicMove(kingFrom, kingTo, { ...shared, style: 'quiet', durationMs: kingMs, glint: false });
      const rook = cinematicMove(rookFrom, rookTo, {
        ...shared,
        style: 'rookLift',
        durationMs: rookMs,
        arcHeight: options.arcHeight ?? 0.62,
        liftScale: 1.2,
        dust: true,
      });
      return Promise.all([king, rook]).then(() => undefined);
    }

    const arc = options?.arcHeight ?? 0.9;
    const common: CinematicMoveOptions = {
      style: 'great',
      durationMs: options?.durationMs ?? DEFAULT_CASTLE_SWAP_DURATION_MS,
      spins: options?.spins ?? 1,
      glowColor: options?.glowColor ?? DEFAULT_CASTLE_SWAP_GLOW,
      sparkles: false,
      shockwave: false,
      flash: false,
      victimBlast: false,
      impactShake: false,
      trail: false,
      force: options?.force,
    };
    const king = cinematicMove(kingFrom, kingTo, { ...common, arcHeight: arc });
    const rook = cinematicMove(rookFrom, rookTo, { ...common, arcHeight: arc * 0.4 });
    return Promise.all([king, rook]).then(() => undefined);
  }, [cinematicMove]);

  /**
   * Dim the whole board except spotlight holes over `squares`. Persists until
   * the returned handle's `clear()` runs (or clearCinematics). Returns a no-op
   * handle when reduced motion is preferred (unless force).
   */
  const spotlight = useCallback((squares: Square[], options?: SpotlightOptions): SpotlightHandle => {
    if (prefersReducedMotion() && !options?.force) return { clear: () => Promise.resolve() };
    const valid = squares.filter(isValidSquare);
    if (valid.length === 0) return { clear: () => Promise.resolve() };

    const { asWhite } = boardStateRef.current;
    const rPct = (options?.radius ?? DEFAULT_SPOTLIGHT_RADIUS) * 12.5;
    const holes: SpotHole[] = valid.map((sq) => {
      const [col, row] = squareColRow(sq, asWhite);
      return { cx: (col + 0.5) * 12.5, cy: (row + 0.5) * 12.5, r: rPct };
    });
    const entry: SpotlightEntry = {
      id: ++idRef.current,
      holes,
      color: options?.color ?? DEFAULT_SPOTLIGHT_COLOR,
      durationMs: Math.max(50, options?.durationMs ?? DEFAULT_SPOTLIGHT_DURATION_MS),
    };
    setSpotlights(prev => [...prev, entry]);

    let cleared = false;
    const clear = (durationMs?: number): Promise<void> => {
      if (cleared) return Promise.resolve();
      cleared = true;
      return new Promise<void>((resolve) => {
        const fadeMs = Math.max(1, durationMs ?? entry.durationMs);
        const existing = animationsRef.current.get(entry.id) ?? [];
        const el = spotlightElsRef.current.get(entry.id);
        const remove = () => {
          for (const a of (animationsRef.current.get(entry.id) ?? [])) a.cancel();
          animationsRef.current.delete(entry.id);
          startedRef.current.delete(entry.id);
          spotlightElsRef.current.delete(entry.id);
          setSpotlights(prev => prev.filter(s => s.id !== entry.id));
          resolve();
        };
        if (el && canAnimate(el)) {
          const from = (typeof getComputedStyle === 'function' && getComputedStyle(el).opacity) || '1';
          const fade = el.animate(
            [{ opacity: from }, { opacity: 0 }],
            { duration: fadeMs, easing: 'ease-out', fill: 'forwards' },
          );
          animationsRef.current.set(entry.id, [...existing, fade]);
          waitForAnimation(fade, fadeMs).then(remove);
        } else {
          remove();
        }
      });
    };
    return { clear };
  }, []);

  /** Animated glowing threat beam from `from` to `to` (HTML, no SVG). */
  const drawLaser = useCallback((from: Square, to: Square, options?: LaserOptions): Promise<void> => {
    if (!isValidSquare(from) || !isValidSquare(to)) return Promise.resolve();
    if (prefersReducedMotion() && !options?.force) return Promise.resolve();

    const { asWhite } = boardStateRef.current;
    const [fc, fr] = squareColRow(from, asWhite);
    const [tc, tr] = squareColRow(to, asWhite);
    const sx = (fc + 0.5) * 12.5;
    const sy = (fr + 0.5) * 12.5;
    const ex = (tc + 0.5) * 12.5;
    const ey = (tr + 0.5) * 12.5;
    const dxp = ex - sx;
    const dyp = ey - sy;
    const color = options?.color ?? DEFAULT_LASER_COLOR;
    const entry: LaserEntry = {
      id: ++idRef.current,
      sx,
      sy,
      ex,
      ey,
      dist: Math.hypot(dxp, dyp),
      angle: Math.atan2(dyp, dxp) * 180 / Math.PI,
      color,
      glowColor: options?.glowColor ?? color,
      widthPx: Math.max(1, options?.widthPx ?? DEFAULT_LASER_WIDTH_PX),
      durationMs: Math.max(50, options?.durationMs ?? DEFAULT_LASER_DURATION_MS),
      persist: options?.persist ?? false,
      holdMs: Math.max(0, options?.holdMs ?? DEFAULT_LASER_HOLD_MS),
    };

    return new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setLasers(prev => [...prev, entry]);
    });
  }, []);

  /** Draw an arrow slowly from `from` to `to` (SVG, shaft draws then head fades in). */
  const drawArrow = useCallback((from: Square, to: Square, options?: DrawArrowOptions): Promise<void> => {
    if (!isValidSquare(from) || !isValidSquare(to)) return Promise.resolve();
    if (prefersReducedMotion() && !options?.force) return Promise.resolve();

    const { asWhite } = boardStateRef.current;
    const [fc, fr] = squareColRow(from, asWhite);
    const [tc, tr] = squareColRow(to, asWhite);
    const color = options?.color ?? DEFAULT_DRAW_ARROW_COLOR;
    const entry: DrawnArrowEntry = {
      id: ++idRef.current,
      sx: (fc + 0.5) * 12.5,
      sy: (fr + 0.5) * 12.5,
      ex: (tc + 0.5) * 12.5,
      ey: (tr + 0.5) * 12.5,
      color,
      glowColor: options?.glowColor ?? color,
      widthPx: Math.max(1, options?.widthPx ?? DEFAULT_DRAW_ARROW_WIDTH_PX),
      headLengthPx: Math.max(4, options?.headLengthPx ?? DEFAULT_DRAW_ARROW_HEAD_LENGTH_PX),
      headWidthPx: Math.max(4, options?.headWidthPx ?? DEFAULT_DRAW_ARROW_HEAD_WIDTH_PX),
      durationMs: Math.max(50, options?.durationMs ?? DEFAULT_DRAW_ARROW_DURATION_MS),
      persist: options?.persist ?? false,
      holdMs: Math.max(0, options?.holdMs ?? DEFAULT_DRAW_ARROW_HOLD_MS),
    };

    return new Promise<void>((resolve) => {
      resolversRef.current.set(entry.id, resolve);
      setDrawnArrows(prev => [...prev, entry]);
    });
  }, []);

  const clearCinematics = useCallback(() => {
    for (const anims of Array.from(animationsRef.current.values())) {
      for (const anim of anims) anim.cancel();
    }
    animationsRef.current.clear();
    for (const tid of timeoutsRef.current.values()) clearTimeout(tid);
    timeoutsRef.current.clear();
    for (const entry of movesRef.current) {
      if (entry.hiddenSquare) {
        const orig = getPieceElementRef.current(entry.hiddenSquare);
        if (orig) orig.style.opacity = '';
      }
    }
    for (const square of hiddenVictimsRef.current.values()) {
      const el = getPieceElementRef.current(square);
      if (el) el.style.opacity = '';
    }
    hiddenVictimsRef.current.clear();
    for (const square of hiddenSquaresRef.current.values()) {
      const el = getPieceElementRef.current(square);
      if (el) el.style.opacity = '';
    }
    hiddenSquaresRef.current.clear();
    spotlightElsRef.current.clear();
    moveElsRef.current.clear();
    for (const tid of annotationTimersRef.current.values()) clearTimeout(tid);
    annotationTimersRef.current.clear();
    annotationElsRef.current.clear();
    const resolvers = Array.from(resolversRef.current.values());
    resolversRef.current.clear();
    startedRef.current.clear();
    finishedRef.current.clear();
    setMoves([]);
    setBursts([]);
    setBadges([]);
    setBlasts([]);
    setFlashes([]);
    setConfetti([]);
    setBanners([]);
    setPromos([]);
    setImplodes([]);
    setCheckmates([]);
    setAnnotations([]);
    setSpotlights([]);
    setLasers([]);
    setDrawnArrows([]);
    setVictims([]);
    setDusts([]);
    setDecors([]);
    for (const resolve of resolvers) resolve();
  }, []);

  useImperativeHandle(ref, () => ({
    cinematicMove,
    squareBurst,
    popBadge,
    celebrate,
    popBanner,
    promotionBeam,
    implode,
    checkmate,
    annotate,
    castleSwap,
    spotlight,
    drawLaser,
    drawArrow,
    clearCinematics,
  }), [cinematicMove, squareBurst, popBadge, celebrate, popBanner, promotionBeam, implode, checkmate, annotate, castleSwap, spotlight, drawLaser, drawArrow, clearCinematics]);

  useEffect(() => {
    return () => {
      for (const anims of animationsRef.current.values()) {
        for (const anim of anims) anim.cancel();
      }
      animationsRef.current.clear();
      for (const tid of timeoutsRef.current.values()) clearTimeout(tid);
      timeoutsRef.current.clear();
      for (const tid of annotationTimersRef.current.values()) clearTimeout(tid);
      annotationTimersRef.current.clear();
      annotationElsRef.current.clear();
      for (const square of hiddenSquaresRef.current.values()) {
        const el = getPieceElementRef.current(square);
        if (el) el.style.opacity = '';
      }
      hiddenSquaresRef.current.clear();
      for (const resolve of resolversRef.current.values()) resolve();
      resolversRef.current.clear();
    };
  }, []);

  if (
    moves.length === 0 && bursts.length === 0 && badges.length === 0
    && blasts.length === 0 && flashes.length === 0 && confetti.length === 0
    && banners.length === 0 && promos.length === 0 && implodes.length === 0
    && checkmates.length === 0 && annotations.length === 0
    && spotlights.length === 0 && lasers.length === 0 && drawnArrows.length === 0
    && victims.length === 0 && dusts.length === 0 && decors.length === 0
  ) return null;

  const pieceBox = { width: '12.5%', height: '12.5%' } as const;

  return (
    <div data-cine-overlay style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 10 }}>
      {flashes.map((f) => (
        <div
          key={`flash-${f.id}`}
          ref={(el) => { if (el) startFlashAnimation(el, f); }}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2 }}
        >
          <div
            data-flash-bloom
            style={{
              position: 'absolute',
              inset: 0,
              // Stacked falloff: white-hot core, saturated rim, wide faint
              // bloom. Sized in board-width units so it hugs the square
              // instead of tinting the whole board.
              background: [
                `radial-gradient(ellipse 8% 8% at ${f.cxPct}% ${f.cyPct}%, rgba(255, 255, 255, 0.95), rgba(255, 255, 255, 0))`,
                `radial-gradient(ellipse 26% 26% at ${f.cxPct}% ${f.cyPct}%, ${withAlpha(f.color, 0.8)}, ${withAlpha(f.color, 0.3)} 40%, ${withAlpha(f.color, 0)})`,
              ].join(', '),
              transformOrigin: `${f.cxPct}% ${f.cyPct}%`,
              opacity: 0,
              willChange: 'transform, opacity',
            }}
          />
          <div
            data-flash-streak
            style={{
              position: 'absolute',
              left: `${f.cxPct - 45}%`,
              width: '90%',
              top: `${f.cyPct - 0.6}%`,
              height: '1.2%',
              borderRadius: '50%',
              background: `linear-gradient(90deg, ${withAlpha(f.color, 0)}, ${withAlpha(f.color, 0.55)} 30%, #ffffff 50%, ${withAlpha(f.color, 0.55)} 70%, ${withAlpha(f.color, 0)})`,
              transformOrigin: '50% 50%',
              opacity: 0,
              willChange: 'transform, opacity',
            }}
          />
        </div>
      ))}
      {bursts.map((b) => (
        <div
          key={`burst-${b.id}`}
          ref={(el) => { if (el) startBurstAnimation(el, b); }}
          style={{
            position: 'absolute',
            ...pieceBox,
            transform: positionTransform(b.col, b.row),
            pointerEvents: 'none',
            zIndex: 4,
          }}
        >
          {b.kind !== 'sparkles' && (
            <>
              <div
                data-burst-ring
                style={{
                  position: 'absolute',
                  inset: '6%',
                  borderRadius: '50%',
                  border: `2px solid ${b.color}`,
                  boxShadow: `0 0 6px ${withAlpha(b.color, 0.9)}, inset 0 0 6px ${withAlpha(b.color, 0.6)}`,
                  opacity: 0,
                  willChange: 'transform, opacity',
                }}
              />
              <div
                data-burst-wave
                style={{
                  position: 'absolute',
                  inset: '0%',
                  borderRadius: '50%',
                  background: `radial-gradient(closest-side, ${withAlpha(b.color, 0)} 58%, ${withAlpha(b.color, 0.35)} 82%, ${withAlpha(b.color, 0)} 100%)`,
                  opacity: 0,
                  willChange: 'transform, opacity',
                }}
              />
            </>
          )}
          {b.kind !== 'shockwave' && b.particles.map((p, i) => (
            <div
              key={i}
              data-burst-p
              style={{ position: 'absolute', inset: 0, opacity: 0, willChange: 'transform, opacity' }}
            >
              {p.kind === 'ember' ? (
                // Drawn from the center backwards, so the hot head leads and
                // the tail trails along the direction of travel.
                <div
                  style={{
                    position: 'absolute',
                    left: `${50 - p.size}%`,
                    top: '48.5%',
                    width: `${p.size}%`,
                    height: '3%',
                    borderRadius: '999px',
                    background: `linear-gradient(90deg, ${withAlpha(b.color, 0)}, ${b.color} 70%, #ffffff)`,
                    boxShadow: `0 0 4px ${withAlpha(b.color, 0.8)}`,
                  }}
                />
              ) : (
                <>
                  <div
                    style={{
                      position: 'absolute',
                      left: `${50 - p.size}%`,
                      top: `${50 - p.size}%`,
                      width: `${p.size * 2}%`,
                      height: `${p.size * 2}%`,
                      borderRadius: '50%',
                      background: `radial-gradient(closest-side, ${withAlpha(b.color, 0.55)}, ${withAlpha(b.color, 0)})`,
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      left: `${50 - p.size / 2}%`,
                      top: `${50 - p.size / 2}%`,
                      width: `${p.size}%`,
                      height: `${p.size}%`,
                      clipPath: 'polygon(50% 0%, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0% 50%, 40% 40%)',
                      background: `radial-gradient(closest-side, #ffffff 25%, ${b.color} 70%)`,
                    }}
                  />
                </>
              )}
            </div>
          ))}
        </div>
      ))}
      {blasts.map((bl) => (
        <div
          key={`blast-${bl.id}`}
          style={{
            position: 'absolute',
            ...pieceBox,
            transform: positionTransform(bl.col, bl.row),
            pointerEvents: 'none',
            zIndex: 4,
          }}
        >
          <div
            ref={(el) => { if (el) startBlastAnimation(el, bl); }}
            style={{ width: '100%', height: '100%', willChange: 'transform, opacity' }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                transform: flipPieces ? 'rotate(180deg)' : undefined,
                transformOrigin: 'center center',
              }}
            >
              <PieceGlyph pieceKey={bl.pieceKey} pieceSet={pieceSet} customPieces={customPieces} />
            </div>
          </div>
        </div>
      ))}
      {victims.map((v) => (
        <div
          key={`victim-${v.id}`}
          ref={(el) => { if (el) startVictimAnimation(el, v); }}
          style={{
            position: 'absolute',
            ...pieceBox,
            transform: positionTransform(v.col, v.row),
            pointerEvents: 'none',
            // Under the attacker's clone: it now owns the square.
            zIndex: 2,
          }}
        >
          {v.effect === 'shatter' && v.shatter ? (
            <>
              {v.shatter.shards.map((sh, i) => (
                <div
                  key={i}
                  data-cine-shard
                  style={{
                    position: 'absolute',
                    inset: 0,
                    transformOrigin: `${sh.cx.toFixed(1)}% ${sh.cy.toFixed(1)}%`,
                    // Static: rasterized once, then the shard only composites.
                    filter: 'drop-shadow(0 1px 1.2px rgba(28, 18, 8, 0.55))',
                    willChange: 'transform, opacity',
                  }}
                >
                  <div style={{ width: '100%', height: '100%', clipPath: sh.clip, WebkitClipPath: sh.clip }}>
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        transform: flipPieces ? 'rotate(180deg)' : undefined,
                        transformOrigin: 'center center',
                      }}
                    >
                      <PieceGlyph pieceKey={v.pieceKey} pieceSet={pieceSet} customPieces={customPieces} />
                    </div>
                  </div>
                </div>
              ))}
              <svg
                data-cine-cracks
                viewBox="0 0 100 100"
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', opacity: 0 }}
              >
                {v.shatter.cracks.map((c, i) => {
                  const pts = c.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
                  return (
                    <g key={i} fill="none" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points={pts} stroke="rgba(28, 18, 8, 0.75)" strokeWidth={1.6} />
                      <polyline points={pts} stroke={GOLD_SPEC} strokeOpacity={0.7} strokeWidth={0.7} transform="translate(0.7 0.7)" />
                    </g>
                  );
                })}
              </svg>
            </>
          ) : (
            <>
              {v.effect !== 'dissolve' && (
                <div
                  data-cine-victim-shadow
                  style={{
                    position: 'absolute',
                    left: '16%',
                    right: '16%',
                    bottom: '4%',
                    height: '16%',
                    borderRadius: '50%',
                    background: 'radial-gradient(closest-side, rgba(28, 18, 8, 0.5), rgba(28, 18, 8, 0))',
                    opacity: 0,
                    willChange: 'transform, opacity',
                  }}
                />
              )}
              <div
                data-cine-victim
                style={{
                  position: 'absolute',
                  inset: 0,
                  transformOrigin: v.effect === 'dissolve' ? '50% 80%' : '50% 86%',
                  willChange: v.effect === 'dissolve' ? 'transform, opacity, filter' : 'transform, opacity',
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    transform: flipPieces ? 'rotate(180deg)' : undefined,
                    transformOrigin: 'center center',
                  }}
                >
                  <PieceGlyph pieceKey={v.pieceKey} pieceSet={pieceSet} customPieces={customPieces} />
                </div>
              </div>
            </>
          )}
        </div>
      ))}
      {dusts.map((du) => {
        const ground = du.kind === 'ring' || du.kind === 'wake';
        return (
          <div
            key={`dust-${du.id}`}
            data-cine-dust={du.kind}
            ref={(el) => { if (el) startDustAnimation(el, du); }}
            style={{
              position: 'absolute',
              ...pieceBox,
              transform: positionTransform(du.col, du.row),
              pointerEvents: 'none',
              // Ground dust sits under the landing piece; embers and
              // debris fly in front of it.
              zIndex: ground ? 2 : 4,
            }}
          >
            {du.particles.map((p, i) => (
              <div
                key={i}
                data-cine-dust-p
                style={{
                  position: 'absolute',
                  left: `${50 - p.size / 2}%`,
                  top: `${(ground ? 80 : du.kind === 'debris' ? 72 : 55) - p.size / 2}%`,
                  width: `${p.size}%`,
                  height: `${p.size}%`,
                  opacity: 0,
                  willChange: 'transform, opacity',
                  ...(du.kind === 'debris'
                    ? {
                        background: CHIP_FILLS[p.variant % CHIP_FILLS.length],
                        clipPath: CHIP_SHAPES[p.variant % CHIP_SHAPES.length],
                      }
                    : {
                        borderRadius: '50%',
                        background: ground
                          ? DUST_FILLS[p.variant % DUST_FILLS.length]
                          : SPECK_FILLS[p.variant % SPECK_FILLS.length],
                      }),
                }}
              />
            ))}
          </div>
        );
      })}
      {decors.map((dc) => {
        if (dc.kind === 'veil') {
          const cx = (dc.col + 0.5) * 12.5;
          const cy = (dc.row + 0.5) * 12.5;
          return (
            <div
              key={`decor-${dc.id}`}
              ref={(el) => { if (el) startDecorAnimation(el, dc); }}
              style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1 }}
            >
              <div
                data-decor-veil
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'rgb(22, 14, 6)',
                  maskImage: `radial-gradient(ellipse 15% 15% at ${cx}% ${cy}%, transparent 0%, transparent 42%, #000 100%)`,
                  WebkitMaskImage: `radial-gradient(ellipse 15% 15% at ${cx}% ${cy}%, transparent 0%, transparent 42%, #000 100%)`,
                  opacity: 0,
                  willChange: 'opacity',
                }}
              />
            </div>
          );
        }
        if (dc.kind === 'shaft') {
          return (
            <div
              key={`decor-${dc.id}`}
              ref={(el) => { if (el) startDecorAnimation(el, dc); }}
              style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2 }}
            >
              <div
                data-decor-beam
                style={{
                  position: 'absolute',
                  left: `${(dc.col - 0.45) * 12.5}%`,
                  width: `${1.9 * 12.5}%`,
                  top: 0,
                  height: `${(dc.row + 0.85) * 12.5}%`,
                  // Warm skylight: faint at the top of the board, gathering
                  // toward the square; soft side falloff, never a hard edge.
                  background: 'linear-gradient(180deg, rgba(255, 243, 196, 0) 0%, rgba(255, 236, 186, 0.12) 38%, rgba(255, 226, 150, 0.34) 100%)',
                  maskImage: 'linear-gradient(90deg, transparent 0%, #000 34%, #000 66%, transparent 100%)',
                  WebkitMaskImage: 'linear-gradient(90deg, transparent 0%, #000 34%, #000 66%, transparent 100%)',
                  transformOrigin: '50% 100%',
                  opacity: 0,
                  willChange: 'transform, opacity',
                }}
              />
              <div
                data-decor-pool
                style={{
                  position: 'absolute',
                  left: `${(dc.col - 0.4) * 12.5}%`,
                  top: `${(dc.row + 0.05) * 12.5}%`,
                  width: `${1.8 * 12.5}%`,
                  height: `${1.1 * 12.5}%`,
                  borderRadius: '50%',
                  background: 'radial-gradient(closest-side, rgba(255, 243, 196, 0.55), rgba(243, 210, 122, 0.26) 52%, rgba(243, 210, 122, 0) 100%)',
                  opacity: 0,
                  willChange: 'transform, opacity',
                }}
              />
            </div>
          );
        }
        return (
          <div
            key={`decor-${dc.id}`}
            ref={(el) => { if (el) startDecorAnimation(el, dc); }}
            style={{
              position: 'absolute',
              ...pieceBox,
              transform: positionTransform(dc.col, dc.row),
              pointerEvents: 'none',
              zIndex: dc.kind === 'crater' ? 1 : 2,
            }}
          >
            {dc.kind === 'crater' ? (
              <>
                <div
                  data-decor-scorch
                  style={{
                    position: 'absolute',
                    inset: '-38%',
                    borderRadius: '50%',
                    // A dented ring in the wood: umber annulus with a lit lip.
                    background: [
                      'radial-gradient(closest-side, rgba(255, 243, 196, 0) 70%, rgba(255, 243, 196, 0.42) 75%, rgba(255, 243, 196, 0) 81%)',
                      'radial-gradient(closest-side, rgba(28, 18, 8, 0.1) 0%, rgba(28, 18, 8, 0.2) 40%, rgba(28, 18, 8, 0.62) 62%, rgba(28, 18, 8, 0.5) 69%, rgba(28, 18, 8, 0.12) 78%, rgba(28, 18, 8, 0) 88%)',
                    ].join(', '),
                    transform: 'scaleY(0.78)',
                    opacity: 0,
                    willChange: 'transform, opacity',
                  }}
                />
                <svg
                  data-decor-cracks
                  viewBox="-100 -100 200 200"
                  style={{ position: 'absolute', inset: '-50%', width: '200%', height: '200%', overflow: 'visible', opacity: 0 }}
                >
                  {(dc.cracks ?? []).map((pts, i) => (
                    <g key={i} fill="none" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points={pts} stroke="rgba(28, 18, 8, 0.72)" strokeWidth={2} />
                      <polyline points={pts} stroke={GOLD_SPEC} strokeOpacity={0.45} strokeWidth={0.8} transform="translate(1.1 1.1)" />
                    </g>
                  ))}
                </svg>
              </>
            ) : (
              <>
                <div
                  data-decor-pool
                  style={{
                    position: 'absolute',
                    inset: dc.kind === 'gold' ? '-40%' : '4%',
                    borderRadius: '50%',
                    background: `radial-gradient(closest-side, rgba(255, 243, 196, 0.5), rgba(243, 210, 122, 0.2) 55%, rgba(243, 210, 122, 0) 100%)`,
                    opacity: 0,
                    willChange: 'opacity',
                  }}
                />
                {(dc.kind === 'gold' ? [0, 1] : [0]).map((i) => (
                  <div
                    key={i}
                    data-decor-ring
                    style={{
                      position: 'absolute',
                      // Sized at full spread and scaled up from small, so
                      // the stroke ends hairline-thin instead of fattening.
                      inset: dc.kind === 'gold' ? (i === 0 ? '-100%' : '-80%') : '-28%',
                      borderRadius: '50%',
                      border: dc.kind === 'gold'
                        ? (i === 0 ? `2px solid ${GOLD}` : `1px solid ${GOLD_SPEC}`)
                        : `1.75px solid #d9ad55`,
                      // Umber under-stroke keeps the gold legible on a cream board.
                      boxShadow: '0 0 0 0.75px rgba(28, 18, 8, 0.4), inset 0 0 0 0.75px rgba(28, 18, 8, 0.3)',
                      opacity: 0,
                      willChange: 'transform, opacity',
                    }}
                  />
                ))}
              </>
            )}
          </div>
        );
      })}
      {badges.map((bd) => (
        <div
          key={`badge-${bd.id}`}
          style={{
            position: 'absolute',
            ...pieceBox,
            transform: positionTransform(bd.col, bd.row),
            pointerEvents: 'none',
            zIndex: 5,
          }}
        >
          <span
            style={{
              position: 'absolute',
              ...(bd.corner === 'center'
                ? { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
                : { top: '-6%', right: '-6%' }),
            }}
          >
            <span
              ref={(el) => { if (el) startBadgeAnimation(el, bd); }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: '1.6em',
                height: '1.6em',
                padding: '0 0.3em',
                borderRadius: '999px',
                background: bd.background,
                color: bd.color,
                fontSize: 'clamp(10px, 2.4vmin, 20px)',
                fontWeight: 800,
                fontFamily: 'system-ui, sans-serif',
                lineHeight: 1,
                boxShadow: '0 2px 6px rgba(0, 0, 0, 0.35)',
                opacity: 0,
                willChange: 'transform, opacity',
              }}
            >
              {bd.text}
            </span>
          </span>
        </div>
      ))}
      {moves.map((m) => (
        <div
          key={`cine-${m.id}`}
          ref={(el) => { if (el) startMoveAnimation(el, m); }}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 3 }}
        >
          <div
            data-cine-shadow
            style={{
              position: 'absolute',
              ...pieceBox,
              transform: positionTransform(m.fromCol, m.fromRow),
              willChange: 'transform',
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: '13%',
                right: '13%',
                bottom: '2%',
                height: '20%',
                borderRadius: '50%',
                background: 'radial-gradient(closest-side, rgba(0, 0, 0, 0.55), rgba(0, 0, 0, 0.25) 55%, rgba(0, 0, 0, 0))',
                transformOrigin: '50% 50%',
                opacity: 0,
                willChange: 'transform, opacity',
              }}
            />
          </div>
          {Array.from({ length: m.opts.trailCount }, (_, i) => (
            <div
              key={`trail-${i}`}
              data-cine-trail
              style={{
                position: 'absolute',
                ...pieceBox,
                transform: positionTransform(m.fromCol, m.fromRow),
                opacity: 0,
                willChange: 'transform, opacity',
              }}
            >
              <div style={{ width: '100%', height: '100%', perspective: 800 }}>
                <div
                  data-cine-trail-att
                  style={{
                    width: '100%',
                    height: '100%',
                    transformOrigin: 'center center',
                    transformStyle: 'preserve-3d',
                    willChange: 'transform',
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      transform: `${flipPieces ? 'rotate(180deg) ' : ''}scale(${0.94 - i * 0.04})`,
                      transformOrigin: 'center center',
                      // Static filters: rasterized once, then only composited.
                      filter: m.opts.glowMaxPx > 0
                        ? `blur(0.8px) drop-shadow(0 0 5px ${m.opts.glowColor})`
                        : 'blur(1px)',
                    }}
                  >
                    <PieceGlyph pieceKey={m.pieceKey} pieceSet={pieceSet} customPieces={customPieces} />
                  </div>
                </div>
              </div>
            </div>
          ))}
          <div
            data-cine-hero
            style={{
              position: 'absolute',
              ...pieceBox,
              transform: positionTransform(m.fromCol, m.fromRow),
              willChange: 'transform',
            }}
          >
            <div style={{ width: '100%', height: '100%', perspective: 800 }}>
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: '100%',
                  // Path styles lean and squash about the base, where the
                  // piece meets the board.
                  transformOrigin: m.opts.plan ? '50% 82%' : 'center center',
                  transformStyle: 'preserve-3d',
                  willChange: m.opts.glowMaxPx > 0 ? 'transform, filter' : 'transform',
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    transform: flipPieces ? 'rotate(180deg)' : undefined,
                    transformOrigin: 'center center',
                  }}
                >
                  <PieceGlyph pieceKey={m.pieceKey} pieceSet={pieceSet} customPieces={customPieces} />
                </div>
                {m.opts.glint && (
                  <div
                    data-cine-glint
                    style={{
                      position: 'absolute',
                      inset: 0,
                      opacity: 0,
                      transform: flipPieces ? 'rotate(180deg)' : undefined,
                      // A warm-white silhouette of the piece, shown only
                      // through a narrow diagonal band that sweeps across.
                      filter: 'brightness(0) invert(1) sepia(0.3)',
                      maskImage: 'linear-gradient(105deg, transparent 41%, #000 50%, transparent 59%)',
                      WebkitMaskImage: 'linear-gradient(105deg, transparent 41%, #000 50%, transparent 59%)',
                      maskSize: '300% 100%',
                      WebkitMaskSize: '300% 100%',
                      maskRepeat: 'no-repeat',
                      WebkitMaskRepeat: 'no-repeat',
                      maskPosition: '100% 0%',
                      WebkitMaskPosition: '100% 0%',
                      pointerEvents: 'none',
                    }}
                  >
                    <PieceGlyph pieceKey={m.pieceKey} pieceSet={pieceSet} customPieces={customPieces} />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ))}
      {confetti.map((c) => (
        <div
          key={`confetti-${c.id}`}
          ref={(el) => { if (el) startConfettiAnimation(el, c); }}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 6 }}
        >
          {c.flakes.map((f, i) => (
            <div
              key={i}
              style={{
                position: 'absolute',
                top: `${-f.hPct - 3}%`,
                left: `${f.leftPct}%`,
                width: `${f.wPct}%`,
                height: `${f.hPct}%`,
                // A specular edge so the tumble catches the light.
                background: `linear-gradient(135deg, rgba(255, 255, 255, 0.5), rgba(255, 255, 255, 0) 55%, rgba(0, 0, 0, 0.12)), ${f.color}`,
                borderRadius: f.shape === 'round' ? '50%' : f.shape === 'ribbon' ? '999px' : '12%',
                backfaceVisibility: 'visible',
                opacity: 0,
                willChange: 'transform, opacity',
              }}
            />
          ))}
        </div>
      ))}
      {banners.map((bn) => {
        const words = bn.text.split(/\s+/).filter(Boolean);
        // Words stay unbreakable (letters are inline-blocks, which would
        // otherwise allow a line break between any two of them).
        const letters = (animated: boolean) => words.map((word, wi) => (
          <span key={wi}>
            {wi > 0 ? ' ' : null}
            <span style={{ display: 'inline-block', whiteSpace: 'nowrap' }}>
              {Array.from(word).map((ch, ci) => (
                <span
                  key={ci}
                  data-banner-letter={animated ? '' : undefined}
                  style={{ display: 'inline-block', opacity: animated ? 0 : undefined }}
                >
                  {ch}
                </span>
              ))}
            </span>
          </span>
        ));
        const glow = bn.glowColor;
        return (
          <div
            key={`banner-${bn.id}`}
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              zIndex: 7,
              // Size the type to the board, not the viewport.
              containerType: 'size',
            }}
          >
            <div
              data-banner-root
              ref={(el) => { if (el) startBannerAnimation(el, bn); }}
              style={{
                position: 'relative',
                maxWidth: '92%',
                padding: bn.background ? '0.22em 0.9em' : '0.1em 0.3em',
                borderRadius: bn.background ? '999px' : undefined,
                background: bn.background,
                color: bn.color,
                fontSize: 'clamp(18px, 10.5cqw, 76px)',
                fontWeight: 900,
                fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
                lineHeight: 1.04,
                textAlign: 'center',
                opacity: 0,
                willChange: 'transform, opacity',
              }}
            >
              {!bn.background && (
                // A soft scrim, so the type reads on light boards too.
                <div
                  data-banner-scrim
                  style={{
                    position: 'absolute',
                    inset: '-70% -16%',
                    background: 'radial-gradient(closest-side, rgba(3, 7, 15, 0.46), rgba(3, 7, 15, 0.2) 55%, rgba(3, 7, 15, 0))',
                    opacity: 0,
                  }}
                />
              )}
              {(['top', 'bottom'] as const).map((edge) => (
                <div
                  key={edge}
                  data-banner-rule
                  style={{
                    position: 'absolute',
                    left: '2%',
                    right: '2%',
                    [edge]: '-0.08em',
                    height: 'max(2px, 0.04em)',
                    borderRadius: '999px',
                    background: `linear-gradient(90deg, ${withAlpha(glow, 0)}, ${withAlpha(glow, 0.9)} 22%, #ffffff 50%, ${withAlpha(glow, 0.9)} 78%, ${withAlpha(glow, 0)})`,
                    boxShadow: `0 0 0.18em ${withAlpha(glow, 0.8)}`,
                    transform: 'scaleX(0)',
                    willChange: 'transform, opacity',
                  }}
                />
              ))}
              <span
                aria-hidden
                style={{
                  position: 'relative',
                  display: 'block',
                  letterSpacing: '0.05em',
                  // Stacked glow: a crisp inner edge, a body glow and a wide
                  // bloom, plus a tight drop for contrast on light squares.
                  textShadow: [
                    `0 0 0.02em ${withAlpha(glow, 0.95)}`,
                    `0 0 0.14em ${withAlpha(glow, 0.8)}`,
                    `0 0 0.45em ${withAlpha(glow, 0.5)}`,
                    '0 0.035em 0.05em rgba(0, 0, 0, 0.5)',
                  ].join(', '),
                }}
              >
                {letters(true)}
                <span
                  data-banner-glint
                  style={{
                    position: 'absolute',
                    top: '-0.3em',
                    bottom: '-0.3em',
                    left: 0,
                    width: `${BANNER_GLINT_WINDOW * 100}%`,
                    overflow: 'hidden',
                    maskImage: 'linear-gradient(90deg, transparent, #000 40%, #000 60%, transparent)',
                    WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 40%, #000 60%, transparent)',
                    transform: 'translateX(-100%)',
                    willChange: 'transform',
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: '0.3em',
                      left: 0,
                      width: `${100 / BANNER_GLINT_WINDOW}%`,
                      display: 'block',
                      color: '#ffffff',
                      textShadow: `0 0 0.05em #ffffff, 0 0 0.16em #ffffff, 0 0 0.4em ${glow}`,
                      willChange: 'transform',
                    }}
                  >
                    {letters(false)}
                  </span>
                </span>
              </span>
              <span
                style={{
                  position: 'absolute',
                  width: 1,
                  height: 1,
                  overflow: 'hidden',
                  clip: 'rect(0 0 0 0)',
                  whiteSpace: 'nowrap',
                }}
              >
                {bn.text}
              </span>
            </div>
          </div>
        );
      })}
      {spotlights.map((s) => {
        const mask = s.holes
          .map(h => `radial-gradient(circle at ${h.cx}% ${h.cy}%, transparent 0, transparent ${h.r * 0.7}%, black ${h.r}%)`)
          .join(', ');
        return (
          <div
            key={`spotlight-${s.id}`}
            ref={(el) => { if (el) startSpotlightAnimation(el, s); }}
            style={{
              position: 'absolute',
              inset: 0,
              background: s.color,
              opacity: 0,
              pointerEvents: 'none',
              willChange: 'opacity',
              zIndex: 1,
              maskImage: mask,
              WebkitMaskImage: mask,
              maskComposite: 'intersect',
              WebkitMaskComposite: 'source-in',
            }}
          />
        );
      })}
      {promos.map((p) => (
        <div
          key={`promo-${p.id}`}
          ref={(el) => { if (el) startPromotionAnimation(el, p); }}
          style={{
            position: 'absolute',
            ...pieceBox,
            transform: positionTransform(p.col, p.row),
            pointerEvents: 'none',
            perspective: 800,
            zIndex: 4,
          }}
        >
          <div
            data-promo-pillar
            style={{
              // A vertical shaft centered on the square, fading at both
              // ends, so it reads on any rank — a back-rank promotion has
              // no board above it for a pillar rising from the square.
              position: 'absolute',
              left: '-30%',
              right: '-30%',
              top: '-230%',
              bottom: '-230%',
              transformOrigin: '50% 50%',
              opacity: 0,
              willChange: 'transform, opacity',
              maskImage: 'linear-gradient(to bottom, transparent, #000 38%, #000 62%, transparent)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent, #000 38%, #000 62%, transparent)',
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: `linear-gradient(90deg, ${withAlpha(p.color, 0)}, ${withAlpha(p.color, 0.3)} 20%, ${withAlpha(p.color, 0.75)} 50%, ${withAlpha(p.color, 0.3)} 80%, ${withAlpha(p.color, 0)})`,
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: '35%',
                right: '35%',
                background: 'linear-gradient(90deg, rgba(255, 255, 255, 0), rgba(255, 255, 255, 0.95) 50%, rgba(255, 255, 255, 0))',
              }}
            />
          </div>
          {p.motes.map((m, i) => (
            <div
              key={`mote-${i}`}
              data-promo-mote
              style={{ position: 'absolute', inset: 0, opacity: 0, willChange: 'transform, opacity' }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: `${50 - m.size / 2}%`,
                  top: `${50 - m.size / 2}%`,
                  width: `${m.size}%`,
                  height: `${m.size}%`,
                  borderRadius: '50%',
                  background: `radial-gradient(closest-side, #ffffff 30%, ${withAlpha(p.color, 0.8)} 60%, ${withAlpha(p.color, 0)})`,
                }}
              />
            </div>
          ))}
          <div
            data-promo-ring
            style={{
              position: 'absolute',
              inset: '8%',
              borderRadius: '50%',
              border: `2px solid ${p.color}`,
              boxShadow: `0 0 6px ${withAlpha(p.color, 0.9)}, inset 0 0 6px ${withAlpha(p.color, 0.6)}`,
              opacity: 0,
              willChange: 'transform, opacity',
            }}
          />
          {p.fromPieceKey && (
            <div
              data-promo-old
              style={{ position: 'absolute', inset: 0, opacity: 1, transformOrigin: 'center center', willChange: 'transform, opacity' }}
            >
              <div style={{ width: '100%', height: '100%', transform: flipPieces ? 'rotate(180deg)' : undefined, transformOrigin: 'center center' }}>
                <PieceGlyph pieceKey={p.fromPieceKey} pieceSet={pieceSet} customPieces={customPieces} />
              </div>
            </div>
          )}
          {p.toPieceKey && (
            <div
              data-promo-new
              style={{ position: 'absolute', inset: 0, opacity: 0, transformStyle: 'preserve-3d', transformOrigin: 'center center', willChange: 'transform, opacity, filter' }}
            >
              <div style={{ width: '100%', height: '100%', transform: flipPieces ? 'rotate(180deg)' : undefined, transformOrigin: 'center center' }}>
                <PieceGlyph pieceKey={p.toPieceKey} pieceSet={pieceSet} customPieces={customPieces} />
              </div>
            </div>
          )}
          <div
            data-promo-flash
            style={{
              position: 'absolute',
              inset: '-40%',
              borderRadius: '50%',
              background: `radial-gradient(circle, #ffffff 0%, ${p.color} 35%, transparent 70%)`,
              opacity: 0,
              willChange: 'opacity',
            }}
          />
        </div>
      ))}
      {implodes.map((im) => (
        <div
          key={`implode-${im.id}`}
          ref={(el) => { if (el) startImplodeAnimation(el, im); }}
          style={{
            position: 'absolute',
            ...pieceBox,
            transform: positionTransform(im.col, im.row),
            pointerEvents: 'none',
            zIndex: 4,
          }}
        >
          <div
            data-implode-ring
            style={{ position: 'absolute', inset: '-12%', borderRadius: '50%', border: `2px solid ${im.color}`, boxShadow: `0 0 10px ${im.color}`, opacity: 0, willChange: 'transform, opacity' }}
          />
          <div
            data-implode-ring
            style={{ position: 'absolute', inset: '12%', borderRadius: '50%', border: `2px solid ${im.color}`, boxShadow: `0 0 10px ${im.color}`, opacity: 0, willChange: 'transform, opacity' }}
          />
          <div
            data-implode-core
            style={{ position: 'absolute', inset: '28%', borderRadius: '50%', background: 'radial-gradient(circle, rgba(0, 0, 0, 0.9), transparent 70%)', opacity: 0, willChange: 'transform, opacity' }}
          />
          {im.pieceKey && (
            <div
              data-implode-piece
              style={{ position: 'absolute', inset: 0, opacity: 1, transformOrigin: 'center center', willChange: 'transform, opacity' }}
            >
              <div style={{ width: '100%', height: '100%', transform: flipPieces ? 'rotate(180deg)' : undefined, transformOrigin: 'center center' }}>
                <PieceGlyph pieceKey={im.pieceKey} pieceSet={pieceSet} customPieces={customPieces} />
              </div>
            </div>
          )}
          <div
            data-implode-flash
            style={{ position: 'absolute', inset: '-30%', borderRadius: '50%', background: `radial-gradient(circle, #ffffff 0%, ${im.color} 40%, transparent 70%)`, opacity: 0, willChange: 'opacity' }}
          />
        </div>
      ))}
      {checkmates.map((cm) => (
        <div key={`mate-${cm.id}`} ref={(el) => { if (el) startCheckmateAnimation(el, cm); }}>
          {cm.dim && (
            <div
              data-mate-dim
              style={{
                position: 'absolute',
                inset: 0,
                background: 'rgba(3, 7, 15, 0.55)',
                opacity: 0,
                pointerEvents: 'none',
                zIndex: 3,
                willChange: 'opacity',
              }}
            />
          )}
          <div
            style={{
              position: 'absolute',
              ...pieceBox,
              transform: positionTransform(cm.col, cm.row),
              pointerEvents: 'none',
              zIndex: 5,
            }}
          >
            <div
              data-mate-dust
              style={{
                position: 'absolute',
                left: '10%',
                bottom: '-4%',
                width: '55%',
                height: '26%',
                borderRadius: '50%',
                background: `radial-gradient(ellipse at center, ${cm.color}55 0%, transparent 70%)`,
                opacity: 0,
                willChange: 'transform, opacity',
              }}
            />
            {cm.pieceKey && (
              <div
                data-mate-piece
                style={{
                  position: 'absolute',
                  inset: 0,
                  // Pivot on the base of the piece so it tips rather than spins.
                  transformOrigin: '50% 92%',
                  willChange: 'transform',
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    transform: flipPieces ? 'rotate(180deg)' : undefined,
                    transformOrigin: 'center center',
                  }}
                >
                  <PieceGlyph pieceKey={cm.pieceKey} pieceSet={pieceSet} customPieces={customPieces} />
                </div>
              </div>
            )}
          </div>
        </div>
      ))}
      {annotations.map((an) => {
        const pos = ANNOTATION_POSITIONS[an.corner];
        return (
          <div
            key={`annot-${an.id}`}
            ref={(el) => {
              if (!el) { annotationElsRef.current.delete(an.id); return; }
              annotationElsRef.current.set(an.id, el);
              startAnnotationAnimation(el, an);
            }}
            style={{
              position: 'absolute',
              ...pieceBox,
              transform: positionTransform(an.col, an.row),
              pointerEvents: 'none',
              zIndex: 9,
              opacity: 0,
              display: 'flex',
              alignItems: pos.align,
              justifyContent: pos.justify,
              padding: an.corner === 'center' ? 0 : '6%',
              willChange: 'transform, opacity',
            }}
          >
            <span
              style={{
                background: an.background,
                color: an.color,
                fontSize: an.fontSize ?? 'clamp(9px, 2.1cqw, 15px)',
                fontWeight: 700,
                lineHeight: 1.15,
                padding: '0.18em 0.42em',
                borderRadius: '0.25em',
                whiteSpace: 'nowrap',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.35)',
              }}
            >
              {an.text}
            </span>
          </div>
        );
      })}
      {lasers.map((l) => {
        const gradient = HEX6.test(l.color)
          ? `linear-gradient(90deg, ${l.color}00 0%, ${l.color} 60%, #ffffff 100%)`
          : `linear-gradient(90deg, transparent, ${l.color} 60%, #ffffff)`;
        return (
          <div
            key={`laser-${l.id}`}
            ref={(el) => { if (el) startLaserAnimation(el, l); }}
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 8 }}
          >
            <div
              data-laser-beam
              style={{
                position: 'absolute',
                left: `${l.sx}%`,
                top: `${l.sy}%`,
                width: `${l.dist}%`,
                height: `${l.widthPx}px`,
                marginTop: `${-l.widthPx / 2}px`,
                transformOrigin: '0 50%',
                transform: `rotate(${l.angle}deg)`,
                background: gradient,
                borderRadius: `${l.widthPx}px`,
                boxShadow: `0 0 ${l.widthPx * 2}px ${l.glowColor}, 0 0 ${l.widthPx * 4}px ${l.glowColor}`,
                opacity: 0,
                willChange: 'transform, opacity',
              }}
            />
            <div
              data-laser-tip
              style={{
                position: 'absolute',
                left: `${l.ex}%`,
                top: `${l.ey}%`,
                width: `${l.widthPx * 3}px`,
                height: `${l.widthPx * 3}px`,
                marginLeft: `${-l.widthPx * 1.5}px`,
                marginTop: `${-l.widthPx * 1.5}px`,
                borderRadius: '50%',
                background: `radial-gradient(circle, #ffffff 0%, ${l.glowColor} 40%, transparent 70%)`,
                opacity: 0,
                willChange: 'opacity',
              }}
            />
          </div>
        );
      })}
      {drawnArrows.map((a) => (
        <svg
          key={`draw-arrow-${a.id}`}
          ref={(el) => { if (el) startDrawArrowAnimation(el, a); }}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            overflow: 'visible',
            zIndex: 8,
          }}
          viewBox="-4 -4 8 8"
          preserveAspectRatio="xMidYMid slice"
        >
          <path
            data-draw-arrow-shaft
            fill="none"
            stroke={a.color}
            strokeWidth={a.widthPx}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            style={{
              filter: `drop-shadow(0 0 ${a.widthPx * 2}px ${a.glowColor})`,
              opacity: 1,
            }}
          />
          <path
            data-draw-arrow-head
            fill={a.color}
            stroke="none"
            style={{
              filter: `drop-shadow(0 0 ${a.widthPx * 1.5}px ${a.glowColor})`,
              opacity: 0,
            }}
          />
        </svg>
      ))}
    </div>
  );
}));
