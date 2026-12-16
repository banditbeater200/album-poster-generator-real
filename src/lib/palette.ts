import { type RGB, rgbToHex } from './color';

/**
 * Dominant colours via median cut. Input: RGBA bytes (e.g. from a small downscaled canvas).
 * Deterministic, so the same cover always gives the same swatches.
 */
export function extractPalette(rgba: Uint8ClampedArray | Uint8Array, count = 5): string[] {
  const px: RGB[] = [];
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    px.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
  }
  if (px.length === 0) return Array(count).fill('#808080');

  type Box = RGB[];
  let boxes: Box[] = [px];
  const range = (b: Box, c: number) => {
    let lo = 255;
    let hi = 0;
    for (const p of b) {
      if (p[c] < lo) lo = p[c];
      if (p[c] > hi) hi = p[c];
    }
    return hi - lo;
  };
  // Split into up to 16 boxes, always splitting the box with the widest colour range × population
  while (boxes.length < 16) {
    let best = -1;
    let bestScore = 0;
    let bestCh = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let c = 0; c < 3; c++) {
        const s = range(b, c) * Math.sqrt(b.length);
        if (s > bestScore) {
          bestScore = s;
          best = i;
          bestCh = c;
        }
      }
    });
    if (best < 0 || bestScore === 0) break;
    const b = [...boxes[best]].sort((p, q) => p[bestCh] - q[bestCh]);
    const mid = b.length >> 1;
    boxes.splice(best, 1, b.slice(0, mid), b.slice(mid));
  }

  const colours = boxes
    .map((b) => {
      const sum = b.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]);
      return { rgb: [sum[0] / b.length, sum[1] / b.length, sum[2] / b.length] as RGB, n: b.length };
    })
    .sort((a, b) => b.n - a.n);

  const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * 1.2, a[2] - b[2]);
  // Median cut splits big colour areas into several boxes: merge near-identical boxes so the
  // population (and therefore the order) reflects how much of the cover each colour covers.
  const merged: { rgb: RGB; n: number }[] = [];
  for (const c of colours) {
    const hit = merged.find((m) => dist(m.rgb, c.rgb) < 28);
    if (hit) {
      const t = hit.n + c.n;
      hit.rgb = [
        (hit.rgb[0] * hit.n + c.rgb[0] * c.n) / t,
        (hit.rgb[1] * hit.n + c.rgb[1] * c.n) / t,
        (hit.rgb[2] * hit.n + c.rgb[2] * c.n) / t,
      ];
      hit.n = t;
    } else merged.push({ ...c });
  }
  merged.sort((a, b) => b.n - a.n);

  const picked: RGB[] = [];
  // Most common first, then skip near-duplicates; relax the threshold if we run out
  for (const minD of [60, 35, 15, 0]) {
    for (const c of merged) {
      if (picked.length >= count) break;
      if (picked.some((p) => p === c.rgb)) continue;
      if (picked.every((p) => dist(p, c.rgb) >= minD)) picked.push(c.rgb);
    }
    if (picked.length >= count) break;
  }
  while (picked.length < count) picked.push(picked[picked.length - 1] ?? [128, 128, 128]);
  return picked.map(rgbToHex);
}
