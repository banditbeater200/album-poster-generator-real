/**
 * The AI part of the upscaler: RGBA pixels in → RGBA pixels out, using TF.js + UpscalerJS.
 * Runs inside the Web Worker (upscale.worker.ts) or, as a fallback, on the main thread.
 *
 * The image is processed in small overlapping tiles so the GPU never holds more than one
 * tile; each tile's result is copied straight into a plain byte buffer (not a giant float
 * tensor), which is what keeps 6000×6000 outputs possible.
 */
import type { ModelScale } from './upscaleModels';

/** TF.js engines, fastest first: graphics chip (WebGL), then the processor (WebAssembly, plain JS) */
export type Backend = 'webgl' | 'wasm' | 'cpu';
export const BACKEND_ORDER: Backend[] = ['webgl', 'wasm', 'cpu'];

/** Edge of the small test patch every engine must upscale correctly before it is used */
export const PROBE = 16;
/** Largest average difference (0–255 scale) from the reference engine that still counts as the same result */
export const MAX_MEAN_DIFF = 3;

/** A PROBE×PROBE RGB patch from the middle of the image (smaller images: the whole image) */
export function probePatch(rgba: Uint8ClampedArray, w: number, h: number): { buf: Float32Array; pw: number; ph: number } {
  const pw = Math.min(PROBE, w);
  const ph = Math.min(PROBE, h);
  const x0 = Math.floor((w - pw) / 2);
  const y0 = Math.floor((h - ph) / 2);
  const buf = new Float32Array(pw * ph * 3);
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      const si = ((y0 + y) * w + x0 + x) * 4;
      const di = (y * pw + x) * 3;
      buf[di] = rgba[si];
      buf[di + 1] = rgba[si + 1];
      buf[di + 2] = rgba[si + 2];
    }
  }
  return { buf, pw, ph };
}

/** Is an engine's result usable: same length, all numbers, and on average close to the reference? */
export function sameResult(out: ArrayLike<number>, ref: ArrayLike<number> | null): boolean {
  if (ref && out.length !== ref.length) return false;
  let sum = 0;
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    if (!Number.isFinite(v)) return false;
    if (ref) sum += Math.abs(v - ref[i]);
  }
  return !ref || (out.length > 0 && sum / out.length <= MAX_MEAN_DIFF);
}

export interface CoreInput {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  scale: ModelScale;
  /** Keep the alpha channel (else output alpha = 255) */
  hasAlpha: boolean;
  /** Absolute URL of model.json */
  modelUrl: string;
  /** Tile edge in source pixels (core area, before context margin) */
  tile: number;
  /** Engines to try, in order (default BACKEND_ORDER); for testing a slower one on a fast computer */
  engines?: Backend[];
}

export interface CoreHooks {
  onProgress(fraction: number): void;
  onBackend(backend: Backend): void;
  isAborted(): boolean;
  /** Called between tiles (main-thread fallback uses it to let the page breathe) */
  yieldNow?(): Promise<void>;
}

/** Extra pixels of real image around each tile so tile edges don't show seams */
const CONTEXT = 16;

export class UpscaleAbort extends Error {
  constructor() {
    super('Upscale cancelled');
    this.name = 'AbortError';
  }
}

/** Largest average difference (0–255) between a tile's result shrunk back down and the original pixels */
export const MAX_TILE_DIFF = 24;

/**
 * Does an upscaled tile still look like the original? The AI only adds detail, so the result
 * averaged over each s×s block must stay close to the source pixel, and a textured area must
 * not come back flat. Catches black or garbage tiles from a broken graphics driver.
 * `out` is the tile's RGB result (row width rw); its core starts at (offX, offY) and covers the
 * source region x0..x1 × y0..y1 of the w-wide RGBA image `src`.
 */
