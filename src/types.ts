import type { CSSProperties, ReactNode } from 'react';
import type { MoveAnimationOptions, MoveAnimationPreset } from './core/motion';
import type { BoardSvgOptions } from './core/boardSvg';

// ── Square & Coordinate Types ──────────────────────────────────────

export type File = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
export type Rank = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';
export type Square = `${File}${Rank}`;
export type Pos = [number, number]; // [file 0-7, rank 0-7]
export type ScreenPos = [number, number]; // [x px, y px]

export const FILES: readonly File[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const RANKS: readonly Rank[] = ['1', '2', '3', '4', '5', '6', '7', '8'];

// ── Piece Types ────────────────────────────────────────────────────

export type PieceColor = 'w' | 'b';
export type PieceRole = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PieceKey = `${PieceColor}${Uppercase<PieceRole>}`;

export interface Piece {
  color: PieceColor;
  role: PieceRole;
}

export type Pieces = Map<Square, Piece>;
export type PiecesDiff = Map<Square, Piece | undefined>;

// ── Board Orientation ──────────────────────────────────────────────

export type Orientation = 'white' | 'black';

// ── Arrows ─────────────────────────────────────────────────────────

export type ArrowBrush = 'green' | 'red' | 'blue' | 'yellow';

export interface Arrow {
  startSquare: string;
  endSquare: string;
  color: string;
  brush?: ArrowBrush;
  /**
   * Optional stable identity used for enter/exit fade tracking.
   * Defaults to `${startSquare}-${endSquare}-${color}`.
   * Prefer setting this when the same geometric arrow can reappear
   * (e.g. staggered checkmate sequences).
   */
  id?: string;
  /**
   * Per-arrow fade-in duration in ms when this arrow is added.
   * Overrides `arrowVisuals.fadeInMs`. `0` = instant appear.
   */
  fadeInMs?: number;
  /**
   * Per-arrow fade-out duration in ms when this arrow is removed
   * from the controlled `arrows` array. Overrides `arrowVisuals.fadeOutMs`.
   * `0` = instant remove.
   */
  fadeOutMs?: number;
}

export interface ArrowBrushes {
  green: string;
  red: string;
  blue: string;
  yellow: string;
}

export const DEFAULT_ARROW_BRUSHES: ArrowBrushes = {
  green: '#15781B',
  red: '#882020',
  blue: '#003088',
  yellow: '#e68f00',
};

// ── Premove ────────────────────────────────────────────────────────

export interface PremoveConfig {
  enabled: boolean;
  showDests?: boolean;         // show premove destination dots
  current?: [string, string] | null;  // controlled premove [from, to]; null/undefined clears when present
  events?: {
    set?: (from: string, to: string) => void;
    unset?: () => void;
  };
}

// ── Dests (legal move destinations) ────────────────────────────────

export type Dests = Map<Square, Square[]>;

// ── Theme ──────────────────────────────────────────────────────────

export interface BoardTheme {
  id: string;
  name: string;
  darkSquare: string;
  lightSquare: string;
  margin?: string;
  lastMoveHighlight?: string;
  selectedPiece?: string;
}

export interface SquareVisuals {
  markOverlay?: string;
  markOutline?: string;
  selectedOutline?: string;
  legalDot?: string;
  legalDotOutline?: string;
  legalCaptureRing?: string;
  premoveDot?: string;
  premoveCaptureRing?: string;
  premoveCurrent?: string;
  /** Visual style for the currently-queued premove from/to squares. Default: 'fill'. */
  premoveCurrentStyle?: 'fill' | 'dashed' | 'both';
  /** Border width (px) when `premoveCurrentStyle` is 'dashed' or 'both'. Default: 3. */
  premoveCurrentBorderWidth?: number;
  /** Border color for the dashed box. Defaults to `premoveCurrent` when undefined. */
  premoveCurrentBorderColor?: string;
  checkGradient?: string;

  // Selected piece style
  /** How to highlight the selected piece square: background color only, border only, or both. Default: 'fill' */
  selectedStyle?: 'fill' | 'border' | 'both';
  /** Border width in px when selectedStyle includes a border. Default: 4 */
  selectedBorderWidth?: number;

  // Legal move indicator style
  /** Legal move indicator: filled 'dot' or hollow 'ring'. Default: 'ring' */
  legalMoveStyle?: 'dot' | 'ring';
  /** Outer radius of the hollow ring as % of square size. Default: 24 */
  legalRingOuterRadius?: number;
  /** Inner radius of the hollow ring as % of square size. Default: 17 */
  legalRingInnerRadius?: number;
  /** Inset border width in px for capture-move rings. Default: 3 */
  legalCaptureRingWidth?: number;
  /** Shape for capture-move rings (applies to both legal and premove captures). Default: 'square' */
  legalCaptureRingShape?: 'circle' | 'square';
  /** Corner radius (% of square size) when `legalCaptureRingShape` is 'square'. Default: 14 */
  legalCaptureRingCornerRadius?: number;

  // Drag hover
  /** Color overlay for the square the piece is hovering over during drag. Default: selectedPiece color at 0.3 opacity */
  dragOverHighlight?: string;
}

export type ArrowHeadShape = 'classic' | 'open' | 'concave' | 'diamond';

export interface ArrowVisuals {
  // ── Geometry ──
  /** Stroke width in board-units (1 = one square). Default: 0.086 (~5.5/64). */
  lineWidth?: number;
  /** Line + arrowhead opacity. Default: 0.85. */
  opacity?: number;
  /** Distance to pull back the arrow TIP from the target square center. Board-units. Default: 0.18. */
  margin?: number;
  /** Distance to pull the arrow SHAFT forward from the source square center (gap at origin). Board-units. Default: 0. */
  startOffset?: number;
  /** Arrowhead length along the arrow direction (marker units; scales with lineWidth). Default: 3.2. */
  headLength?: number;
  /** Arrowhead width perpendicular to arrow direction (marker units). Default: 3.5. */
  headWidth?: number;

  // ── Line style ──
  /** Stroke cap for the shaft ends. Default: 'round'. */
  lineCap?: 'round' | 'butt' | 'square';
  /** Stroke join for the arrowhead corners. Default: 'miter'. */
  lineJoin?: 'round' | 'miter' | 'bevel';
  /** SVG dash pattern for the shaft, e.g. '0.22 0.16'. Default: undefined (solid). */
  dashArray?: string;
  /** SVG dash offset, advances the dash pattern start. Default: 0. */
  dashOffset?: number;
  /** @deprecated alias for dashArray. */
  dash?: string;

  // ── Head style ──
  /** Arrowhead shape. Default: 'classic'. */
  headShape?: ArrowHeadShape;
  /**
   * Morphs the arrowhead from a sharp triangle (0) toward a fully rounded bullet/circle shape (1).
   * The two slanted edges transition from straight lines into quarter-ellipse arcs; the base edge
   * where the shaft meets stays perfectly straight and untouched. Default: 0 (sharp).
   */
  headCornerRadius?: number;

  // ── Knight moves ──
  /**
   * How to draw an arrow whose start/end form a knight's move (a 1×2 / 2×1 leap).
   * 'l-shaped' bends the shaft into an L — the 2-square leg first, then a right-angle
   * turn into the 1-square leg toward the target, like lichess. 'straight' draws a
   * direct line. Default: 'l-shaped'.
   */
  knightArrowShape?: 'l-shaped' | 'straight';

  // ── Outline (optional, rendered only when outlineWidth > 0) ──
  /** Outline color painted behind the shaft and around the arrowhead. Default: rgba(0,0,0,0.45). */
  outlineColor?: string;
  /** Outline thickness in board-units. 0 disables outline rendering. Default: 0. */
  outlineWidth?: number;

  // ── Enter / exit fade ──
  /**
   * Default fade-in duration (ms) for newly appearing arrows.
   * Overridden by each arrow's `fadeInMs`. Default: `0` (instant).
   */
  fadeInMs?: number;
  /**
   * Default fade-out duration (ms) for arrows removed from the controlled list.
   * Removed arrows stay rendered until the fade finishes.
   * Overridden by each arrow's `fadeOutMs`. Default: `0` (instant).
   */
  fadeOutMs?: number;

  // ── Deprecated legacy marker knobs (still honored) ──
  /** @deprecated Use headLength. */
  markerWidth?: number;
  /** @deprecated Use headWidth. */
  markerHeight?: number;
  /** @deprecated Computed from shape. */
  markerRefX?: number;
  /** @deprecated Computed from headWidth. */
  markerRefY?: number;
}

export interface NotationVisuals {
  fontFamily?: string;
  fontSize?: string | number;
  fontWeight?: number | string;
  /** Single color for all notation (margin mode). Overrides per-square colors in on-board mode. */
  color?: string;
  /** Color for notation rendered on light squares (on-board mode only). Defaults to theme.darkSquare. */
  onLightSquareColor?: string;
  /** Color for notation rendered on dark squares (on-board mode only). Defaults to theme.lightSquare. */
  onDarkSquareColor?: string;
  opacity?: number;
  onBoardFontSize?: string | number;
  onBoardLeftOffset?: string | number;
  onBoardBottomOffset?: string | number;
}

export interface PromotionVisuals {
  backdropColor?: string;
  panelColor?: string;
  panelBorderColor?: string;
  panelShadow?: string;
  panelRadius?: string;
  titleColor?: string;
  optionBackground?: string;
  optionHoverBackground?: string;
  optionBorderColor?: string;
  optionTextColor?: string;
  optionRadius?: string;
  cancelTextColor?: string;
}

export interface OverlayVisuals {
  background?: string;
  color?: string;
  borderRadius?: string;
  fontSize?: string;
  fontWeight?: number | string;
  padding?: string;
}

// ── Piece Set ──────────────────────────────────────────────────────

export interface PieceSet {
  id: string;
  name: string;
  path: string; // URL path prefix, pieces at `${path}/wp.svg`, etc.
}

// ── Highlights ─────────────────────────────────────────────────────

export interface SquareHighlight {
  square: Square;
  className?: string;
  color?: string;
}

// ── Move Quality Badge ─────────────────────────────────────────────

export interface MoveQualityBadge {
  square: Square;
  icon: string; // URL to badge icon
  label?: string;
}

// ── Extensibility: Custom Animation Events ─────────────────────────

export interface AnimationEvent {
  type: 'check' | 'checkmate' | 'capture' | 'promotion' | 'castle' | string;
  square?: string;
  pieces?: string[];
}

// ── Extensibility: Text Overlay ────────────────────────────────────

export interface TextOverlay {
  id: string;
  text: string;
  square?: string;
  position?: { x: number; y: number };
  duration?: number;
  className?: string;
  style?: CSSProperties;
}

// ── Teaching helpers ───────────────────────────────────────────────

/**
 * A translucent hint piece rendered on a square without touching the real
 * position. Useful for lessons: "your knight belongs here".
 */
export interface GhostPiece {
  square: string;
  /** Piece key like 'wN', 'bQ'. */
  piece: string;
  /** Opacity of the ghost. Default: 0.45. */
  opacity?: number;
  /** Scale of the ghost piece within its square. Default: 1. */
  scale?: number;
}

export interface AnimateMoveOptions {
  /** Total demonstration duration in ms. Default: 900 (slow, teaching pace). */
  durationMs?: number;
  /**
   * Animate a translucent copy and leave the real position untouched
   * (the copy fades out at the destination). Default: false.
   */
  ghost?: boolean;
  /**
   * Hide the real piece on the origin square while the demo piece glides
   * (only when not a ghost). Default: true.
   */
  hideOriginal?: boolean;
  /** Scale applied while the piece is "picked up". Default: 1.18. */
  liftScale?: number;
  /** Piece key like 'wQ' to animate when the origin square is empty. */
  piece?: string;
}

export interface PulseSquareOptions {
  /** Ring color. Default: 'rgba(255, 188, 66, 0.95)'. */
  color?: string;
  /** Duration of one pulse in ms. Default: 700. */
  durationMs?: number;
  /** Number of pulses. Default: 2. */
  times?: number;
}

/**
 * Lean a single piece over — the resign/checkmate gesture, but as a plain
 * transform you control (angle, speed, direction) rather than a scripted
 * cinematic. The piece rotates about its own centre, so it leans in place
 * instead of swinging off its bottom edge. See `ref.tiltPiece`.
 */
export interface PieceTiltOptions {
  /**
   * Angle in degrees. Positive leans toward `direction`, negative leans the
   * other way. 90 lays the piece on its side. Default: 84 (a toppled king).
   */
  angle?: number;
  /**
   * Which way the piece leans. 'auto' tips it away from the board centre.
   * Default: 'right'.
   */
  direction?: 'left' | 'right' | 'auto';
  /**
   * How long the tilt takes in ms — this is the speed knob, lower is faster.
   * 0 snaps to the angle instantly. Default: 600.
   */
  durationMs?: number;
  /**
   * Keep the angle when the animation ends: the piece stays down until
   * `resetPieceTilt` (or `clearTeachingEffects`). Set false to lean over and
   * spring back upright within `durationMs`. Default: true.
   */
  hold?: boolean;
  /**
   * Stay at the angle for this many ms, then stand back up on its own. The
   * whole gesture takes `durationMs + holdMs + durationMs` (lean, wait, return)
   * and the returned promise resolves when the piece is upright again.
   *
   * Setting this overrides `hold`, since it already says how long the tilt is
   * held. Default: undefined (`hold` decides).
   */
  holdMs?: number;
  /** CSS easing for the tilt. Default: 'cubic-bezier(0.34, 0.02, 0.62, 1)'. */
  easing?: string;
  /**
   * Pivot point as a CSS transform-origin. Default: '50% 50%' — the centre of
   * the piece. Pass '50% 92%' to tip it over on its base instead.
   */
  pivot?: string;
  /** Play even when the user prefers reduced motion (the angle is applied either way). */
  force?: boolean;
}

/**
 * A small text badge rendered on a square (attacker counts, move numbers,
 * "!" / "?" annotations, candidate-move letters, ...).
 */
export interface SquareLabel {
  text: string;
  color?: string;
  background?: string;
  fontSize?: string | number;
  /** Where inside the square to place the badge. Default: 'topRight'. */
  corner?: 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight' | 'center';
}

// ── Cinematic effects ──────────────────────────────────────────────

/**
 * Preset choreography for `cinematicMove`.
 *
 * - `'brilliant'`: spinning arc with a ghost trail and a slow-motion landing.
 * - `'great'`: a lighter spinning arc.
 * - `'smooth'`: a gentle arc with no landing effects, for everyday replay moves.
 * - `'slam'`: rises toward the viewer, hangs, then slams down.
 * - `'meteor'`: a high spinning arc that plunges in trailing embers.
 * - `'quiet'`: an understated glide for strong quiet moves. A micro-crouch,
 *   a whisper of lift, a long weighted deceleration with no bounce, then a
 *   thin gold ring on the square and one specular glint across the piece.
 * - `'sacrifice'`: the piece is offered. It rises slowly into a shaft of warm
 *   light while gold embers gather on the target square, descends solemnly,
 *   and the board's light dims for a beat as if a price was paid.
 * - `'charge'`: for knights. The piece rears, then makes two powerful hops
 *   along the L (dust kicks at each touchdown) and kicks the victim over.
 * - `'rookLift'`: rises straight up, glides along the file or rank at height,
 *   then drops with weight and a dust ring.
 * - `'thunder'`: the piece leaves toward the camera and strikes the target
 *   from above. Its shadow grows as it falls, then a crater ring, cracks,
 *   flying debris and a heavy camera shake.
 * - `'ram'`: grounded and heavy. It pulls back, accelerates along the line
 *   kicking up dust, knocks the victim backward and rocks to a stop.
 */
export type CinematicStyle =
  | 'brilliant' | 'great' | 'smooth' | 'slam' | 'meteor'
  | 'quiet' | 'sacrifice' | 'charge' | 'rookLift' | 'thunder' | 'ram';

/**
 * How a captured piece leaves the board in a `cinematicMove`.
 *
 * - `'blast'`: flung away spinning (the classic burst).
 * - `'shatter'`: cracks, then breaks into shards that fall with gravity and bounce.
 * - `'topple'`: knocked over onto its side, then slides off the square.
 * - `'knockback'`: shoved along the attacker's line of travel, tipping as it slides.
 * - `'dissolve'`: warms to gold and dissolves into rising ash.
 */
export type CaptureEffect = 'blast' | 'shatter' | 'topple' | 'knockback' | 'dissolve';

export interface CinematicMoveOptions {
  /** Choreography preset. Default: 'brilliant'. */
  style?: CinematicStyle;
  /** Total duration in ms. Default depends on style (brilliant: 2000). */
  durationMs?: number;
  /** Full rotateY turns during flight. Default depends on style. */
  spins?: number;
  /** Vertical arc peak in squares. Default depends on style. */
  arcHeight?: number;
  /** Scale applied while the piece is airborne. Default depends on style. */
  liftScale?: number;
  /** Glow color for the in-flight drop-shadow. Default depends on style. */
  glowColor?: string;
  /** Sparkle burst on landing. Default depends on style. */
  sparkles?: boolean;
  /** Expanding shockwave ring on landing. Default depends on style. */
  shockwave?: boolean;
  /** Badge text popped at the destination on landing (e.g. '!!'). */
  badge?: string;
  /** Badge background color. Default: '#26c2a3'. */
  badgeColor?: string;
  /** Compress the end of the flight so the final approach plays in slow motion. */
  slowMoLanding?: boolean;
  /**
   * Ghost afterimages trailing the flying piece. true uses the style default
   * count; a number sets the copy count (0 disables). Default depends on
   * style (brilliant/meteor: 4, others: off).
   */
  trail?: boolean | number;
  /** Radial light flash across the board at the impact moment. Default depends on style. */
  flash?: boolean;
  /**
   * When the destination square holds a piece, blast it away at the impact
   * moment (capture explosion). Default: true for brilliant/slam/meteor.
   */
  victimBlast?: boolean;
  /**
   * Camera shake fired exactly at impact. true uses style defaults; pass
   * numbers to tune. Default: true for slam/meteor, false otherwise.
   */
  impactShake?: boolean | { intensity?: number; durationMs?: number };
  /**
   * Called at the exact impact moment (piece contacts the square) — wire
   * sound effects or haptics here.
   */
  onImpact?: () => void;
  /**
   * How a captured piece leaves the board. Default depends on style:
   * brilliant/slam/meteor 'blast', quiet/sacrifice 'dissolve', charge and
   * rookLift 'topple', thunder 'shatter', ram 'knockback'.
   */
  captureEffect?: CaptureEffect;
  /**
   * Square of the captured piece when it is not the destination, as in en
   * passant (e.g. 'd5' for exd6). Setting it turns the capture effect on.
   * Default: the destination square.
   */
  captureSquare?: Square;
  /**
   * Dust puff kicked up around the square at touchdown. Default: true for
   * charge, rookLift, thunder and ram; false otherwise.
   */
  dust?: boolean;
  /**
   * One specular glint sweeps across the piece once it has landed. Default:
   * true for quiet and sacrifice; false otherwise.
   */
  glint?: boolean;
  /** Piece key like 'wQ' to animate when the origin square is empty. */
  piece?: string;
  /** Play the full choreography even when the user prefers reduced motion. */
  force?: boolean;
}

export interface PromotionBeamOptions {
  /** Final piece revealed (e.g. 'wQ'). When omitted the square's current piece stays. */
  piece?: string;
  /** Piece shown before the morph. Defaults to the piece currently on the square. */
  fromPiece?: string;
  /** Beam / glow color. Default: '#ffe27a' (gold). */
  color?: string;
  /** Total duration in ms. Default: 1500. */
  durationMs?: number;
  /** Play even when the user prefers reduced motion. */
  force?: boolean;
}

export interface ImplodeOptions {
  /** Piece to implode. Defaults to the piece currently on the square. */
  piece?: string;
  /** Vortex / glow color. Default: '#b07bff' (violet). */
  color?: string;
  /** Total duration in ms. Default: 750. */
  durationMs?: number;
  /** Play even when the user prefers reduced motion. */
  force?: boolean;
}

export interface CheckmateOptions {
  /** Piece that topples. Defaults to the piece currently on the square. */
  piece?: string;
  /** Which way the king falls. 'auto' tips it away from the board centre. Default: 'auto'. */
  direction?: 'left' | 'right' | 'auto';
  /** Total duration in ms. Default: 1600. */
  durationMs?: number;
  /** Dim the rest of the board while the king falls. Default: true. */
  dim?: boolean;
  /** Banner text shown as the king lands. Pass null to suppress it. Default: 'CHECKMATE'. */
  banner?: string | null;
  /** Accent colour for the banner glow and dust. Default: '#c0392b'. */
  color?: string;
  /** Play even when the user prefers reduced motion. */
  force?: boolean;
}

/** Where inside a square a label or annotation sits. */
export type SquareCorner = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight' | 'center';

export interface AnnotationOptions {
  /** Text colour. Default: '#ffffff'. */
  color?: string;
  /** Pill background. Default: 'rgba(17, 24, 39, 0.92)'. */
  background?: string;
  /** Placement inside the square. Default: 'center'. */
  corner?: SquareCorner;
  /** Font size, number in px or any CSS length. Default: scales with the square. */
  fontSize?: string | number;
  /** Auto-remove after this many ms. Omit to persist until cleared. */
  durationMs?: number;
  /** Entry animation. Default: 'pop'. */
  enter?: 'pop' | 'fade' | 'rise';
  /** Play the entry animation even when the user prefers reduced motion. */
  force?: boolean;
}

export interface AnnotationHandle {
  /** Replace the text in place, without replaying the entry animation. */
  setText: (text: string) => void;
  /** Fade out and remove. Resolves once gone. */
  clear: (durationMs?: number) => Promise<void>;
}

export interface CastleSwapOptions {
  /**
   * Choreography. 'teleport' flies both pieces in spinning arcs. 'vault'
   * keeps the king grounded in a weighted glide while the rook rises and
   * vaults over it; both land on the same frame with a dust puff.
   * Default: 'teleport'.
   */
  style?: 'teleport' | 'vault';
  /** Total duration in ms. Default: 1100 (teleport) or 1500 (vault). */
  durationMs?: number;
  /** Full rotateY turns each piece performs mid-swap. Default: 1. */
  spins?: number;
  /** Arc height in squares for the king lift (rook arcs lower). Default: 0.9. */
  arcHeight?: number;
  /** Glow color. Default: '#8fd0ff'. */
  glowColor?: string;
  /** Play even when the user prefers reduced motion. */
  force?: boolean;
}

export interface SpotlightOptions {
  /** Dim overlay color. Default: 'rgba(3,7,15,0.74)'. */
  color?: string;
  /** Fade-in duration in ms. Default: 420. */
  durationMs?: number;
  /** Radius of each spotlight hole in squares. Default: 0.72. */
  radius?: number;
  /** Play even when the user prefers reduced motion. */
  force?: boolean;
}

export interface SpotlightHandle {
  /** Fade the dim overlay out and remove it. Resolves when gone. */
  clear: (durationMs?: number) => Promise<void>;
}

export interface LaserOptions {
  /** Beam color. Default: '#ff3b3b'. */
  color?: string;
  /** Glow color behind the beam. Default: matches color. */
  glowColor?: string;
  /** Draw duration in ms. Default: 500. */
  durationMs?: number;
  /** Beam thickness in px. Default: 4. */
  widthPx?: number;
  /** Keep the beam until clearCinematics instead of auto-fading. Default: false. */
  persist?: boolean;
  /** Hold time before auto-fade when not persisted, in ms. Default: 400. */
  holdMs?: number;
  /** Play even when the user prefers reduced motion. */
  force?: boolean;
}

export interface DrawArrowOptions {
  /** Arrow color. Default: '#ff3b3b'. */
  color?: string;
  /** Glow color behind the arrow. Default: matches color. */
  glowColor?: string;
  /** Draw duration in ms. Default: 700. */
  durationMs?: number;
  /** Shaft thickness in px. Default: 4. */
  widthPx?: number;
  /** Arrowhead length in px. Default: 14. */
  headLengthPx?: number;
  /** Arrowhead width in px. Default: 12. */
  headWidthPx?: number;
  /** Keep the arrow until clearCinematics instead of auto-fading. Default: false. */
  persist?: boolean;
  /** Hold time before auto-fade when not persisted, in ms. Default: 400. */
  holdMs?: number;
  /** Play even when the user prefers reduced motion. */
  force?: boolean;
}

export interface CelebrateOptions {
  /** What to spawn. Default: 'both'. */
  kind?: 'confetti' | 'fireworks' | 'both';
  /** Overall duration in ms. Default: 2200. */
  durationMs?: number;
  /** Confetti / firework colors. Default: a festive palette. */
  colors?: string[];
  /** Play even when the user prefers reduced motion. */
  force?: boolean;
}

export interface PopBannerOptions {
  /** Banner text, e.g. 'BRILLIANT!!' or 'CHECKMATE'. */
  text: string;
  /** Text color. Default: '#ffffff'. */
  color?: string;
  /** Pill background. Default: none (glowing text only). */
  background?: string;
  /** Glow color behind the text. Default: '#26c2a3'. */
  glowColor?: string;
  /** Total duration in ms. Default: 1800. */
  durationMs?: number;
  /** Play even when the user prefers reduced motion. */
  force?: boolean;
}

export interface SquareBurstOptions {
  /** What to spawn. Default: 'both'. */
  kind?: 'sparkles' | 'shockwave' | 'both';
  /** Particle / ring color. Default: '#ffd65a'. */
  color?: string;
  /** Number of sparkle particles (clamped to 4..24). Default: 12. */
  particleCount?: number;
  /** Sparkle flight duration in ms. Default: 650. */
  durationMs?: number;
  /** Play even when the user prefers reduced motion. */
  force?: boolean;
}

export interface PopBadgeOptions {
  /** Badge text, e.g. '!!'. */
  text: string;
  /** Text color. Default: '#ffffff'. */
  color?: string;
  /** Badge background. Default: '#26c2a3'. */
  background?: string;
  /** Total lifetime (pop + hold + fade) in ms. Default: 1600. */
  durationMs?: number;
  /** Placement inside the square. Default: 'topRight'. */
  corner?: 'topRight' | 'center';
  /** Play even when the user prefers reduced motion. */
  force?: boolean;
}

export interface CameraZoomOptions {
  /** Zoom scale. Default: 1.6. */
  scale?: number;
  /** Duration in ms. Default: 600. */
  durationMs?: number;
  /** CSS easing. Default: a gentle ease-out. */
  easing?: string;
  /** Animate even when the user prefers reduced motion. */
  force?: boolean;
}

export interface CameraTiltOptions {
  /** 3D tilt around the X axis in degrees. Default: 18. */
  rotateX?: number;
  /** 3D tilt around the Y axis in degrees. Default: 0. */
  rotateY?: number;
  /** Duration in ms. Default: 600. */
  durationMs?: number;
  /** CSS easing. Default: a gentle ease-out. */
  easing?: string;
  /** Animate even when the user prefers reduced motion. */
  force?: boolean;
}

export interface CameraShakeOptions {
  /** Peak jitter in px. Default: 6. */
  intensity?: number;
  /** Duration in ms. Default: 400. */
  durationMs?: number;
  /** Animate even when the user prefers reduced motion. */
  force?: boolean;
}

export interface CameraDriftOptions {
  /** Peak Ken Burns scale. Default: 1.06. */
  scale?: number;
  /** One drift half-cycle in ms. Default: 6000. */
  durationMs?: number;
  /** Animate even when the user prefers reduced motion. */
  force?: boolean;
}

/** Options for `camera.stage3d` — the true-3D tabletop camera. */
export interface CameraStage3dOptions {
  /**
   * Camera pitch in degrees: 0 looks straight down at the board, larger
   * values lower the camera toward the table (85 max). Default: 50.
   */
  pitch?: number;
  /**
   * Camera yaw (angle around the table) in degrees. Default: 0, or the
   * current yaw when the board is already staged.
   */
  yaw?: number;
  /** Board scale on the stage — keeps the near edge in frame. Default: 0.84. */
  zoom?: number;
  /**
   * Stand the pieces upright as camera-facing billboards anchored at their
   * base, with soft contact shadows. Default: true.
   */
  standPieces?: boolean;
  /** Slab thickness in board units (a square is 100). Default: 34. */
  thickness?: number;
  /** Camera move duration in ms. Default: 1500. */
  durationMs?: number;
  /** CSS easing of the camera move. Default: a crane-style ease-in-out. */
  easing?: string;
  /** Animate even when the user prefers reduced motion (otherwise it cuts to the end state). */
  force?: boolean;
}

/** Options for `camera.flat` — return from the 3D stage to the 2D board. */
export interface CameraFlatOptions {
  /** Duration in ms. Default: 1100. */
  durationMs?: number;
  /** CSS easing. Default: a crane-style ease-in-out. */
  easing?: string;
  /** Animate even when the user prefers reduced motion (otherwise it cuts to 2D). */
  force?: boolean;
}

/** Options for `camera.orbit` — sweep the camera around the staged board. */
export interface CameraOrbitOptions {
  /** Start yaw in degrees. Default: the current yaw. */
  fromYaw?: number;
  /** End yaw in degrees. Default: `fromYaw + 360` (one full orbit). */
  toYaw?: number;
  /** Also move to this pitch (degrees) while orbiting. Default: keep the current pitch. */
  pitch?: number;
  /** Duration of one sweep in ms. Default: 9000. */
  durationMs?: number;
  /** CSS easing. Default: ease-in-out for one sweep, 'linear' when looping. */
  easing?: string;
  /**
   * Loop until `flat()` / `reset()` / another orbit. A full 360° sweep loops
   * seamlessly; a partial sweep ping-pongs. The promise resolves once the
   * loop has started. Default: false.
   */
  loop?: boolean;
  /** Animate even when the user prefers reduced motion (otherwise it cuts to `toYaw`; loops are skipped). */
  force?: boolean;
}

/** Options for `camera.flip3d` — the board turns over in 3D. */
export interface CameraFlip3dOptions {
  /** Total duration in ms. Default: 1300. */
  durationMs?: number;
  /**
   * Called at the exact edge-on midpoint (board perpendicular to the screen).
   * Swap `orientation` here: the board finishes the turn showing the new side.
   */
  onMidpoint?: () => void;
  /** Turn direction: 1 turns the right edge away from the viewer, -1 the left. Default: 1. */
  direction?: 1 | -1;
  /** How far the board lifts toward the camera mid-flip, as a fraction of its width (it also pulls back to 80% scale). Default: 0.04. */
  lift?: number;
  /** Animate even when the user prefers reduced motion (otherwise onMidpoint fires and it resolves). */
  force?: boolean;
}

/**
 * WAAPI-driven "camera" that transforms the board root element.
 *
 * IMPORTANT: camera transforms change getBoundingClientRect, so
 * pointer-to-square math is wrong while zoomed/tilted — cinematics are meant
 * for non-interactive replay boards (`interactive={false}`). `reset()`
 * restores correctness. Board METRICS (square sizes, piece positions) are
 * unaffected because the board measures itself via offsetWidth/offsetHeight.
 */
export interface CameraController {
  /** Zoom toward a square (transform-origin at its center). */
  zoomTo: (square: Square, options?: CameraZoomOptions) => Promise<void>;
  /** Zoom back to identity scale. */
  zoomOut: (options?: CameraZoomOptions) => Promise<void>;
  /** Tilt the board in 3D (perspective + rotateX/rotateY). */
  tilt: (options?: CameraTiltOptions) => Promise<void>;
  /** Impact shake: decaying translate jitter. */
  shake: (options?: CameraShakeOptions) => Promise<void>;
  /** Slow Ken Burns wander (a gentle yaw sway while staged). Runs until stopped. */
  drift: (options?: CameraDriftOptions) => { stop: () => void };
  /**
   * TRUE 3D (CSS only): tilt the board into a perspective tabletop shot with
   * a physical slab edge and floor shadow; with `standPieces` the pieces
   * rise upright as camera-facing billboards with contact shadows. Overlays
   * stay glued to the board plane. While staged, `zoomTo`/`zoomOut` frame a
   * square in 3D, `tilt` changes the pitch and `drift` sways the yaw.
   *
   * The 3D engine ships with the broadcast toolkit: `stage3d`, `flat`,
   * `orbit` and `flip3d` need `enableBroadcast()` from
   * `'chessiro-canvas/broadcast'` (without it they warn once and resolve).
   */
  stage3d: (options?: CameraStage3dOptions) => Promise<void>;
  /** Leave the 3D stage: pieces lie down, the camera returns to 2D and every 3D style is removed. */
  flat: (options?: CameraFlatOptions) => Promise<void>;
  /**
   * Orbit the camera around the board (stages it first when flat). Standing
   * pieces keep facing the camera throughout — no per-frame JavaScript.
   */
  orbit: (options?: CameraOrbitOptions) => Promise<void>;
  /**
   * Turn the whole board over in 3D (slab edge visible mid-flip). Swap the
   * board orientation in `onMidpoint`. Works flat or staged.
   */
  flip3d: (options?: CameraFlip3dOptions) => Promise<void>;
  /** Cancel all camera animations and clear transforms (also fully exits the 3D stage). */
  reset: () => void;
}

// ── Broadcast toolkit ──────────────────────────────────────────────
//
// Broadcast-grade overlays for streamed / televised chess: zones, tactics,
// analysis overlays, piece effects and 3D. Exposed as `ref.broadcast`
// and as `playCinematic` steps. Each feature family keeps its types in its
// own section below.

/** Returned by persistent broadcast effects. */
export interface BroadcastHandle {
  /** Animate out and remove. Resolves when gone. */
  clear: (durationMs?: number) => Promise<void>;
}

// ── section: zones types ──

/**
 * The material palette of the zone family. 'gold' is burnished gold leaf and
 * warm tungsten light; 'ivory' a pale bone inlay; 'ember' hot orange for
 * danger; 'crimson' deep red for threats; 'sage' olive green for safety.
 */
export type ZoneTone = 'gold' | 'ivory' | 'ember' | 'crimson' | 'sage';

/**
 * Treatment of a zone.
 * 'inlay' — everything: a gold-leaf frame drawn by a travelling spark, gilt
 * corner mounts, warm light pooling inside and one sheen sweep.
 * 'mounts' — gilt corner mounts only. 'outline' — the inlaid frame only.
 * 'fill' — the warm light pool only.
 */
export type ZoneStyle = 'inlay' | 'mounts' | 'outline' | 'fill';

export interface ZoneOptions {
  /** Material of the frame, mounts and light. Default: 'gold'. */
  tone?: ZoneTone;
  /** Any CSS colour instead of a tone (highlights and shadows are derived from it). Default: none (uses `tone`). */
  color?: string;
  /** Engraved plaque text, e.g. 'Kingside shelter'. Set in spaced serif capitals. Default: none. */
  label?: string;
  /**
   * Where the plaque docks on the first island (the one holding the first
   * square passed). 'auto' sits above the zone, falling back to below, then
   * inside when there is no room. Default: 'auto'.
   */
  labelPosition?: 'auto' | 'top' | 'bottom' | 'inside';
  /** See ZoneStyle. Default: 'inlay'. */
  style?: ZoneStyle;
  /** Strength of the warm light pooling inside the region, 0..1. Default: 0.75. */
  light?: number;
  /** Idle life after the entrance: a slow glint crosses the frame every few seconds. Default: true. */
  pulse?: boolean;
  /** Engrave the square range (e.g. 'f7 – h8') as a second line on the plaque. Default: false. */
  readout?: boolean;
  /** Entrance length in ms (the spark's trace, mounts and light scale with it). Default: 1100. */
  durationMs?: number;
  /**
   * Stable id: calling `zone()` (or a `zone` step) again with the same id
   * morphs the live zone to the new squares instead of stacking a new one.
   * Default: none.
   */
  id?: string;
  /** Play the full animation even when the user prefers reduced motion. Default: false. */
  force?: boolean;
}

export interface ZoneHandle extends BroadcastHandle {
  /** Resolves when the latest entrance / morph has settled. */
  readonly ready: Promise<void>;
  /** Squares currently framed. */
  readonly squares: Square[];
  /**
   * Morph to a new square set: the old leaf lifts, the spark draws the new
   * frame, mounts reseat and the plaque glides. `label`: a string replaces
   * the plaque, null removes it, undefined keeps it.
   */
  update: (squares: Square[], label?: string | null) => Promise<void>;
  /** Replace (or with null remove) the plaque. */
  setLabel: (text: string | null) => Promise<void>;
  /** Emphasis: the light inside swells like a lamp turned up and a glint runs the whole frame. */
  flash: () => Promise<void>;
}

export interface LockOnOptions {
  /** Colour of the light. Default: 'gold' (warm tungsten). */
  tone?: ZoneTone;
  /** Any CSS colour for the light instead of a tone. Default: none. */
  color?: string;
  /** Engraved plaque under the pool of light, e.g. 'Weak point'. Default: none. */
  label?: string;
  /** How far the rest of the board falls into shadow, 0..0.8. Default: 0.36. */
  dim?: number;
  /** Dust motes drifting in the beam. Default: true. */
  motes?: boolean;
  /** Idle life: motes drift and the lamp breathes very slightly. Default: true. */
  pulse?: boolean;
  /** Length of the swing onto the square, in ms. Default: 1000. */
  durationMs?: number;
  /** Play the full animation even when the user prefers reduced motion. Default: false. */
  force?: boolean;
}

/** Persistent theatre spotlight returned by `broadcast.lockOn()`. */
export interface LockOnHandle extends BroadcastHandle {
  /** Resolves when the light has settled on the square (or the latest retarget). */
  readonly ready: Promise<void>;
  /** Square currently lit. */
  readonly square: Square;
  /** Swing the spotlight onto another square, with the inertia of a followspot. */
  retarget: (square: Square) => Promise<void>;
  /** Replace (or with null remove) the plaque. */
  setLabel: (text: string | null) => Promise<void>;
}

export interface CorridorOptions {
  /** Colour of the raking light and the heat. Default: 'gold'. */
  tone?: ZoneTone;
  /** Any CSS colour instead of a tone. Default: none. */
  color?: string;
  /** Engraved plaque at the far end, e.g. 'Open e-file'. Default: none. */
  label?: string;
  /** Time for the light to rake from `from` to `to`, in ms. Default: 360 + 110 per square. */
  durationMs?: number;
  /** Warmth the squares keep after they cool, 0..1. Default: 0.55. */
  hold?: number;
  /** Dust motes drifting along the lit lane. Default: true. */
  motes?: boolean;
  /** Idle life: a faint light re-rakes the lane every few seconds. Default: true. */
  pulse?: boolean;
  /** Play the full animation even when the user prefers reduced motion. Default: false. */
  force?: boolean;
}

/** Persistent lit lane returned by `broadcast.corridor()`. */
export interface CorridorHandle extends BroadcastHandle {
  /** Resolves when the first rake has heated every square. */
  readonly ready: Promise<void>;
  /** The squares of the corridor, from → to inclusive. */
  readonly squares: Square[];
  /** Rake the light down the lane again, re-heating each square. */
  replay: () => Promise<void>;
}

export interface CandidateTarget {
  /** Destination square. */
  to: Square;
  /** Engraved tag text at the target, e.g. 'I', 'Na5'. Default: none. */
  label?: string;
  /** Second line on the tag in italic, e.g. an eval '+0.9'. Default: none. */
  detail?: string;
  /** Material of this stroke. Default: the fan's `tone`. */
  tone?: ZoneTone;
  /** Any CSS colour for this stroke. Default: the fan's `color`. */
  color?: string;
}

export interface CandidatesOptions {
  /** Material for every stroke without its own. Default: 'gold'. */
  tone?: ZoneTone;
  /** Any CSS colour instead of a tone. Default: none. */
  color?: string;
  /** Delay between consecutive strokes in ms. Default: 180. */
  staggerMs?: number;
  /** Pen time per stroke in ms. Default: 640. */
  durationMs?: number;
  /** Rank emphasis: later targets get progressively finer, quieter strokes. Default: true. */
  ranked?: boolean;
  /** Idle life: a slow glint runs along each stroke now and then. Default: true. */
  pulse?: boolean;
  /** Play the full animation even when the user prefers reduced motion. Default: false. */
  force?: boolean;
}

/** Persistent candidate fan returned by `broadcast.candidates()`. */
export interface CandidatesHandle extends BroadcastHandle {
  /** Resolves when every stroke has dried and every tag has been set down. */
  readonly ready: Promise<void>;
  /** Brighten target `index` (0-based) and quieten the rest; null restores all. */
  highlight: (index: number | null) => void;
}

export interface VelvetStageOptions {
  /** Engraved plaque at the stage's edge, e.g. 'The only battlefield'. Default: none. */
  label?: string;
  /** Metal of the stage's lip and plaque. Default: 'gold'. */
  tone?: ZoneTone;
  /** Depth of the umber velvet shade over the rest of the board, 0..0.85. Default: 0.5. */
  veil?: number;
  /** How far the stage appears to rise, in board units (100 = one square). Default: 6. */
  lift?: number;
  /** Entrance length in ms. Default: 900. */
  durationMs?: number;
  /** Play the full animation even when the user prefers reduced motion. Default: false. */
  force?: boolean;
}

/** Persistent raised stage returned by `broadcast.velvetStage()`. */
export interface VelvetStageHandle extends BroadcastHandle {
  /** Resolves when the stage has risen and the lamp is on. */
  readonly ready: Promise<void>;
  /** Squares on the stage. */
  readonly squares: Square[];
  /** Lower the stage and raise it again over another set of squares. `label` as in ZoneHandle.update. */
  update: (squares: Square[], label?: string | null) => Promise<void>;
}

export interface CoinDropOptions {
  /** Metal of the coins. Default: 'gold'. */
  tone?: ZoneTone;
  /** Delay between coins in ms, in the order given. Default: 90. */
  staggerMs?: number;
  /** Coin diameter as a fraction of a square. Default: 0.4. */
  size?: number;
  /** Engraved numerals on the coins (1, 2, 3 … in the order given). Default: true. */
  numbered?: boolean;
  /** Play the full animation even when the user prefers reduced motion. Default: false. */
  force?: boolean;
}

/** Persistent set of coins returned by `broadcast.coinDrop()`. */
export interface CoinDropHandle extends BroadcastHandle {
  /** Resolves when the last coin has stopped wobbling. */
  readonly ready: Promise<void>;
  /** Squares holding a coin. */
  readonly squares: Square[];
  /** Drop coins on more squares (squares that already hold one are skipped). Resolves when they settle. */
  add: (squares: Square[]) => Promise<void>;
  /** Flick the coin on `square` off the board. Resolves when it has gone. */
  remove: (square: Square) => Promise<void>;
}

export interface CordonOptions {
  /** Colour of the velvet rope. Default: 'crimson'. */
  tone?: ZoneTone;
  /** Engraved plaque hung on the rope, e.g. 'No entry'. Default: none. */
  label?: string;
  /** Entrance length in ms (posts rise, then the rope drops and swings). Default: 1200. */
  durationMs?: number;
  /** Idle life: the rope sways very slightly. Default: true. */
  pulse?: boolean;
  /** Play the full animation even when the user prefers reduced motion. Default: false. */
  force?: boolean;
}

/** Persistent cordon returned by `broadcast.cordon()`. */
export interface CordonHandle extends BroadcastHandle {
  /** Resolves when the rope has stopped swinging. */
  readonly ready: Promise<void>;
  /** Squares inside the cordon. */
  readonly squares: Square[];
}
// ── end section: zones types ──

// ── section: analysis types ──

/** Options for `broadcast.attackWeb`. */
export interface AttackWebOptions {
  /** Thread metal for WHITE pieces' lines. Default '#c9973f' (burnished gold). */
  color?: string;
  /** Thread metal for BLACK pieces' lines. Default '#b4592c' (burnt copper). */
  blackColor?: string;
  /** Rim light and heat pool on attacked enemy pieces. Default '#e0662f' (ember). */
  hitColor?: string;
  /** Light pool under defended own pieces. Default '#7d9a5a' (sage). */
  defendColor?: string;
  /** Continue sliding lines (as a stitched hairline) through ONE blocker. Default false. */
  xray?: boolean;
  /** Colour of x-ray hairlines and the rim light on the piece behind. Default '#e0662f'. */
  xrayColor?: string;
  /** Delay between consecutive lines of one piece, ms. Default 38. */
  staggerMs?: number;
  /** Delay between consecutive pieces, ms. Default 90. */
  pieceStaggerMs?: number;
  /** Time for a thread to be drawn to full length, ms. Default 520. */
  durationMs?: number;
  /** An occasional specular glint runs along each thread while the web is up. Default true. */
  flow?: boolean;
  /** Light pools, rim lights and flinches on the pieces the lines land on. Default true. */
  rings?: boolean;
  /** An engraved gold coin with the count on squares hit by two or more lines. Default true. */
  counts?: boolean;
  /** Play the full animation even when the user prefers reduced motion. */
  force?: boolean;
}

/** Handle returned by `broadcast.attackWeb`. */
export interface AttackWebHandle extends BroadcastHandle {
  /** Resolves once every thread has been drawn (or the effect was cleared). */
  entered: Promise<void>;
  /** Squares the web reaches (attacked squares of every source piece). */
  targets: Square[];
}

/** Options for `broadcast.heatmap`. */
export interface HeatmapOptions {
  /**
   * Light for positive values (White's control): warm low sun. Default
   * '#fff3c4', deepened to amber automatically on light boards.
   */
  positiveColor?: string;
  /** Shade for negative values (Black's control). Default 'rgb(28, 18, 8)' (umber). */
  negativeColor?: string;
  /** Peak opacity of a fully saturated pool (0.1..0.9). Default 0.62. */
  maxOpacity?: number;
  /**
   * Value that maps to full saturation. Default 3 for `'control'`, otherwise
   * 1 (or the largest |value| when any exceeds 1).
   */
  domain?: number;
  /** Engrave each square's value in serif figures in its lower-left corner. Default false. */
  numbers?: boolean;
  /** Lay a gold-leaf frontier line where the light meets the shade. Default true. */
  frontier?: boolean;
  /** Dust motes hanging in the sunlit areas. Default true. */
  motes?: boolean;
  /** Where the light starts blooming from: a square or 'center'. Default 'center'. */
  revealFrom?: Square | 'center';
  /** Bloom delay per square of distance, ms. Default 70. */
  waveMs?: number;
  /** Per-square bloom duration, ms. Default 760. */
  durationMs?: number;
  /** Play the full animation even when the user prefers reduced motion. */
  force?: boolean;
}

/** Handle returned by `broadcast.heatmap`. */
export interface HeatmapHandle extends BroadcastHandle {
  /**
   * Cross-fade to new values (the frontier re-draws). Pass `'control'` to
   * recompute white-minus-black attackers from the board's CURRENT position
   * (use after a move).
   */
  update: (values: Partial<Record<Square, number>> | 'control', options?: { durationMs?: number }) => void;
  /** Resolves when the light has bloomed and the frontier is drawn (or the effect was cleared). */
  entered: Promise<void>;
}

/** Options for `broadcast.threatPulse`. */
export interface ThreatPulseOptions {
  /** Heat under the threatened piece and its rim light. Default '#a8261c' (crimson). */
  color?: string;
  /** Waves per drop: the main wave plus weaker echoes (1..4). Default 3. */
  rings?: number;
  /** How far the wave travels, in squares. Default 4. */
  radius?: number;
  /** How long the main wave takes to reach `radius`, ms. Default 1500. */
  expandMs?: number;
  /** Quiet time between drops, ms. Default 450. */
  gapMs?: number;
  /**
   * Number of drops. Default 1. Pass `Infinity` to loop until
   * `handle.clear()`; a finite pulse removes itself and resolves
   * `handle.finished`.
   */
  repeat?: number;
  /** Squares swell (lit ahead, shaded behind) as the crest passes. Default true. */
  tiles?: boolean;
  /** Dust lifts off the squares as the crest passes. Default true. */
  dust?: boolean;
  /** Pieces within reach bob on the swell (the threatened piece always drops). Default true. */
  bob?: boolean;
  /** Play the full animation even when the user prefers reduced motion. */
  force?: boolean;
}

/** Handle returned by `broadcast.threatPulse`. */
export interface ThreatPulseHandle extends BroadcastHandle {
  /** Resolves when the first wave has played out (or the effect was cleared). */
  entered: Promise<void>;
  /** Resolves when a finite pulse has fully played out, or after `clear()`; never for `repeat: Infinity` until cleared. */
  finished: Promise<void>;
}

/** Options for `broadcast.pathTrail`. */
export interface PathTrailOptions {
  /** Ember colour (head halo, cooling core, footprints). Default '#e0662f'. */
  color?: string;
  /** Time the ember takes per leg, ms. Default 680. */
  segmentMs?: number;
  /** Pause at each waypoint, ms. Default 200. */
  dwellMs?: number;
  /** Sideways bow of each leg as a fraction of its length (0 = straight). Default 0.16. */
  curvature?: number;
  /** Scale of the burned line in board units (17 = the default weight). Default 17. */
  width?: number;
  /** Engraved gold seals numbered 1, 2, 3… on each waypoint. Default true. */
  numbers?: boolean;
  /** Replace the numbers with custom text (e.g. SAN), one per waypoint after the first. */
  labels?: string[];
  /** A hollow brass ring on the starting square. Default true. */
  startMarker?: boolean;
  /** Smoke billowing off the trail behind the ember. Default true. */
  smoke?: boolean;
  /**
   * Hop a porcelain ghost of the piece along the path: a piece key like
   * 'wN', or 'auto' to use the piece standing on the first square. Omit for
   * the ember alone.
   */
  piece?: PieceKey | 'auto';
  /** Folder of piece SVGs when the board uses a custom piece set (see `pieceSet.path`). */
  piecePath?: string;
  /** Play the full animation even when the user prefers reduced motion. */
  force?: boolean;
}

/** Handle returned by `broadcast.pathTrail`. */
export interface PathTrailHandle extends BroadcastHandle {
  /** Resolves once the ember has reached the last square (or the effect was cleared). */
  finished: Promise<void>;
}

/** Options for `broadcast.pawnStructure`. */
export interface PawnStructureOptions {
  /** Whose pawns to read. Default 'both'. */
  side?: 'w' | 'b' | 'both';
  /** Gold links between pawns that protect each other, forged from the base up. Default true. */
  chains?: boolean;
  /** Mark the base of every chain (the pawn nothing protects): an engraved ember ring. Default true. */
  bases?: boolean;
  /** Isolated pawns: a crimson hairline ring and a hollow, uneasy shadow. Default true. */
  isolated?: boolean;
  /** Doubled pawns: an ember tie binding them on their file. Default true. */
  doubled?: boolean;
  /** Passed pawns: lantern light stepping up the file to the promotion square. Default true. */
  passed?: boolean;
  /** Small serif plaques naming each feature ('Base', 'Isolated', 'Passed', 'Doubled'). Default false. */
  labels?: boolean;
  /** Link metal for White's chains. Default '#c9973f' (gold). */
  color?: string;
  /** Link metal for Black's chains. Default '#b4592c' (copper). */
  blackColor?: string;
  /** Time to forge one link, ms. Default 380. */
  linkMs?: number;
  /** Play the full animation even when the user prefers reduced motion. */
  force?: boolean;
}

/** The pawn-structure reading behind `broadcast.pawnStructure`. */
export interface PawnStructureReport {
  /** Each chain from its base up (pawns linked by diagonal protection), longest first. */
  chains: Square[][];
  /** Base pawn of every chain of two or more. */
  bases: Square[];
  /** Pawns with no friendly pawn on either neighbouring file. */
  isolated: Square[];
  /** Groups of two or more same-coloured pawns on one file. */
  doubled: Square[][];
  /** Pawns with no enemy pawn ahead on their own or a neighbouring file. */
  passed: Square[];
}

/** Handle returned by `broadcast.pawnStructure`. */
export interface PawnStructureHandle extends BroadcastHandle {
  /** Resolves once every link, ring and runway has landed. */
  ready: Promise<void>;
  /** What was found (and drawn). */
  report: PawnStructureReport;
}

/** Options for `broadcast.weakSquares`. */
export interface WeakSquaresOptions {
  /** Serif plaque on the first crater, e.g. 'HOLE ON D5'. Default none. */
  label?: string;
  /** Rim colour of the crater's broken edge. Default '#e0662f' (ember). */
  color?: string;
  /** Delay between craters, ms. Default 140. */
  staggerMs?: number;
  /** Time for one square to cave in, ms. Default 640. */
  durationMs?: number;
  /** Play the full animation even when the user prefers reduced motion. */
  force?: boolean;
}

/** Handle returned by `broadcast.weakSquares`. */
export interface WeakSquaresHandle extends BroadcastHandle {
  /** Resolves once every crater has settled. */
  ready: Promise<void>;
  /** The squares drawn as craters. */
  squares: Square[];
}

/** Options for `broadcast.outpost`. */
export interface OutpostOptions {
  /**
   * Whose outpost it is. Default: the colour of the piece on the square, or
   * White when the square is empty.
   */
  side?: 'w' | 'b';
  /** Pawns that hold it up. Default: the side's pawns that protect the square. */
  supporters?: Square[];
  /** Serif plaque under the plinth, e.g. 'OUTPOST'. Default none. */
  label?: string;
  /** Plinth rim metal. Default '#c9973f' (gold). */
  color?: string;
  /** Buttress colour from the supporting pawns. Default '#7d9a5a' (sage). */
  supportColor?: string;
  /** How far the plinth rises, in board units (100 per square). Default 9. */
  height?: number;
  /** A shaft of warm light falls on the plinth. Default true. */
  light?: boolean;
  /** Entrance length, ms. Default 900. */
  durationMs?: number;
  /** Play the full animation even when the user prefers reduced motion. */
  force?: boolean;
}

/** Handle returned by `broadcast.outpost`. */
export interface OutpostHandle extends BroadcastHandle {
  /** Resolves once the plinth has risen and the buttresses are set. */
  ready: Promise<void>;
  /** The pawns drawn as supporters. */
  supporters: Square[];
}

// ── end section: analysis types ──

// ── section: 3d types ──

/** Options for `broadcast.pillars`. */
export interface PillarsOptions {
  /** Column height in board units (a square is 100). Default: 60. */
  height?: number;
  /** Per-square heights (board units) — turns the columns into a 3D bar chart. Overrides `height`. */
  heights?: Partial<Record<Square, number>>;
  /** Gold-leaf accent for the cap edge and the band under it. Default: '#c9973f'. */
  color?: string;
  /** Rise duration per column in ms. Default: 820. */
  durationMs?: number;
  /** Delay between columns (back rank first) in ms. Default: 75. */
  staggerMs?: number;
  /** Play the full animation even when the user prefers reduced motion (otherwise columns appear raised). */
  force?: boolean;
}

/** Handle returned by `broadcast.pillars`. `clear()` lowers the columns back into the board. */
export interface PillarsHandle extends BroadcastHandle {
  /** The raised squares, back rank first. */
  squares: Square[];
  /** Resolves when every column has finished rising (or the effect was cleared). */
  entered: Promise<void>;
}

/** Options for `broadcast.elevate`. */
export interface ElevateOptions {
  /** Hover height in board units (a square is 100). Default: 34. */
  height?: number;
  /** Gold-leaf accent for the engraved pedestal ring. Default: '#c9973f'. */
  color?: string;
  /** Warm rim light and soft occlusion on the lifted piece. Default: true. */
  glow?: boolean;
  /** Gentle levitation bob while elevated. Default: true. */
  bob?: boolean;
  /** Lift duration in ms. Default: 680. */
  durationMs?: number;
  /** Play the full animation even when the user prefers reduced motion (otherwise it appears lifted, no bob). */
  force?: boolean;
}

/** Handle returned by `broadcast.elevate`. `clear()` lands the piece. */
export interface ElevateHandle extends BroadcastHandle {
  /** Resolves when the lift has finished (or the effect was cleared). */
  entered: Promise<void>;
}

/**
 * The 3D camera methods, shared with `ref.camera` (same board, same state).
 * Exposed on `ref.broadcast.camera3d` so scripts and effects can drive the
 * stage; a stage started here is also flattened by `broadcast.clear()`.
 */
export type Broadcast3DCamera = Pick<CameraController, 'stage3d' | 'flat' | 'orbit' | 'flip3d'>;

// WebGL 3D board (`ref.three`, opt-in `chessiro-canvas/3d` + three.js).

/** Lifecycle of the WebGL view: `'flat'` (2D board), `'loading'`, `'entering'`, `'3d'`, `'exiting'`. */
export type Board3DState = 'flat' | 'loading' | 'entering' | '3d' | 'exiting';

/** A camera pose on the WebGL stage. Unset fields keep the current value. */
export interface Board3DView {
  /** Pitch in degrees: 0 looks straight down, 90 is level with the table (capped at 84). Default: 54. */
  pitch?: number;
  /** Yaw around the board in degrees; 0 looks from the bottom player's side. Default: -16. */
  yaw?: number;
  /** Framing: 1 fits the whole slab, larger values move in. Default: 1. */
  zoom?: number;
  /** Vertical field of view in degrees. Default: 30. */
  fov?: number;
  /** Point the camera looks at: a square or `'center'`. Default: `'center'`. */
  target?: Square | 'center';
}

/** Options for `three.enter` — the seamless 2D → 3D transition. */
export interface Enter3DOptions extends Board3DView {
  /** Camera flight from the top-down shot to the cinematic view, in ms. Default: 2400. */
  durationMs?: number;
  /** 2D → 3D piece crossfade before the flight, in ms. Default: 420. */
  crossfadeMs?: number;
  /** Piece model URL (a GLB laid out like `assets/3d/staunton.glb`). Default: the bundled Staunton set. */
  model?: string;
  /** Slab thickness in squares. Default: 0.42. */
  thickness?: number;
  /** Gold-leaf inlay line between the squares and the frame: a colour, or false. Default: `'#c9973f'`. */
  inlay?: string | false;
  /** Soft shadows (key light + contact shadows + table shadow). Default: true. */
  shadows?: boolean;
  /** Tone-mapping exposure. Default: 1.05. */
  exposure?: number;
  /** Device-pixel-ratio cap for the WebGL canvas. Default: 2. */
  maxDpr?: number;
  /** Animate even when the user prefers reduced motion (otherwise it fades straight to the 3D view). */
  force?: boolean;
}

/** Options for `three.exit` — back to the pixel-perfect 2D board. */
export interface Exit3DOptions {
  /** Camera flight back to the top-down shot, in ms. Default: 1800. */
  durationMs?: number;
  /** 3D → 2D crossfade after the flight, in ms. Default: 380. */
  crossfadeMs?: number;
  /** Animate even when the user prefers reduced motion (otherwise it fades straight to 2D). */
  force?: boolean;
}

/** Options for `three.view` — move the camera to a pose. */
export interface View3DOptions extends Board3DView {
  /** Duration in ms. Default: 1600. */
  durationMs?: number;
  /** Animate even when the user prefers reduced motion (otherwise it cuts). */
  force?: boolean;
}

/** Options for `three.orbit` — sweep the camera around the table. */
export interface Orbit3DOptions {
  /** Degrees to travel (negative = clockwise seen from above). Default: 360. Ignored when `toYaw` is set. */
  degrees?: number;
  /** End yaw in degrees. Default: current yaw + `degrees`. */
  toYaw?: number;
  /** Also move to this pitch while orbiting. Default: keep. */
  pitch?: number;
  /** Also move to this zoom while orbiting. Default: keep. */
  zoom?: number;
  /** Duration of one sweep in ms. Default: 9000 per 360°. */
  durationMs?: number;
  /** Keep circling (constant speed) until another camera move, `exit()` or `reset()`. Resolves once started. Default: false. */
  loop?: boolean;
  /** Animate even when the user prefers reduced motion (otherwise it cuts to the end yaw; loops are skipped). */
  force?: boolean;
}

/** Options for `three.focus` — frame one square. */
export interface Focus3DOptions {
  /** Framing zoom. Default: 2.6. */
  zoom?: number;
  /** Pitch in degrees. Default: 50. */
  pitch?: number;
  /** Yaw in degrees. Default: keep. */
  yaw?: number;
  /** Duration in ms. Default: 1500. */
  durationMs?: number;
  /** Animate even when the user prefers reduced motion (otherwise it cuts). */
  force?: boolean;
}

/**
 * 3D move choreography:
 * - `'glide'`: low, quick and quiet.
 * - `'lift'`: lift, arc, land with a thud and a breath of dust.
 * - `'slam'`: rise straight up, hang over the square, drop under gravity — dust ring, chips, camera kick.
 * - `'meteor'`: high spinning arc, steep plunge trailing embers, ember burst on impact.
 */
export type Move3DStyle = 'glide' | 'lift' | 'slam' | 'meteor';

/** What happens to a piece standing on the destination square. */
export type Capture3DStyle = 'topple' | 'blast' | 'fade';

/** Options for `three.move`. */
export interface Move3DOptions {
  /** Choreography. Default: `'lift'`. */
  style?: Move3DStyle;
  /** Total duration in ms, landing settle included. Default: per style (glide 560–940, lift 980–1600, both growing with distance; slam 1560; meteor 2360). */
  durationMs?: number;
  /** Arc apex in squares above the board. Default: per style. */
  arcHeight?: number;
  /** Turns around the piece's own axis during the flight. Default: per style (meteor 1.5, else 0). */
  spins?: number;
  /** Captured piece: `'topple'` (tips over, lies, sinks away), `'blast'` (knocked flying off the board) or `'fade'`. Default: lift/glide topple, slam/meteor blast. */
  capture?: Capture3DStyle;
  /** Camera kick on impact: true for the style default, a number for the amplitude in squares, false for none. Default: slam/meteor true. */
  shake?: boolean | number;
  /** Dust, chips and embers. Default: true. */
  particles?: boolean;
  /** Called at the moment of impact. */
  onImpact?: () => void;
  /** Animate even when the user prefers reduced motion (otherwise the piece glides with no particles). */
  force?: boolean;
}

/** Options for `three.shake`. */
export interface Shake3DOptions {
  /** Amplitude in squares. Default: 0.08. */
  intensity?: number;
  /** Duration in ms. Default: 420. */
  durationMs?: number;
  /** Shake even when the user prefers reduced motion. */
  force?: boolean;
}

/**
 * The WebGL 3D board — real Staunton pieces on a physical slab, lit like a
 * studio set. Opt-in: `enable3d()` from `'chessiro-canvas/3d'` (three.js is
 * an optional peer dependency, loaded on the first `enter()`/`preload()`).
 *
 * `enter()` overlays a WebGL canvas pixel-aligned with the board, crossfades
 * the 2D pieces into 3D ones from straight above, then flies the camera into
 * a perspective shot while the board gains its slab edge, light and shadows.
 * While in 3D the canvas follows the board's `position` (moves lift, arc and
 * land; captures topple), the theme and the last-move highlight. `exit()`
 * flies back and hands over to the untouched 2D board. Interaction stays on
 * the 2D board: the 3D view is for replays and broadcasts. When WebGL or
 * three.js is unavailable every call resolves and the board stays 2D.
 */
export interface Board3DController {
  /** Current lifecycle state. */
  readonly state: Board3DState;
  /** True while the WebGL view is shown (`'entering'`, `'3d'` or `'exiting'`). */
  readonly active: boolean;
  /** Load three.js and the piece model ahead of time. Resolves true when WebGL 3D is available. */
  preload: (options?: { model?: string }) => Promise<boolean>;
  /** 2D → 3D. Resolves true once in 3D, false when it fell back to 2D (no WebGL / three.js). */
  enter: (options?: Enter3DOptions) => Promise<boolean>;
  /** 3D → 2D; resolves when the 2D board is back and every GPU resource is released. */
  exit: (options?: Exit3DOptions) => Promise<void>;
  /** Move the camera to a pose. */
  view: (options: View3DOptions) => Promise<void>;
  /** Orbit the camera around the table. */
  orbit: (options?: Orbit3DOptions) => Promise<void>;
  /** Frame one square (a piece close-up). */
  focus: (square: Square, options?: Focus3DOptions) => Promise<void>;
  /**
   * Play a 3D move. Like `cinematicMove`, it does not commit the position:
   * update `position` when it resolves (the 3D board recognises the piece is
   * already there). Outside 3D it resolves at once.
   */
  move: (from: Square, to: Square, options?: Move3DOptions) => Promise<void>;
  /** Camera kick. */
  shake: (options?: Shake3DOptions) => Promise<void>;
  /** Tear the 3D view down instantly and show the 2D board (also run by `clearCinematics()` and unmount). */
  reset: () => void;
}

// ── end section: 3d types ──

// ── section: fx types ──
/** Options for `broadcast.hologram(square, options)` — the museum showcase. */
export interface HologramOptions {
  /** Piece code to display (e.g. `'wN'`, `'bQ'`). Default: the piece standing on the square. */
  piece?: string;
  /** Metal of the turntable, vitrine trim and plaque hairline. Default `'#c9973f'` (burnished gold). */
  color?: string;
  /** Colour of the gallery spotlight and the light pool on the board. Default `'#fff3c4'` (warm specular). */
  accent?: string;
  /** How far above the square the showcase stands, in squares (kept on the board). Default `1.0`. */
  rise?: number;
  /** Replica size relative to one square. Default `1.35`. */
  scale?: number;
  /** Turn the replica slowly on its turntable. Default `true`. */
  spin?: boolean;
  /** `'sway'`: a slow ±38° back-and-forth; `'spin'`: full turns. Default `'sway'`. */
  turntable?: 'sway' | 'spin';
  /** One full turntable cycle in ms. Default `9000`. */
  spinPeriodMs?: number;
  /** Lower a glass vitrine over the replica. Default `true`. */
  vitrine?: boolean;
  /** The warm gallery spotlight falling on the showcase (with drifting motes). Default `true`. */
  cone?: boolean;
  /** Serif small-caps name on the plinth plaque, e.g. `'The Knight on F3'`. */
  label?: string;
  /** Short italic notes under the name (e.g. `['Mobility 5']`). */
  stats?: string[];
  /** Play full motion even when the user prefers reduced motion. Default `false`. */
  force?: boolean;
}

/** Handle returned by `broadcast.hologram()`. */
export interface HologramHandle extends BroadcastHandle {
  /** Resolves once the replica has risen and the vitrine has settled. */
  ready: Promise<void>;
  /** Replace the plaque's name and notes. */
  setText: (label?: string, stats?: string[]) => void;
}


// ── end section: fx types ──

// ── section: tactics types ──

/**
 * Handle for a persistent tactic overlay. Tactics are drawn as physical
 * matter (gold wire, brass, embers, light pools) and move the real pieces
 * (strain, flinch, sway); `clear()` fades the matter and settles the pieces.
 */
export interface TacticHandle {
  /** Resolves once the entrance choreography has played. */
  ready: Promise<void>;
  /** Fade out, settle the pieces, remove. Default 420 ms. */
  clear: (durationMs?: number) => Promise<void>;
}

/** Shared options for every tactic overlay. */
export interface TacticOptions {
  /**
   * Optional serif plaque (gold-foil small caps on a dark pill) near the
   * key piece, e.g. `'Pinned'`. Default: none.
   */
  label?: string;
  /** Play full motion even when the user prefers reduced motion. Default `false`. */
  force?: boolean;
}

export interface PinOptions extends TacticOptions {
  /**
   * `'absolute'` (the piece behind is the king: the pinned piece may not
   * legally move; crimson heat under the king) or `'relative'` (moving loses
   * material; ember heat). Default: `'absolute'` when a king stands on
   * `behind`, else `'relative'`.
   */
  kind?: 'absolute' | 'relative';
  /**
   * The pinned piece periodically strains a millimetre toward freedom and
   * is yanked back by the wire while the pin is held. Default `true`.
   */
  strain?: boolean;
}

export interface SkewerOptions extends TacticOptions {
  /** The struck front piece is shoved aside (and stays displaced) to expose the back one. Default `true`. */
  shove?: boolean;
}

export type XrayOptions = TacticOptions;

export interface ForkOptions extends TacticOptions {
  /** The forker plants itself with a mini-slam (lift, drop, squash, dust, shake) first. Default `true`. */
  slam?: boolean;
}

export type DoubleCheckOptions = TacticOptions;

export interface DiscoveredAttackOptions extends TacticOptions {
  /**
   * When the line floods with light, in ms after the call. Tune it to the
   * moment the mover clears the line when a `cinematicMove` runs in
   * parallel. Default `380`.
   */
  revealAtMs?: number;
  /** Treat the hit as a discovered check (heavier impact). Default: a king stands on `target`. */
  check?: boolean;
}

export type HangingOptions = TacticOptions;

export interface OverloadedHandle extends TacticHandle {
  /**
   * The tether to `duty` snaps at its middle with a spark; both ends whip
   * back and the abandoned square heats crimson. Resolves when settled.
   */
  snap: (duty: Square) => Promise<void>;
}

export type OverloadedOptions = TacticOptions;

export interface TrappedOptions extends TacticOptions {
  /**
   * Escape squares to seal. Default: computed from the position — every
   * square the piece could move to that the enemy attacks, plus squares
   * blocked by its own pieces.
   */
  flights?: Square[];
}

export interface MatingNetOptions extends TacticOptions {
  /** Pull the noose tight onto the king right after the entrance (same as calling `cinch()`). Default `false`. */
  cinch?: boolean;
}

export interface MatingNetHandle extends TacticHandle {
  /** Pull the gold noose tight around the king: it shudders, the board's light drains to it. */
  cinch: () => Promise<void>;
}

export interface BackRankOptions extends TacticOptions {
  /** Board edge the fissure runs in from. Default: the end farther from the king. */
  from?: 'a' | 'h';
}

export interface AutoTacticsOptions extends TacticOptions {
  /** Only tactics this side can exploit. Default: both sides. */
  side?: PieceColor;
  /** How many of the most significant tactics to show. Default `1`. */
  limit?: number;
  /** Restrict to these kinds. Default: all. */
  types?: DetectedTacticType[];
}

export type DetectedTacticType = 'pin' | 'skewer' | 'fork' | 'hanging';

/** One tactic found by `detectTactics`. */
export interface DetectedTactic {
  type: DetectedTacticType;
  /** The side that exploits it (the attacker; for `hanging`, the side that can capture). */
  by: PieceColor;
  /**
   * pin: [pinner, pinned, behind] · skewer: [attacker, front, back] ·
   * fork: [forker, ...targets] (most valuable first) · hanging: [square].
   */
  squares: Square[];
  /** Pins only: the piece behind is the king. */
  absolute?: boolean;
  /** Rough material at stake, used for ordering (higher first). */
  value: number;
}

// ── end section: tactics types ──

/** `ref.broadcast`: broadcast-grade overlays and graphics. */
export interface BroadcastController {
  // ── section: zones api ──
  /**
   * Gold-leaf inlay around any set of squares: a travelling spark draws the
   * union outline (disjoint islands and holes handled), gilt mounts seat on
   * its corners, warm light pools inside under the pieces and one sheen
   * sweeps across. Optional engraved plaque. Returns a handle to morph
   * (`update`), relabel, flash or clear.
   */
  zone: (squares: Square[], options?: ZoneOptions) => ZoneHandle;
  /** Clear the zone with this `id`, or every live zone. */
  clearZone: (id?: string, durationMs?: number) => Promise<void>;
  /**
   * Theatre spotlight: a narrow beam swings onto the square with dust motes
   * hanging in it, while the rest of the board dims. Persistent.
   */
  lockOn: (square: Square, options?: LockOnOptions) => LockOnHandle;
  /**
   * Raking light along the file / rank / diagonal from `from` to `to`
   * (inclusive); each square heats like metal as the light passes, then cools
   * to a held warmth. Persistent.
   */
  corridor: (from: Square, to: Square, options?: CorridorOptions) => CorridorHandle;
  /**
   * Candidate fan: gilded strokes drawn like a pen from one piece to each
   * target, the ink bleeding and drying, each with an engraved tag.
   * `highlight(i)` focuses one line.
   */
  candidates: (from: Square, targets: CandidateTarget[], options?: CandidatesOptions) => CandidatesHandle;
  /**
   * Raised stage: the rest of the board sinks under an umber velvet shade,
   * the chosen squares rise with a gilt lip and a contact shadow, and a lamp
   * pools over them. Persistent.
   */
  velvetStage: (squares: Square[], options?: VelvetStageOptions) => VelvetStageHandle;
  /**
   * Counting coins: a gold coin drops onto each square, lands with a squash
   * and wobbles flat like a spun coin settling. Persistent; `remove()` flicks
   * one away.
   */
  coinDrop: (squares: Square[], options?: CoinDropOptions) => CoinDropHandle;
  /**
   * No-go area: brass stanchions rise at the region's corners and a velvet
   * rope drops between them and swings to rest. Persistent.
   */
  cordon: (squares: Square[], options?: CordonOptions) => CordonHandle;
  // ── end section: zones api ──

  // ── section: analysis api ──
  /**
   * Attack web: taut gold threads laid from each piece along every line it
   * attacks; struck enemy pieces catch an ember rim light and flinch,
   * defended own pieces sit in a sage pool. Pass squares, or 'w' / 'b' for
   * every piece of a colour. Persistent.
   */
  attackWeb: (squares: Square | Square[] | 'w' | 'b', options?: AttackWebOptions) => AttackWebHandle;
  /**
   * Territory as light: warm low sun over positive squares, umber shade over
   * negative ones, a gold-leaf frontier where they meet. `'control'` = white
   * minus black attackers per square; or pass explicit values. Persistent.
   */
  heatmap: (values: Partial<Record<Square, number>> | 'control', options?: HeatmapOptions) => HeatmapHandle;
  /**
   * A heavy bass-drop shockwave from a threatened piece: it drops, the board
   * ripples like liquid, dust lifts and nearby pieces bob. `repeat: Infinity`
   * loops until cleared.
   */
  threatPulse: (square: Square, options?: ThreatPulseOptions) => ThreatPulseHandle;
  /**
   * A variation as an ember comet: a smoke trail, a burned line that cools,
   * scorched footprints and numbered gold seals on each waypoint. Persistent.
   */
  pathTrail: (squares: Square[], options?: PathTrailOptions) => PathTrailHandle;
  /**
   * Read and draw the pawn structure: gold chain links forged from each
   * chain's base, ember rings on bases, crimson rings on isolated pawns,
   * ties on doubled pawns and lantern-lit runways for passed pawns. Persistent.
   */
  pawnStructure: (options?: PawnStructureOptions) => PawnStructureHandle;
  /**
   * Weak squares as craters pressed into the board, their edges crumbling
   * inward. Pass squares, or 'w' / 'b' for that side's holes (squares on its
   * 3rd/4th rank no pawn of its own can ever guard again). Persistent.
   */
  weakSquares: (squares: Square[] | 'w' | 'b', options?: WeakSquaresOptions) => WeakSquaresHandle;
  /**
   * An outpost: the square rises as a gold-rimmed plinth under a shaft of
   * light, braced by sage buttresses from the pawns that support it; the
   * piece on it rises with it. Persistent.
   */
  outpost: (square: Square, options?: OutpostOptions) => OutpostHandle;
  // ── end section: analysis api ──

  // ── section: 3d api ──
  /**
   * Raise squares as stone columns (polished cap edged in gold leaf, veined
   * walls, cast shadow); pieces ride up on top. Best on `camera.stage3d`; on a flat board
   * the columns render through their own perspective lens. Create pillars
   * AFTER staging. `clear()` lowers them.
   */
  pillars: (squares: Square[], options?: PillarsOptions) => PillarsHandle;
  /** Levitate the piece on `square` with a growing ground shadow, rim light and an engraved gold ring. `clear()` lands it. */
  elevate: (square: Square, options?: ElevateOptions) => ElevateHandle;
  /** Lower every pillar and land every elevated piece (animated). */
  lower3d: (durationMs?: number) => Promise<void>;
  /** The 3D camera (same instance/state as `ref.camera`'s 3D methods). */
  camera3d: Broadcast3DCamera;
  /** The board's WebGL 3D view (same as `ref.three`), or null until `enable3d()` from `'chessiro-canvas/3d'`. */
  board3d: () => Board3DController | null;
  // ── end section: 3d api ──

  // ── section: fx api ──
  /**
   * Museum showcase: a replica of the piece on `square` rises into a lit
   * glass vitrine above it and turns slowly on a brass turntable, with a
   * serif plaque. (Named `hologram` for compatibility.) Persistent.
   */
  hologram: (square: Square, options?: HologramOptions) => HologramHandle;
  // ── end section: fx api ──

  // ── section: tactics api ──
  /**
   * Pin: a taut gold wire anchored at the pinner, threaded through the
   * pinned piece to the piece behind; a brass pin head is driven into the
   * pinned piece, which strains toward freedom and is yanked back.
   */
  pin: (pinner: Square, pinned: Square, behind: Square, options?: PinOptions) => TacticHandle;
  /** Skewer: a gold lance strikes the front piece, shoves it aside and pierces through to the one behind. */
  skewer: (attacker: Square, front: Square, back: Square, options?: SkewerOptions) => TacticHandle;
  /** X-ray: the middle piece turns to warm glass while a shaft of light passes through it to the target. */
  xray: (attacker: Square, through: Square, target: Square, options?: XrayOptions) => TacticHandle;
  /** Fork: the forker plants itself, ember filaments split to every target in unison, the victims shudder. */
  fork: (forker: Square, targets: Square[], options?: ForkOptions) => TacticHandle;
  /** Double check: two shafts of light strike the king on the same frame; it rocks twice. */
  doubleCheck: (king: Square, checkers: Square[], options?: DoubleCheckOptions) => TacticHandle;
  /**
   * Discovered attack: the board dims like a closed room, then the line
   * behind the moving piece floods with light, door-like, onto the target.
   * Run a `cinematicMove` of `mover` in parallel.
   */
  discoveredAttack: (mover: Square, revealedFrom: Square, target: Square, options?: DiscoveredAttackOptions) => TacticHandle;
  /** Hanging piece(s): each sways precariously on a soft ember pool, its shadow rocking under it. */
  hanging: (squares: Square | Square[], options?: HangingOptions) => TacticHandle;
  /** Overloaded defender: gold tethers to every duty; it strains between them as they heat. `snap(duty)` breaks one. */
  overloaded: (defender: Square, duties: Square[], options?: OverloadedOptions) => OverloadedHandle;
  /** Trapped piece: it tries each escape square in turn, each is sealed in shade with a brass stud; an iris of shade closes. */
  trapped: (square: Square, options?: TrappedOptions) => TacticHandle;
  /** Mating net: covered flight squares seal, a braided gold noose drops around the king's box. `cinch()` pulls it tight. */
  matingNet: (kingSquare: Square, options?: MatingNetOptions) => MatingNetHandle;
  /** Back-rank weakness: an ember fissure runs along the back rank to the king; the pawns in front get bronze wall seals. */
  backRank: (color: PieceColor, options?: BackRankOptions) => TacticHandle;
  /** Detect tactics in the current position (`detectTactics`) and show the most significant ones. */
  autoTactics: (options?: AutoTacticsOptions) => TacticHandle & { found: DetectedTactic[] };
  // ── end section: tactics api ──

  /** Remove every broadcast overlay immediately. */
  clear: () => void;
}

/** Broadcast steps accepted by `playCinematic`. */
export type BroadcastStep =
  // ── section: zones steps ──
  /** Gold-leaf zone; a step with an existing `options.id` morphs that zone. Awaits the entrance. */
  | { type: 'zone'; squares: Square[]; options?: ZoneOptions }
  /** Clear the zone with `id`, or every zone. Awaits the exit. */
  | { type: 'zoneClear'; id?: string; durationMs?: number }
  /** Spotlight; awaits the light settling, the light persists. */
  | { type: 'lockOn'; square: Square; options?: LockOnOptions }
  /** Raking light; awaits the rake, the warmth persists. */
  | { type: 'corridor'; from: Square; to: Square; options?: CorridorOptions }
  /** Candidate fan; awaits every stroke, the fan persists. */
  | { type: 'candidates'; from: Square; targets: CandidateTarget[]; options?: CandidatesOptions }
  /** Raised stage; awaits the rise, the stage persists. */
  | { type: 'velvetStage'; squares: Square[]; options?: VelvetStageOptions }
  /** Counting coins; awaits the last coin settling, the coins persist. */
  | { type: 'coinDrop'; squares: Square[]; options?: CoinDropOptions }
  /** Velvet cordon; awaits the rope settling, the cordon persists. */
  | { type: 'cordon'; squares: Square[]; options?: CordonOptions }
  // ── end section: zones steps ──
  // ── section: analysis steps ──
  | { type: 'attackWeb'; squares: Square | Square[] | 'w' | 'b'; options?: AttackWebOptions }
  | { type: 'heatmap'; values: Partial<Record<Square, number>> | 'control'; options?: HeatmapOptions }
  | { type: 'threatPulse'; square: Square; options?: ThreatPulseOptions }
  | { type: 'pathTrail'; squares: Square[]; options?: PathTrailOptions }
  | { type: 'pawnStructure'; options?: PawnStructureOptions }
  | { type: 'weakSquares'; squares: Square[] | 'w' | 'b'; options?: WeakSquaresOptions }
  | { type: 'outpost'; square: Square; options?: OutpostOptions }
  // ── end section: analysis steps ──
  // ── section: 3d steps ──
  /** Put the board on the 3D stage; awaits the camera move. */
  | { type: 'stage3d'; options?: CameraStage3dOptions }
  /** Leave the 3D stage; awaits the return to 2D. */
  | { type: 'flat'; options?: CameraFlatOptions }
  /** Orbit the staged camera; awaits one sweep (a loop resolves once started). */
  | { type: 'orbit'; options?: CameraOrbitOptions }
  /** Turn the board over in 3D; awaits the landing. */
  | { type: 'flip3d'; options?: CameraFlip3dOptions }
  /** Raise columns; awaits the rise, the columns persist. */
  | { type: 'pillars'; squares: Square[]; options?: PillarsOptions }
  /** Levitate a piece; awaits the lift, it keeps hovering. */
  | { type: 'elevate'; square: Square; options?: ElevateOptions }
  /** Lower every pillar and land every elevated piece; awaits it. */
  | { type: 'lower3d'; durationMs?: number }
  /** WebGL: 2D → 3D; awaits the flight (needs `enable3d()`; stays 2D without WebGL). */
  | { type: 'enter3d'; options?: Enter3DOptions }
  /** WebGL: 3D → 2D; awaits the hand-over. */
  | { type: 'exit3d'; options?: Exit3DOptions }
  /** WebGL: move the camera; awaits it. */
  | { type: 'view3d'; options: View3DOptions }
  /** WebGL: orbit; awaits one sweep (a loop resolves once started). */
  | { type: 'orbit3d'; options?: Orbit3DOptions }
  /** WebGL: frame a square; awaits it. */
  | { type: 'focus3d'; square: Square; options?: Focus3DOptions }
  /** WebGL: 3D move choreography (does not commit the position); awaits the landing. */
  | { type: 'move3d'; from: Square; to: Square; options?: Move3DOptions }
  // ── end section: 3d steps ──
  // ── section: fx steps ──
  | { type: 'hologram'; square: Square; options?: HologramOptions }
  // ── end section: fx steps ──
  // ── section: tactics steps ──
  /** Pin wire; awaits the entrance (wire, nail, first strain), the pin persists. */
  | { type: 'pin'; pinner: Square; pinned: Square; behind: Square; options?: PinOptions }
  | { type: 'skewer'; attacker: Square; front: Square; back: Square; options?: SkewerOptions }
  | { type: 'xray'; attacker: Square; through: Square; target: Square; options?: XrayOptions }
  | { type: 'fork'; forker: Square; targets: Square[]; options?: ForkOptions }
  | { type: 'doubleCheck'; king: Square; checkers: Square[]; options?: DoubleCheckOptions }
  /** Pair it with a parallel `{ type: 'move', … }` via a `parallel` step, or start it just before the move. */
  | { type: 'discoveredAttack'; mover: Square; revealedFrom: Square; target: Square; options?: DiscoveredAttackOptions }
  | { type: 'hanging'; squares: Square | Square[]; options?: HangingOptions }
  | { type: 'overloaded'; defender: Square; duties: Square[]; options?: OverloadedOptions }
  | { type: 'trapped'; square: Square; options?: TrappedOptions }
  | { type: 'matingNet'; kingSquare: Square; options?: MatingNetOptions }
  | { type: 'backRank'; color: PieceColor; options?: BackRankOptions }
  | { type: 'autoTactics'; options?: AutoTacticsOptions }
  // ── end section: tactics steps ──
  | { type: 'broadcastClear' };

/** One step of a `playCinematic` script. */
export type CinematicStep =
  | { type: 'move'; from: Square; to: Square; options?: CinematicMoveOptions }
  | {
      type: 'camera';
      action: 'zoomTo' | 'zoomOut' | 'tilt' | 'shake' | 'reset';
      square?: Square;
      options?: Record<string, number | string>;
    }
  | { type: 'burst'; square: Square; options?: SquareBurstOptions }
  | { type: 'badge'; square: Square; options: PopBadgeOptions }
  | { type: 'celebrate'; options?: CelebrateOptions }
  | { type: 'banner'; options: PopBannerOptions }
  | { type: 'promotionBeam'; square: Square; options?: PromotionBeamOptions }
  | { type: 'implode'; square: Square; options?: ImplodeOptions }
  | { type: 'checkmate'; square: Square; options?: CheckmateOptions }
  | { type: 'annotate'; square: Square; text: string; options?: AnnotationOptions }
  | { type: 'castleSwap'; kingFrom: Square; kingTo: Square; rookFrom: Square; rookTo: Square; options?: CastleSwapOptions }
  | { type: 'spotlight'; squares: Square[]; options?: SpotlightOptions }
  | { type: 'clearSpotlight' }
  | { type: 'laser'; from: Square; to: Square; options?: LaserOptions }
  | { type: 'drawArrow'; from: Square; to: Square; options?: DrawArrowOptions }
  | { type: 'wait'; ms: number }
  /** Run children concurrently and await them all. */
  | { type: 'parallel'; steps: CinematicStep[] }
  /** App hook, e.g. commit the position after a 'move' step. */
  | { type: 'call'; fn: () => void | Promise<void> }
  /** Broadcast overlays and graphics (see BroadcastStep). */
  | BroadcastStep;

export interface PlayCinematicOptions {
  /** Play the full script even when the user prefers reduced motion. */
  force?: boolean;
}

export interface CinematicPlayback {
  /** Resolves when the script completes or is cancelled. */
  finished: Promise<void>;
  /** Stop mid-sequence: clears all cinematic effects and resets the camera. */
  cancel: () => void;
}

/** A move the student is expected to play in guided (drill) mode. */
export interface ExpectedMove {
  from: string;
  to: string;
  /** When set, only this promotion piece is accepted. */
  promotion?: PromotionPiece;
}

// ── Promotion ──────────────────────────────────────────────────────

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface PromotionContext {
  from: string;
  to: string;
  color: PieceColor;
}

// ── Piece Renderer ─────────────────────────────────────────────────

export type PieceRenderer = Record<string, () => ReactNode>;

// ── Board Props ────────────────────────────────────────────────────

export interface ChessiroCanvasProps {
  // Core
  position?: string; // FEN string
  orientation?: Orientation;
  interactive?: boolean;
  turnColor?: PieceColor; // whose turn it is ('w' or 'b'); needed for premoves
  movableColor?: PieceColor | 'both'; // which color(s) the user can move; defaults to turnColor

  // Move handling
  onMove?: (from: string, to: string, promotion?: PromotionPiece) => boolean;
  lastMove?: { from: string; to: string } | null;
  dests?: Dests; // legal move destinations (if not provided, all moves allowed when interactive)
  /** Skip the promotion dialog and always promote to this piece (e.g. 'q'). */
  autoPromoteTo?: PromotionPiece;

  // Guided mode (drills / lessons)
  /**
   * When set, only the given move(s) are accepted; any other attempted move is
   * rejected, triggers `wrongMoveFeedback` and fires `onWrongMove`. Set to
   * null/undefined to disable.
   */
  expectedMove?: ExpectedMove | ExpectedMove[] | null;
  /** Called when the user attempts a move that doesn't match `expectedMove`. */
  onWrongMove?: (from: string, to: string) => void;
  /** Feedback when a wrong move is attempted in guided mode. Default: 'shake'. */
  wrongMoveFeedback?: 'shake' | 'none';

  // Premoves
  premovable?: PremoveConfig;

  // Arrows
  arrows?: Arrow[];
  onArrowsChange?: (arrows: Arrow[]) => void;
  arrowBrushes?: Partial<ArrowBrushes>; // override default brush colors
  snapArrowsToValidMoves?: boolean; // snap drawn arrows to queen/knight directions (default: true)

  // Marks (right-click square marking)
  markedSquares?: string[];
  onMarkedSquaresChange?: (squares: string[]) => void;

  // Ply-based arrow/mark storage
  plyIndex?: number;
  plyArrows?: Map<number, Arrow[]>;
  onPlyArrowsChange?: (plyIndex: number, arrows: Arrow[]) => void;
  plyMarks?: Map<number, string[]>;
  onPlyMarksChange?: (plyIndex: number, marks: string[]) => void;

  // Visual
  theme?: BoardTheme;
  pieceSet?: PieceSet;
  /** Rotate piece artwork 180deg without changing board coordinates. Useful for pass-and-play. Default: false. */
  flipPieces?: boolean;
  showMargin?: boolean;
  marginThickness?: number;
  marginRadius?: string | number;
  boardRadius?: string | number;
  showNotation?: boolean;
  highlightedSquares?: Record<string, string>; // square → color
  squareVisuals?: Partial<SquareVisuals>;
  arrowVisuals?: Partial<ArrowVisuals>;
  notationVisuals?: Partial<NotationVisuals>;
  promotionVisuals?: Partial<PromotionVisuals>;
  overlayVisuals?: Partial<OverlayVisuals>;
  check?: string | null; // square of the king in check (e.g. 'e1')
  moveQualityBadge?: MoveQualityBadge | null;
  /** Translucent hint pieces rendered under the real pieces (teaching aid). */
  ghostPieces?: GhostPiece[];
  /** Text badges on squares (attacker counts, annotations, move numbers). */
  squareLabels?: Record<string, string | SquareLabel>;

  // Behavior
  allowDragging?: boolean;
  allowDrawingArrows?: boolean;
  /** Base move animation time in ms. Default: 200. Presets scale this; `moveAnimation.durationMs` overrides it. */
  animationDurationMs?: number;
  /** Master switch for piece motion. Default: true. */
  showAnimations?: boolean;
  /**
   * How pieces move: a preset name ('classic' | 'snappy' | 'smooth' |
   * 'playful' | 'arcade' | 'elegant' | 'minimal' | 'none') or an options object
   * to tune easing, arcs, knight hops, lift, capture/landing/appear effects,
   * flip glides, cascades and drop snap-back. Motion runs on the compositor
   * via the Web Animations API. Default: 'classic'.
   */
  moveAnimation?: MoveAnimationOptions | MoveAnimationPreset;
  blockTouchScroll?: boolean; // prevent scrolling when touching the board (default: false)
  selectedPieceScale?: number; // scale factor for the selected piece (e.g. 1.1 for 10% larger)
  /** Scale factor applied to the piece while dragging with a mouse. Default: 1. */
  dragScale?: number;
  /** Scale factor applied to the piece while dragging via touch (chessground-style lift). Default: 1.9. */
  touchDragScale?: number;
  /** Vertical offset (in squares) applied to the piece while dragging with a mouse. Default: 0. */
  dragLiftSquares?: number;
  /** Vertical offset (in squares) applied to the piece while dragging via touch so it floats above the finger. Default: 0.6. */
  touchDragLiftSquares?: number;

  // Keyboard nav callbacks
  onPrevious?: () => void;
  onNext?: () => void;
  onFirst?: () => void;
  onLast?: () => void;
  onFlipBoard?: () => void;
  onShowThreat?: () => void;
  onDeselect?: () => void;

  // Events
  onSquareClick?: (square: string) => void;
  onClearOverlays?: () => void;

  // Extensibility
  onAnimationEvent?: (event: AnimationEvent) => void;
  overlays?: TextOverlay[];
  overlayRenderer?: (overlay: TextOverlay) => ReactNode;

  // Custom piece rendering
  pieces?: PieceRenderer;

  // Styling
  className?: string;
  style?: CSSProperties;
}

/** Rasterisation settings for `ref.toImage` / `svgToImageBlob`. */
export interface RasterOptions {
  /** Output width/height in CSS px. Default: the SVG's own size. */
  size?: number;
  /** Device-pixel multiplier for crisp output on retina screens. Default: 2. */
  pixelRatio?: number;
  /** Image MIME type. Default: 'image/png'. */
  type?: 'image/png' | 'image/jpeg' | 'image/webp';
  /** Encoder quality for jpeg/webp (0..1). */
  quality?: number;
}

// ── Imperative API ─────────────────────────────────────────────────

export interface ChessiroCanvasRef {
  getSquareRect: (square: string) => DOMRect | null;
  getBoardRect: () => DOMRect | null;
  /**
   * Board square under a viewport point (clientX/clientY), or null when the
   * point is outside the board. Enables external piece palettes: track your
   * own drag and resolve the drop square with this.
   */
  getSquareAtPoint: (clientX: number, clientY: number) => Square | null;
  /**
   * Demonstrate a move: slowly pick up the piece on `from`, glide it to `to`
   * and set it down. Resolves when the demonstration completes. Does not call
   * onMove — commit the move (update `position`) yourself when it resolves,
   * or pass `ghost: true` to animate a fading copy instead.
   */
  animateMove: (from: string, to: string, options?: AnimateMoveOptions) => Promise<void>;
  /** Draw attention to a square with a pulsing ring. */
  pulseSquare: (square: string, options?: PulseSquareOptions) => Promise<void>;
  /** Shake the piece on a square ("wrong move" feedback). */
  shakePiece: (square: string) => Promise<void>;
  /**
   * Lean the piece on `square` over on its base by `angle` degrees over
   * `durationMs` — the "king falls over on checkmate" beat, with the angle,
   * speed and direction under your control. Holds the angle by default, so
   * repeated calls tilt further from wherever the piece currently leans.
   * Does not change the position; call it after committing the mating move.
   */
  tiltPiece: (square: string, options?: PieceTiltOptions) => Promise<void>;
  /**
   * Animate tilted pieces back upright. Omit `square` to reset every tilted
   * piece (e.g. when starting a new game).
   */
  resetPieceTilt: (square?: string, durationMs?: number) => Promise<void>;
  /**
   * Cancel all in-flight teaching effects (demos and pulses); held tilts snap
   * upright. Use `resetPieceTilt` to un-tilt smoothly instead.
   */
  clearTeachingEffects: () => void;
  /**
   * Choreographed cinematic flight of the piece on `from` to `to` (spins,
   * arcs, glow, landing effects). Resolves after the landing effects finish.
   * Like `animateMove`, it does not call onMove — commit the move (update
   * `position`) yourself when it resolves. Meant for non-interactive replay
   * boards ("share game" screens).
   */
  cinematicMove: (from: Square, to: Square, options?: CinematicMoveOptions) => Promise<void>;
  /** Sparkle burst and/or shockwave ring centered on a square. */
  squareBurst: (square: Square, options?: SquareBurstOptions) => Promise<void>;
  /** Pop an annotation badge ('!!', '?', ...) on a square. */
  popBadge: (square: Square, options: PopBadgeOptions) => Promise<void>;
  /** Board-wide celebration: confetti rain and/or firework bursts. */
  celebrate: (options?: CelebrateOptions) => Promise<void>;
  /** Big glowing text banner across the board ('BRILLIANT!!', 'CHECKMATE'). */
  popBanner: (options: PopBannerOptions) => Promise<void>;
  /**
   * "Evolution" pillar of light that morphs the piece on `square` into a new
   * one (e.g. a pawn into a queen). Like `cinematicMove`, it does not commit
   * the position — apply the real promotion yourself when it resolves.
   */
  promotionBeam: (square: Square, options?: PromotionBeamOptions) => Promise<void>;
  /**
   * Collapse the piece on `square` into a swirling black-hole vortex. Does not
   * commit the position — remove/capture the real piece when it resolves.
   */
  implode: (square: Square, options?: ImplodeOptions) => Promise<void>;
  /**
   * 3D teleport-swap the king and rook of a castle. Both pieces fly at once
   * (the rook arcs lower so they pass without colliding). Does not commit the
   * position — apply the real castle when it resolves.
   */
  castleSwap: (kingFrom: Square, kingTo: Square, rookFrom: Square, rookTo: Square, options?: CastleSwapOptions) => Promise<void>;
  /**
   * Dim the whole board except for spotlight holes over the given squares.
   * Persists until the returned handle's `clear()` is called (or
   * `clearCinematics`).
   */
  spotlight: (squares: Square[], options?: SpotlightOptions) => SpotlightHandle;
  /**
   * Topple the king on `square` — it tips on its base, falls, and thuds down
   * with a dust puff, optionally dimming the board and popping a banner. The
   * canonical end-of-game beat for a playing or learning app. Does not change
   * the position.
   */
  checkmate: (square: Square, options?: CheckmateOptions) => Promise<void>;
  /**
   * Pin animated text over a square — evaluations, counts, "fork!", lesson
   * callouts. Persists until the returned handle is cleared (or
   * `clearCinematics`), and `setText` updates it in place without replaying
   * the entry animation. For static, always-on labels prefer the
   * `squareLabels` prop.
   */
  annotate: (square: Square, text: string, options?: AnnotationOptions) => AnnotationHandle;
  /** Draw an animated glowing threat beam from one square to another. */
  drawLaser: (from: Square, to: Square, options?: LaserOptions) => Promise<void>;
  /** Draw an arrow slowly from one square to another (shaft draws, then head pops in). */
  drawArrow: (from: Square, to: Square, options?: DrawArrowOptions) => Promise<void>;
  /**
   * Cancel the running cinematic script and every cinematic effect: WAAPI
   * animations are cancelled, hidden pieces restored, overlay nodes
   * unmounted and the camera reset.
   */
  clearCinematics: () => void;
  /**
   * Run a cinematic script (moves, camera work, bursts, badges, waits).
   * Starting a new script cancels the previous one.
   */
  playCinematic: (steps: CinematicStep[], options?: PlayCinematicOptions) => CinematicPlayback;
  /** Cinematic camera: zoom, tilt, shake and drift the whole board. */
  camera: CameraController;
  /**
   * Broadcast toolkit: zones, tactics, analysis overlays and 3D effects for
   * streamed coverage, drawn as physical matter and light.
   * Everything here is also cleared by `clearCinematics()`.
   *
   * Opt-in: call `enableBroadcast()` from `'chessiro-canvas/broadcast'` once
   * at startup; until then reading this throws a descriptive error (and the
   * toolkit's code is not in your bundle).
   */
  broadcast: BroadcastController;
  /**
   * WebGL 3D board: real Staunton pieces on a lit slab, with a seamless
   * 2D → 3D camera flight (`enter`/`exit`), orbit, focus and physical 3D
   * moves. Opt-in: call `enable3d()` from `'chessiro-canvas/3d'` once (it
   * needs the `three` package); until then reading this throws a
   * descriptive error.
   */
  three: Board3DController;
  /**
   * Snapshot the board as a standalone SVG string: position, orientation,
   * theme, last move, check, highlights, marks and arrows as currently shown.
   * Any option overrides the live value (e.g. `{ size: 1200, arrows: [] }`).
   * Custom React piece renderers can't be serialised — the built-in or
   * `pieceSet` artwork is used instead.
   */
  toSVG: (options?: BoardSvgOptions) => string;
  /**
   * Render the board to an image Blob (PNG by default) — ready for
   * `navigator.share`, a download link or an upload. `pieceSet` artwork is
   * fetched and inlined so the image is self-contained.
   */
  toImage: (options?: BoardSvgOptions & RasterOptions) => Promise<Blob>;
}
