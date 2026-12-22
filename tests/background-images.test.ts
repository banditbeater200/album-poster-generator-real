import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { blurredPixels, encodePng, galleryPixels, looksLike, type Pixels, resample } from '../src/lib/spotifyBackground';

/** Black cover with a white shape in the middle, like Diamond Eyes */
const cover = (n = 256): Pixels => {
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const v = Math.abs(x - n / 2) < n * 0.2 && y > n * 0.2 ? 230 : 0;
      data.set([v, v, v, 255], (y * n + x) * 4);
    }
  return { width: n, height: n, data };
};
const at = (p: Pixels, fx: number, fy: number) => p.data[(Math.floor(fy * p.height) * p.width + Math.floor(fx * p.width)) * 4];

describe('generated backgrounds', () => {
  it.each([['blurred cover', blurredPixels], ['gallery', galleryPixels]])('%s shows the cover, not a black page', (_n, make) => {
    for (const [w, h] of [[400, 600], [506, 706], [700, 500], [2006, 406]]) {
      const p = make(cover(), w, h);
      expect(Math.max(p.width, p.height)).toBe(1200);
      expect(p.width / p.height).toBeCloseTo(w / h, 1);
      expect(at(p, 0.5, 0.6)).toBeGreaterThan(180);
      for (let i = 3; i < p.data.length; i += 4001 * 4) expect(p.data[i]).toBe(255);
    }
    expect(at(make(cover(), 400, 600), 0.5, 0.02)).toBeLessThan(60);
  });

  it('scales smoothly and keeps plain colours', () => {
    const p = { width: 2, height: 1, data: new Uint8ClampedArray([0, 0, 0, 255, 200, 200, 200, 255]) };
    const r = resample(p, { x: 0, y: 0, w: 2, h: 1 }, 8, 2);
    const row = [...Array(8)].map((_, i) => r.data[i * 4]);
    expect(row).toEqual([...row].sort((a, b) => a - b));
    expect(row[0]).toBe(0);
    expect(row[7]).toBe(200);
  });

  it('notices a blank picture', () => {
    const p = galleryPixels(cover(), 400, 600);
    const blank = { ...p, data: new Uint8ClampedArray(p.data.length).map((_, i) => (i % 4 === 3 ? 255 : 0)) };
    const slightly = { ...p, data: p.data.map((v, i) => (i % 4 === 3 ? v : v + 2)) };
    expect(looksLike(p, blank)).toBe(false);
    expect(looksLike(p, slightly)).toBe(true);
  });

  it('writes a correct PNG without a canvas', async () => {
    const p = resample(cover(64), { x: 0, y: 0, w: 64, h: 64 }, 20, 30);
    const b = Buffer.from(await (await encodePng(p)).arrayBuffer());
    expect(b.subarray(1, 4).toString()).toBe('PNG');
    expect([b.readUInt32BE(16), b.readUInt32BE(20)]).toEqual([20, 30]);
    const raw = inflateSync(b.subarray(41, 41 + b.readUInt32BE(33)));
    for (let y = 0; y < 30; y++) expect([...raw.subarray(y * 81 + 1, y * 81 + 81)]).toEqual([...p.data.subarray(y * 80, y * 80 + 80)]);
  });
});