export function tileMatchesInput(
  src: ArrayLike<number>,
  w: number,
  region: { x0: number; y0: number; x1: number; y1: number },
  out: ArrayLike<number>,
  rw: number,
  offX: number,
  offY: number,
  s: number,
): boolean {
  const { x0, y0, x1, y1 } = region;
  const step = Math.max(1, Math.floor(Math.min(x1 - x0, y1 - y0) / 48));
  let diff = 0;
  let n = 0;
  let inSum = 0;
  let inSq = 0;
  let outSum = 0;
  let outSq = 0;
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      for (let c = 0; c < 3; c++) {
        let a = 0;
        for (let dy = 0; dy < s; dy++) {
          const row = (offY + (y - y0) * s + dy) * rw;
          for (let dx = 0; dx < s; dx++) a += out[(row + offX + (x - x0) * s + dx) * 3 + c];
        }
        a /= s * s;
        if (!Number.isFinite(a)) return false;
        const v = src[(y * w + x) * 4 + c];
        diff += Math.abs(a - v);
        inSum += v;
        inSq += v * v;
        outSum += a;
        outSq += a * a;
        n++;
      }
    }
  }
  if (!n) return true;
  const inStd = Math.sqrt(Math.max(0, inSq / n - (inSum / n) ** 2));
  const outStd = Math.sqrt(Math.max(0, outSq / n - (outSum / n) ** 2));
  if (inStd > 4 && outStd < inStd * 0.25) return false;
  return diff / n <= MAX_TILE_DIFF;
}

/** Tile grid for a w×h image (pure, exported for tests) */
export function tileGrid(width: number, height: number, tile: number) {
  const tiles: { x0: number; y0: number; x1: number; y1: number }[] = [];
  for (let y0 = 0; y0 < height; y0 += tile) {
    for (let x0 = 0; x0 < width; x0 += tile) {
      tiles.push({ x0, y0, x1: Math.min(width, x0 + tile), y1: Math.min(height, y0 + tile) });
    }
  }
  return tiles;
}

