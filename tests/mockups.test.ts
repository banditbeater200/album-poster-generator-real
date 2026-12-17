import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  apply3,
  cropToAspect,
  fitPlan,
  growQuad,
  invert3,
  matWhite,
  MOCKUPS,
  type Pixels,
  placePoster,
  type Quad,
  quadAspect,
  squareToQuad,
} from '../src/lib/mockups';

const root = join(__dirname, '..', 'public', 'mockups');

function img(w: number, h: number, rgb: [number, number, number]): Pixels {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
  return { data, width: w, height: h };
}
const px = (p: Pixels, x: number, y: number) => Array.from(p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 3));
const copy = (p: Pixels): Pixels => ({ ...p, data: new Uint8ClampedArray(p.data) });

describe('mockup list', () => {
  it('has 40 rooms: 34 with one frame, 6 with several', () => {
    expect(MOCKUPS).toHaveLength(40);
    expect(MOCKUPS.filter((m) => m.frames.length === 1)).toHaveLength(34);
    expect(MOCKUPS.filter((m) => m.frames.length > 1)).toHaveLength(6);
    expect(new Set(MOCKUPS.map((m) => m.id)).size).toBe(40);
  });

  it('every photo and thumbnail exists', () => {
    for (const m of MOCKUPS) {
      expect(existsSync(join(root, m.file)), m.file).toBe(true);
      expect(existsSync(join(root, 'thumbs', m.file)), `thumbs/${m.file}`).toBe(true);
    }
  });

  it('has no unused photos in the folder', () => {
    const used = new Set(MOCKUPS.map((m) => m.file));
    for (const dir of [root, join(root, 'thumbs')])
      for (const f of readdirSync(dir).filter((n) => n.endsWith('.jpg'))) expect(used.has(f), f).toBe(true);
  });

  it('every frame is a sensible portrait shape inside the photo, corners clockwise', () => {
    for (const m of MOCKUPS)
      for (const q of m.frames) {
        for (const [x, y] of q) {
          expect(x).toBeGreaterThan(0);
          expect(x).toBeLessThan(1);
          expect(y).toBeGreaterThan(0);
          expect(y).toBeLessThan(1);
        }
        const [tl, tr, br, bl] = q;
        expect(tr[0]).toBeGreaterThan(tl[0]);
        expect(br[0]).toBeGreaterThan(bl[0]);
        expect(bl[1]).toBeGreaterThan(tl[1]);
        expect(br[1]).toBeGreaterThan(tr[1]);
        const a = quadAspect(q);
        expect(a).toBeGreaterThan(0.5);
        expect(a).toBeLessThan(1);
      }
  });

  it('frames in one room do not overlap', () => {
    for (const m of MOCKUPS)
      for (let i = 0; i < m.frames.length; i++)
        for (let j = i + 1; j < m.frames.length; j++) {
          const a = m.frames[i];
          const b = m.frames[j];
          const ax1 = Math.max(...a.map((p) => p[0]));
          const bx0 = Math.min(...b.map((p) => p[0]));
          const ay1 = Math.max(...a.map((p) => p[1]));
          const by0 = Math.min(...b.map((p) => p[1]));
          expect(ax1 < bx0 || ay1 < by0, `${m.id} frames ${i} and ${j}`).toBe(true);
        }
  });
});

