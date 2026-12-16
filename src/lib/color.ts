export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  const c = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}

export function hslToRgb([h, s, l]: [number, number, number]): RGB {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue2rgb(p, q, h + 1 / 3) * 255, hue2rgb(p, q, h) * 255, hue2rgb(p, q, h - 1 / 3) * 255];
}

/** WCAG relative luminance */
export function luminance([r, g, b]: RGB): number {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(hexToRgb(a));
  const lb = luminance(hexToRgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Pick whichever of the candidates has the best contrast against bg. */
export function bestTextColor(bg: string, light = '#F5F3EE', dark = '#141414'): string {
  return contrastRatio(bg, light) >= contrastRatio(bg, dark) ? light : dark;
}

/** Linear mix: t=0 → a, t=1 → b */
export function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}

/** Tone a colour down so it works as a large poster background. */
export function muted(hex: string): string {
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  const s2 = Math.min(s, 0.42) * 0.85;
  const l2 = Math.min(0.82, Math.max(0.16, l));
  return rgbToHex(hslToRgb([h, s2, l2]));
}

/** Relative luminance of a hex colour. */
export function hexLuminance(hex: string): number {
  return luminance(hexToRgb(hex));
}

/** Build a colour from hue (0–1), saturation (0–1) and lightness (0–1). */
export function hsl(h: number, s: number, l: number): string {
  return rgbToHex(hslToRgb([h, s, l]));
}

/**
 * Return `fg` unchanged if it already reaches `min` contrast against `bg`, otherwise the
 * smallest step towards pure black or white (whichever contrasts more) that does.
 * Pure black or white always gives ≥ 4.58 against any background, so min ≤ 4.5 is always met.
 */
export function ensureContrast(fg: string, bg: string, min = 4.5): string {
  if (contrastRatio(fg, bg) >= min) return fg;
  const target = bestTextColor(bg, '#FFFFFF', '#000000');
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const t = (lo + hi) / 2;
    if (contrastRatio(mix(fg, target, t), bg) >= min) hi = t;
    else lo = t;
  }
  const out = mix(fg, target, hi);
  return contrastRatio(out, bg) >= min ? out : target;
}

/**
 * A secondary text colour: `text` blended `t` of the way towards `bg`, pulled back towards
 * `text` just enough to keep `min` contrast against `bg`.
 */
export function mutedText(text: string, bg: string, t = 0.42, min = 3): string {
  for (let k = t; k > 0; k -= 0.01) {
    const c = mix(text, bg, k);
    if (contrastRatio(c, bg) >= min) return c;
  }
  return text;
}