export async function runUpscale(input: CoreInput, hooks: CoreHooks): Promise<Uint8ClampedArray> {
  const { rgba, width: w, height: h, scale: s, hasAlpha, modelUrl, tile } = input;
  const check = () => {
    if (hooks.isAborted()) throw new UpscaleAbort();
  };

  const tf = await import('@tensorflow/tfjs');
  // register the WebAssembly engine (may be missing in a very old browser; then plain JS is used)
  await import('./upscaleWasm').catch(() => {});
  check();

  const [{ default: Upscaler }, modelDef] = await Promise.all([
    import('upscaler'),
    s === 4 ? import('@upscalerjs/esrgan-medium/4x') : import('@upscalerjs/esrgan-medium/2x'),
  ]);
  check();
  // `path` makes UpscalerJS load from our own site instead of a CDN
  const make = () => new Upscaler({ model: { ...modelDef.default, path: modelUrl } });
  type Up = ReturnType<typeof make>;
  const probe = probePatch(rgba, w, h);
  const runProbe = async (u: Up): Promise<ArrayLike<number>> => {
    const t = tf.tensor3d(probe.buf, [probe.ph, probe.pw, 3]);
    try {
      const r = (await u.execute(t, { output: 'tensor' })) as unknown as { data(): Promise<ArrayLike<number>>; dispose(): void };
      const d = await r.data();
      r.dispose();
      return d;
    } finally {
      t.dispose();
    }
  };
  const drop = async (u: Up | null) => {
    if (!u) return;
    u.abort();
    await u.dispose().catch(() => {});
  };

  // Pick the fastest engine that gives the same picture as the plain reference engine (cpu):
  // a broken graphics driver can return garbage, and that must never reach the cover.
  let ref: ArrayLike<number> | null = null;
  let upscaler: Up | null = null;
  let backend: Backend = 'cpu';
  /** a tile from the graphics chip looked wrong: finish on the processor (same quality, slower) */
  const fallBack = async (): Promise<boolean> => {
    if (backend !== 'webgl') return false;
    for (const b of BACKEND_ORDER.slice(BACKEND_ORDER.indexOf('webgl') + 1)) {
      let u: Up | null = null;
      try {
        await drop(upscaler);
        upscaler = null;
        if (!(await tf.setBackend(b))) continue;
        await tf.ready();
        u = make();
        await u.ready;
        upscaler = u;
        backend = b;
        hooks.onBackend(b);
        return true;
      } catch {
        await drop(u);
      }
    }
    throw new Error('No AI engine could run on this device');
  };
  const order = input.engines?.length ? input.engines : BACKEND_ORDER;
  for (const b of order) {
    check();
    let u: Up | null = null;
    try {
      if (b !== 'cpu' && !ref) {
        await tf.setBackend('cpu');
        await tf.ready();
        const r = make();
        try {
          await r.ready;
          ref = await runProbe(r);
        } finally {
          await drop(r);
        }
      }
      if (!(await tf.setBackend(b))) continue;
      await tf.ready();
      u = make();
      await u.ready;
      const out = await runProbe(u);
      if (!sameResult(out, b === 'cpu' ? null : ref)) throw new Error(`${b} gave a different result`);
      upscaler = u;
      backend = b;
      break;
    } catch (err) {
      await drop(u);
      if (b === 'cpu') throw err;
    }
  }
  if (!upscaler) throw new Error('No AI engine could run on this device');
  hooks.onBackend(backend);
  check();
  try {

    const W = w * s;
    const H = h * s;
    const out = new Uint8ClampedArray(W * H * 4);
    const tiles = tileGrid(w, h, tile);
    hooks.onProgress(0);

    for (let i = 0; i < tiles.length; i++) {
      check();
      const { x0, y0, x1, y1 } = tiles[i];
      const cx0 = Math.max(0, x0 - CONTEXT);
      const cy0 = Math.max(0, y0 - CONTEXT);
      const cx1 = Math.min(w, x1 + CONTEXT);
      const cy1 = Math.min(h, y1 + CONTEXT);
      const cw = cx1 - cx0;
      const ch = cy1 - cy0;

      const buf = new Float32Array(cw * ch * 3);
      for (let y = 0; y < ch; y++) {
        let si = ((cy0 + y) * w + cx0) * 4;
        let di = y * cw * 3;
        for (let x = 0; x < cw; x++, si += 4, di += 3) {
          buf[di] = rgba[si];
          buf[di + 1] = rgba[si + 1];
          buf[di + 2] = rgba[si + 2];
        }
      }

      const offX = (x0 - cx0) * s;
      const offY = (y0 - cy0) * s;
      const runTile = async () => {
        const t = tf.tensor3d(buf, [ch, cw, 3]);
        let res: { data(): Promise<ArrayLike<number>>; dispose(): void; shape: number[] };
        try {
          res = (await upscaler!.execute(t, { output: 'tensor' })) as unknown as typeof res;
        } finally {
          t.dispose();
        }
        const d = await res.data();
        const r = res.shape[1];
        res.dispose();
        return { data: d, rw: r };
      };
      let { data, rw } = await runTile();
      // a wrong-looking tile from the graphics chip is redone on the processor
      while (!tileMatchesInput(rgba, w, tiles[i], data, rw, offX, offY, s) && (await fallBack())) {
        check();
        ({ data, rw } = await runTile());
      }

      // copy the tile's core (without the context margin) into the output
      const tw = (x1 - x0) * s;
      const th = (y1 - y0) * s;
      for (let y = 0; y < th; y++) {
        let si = ((offY + y) * rw + offX) * 3;
        const oy = y0 * s + y;
        let di = (oy * W + x0 * s) * 4;
        const srcRow = Math.min(h - 1, Math.floor(oy / s)) * w;
        for (let x = 0; x < tw; x++, si += 3, di += 4) {
          out[di] = data[si];
          out[di + 1] = data[si + 1];
          out[di + 2] = data[si + 2];
          out[di + 3] = hasAlpha ? rgba[(srcRow + Math.floor((x0 * s + x) / s)) * 4 + 3] : 255;
        }
      }

      hooks.onProgress((i + 1) / tiles.length);
      if (hooks.yieldNow) await hooks.yieldNow();
    }
    return out;
  } finally {
    await drop(upscaler);
    tf.disposeVariables();
  }
}
