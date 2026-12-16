/**
 * Poster size presets. Edit this file to add, remove or rename sizes.
 * All sizes are PORTRAIT trim sizes in millimetres (the finished poster, without bleed).
 */
export interface SizePreset {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
}

export const SIZE_PRESETS: SizePreset[] = [
  { id: '30x40', label: '30 × 40 cm', widthMm: 300, heightMm: 400 },
  { id: '50x70', label: '50 × 70 cm', widthMm: 500, heightMm: 700 },
  { id: '70x100', label: '70 × 100 cm', widthMm: 700, heightMm: 1000 },
  { id: 'A4', label: 'A4 (21 × 29.7 cm)', widthMm: 210, heightMm: 297 },
  { id: 'A3', label: 'A3 (29.7 × 42 cm)', widthMm: 297, heightMm: 420 },
  { id: 'A2', label: 'A2 (42 × 59.4 cm)', widthMm: 420, heightMm: 594 },
];

export const CUSTOM_SIZE_ID = 'custom';
export const DEFAULT_SIZE_ID = '50x70';
export const DEFAULT_BLEED_MM = 3;
export const DEFAULT_SAFE_MM = 10;

/** Smallest / largest custom size the app accepts, in cm. */
export const CUSTOM_LIMITS_CM = { min: 10, max: 200 };

export function resolveSize(
  sizeId: string,
  customWidthCm: number,
  customHeightCm: number,
): { widthMm: number; heightMm: number; label: string; fileLabel: string } {
  const preset = SIZE_PRESETS.find((p) => p.id === sizeId);
  if (preset) {
    return {
      widthMm: preset.widthMm,
      heightMm: preset.heightMm,
      label: preset.label,
      fileLabel: cmLabel(preset.widthMm, preset.heightMm),
    };
  }
  const clamp = (v: number) =>
    Math.min(CUSTOM_LIMITS_CM.max, Math.max(CUSTOM_LIMITS_CM.min, Number.isFinite(v) ? v : 50));
  const w = clamp(customWidthCm) * 10;
  const h = clamp(customHeightCm) * 10;
  return { widthMm: w, heightMm: h, label: `${fmt(w / 10)} × ${fmt(h / 10)} cm`, fileLabel: cmLabel(w, h) };
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

/** "50x70cm", "21x29.7cm" */
export function cmLabel(widthMm: number, heightMm: number): string {
  return `${fmt(widthMm / 10)}x${fmt(heightMm / 10)}cm`;
}
