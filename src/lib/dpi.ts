/** Effective print resolution of the cover: pixels ÷ printed width in inches. */
export function effectiveDpi(coverPixels: number, printedWidthMm: number): number {
  if (printedWidthMm <= 0 || coverPixels <= 0) return 0;
  return coverPixels / (printedWidthMm / 25.4);
}

export type DpiLevel = 'good' | 'ok' | 'bad';

/** Green ≥ 200, yellow 150–199, red < 150 */
export function dpiLevel(dpi: number): DpiLevel {
  const d = Math.round(dpi);
  if (d >= 200) return 'good';
  if (d >= 150) return 'ok';
  return 'bad';
}

/** Pixels needed for a given DPI at a printed width */
export function pixelsFor(dpi: number, printedWidthMm: number): number {
  return Math.ceil((dpi * printedWidthMm) / 25.4);
}
