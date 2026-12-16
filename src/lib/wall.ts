import type { KeyValue } from './projects';

/** How the saved posters are arranged on the wall preview. Persisted in localStorage. */
export interface WallSettings {
  /** project ids, left to right */
  order: string[];
  wallWidthCm: number;
  gapCm: number;
  align: 'center' | 'top' | 'bottom';
}

export const DEFAULT_WALL: WallSettings = { order: [], wallWidthCm: 300, gapCm: 8, align: 'center' };

export const WALL_KEY = 'apg:wall:v1';

const ALIGNS: WallSettings['align'][] = ['center', 'top', 'bottom'];

function num(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeWall(raw: Partial<WallSettings> | null | undefined): WallSettings {
  const r = raw ?? {};
  return {
    order: Array.isArray(r.order) ? r.order.filter((x): x is string => typeof x === 'string') : [],
    wallWidthCm: num(r.wallWidthCm, DEFAULT_WALL.wallWidthCm, 10, 5000),
    gapCm: num(r.gapCm, DEFAULT_WALL.gapCm, 0, 500),
    align: ALIGNS.includes(r.align as WallSettings['align']) ? (r.align as WallSettings['align']) : DEFAULT_WALL.align,
  };
}

export function readWall(kv: KeyValue): WallSettings {
  try {
    const raw = JSON.parse(kv.getItem(WALL_KEY) ?? 'null');
    return normalizeWall(raw && typeof raw === 'object' ? raw : null);
  } catch {
    return { ...DEFAULT_WALL, order: [] };
  }
}

export function writeWall(kv: KeyValue, s: WallSettings): void {
  kv.setItem(WALL_KEY, JSON.stringify(s));
}

/** One poster to place: its TRIM size (no bleed), in mm. */
export interface WallItemIn {
  id: string;
  widthMm: number;
  heightMm: number;
}

export interface WallItemOut {
  id: string;
  /** px, relative to the wall's top-left corner */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WallLayout {
  /** px per mm */
  scale: number;
  heightPx: number;
  /** width of the row of posters incl. gaps, in mm */
  totalWidthMm: number;
  /** false if the row is wider than the wall (then the view shrinks to show the whole row) */
  fits: boolean;
  items: WallItemOut[];
}

/** Space above and below the tallest poster, as a fraction of its height. */
export const WALL_MARGIN = 0.15;

/**
 * Lays the posters out in one row at true relative size. The row is centred on a wall
 * `wallWidthCm` wide, and the wall is scaled to `containerPx`. If the row is wider than the
 * wall, `fits` is false and the scale shrinks so the whole row fits the container.
 */
export function layoutWall(items: WallItemIn[], s: WallSettings, containerPx: number): WallLayout {
  const wallMm = Math.max(1, s.wallWidthCm * 10);
  const gapMm = Math.max(0, s.gapCm * 10);
  const px = Math.max(0, containerPx);
  const totalWidthMm = items.length
    ? items.reduce((sum, it) => sum + it.widthMm, 0) + gapMm * (items.length - 1)
    : 0;
  const fits = totalWidthMm <= wallMm;
  const spanMm = fits ? wallMm : totalWidthMm;
  const scale = px / spanMm;
  const tallest = items.reduce((m, it) => Math.max(m, it.heightMm), 0);
  const marginMm = tallest * WALL_MARGIN;
  const heightPx = (tallest + 2 * marginMm) * scale;

  let x = (spanMm - totalWidthMm) / 2;
  const out = items.map((it) => {
    const free = tallest - it.heightMm;
    const yMm = marginMm + (s.align === 'top' ? 0 : s.align === 'bottom' ? free : free / 2);
    const o = { id: it.id, x: x * scale, y: yMm * scale, w: it.widthMm * scale, h: it.heightMm * scale };
    x += it.widthMm + gapMm;
    return o;
  });
  return { scale, heightPx, totalWidthMm, fits, items: out };
}

/** Keeps the known order, drops ids that no longer exist, appends new ones in `ids` order. */
export function syncOrder(order: string[], ids: string[]): string[] {
  const have = new Set(ids);
  const kept = order.filter((id, i) => have.has(id) && order.indexOf(id) === i);
  const seen = new Set(kept);
  return [...kept, ...ids.filter((id) => !seen.has(id))];
}

/** Moves `id` by `delta` places (clamped to the ends). Returns a new array. */
export function move(order: string[], id: string, delta: number): string[] {
  const i = order.indexOf(id);
  if (i < 0) return order.slice();
  const j = Math.min(order.length - 1, Math.max(0, i + Math.trunc(delta)));
  if (j === i) return order.slice();
  const out = order.slice();
  out.splice(i, 1);
  out.splice(j, 0, id);
  return out;
}