describe('perspective maths', () => {
  const q: Quad = [
    [10, 20],
    [110, 10],
    [120, 160],
    [5, 150],
  ];

  it('maps the unit square corners onto the quad corners', () => {
    const m = squareToQuad(q);
    const corners: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    corners.forEach(([u, v], i) => {
      const [x, y] = apply3(m, u, v);
      expect(x).toBeCloseTo(q[i][0], 6);
      expect(y).toBeCloseTo(q[i][1], 6);
    });
  });

  it('inverse takes points back', () => {
    const m = squareToQuad(q);
    const inv = invert3(m);
    const [x, y] = apply3(m, 0.3, 0.7);
    const [u, v] = apply3(inv, x, y);
    expect(u).toBeCloseTo(0.3, 9);
    expect(v).toBeCloseTo(0.7, 9);
  });

  it('a plain rectangle needs no perspective', () => {
    const m = squareToQuad([
      [0, 0],
      [4, 0],
      [4, 2],
      [0, 2],
    ]);
    expect(m[6]).toBeCloseTo(0, 12);
    expect(m[7]).toBeCloseTo(0, 12);
    expect(apply3(m, 0.5, 0.5)).toEqual([2, 1]);
  });

  it('growQuad moves every corner outwards', () => {
    const r: Quad = [
      [10, 10],
      [30, 10],
      [30, 40],
      [10, 40],
    ];
    const g = growQuad(r, 2);
    expect(g[0][0]).toBeLessThan(10);
    expect(g[0][1]).toBeLessThan(10);
    expect(g[2][0]).toBeGreaterThan(30);
    expect(g[2][1]).toBeGreaterThan(40);
  });

  it('cropToAspect keeps the centre', () => {
    expect(cropToAspect(100, 100, 0.5)).toEqual({ x: 25, y: 0, w: 50, h: 100 });
    expect(cropToAspect(100, 100, 2)).toEqual({ x: 0, y: 25, w: 100, h: 50 });
  });
});

describe('fitPlan', () => {
  it('stretches when the shapes almost match', () => {
    expect(fitPlan(0.72, 0.74, 'whole')).toEqual({ u0: 0, v0: 0, uw: 1, vh: 1, crop: false });
  });
  it('whole poster: narrower poster is centred with mat at the sides', () => {
    const p = fitPlan(0.5, 1, 'whole');
    expect(p.uw).toBeCloseTo(0.5);
    expect(p.u0).toBeCloseTo(0.25);
    expect(p.vh).toBe(1);
    expect(p.crop).toBe(false);
  });
  it('whole poster: wider poster is centred with mat above and below', () => {
    const p = fitPlan(1, 0.5, 'whole');
    expect(p.vh).toBeCloseTo(0.5);
    expect(p.v0).toBeCloseTo(0.25);
  });
  it('fill frame crops', () => {
    expect(fitPlan(1, 0.5, 'fill').crop).toBe(true);
  });
});

describe('placePoster', () => {
  const frame: Quad = [
    [20, 20],
    [60, 20],
    [60, 80],
    [20, 80],
  ];

  it('puts the poster inside the frame and leaves the rest of the photo alone', () => {
    const mock = img(100, 100, [250, 250, 250]);
    const out = copy(mock);
    placePoster(out, mock, img(40, 60, [200, 0, 0]), frame);
    expect(px(out, 40, 50)).toEqual([200, 0, 0]);
    expect(px(out, 5, 5)).toEqual([250, 250, 250]);
    expect(px(out, 90, 50)).toEqual([250, 250, 250]);
  });

  it('shadows on the mat darken the poster', () => {
    const mock = img(100, 100, [250, 250, 250]);
    // a shadow across the lower half of the mat
    for (let y = 50; y < 100; y++) for (let x = 0; x < 100; x++) mock.data.set([125, 125, 125], (y * 100 + x) * 4);
    const out = copy(mock);
    placePoster(out, mock, img(40, 60, [200, 200, 200]), frame);
    expect(px(out, 40, 30)[0]).toBe(200);
    expect(px(out, 40, 70)[0]).toBe(100);
  });

  it('whole poster leaves white mat beside a narrow poster; fill frame covers it', () => {
    const mock = img(100, 100, [250, 250, 250]);
    const poster = img(20, 60, [0, 0, 200]); // much narrower than the 40 × 60 frame
    const whole = copy(mock);
    placePoster(whole, mock, poster, frame, 'whole');
    expect(px(whole, 24, 50)).toEqual([250, 250, 250]);
    expect(px(whole, 40, 50)).toEqual([0, 0, 200]);
    const fill = copy(mock);
    placePoster(fill, mock, poster, frame, 'fill');
    expect(px(fill, 24, 50)).toEqual([0, 0, 200]);
  });

  it('matWhite finds the bright part of the mat', () => {
    const mock = img(100, 100, [120, 120, 120]);
    for (let y = 20; y < 30; y++) for (let x = 20; x < 60; x++) mock.data.set([240, 230, 220], (y * 100 + x) * 4);
    expect(matWhite(mock, frame).map(Math.round)).toEqual([240, 230, 220]);
  });
});
