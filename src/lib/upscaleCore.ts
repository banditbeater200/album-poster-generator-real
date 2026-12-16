/**
 * The AI part of the upscaler: RGBA pixels in → RGBA pixels out, using TF.js + UpscalerJS.
 * Runs inside the Web Worker (upscale.worker.ts) or, as a fallback, on the main thread.
 *
 * The image is processed in small overlapping tiles so the GPU never holds more than one
 * tile; each tile's result is copied straight into a plain byte buffer (not a giant float
 * tensor), which is what keeps 6000×6000 outputs possible.
 */
import type { ModelScale } from './upscaleModels';

export type Backend = 'webgl' | 'cpu';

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
  check();
  let backend: Backend = 'webgl';
  try {
    if (!(await tf.setBackend('webgl'))) throw new Error('no webgl');
    await tf.ready();
  } catch {
    backend = 'cpu';
    await tf.setBackend('cpu');
    await tf.ready();
  }
  hooks.onBackend(backend);
  check();

  const [{ default: Upscaler }, modelDef] = await Promise.all([
    import('upscaler'),
    s === 4 ? import('@upscalerjs/esrgan-medium/4x') : import('@upscalerjs/esrgan-medium/2x'),
  ]);
  check();
  // `path` makes UpscalerJS load from our own site instead of a CDN
  const upscaler = new Upscaler({ model: { ...modelDef.default, path: modelUrl } });
  try {
    await upscaler.ready;
    check();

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

      const t = tf.tensor3d(buf, [ch, cw, 3]);
      let res: { data(): Promise<ArrayLike<number>>; dispose(): void; shape: number[] };
      try {
        res = (await upscaler.execute(t, { output: 'tensor' })) as unknown as typeof res;
      } finally {
        t.dispose();
      }
      const data = await res.data();
      const rw = res.shape[1];
      res.dispose();

      // copy the tile's core (without the context margin) into the output
      const offX = (x0 - cx0) * s;
      const offY = (y0 - cy0) * s;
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
    upscaler.abort();
    await upscaler.dispose().catch(() => {});
    tf.disposeVariables();
  }
}
