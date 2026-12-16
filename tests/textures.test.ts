import { describe, expect, it } from 'vitest';
import { TEXTURES, prng, textureDef, textureOpacity, tileableFbm, tileableNoise } from '../src/lib/textures';

/** Mean absolute difference between neighbouring pixels inside the field (reference for "continuous") */
function meanInnerStep(n: Float32Array, w: number, h: number): number {
  let s = 0;
  let c = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w - 1; x++) {
      s += Math.abs(n[y * w + x + 1] - n[y * w + x]);
      c++;
    }
  return s / c;
}

describe('prng', () => {
  it('is deterministic per seed and in [0, 1)', () => {
    const a = prng(42);
    const b = prng(42);
    const c = prng(43);
    const xs = Array.from({ length: 1000 }, () => a());
    expect(Array.from({ length: 1000 }, () => b())).toEqual(xs);
    expect(Array.from({ length: 1000 }, () => c())).not.toEqual(xs);
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
  });
});

describe('tileableNoise', () => {
  const W = 128;
  const H = 96;
  for (const scale of [3, 8, 32]) {
    it(`wraps seamlessly left/right and top/bottom (scale ${scale})`, () => {
      const n = tileableNoise(W, H, 7, scale);
      expect(n.length).toBe(W * H);
      const step = meanInnerStep(n, W, H);
      let lr = 0;
      let lrMax = 0;
      for (let y = 0; y < H; y++) {
        const d = Math.abs(n[y * W] - n[y * W + W - 1]);
        lr += d;
        lrMax = Math.max(lrMax, d);
      }
      let tb = 0;
      let tbMax = 0;
      for (let x = 0; x < W; x++) {
        const d = Math.abs(n[x] - n[(H - 1) * W + x]);
        tb += d;
        tbMax = Math.max(tbMax, d);
      }
      // the jump across the seam is no bigger than an ordinary neighbouring step
      expect(lr / H).toBeLessThan(step * 2.5 + 1e-6);
      expect(tb / W).toBeLessThan(step * 2.5 + 1e-6);
      // and never a hard edge (cell size W/scale px, values in [0,1])
      expect(lrMax).toBeLessThan(Math.min(1, (4 * scale) / W) + 1e-6);
      expect(tbMax).toBeLessThan(Math.min(1, (4 * scale) / W) + 1e-6);
    });
  }

  it('stays in [0, 1]', () => {
    for (const v of tileableNoise(64, 48, 9, 4)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('is deterministic', () => {
    expect(Array.from(tileableNoise(32, 32, 5, 4))).toEqual(Array.from(tileableNoise(32, 32, 5, 4)));
  });

  it('fbm stays in [0, 1] and wraps', () => {
    const W = 64;
    const n = tileableFbm(W, W, 3, 2, 4);
    let max = 0;
    for (let y = 0; y < W; y++) max = Math.max(max, Math.abs(n[y * W] - n[y * W + W - 1]));
    expect(max).toBeLessThan(0.35);
    for (const v of n) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('1024×1024 noise is fast enough', () => {
    const t = performance.now();
    tileableFbm(1024, 1024, 1, 4, 5);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});

describe('textures', () => {
  it('lists paper, grain, grunge and dust with their blends', () => {
    expect(TEXTURES.map((t) => [t.id, t.blend])).toEqual([
      ['paper', 'multiply'],
      ['grain', 'overlay'],
      ['grunge', 'screen'],
      ['dust', 'screen'],
    ]);
    expect(textureDef('grain')?.label).toBe('Film grain');
    expect(textureDef('none')).toBeUndefined();
  });

  it('maps strength to opacity', () => {
    for (const t of TEXTURES) {
      expect(textureOpacity(t.id, 0)).toBe(0);
      const full = textureOpacity(t.id, 100);
      expect(full).toBeGreaterThan(0.4);
      expect(full).toBeLessThanOrEqual(1);
      expect(textureOpacity(t.id, 50)).toBeCloseTo(full / 2, 2);
      expect(textureOpacity(t.id, 250)).toBe(full);
      expect(textureOpacity(t.id, -5)).toBe(0);
      expect(textureOpacity(t.id, NaN)).toBe(0);
    }
    expect(textureOpacity('none', 80)).toBe(0);
    expect(textureOpacity('bogus', 80)).toBe(0);
  });
});
