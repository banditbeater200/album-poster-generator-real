import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chooseScale, isUpscaleUseful, friendlyUpscaleError } from '../src/lib/upscale';
import { tileGrid } from '../src/lib/upscaleCore';
import { MODEL_DIR, modelCopyList, modelDownloadBytes, modelJsonPath } from '../src/lib/upscaleModels';
import { resolveModelFiles } from '../src/lib/upscaleModelsPlugin';

describe('chooseScale', () => {
  it('desktop: 1500 px cover → 4× = 6000 px', () => {
    expect(chooseScale(1500, 1500, false, 4)).toMatchObject({ scale: 4, outWidth: 6000, outHeight: 6000, capped: false });
  });
  it('desktop: 2500 px → 2× = 5000 (4× would pass 8000 px)', () => {
    expect(chooseScale(2500, 2500, false, 4)).toMatchObject({ scale: 2, outWidth: 5000, capped: false });
  });
  it('phone: 1500 px → 2× = 3000 (4× would pass 4096)', () => {
    expect(chooseScale(1500, 1500, true, 4)).toMatchObject({ scale: 2, outWidth: 3000, capped: false });
  });
  it('phone: 1000 px → 4× = 4000', () => {
    expect(chooseScale(1000, 1000, true, 4)).toMatchObject({ scale: 4, outWidth: 4000 });
  });
  it('phone: 2500 px → shrink to 2048 then 2× = 4096 (never above the cap)', () => {
    const p = chooseScale(2500, 2500, true, 4)!;
    expect(p).toMatchObject({ scale: 2, inWidth: 2048, outWidth: 4096, outHeight: 4096, capped: true });
    expect(p.outWidth * p.outHeight).toBeLessThanOrEqual(4096 * 4096);
  });
  it('respects a wanted 2×', () => {
    expect(chooseScale(600, 600, false, 2)).toMatchObject({ scale: 2, outWidth: 1200 });
  });
  it('non-square covers stay within the cap on both sides', () => {
    const p = chooseScale(3000, 1500, true, 4)!;
    expect(p.outWidth).toBeLessThanOrEqual(4096);
    expect(p.outHeight).toBeLessThanOrEqual(4096);
    expect(p.outWidth / p.outHeight).toBeCloseTo(2, 2);
  });
  it('returns null when the gain is too small or the image is empty', () => {
    expect(chooseScale(3900, 3900, true, 4)).toBeNull();
    expect(chooseScale(7000, 7000, false, 4)).toBeNull();
    expect(chooseScale(0, 100, false, 4)).toBeNull();
  });
});

describe('isUpscaleUseful', () => {
  it('useful below 300 DPI', () => {
    expect(isUpscaleUseful(1000, 254)).toBe(true); // 100 DPI
    expect(isUpscaleUseful(2900, 254)).toBe(true); // ~290 DPI
  });
  it('not useful at/above 300 DPI', () => {
    expect(isUpscaleUseful(3000, 254)).toBe(false); // 300 DPI
    expect(isUpscaleUseful(1200, 100)).toBe(false); // ~305 DPI
  });
  it('not needed when the source is already ≥ 4000 px', () => {
    expect(isUpscaleUseful(4000, 1000)).toBe(false);
    expect(isUpscaleUseful(0, 254)).toBe(false);
  });
});

describe('tiles + errors', () => {
  it('tiles cover the image exactly once', () => {
    const tiles = tileGrid(500, 300, 192);
    expect(tiles).toHaveLength(3 * 2);
    expect(tiles.reduce((s, t) => s + (t.x1 - t.x0) * (t.y1 - t.y0), 0)).toBe(500 * 300);
  });
  it('plain-English errors', () => {
    const abort = new Error('x');
    abort.name = 'AbortError';
    expect(friendlyUpscaleError(abort)).toBeNull();
    expect(friendlyUpscaleError(new Error('Failed to allocate memory'))).toMatch(/out of memory/);
    expect(friendlyUpscaleError(new Error('WebGL is not supported'))).toMatch(/WebGL/);
  });
});

describe('model files shipped with the build', () => {
  it('copy list = model.json + weights for 2× and 4× only', () => {
    expect(modelCopyList().map((f) => f.to)).toEqual([
      `${MODEL_DIR}/x2/model.json`,
      `${MODEL_DIR}/x2/group1-shard1of1.bin`,
      `${MODEL_DIR}/x4/model.json`,
      `${MODEL_DIR}/x4/group1-shard1of1.bin`,
    ]);
    expect(modelJsonPath('/album-poster-generator-real/', 4)).toBe(
      '/album-poster-generator-real/models/esrgan-medium/x4/model.json',
    );
    expect(modelDownloadBytes(4)).toBeLessThan(4_000_000);
  });
  it('every file exists in node_modules with the expected size', () => {
    for (const f of resolveModelFiles()) {
      expect(existsSync(f.src), f.src).toBe(true);
      expect(statSync(f.src).size, f.src).toBe(f.bytes);
    }
  });
});

