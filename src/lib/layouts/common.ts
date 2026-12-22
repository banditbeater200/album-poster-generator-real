/** Page geometry shared by the poster layout, in trim coordinates (mm, 0,0 = top-left of the trimmed poster). */
import type { LayoutInput, Rect, TrackFit } from '../layout';

export interface Frame {
  W: number;
  H: number;
  b: number;
  safe: number;
  unit: number;
  margin: number;
  n: number;
  /** landscape-ish pages get a side-by-side arrangement */
  wide: boolean;
}

export function frame(input: LayoutInput): Frame {
  const W = input.widthMm;
  const H = input.heightMm;
  const safe = Math.min(Math.max(0, input.safeMm), Math.min(W, H) * 0.25);
  return {
    W,
    H,
    b: input.bleedMm,
    safe,
    unit: Math.min(W, H / 1.4) / 100,
    margin: Math.max(safe, Math.min(W, H) * 0.08),
    n: input.tracks.length,
    wide: W > H * 1.15,
  };
}

/** The square an image's centre crop occupies when it covers `r` (for the DPI checker). */
export function coverFootprint(r: Rect): Rect {
  if (r.w >= r.h) return r;
  return { x: r.x - (r.h - r.w) / 2, y: r.y, w: r.h, h: r.h };
}

export const NO_FIT: TrackFit = { cols: 0, size: 0, truncated: 0, forced: false };
export const zeroRect = (x: number, y: number): Rect => ({ x, y, w: 0, h: 0 });
