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