describe('engine and tile checks', () => {
  const W = 40;
  const H = 30;
  const src = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      src.set([(x * 6) & 255, (y * 8 + x) & 255, ((x ^ y) * 9) & 255, 255], i);
    }
  /** a perfect s× nearest-neighbour "upscale" of a region, as RGB */
  const blowUp = (r: { x0: number; y0: number; x1: number; y1: number }, s: number) => {
    const rw = (r.x1 - r.x0) * s;
    const out = new Float32Array(rw * (r.y1 - r.y0) * s * 3);
    for (let y = 0; y < (r.y1 - r.y0) * s; y++)
      for (let x = 0; x < rw; x++)
        for (let c = 0; c < 3; c++) out[(y * rw + x) * 3 + c] = src[((r.y0 + Math.floor(y / s)) * W + r.x0 + Math.floor(x / s)) * 4 + c];
    return { out, rw };
  };

  it('a faithful tile passes; a black, flat, noisy or NaN tile fails', async () => {
    const { tileMatchesInput } = await import('../src/lib/upscaleCore');
    const r = { x0: 8, y0: 4, x1: 32, y1: 26 };
    const { out, rw } = blowUp(r, 4);
    expect(tileMatchesInput(src, W, r, out, rw, 0, 0, 4)).toBe(true);
    // small AI-style changes are fine
    const soft = out.map((v, i) => v + ((i % 7) - 3) * 2);
    expect(tileMatchesInput(src, W, r, soft, rw, 0, 0, 4)).toBe(true);
    expect(tileMatchesInput(src, W, r, new Float32Array(out.length), rw, 0, 0, 4)).toBe(false);
    expect(tileMatchesInput(src, W, r, new Float32Array(out.length).fill(128), rw, 0, 0, 4)).toBe(false);
    expect(tileMatchesInput(src, W, r, out.map((_, i) => (i * 7919) % 256), rw, 0, 0, 4)).toBe(false);
    const nan = out.slice();
    nan[5] = NaN;
    expect(tileMatchesInput(src, W, r, nan, rw, 0, 0, 4)).toBe(false);
  });

  it('respects the context margin offset', async () => {
    const { tileMatchesInput } = await import('../src/lib/upscaleCore');
    const ctx = { x0: 4, y0: 2, x1: 36, y1: 28 };
    const core = { x0: 8, y0: 4, x1: 32, y1: 26 };
    const { out, rw } = blowUp(ctx, 2);
    expect(tileMatchesInput(src, W, core, out, rw, (core.x0 - ctx.x0) * 2, (core.y0 - ctx.y0) * 2, 2)).toBe(true);
    expect(tileMatchesInput(src, W, core, out, rw, 0, 0, 2)).toBe(false);
  });

  it('engine probe: same result within a small average difference only', async () => {
    const { sameResult, probePatch, MAX_MEAN_DIFF, BACKEND_ORDER } = await import('../src/lib/upscaleCore');
    expect(BACKEND_ORDER).toEqual(['webgl', 'wasm', 'cpu']);
    const p = probePatch(src, W, H);
    expect([p.pw, p.ph, p.buf.length]).toEqual([16, 16, 16 * 16 * 3]);
    expect(probePatch(src, 10, 3).pw).toBe(10);
    const ref = Array.from({ length: 300 }, (_, i) => i % 256);
    expect(sameResult(ref.map((v) => v + 1), ref)).toBe(true);
    expect(sameResult(ref.map((v) => v + MAX_MEAN_DIFF + 1), ref)).toBe(false);
    expect(sameResult(ref.map(() => 0), ref)).toBe(false);
    expect(sameResult([1, NaN], null)).toBe(false);
    expect(sameResult([1, 2], null)).toBe(true);
    expect(sameResult([1, 2], [1, 2, 3])).toBe(false);
  });

  it('time left ignores the warm-up and waits for enough progress', async () => {
    const { timeLeft, formatTime } = await import('../src/components/UpscalePanel');
    expect(timeLeft(10_000, 0.01, null, 0)).toBeNull();
    expect(timeLeft(3_000, 0.03, 1_000, 0.02)).toBeNull();
    // 10 % done in 10 s after the first tile → 0.5 left at that speed = 50 s
    expect(timeLeft(11_000, 0.5, 1_000, 0.4)).toBeCloseTo(50, 6);
    expect(formatTime(45)).toBe('45 s');
    expect(formatTime(125)).toBe('2 min 5 s');
    expect(formatTime(3 * 3600 + 600)).toBe('3 h 10 min');
  });
});
