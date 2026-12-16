import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WALL,
  layoutWall,
  move,
  readWall,
  syncOrder,
  WALL_KEY,
  type WallSettings,
  writeWall,
} from '../src/lib/wall';
import type { KeyValue } from '../src/lib/projects';

const big = { id: 'a', widthMm: 500, heightMm: 700 };
const small = { id: 'b', widthMm: 300, heightMm: 400 };
const wall = (p: Partial<WallSettings> = {}): WallSettings => ({ ...DEFAULT_WALL, ...p });

function memKv(): KeyValue & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

describe('layoutWall', () => {
  it('keeps true relative sizes', () => {
    const l = layoutWall([big, small], wall(), 390);
    const [a, b] = l.items;
    expect(a.h / b.h).toBeCloseTo(700 / 400, 10);
    expect(a.w / b.w).toBeCloseTo(500 / 300, 10);
  });

  it('scale = container px / wall mm', () => {
    const l = layoutWall([big, small], wall({ wallWidthCm: 300 }), 600);
    expect(l.scale).toBeCloseTo(600 / 3000, 12);
    expect(l.items[0].w).toBeCloseTo(100, 10);
    expect(l.items[0].h).toBeCloseTo(140, 10);
    expect(l.fits).toBe(true);
  });

  it('puts exact gaps between posters and centres the row', () => {
    const l = layoutWall([big, small, big], wall({ wallWidthCm: 300, gapCm: 8 }), 3000); // 1 px per mm
    expect(l.totalWidthMm).toBe(500 + 300 + 500 + 2 * 80);
    const [a, b, c] = l.items;
    expect(b.x - (a.x + a.w)).toBeCloseTo(80, 10);
    expect(c.x - (b.x + b.w)).toBeCloseTo(80, 10);
    const left = a.x;
    const right = 3000 - (c.x + c.w);
    expect(left).toBeCloseTo(right, 10);
    expect(left).toBeCloseTo((3000 - l.totalWidthMm) / 2, 10);
  });

  it('aligns vertically and adds a margin', () => {
    const items = [big, small];
    const c = layoutWall(items, wall({ align: 'center' }), 3000);
    expect(c.heightPx).toBeCloseTo(700 * 1.3, 10);
    expect(c.items[0].y).toBeCloseTo(105, 10);
    expect(c.items[1].y + c.items[1].h / 2).toBeCloseTo(c.items[0].y + c.items[0].h / 2, 10);
    const t = layoutWall(items, wall({ align: 'top' }), 3000);
    expect(t.items[1].y).toBeCloseTo(t.items[0].y, 10);
    const b = layoutWall(items, wall({ align: 'bottom' }), 3000);
    expect(b.items[1].y + b.items[1].h).toBeCloseTo(b.items[0].y + b.items[0].h, 10);
  });

  it('shrinks to fit when the row is wider than the wall', () => {
    const l = layoutWall([big, big, big], wall({ wallWidthCm: 100, gapCm: 10 }), 390);
    expect(l.fits).toBe(false);
    expect(l.totalWidthMm).toBe(1700);
    expect(l.scale).toBeCloseTo(390 / 1700, 12);
    expect(l.items[0].x).toBeCloseTo(0, 10);
    const last = l.items[2];
    expect(last.x + last.w).toBeCloseTo(390, 10);
  });

  it('handles an empty wall', () => {
    const l = layoutWall([], wall(), 390);
    expect(l.items).toEqual([]);
    expect(l.fits).toBe(true);
    expect(l.heightPx).toBe(0);
  });
});

describe('order helpers', () => {
  it('syncOrder keeps order, drops missing, appends new', () => {
    expect(syncOrder(['c', 'x', 'a'], ['a', 'b', 'c'])).toEqual(['c', 'a', 'b']);
    expect(syncOrder([], ['a', 'b'])).toEqual(['a', 'b']);
    expect(syncOrder(['a', 'a'], ['a'])).toEqual(['a']);
  });

  it('move shifts and clamps', () => {
    expect(move(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c']);
    expect(move(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(move(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(move(['a', 'b', 'c'], 'b', 5)).toEqual(['a', 'c', 'b']);
    expect(move(['a', 'b'], 'zz', 1)).toEqual(['a', 'b']);
  });
});

describe('wall storage', () => {
  it('round-trips and falls back to defaults', () => {
    const kv = memKv();
    expect(readWall(kv)).toEqual(DEFAULT_WALL);
    const s = wall({ order: ['a', 'b'], wallWidthCm: 250, gapCm: 5, align: 'top' });
    writeWall(kv, s);
    expect(readWall(kv)).toEqual(s);
    kv.map.set(WALL_KEY, '{bad json');
    expect(readWall(kv)).toEqual(DEFAULT_WALL);
    kv.map.set(WALL_KEY, JSON.stringify({ align: 'sideways', wallWidthCm: 'x' }));
    expect(readWall(kv)).toEqual(DEFAULT_WALL);
  });
});
