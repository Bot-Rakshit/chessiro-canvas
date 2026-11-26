// Shared visual language for every broadcast effect: motion curves, the UI
// typeface and colour helpers. The effect families (zones, analysis,
// tactics, 3D, fx) re-export these under their local names so all overlays
// move and colour the same way.

// ── Motion ───────────────────────────────────────────────────────────

/** Expo-out: fast launch, long settle. The house curve for reveals and locks. */
export const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
/** Anticipation-free overshoot: pops, snaps and slams. */
export const EASE_BACK = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
/** Symmetric ease for wipes and swaps. */
export const EASE_IN_OUT = 'cubic-bezier(0.65, 0, 0.35, 1)';
/** Crane move (3D stage): slow start, long confident glide, soft landing. */
export const EASE_CRANE = 'cubic-bezier(0.65, 0, 0.2, 1)';

/** System UI stack (fallback sans; labels use the serif plaques in gilt.ts / analysisLook.ts). */
export const HUD_FONT = 'system-ui, -apple-system, "SF Pro Display", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

// ── Colour ───────────────────────────────────────────────────────────

export type RGB = [number, number, number];

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * Parse #rgb, #rgba, #rrggbb, #rrggbbaa, rgb() and rgba(). Returns null for
 * anything else (named colours, var(), …) and for fully transparent rgba().
 */
export function parseColor(c: string | null | undefined): RGB | null {
  if (!c) return null;
  const s = c.trim();
  let m = /^#([0-9a-f]{3,4})$/i.exec(s);
  if (m) {
    const h = m[1];
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
  if (m) {
    const h = m[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(s);
  if (m) {
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  return null;
}

/** rgba() string from channels. */
export function rgba(rgb: RGB, a: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${+clamp01(a).toFixed(3)})`;
}

/** `color` at opacity `a` (0..1). Parsable colours become rgba(); anything else uses color-mix. */
export function alpha(color: string, a: number): string {
  const rgb = parseColor(color);
  const v = clamp01(a);
  if (rgb) return rgba(rgb, v);
  return `color-mix(in srgb, ${color} ${Math.round(v * 100)}%, transparent)`;
}

/** `color` pushed toward white by `amount` (0..1): the white-hot core of a glow. */
export function hot(color: string, amount = 0.6): string {
  const rgb = parseColor(color);
  const t = clamp01(amount);
  if (rgb) {
    const [r, g, b] = rgb.map((v) => Math.round(v + (255 - v) * t));
    return `rgb(${r}, ${g}, ${b})`;
  }
  return `color-mix(in srgb, ${color}, white ${Math.round(t * 100)}%)`;
}

/** Readable text colour on `bg`: `dark` ink on light fills, white on dark (WCAG luminance). */
export function inkOn(bg: string, dark = '#061014'): string {
  const rgb = parseColor(bg);
  if (!rgb) return dark;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.32 ? dark : '#ffffff';
}
