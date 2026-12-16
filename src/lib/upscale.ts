/**
 * One-click AI upscaling of the album cover, entirely in the browser (free, no account).
 *
 * Nothing heavy is loaded until upscaleCover() is called: TF.js, UpscalerJS and the ESRGAN
 * model are pulled in by a Web Worker (or, when only the page itself has WebGL, by a
 * dynamic import on the main thread that yields between tiles).
 */
import { effectiveDpi } from './dpi';
import { modelDownloadBytes, modelJsonPath, type ModelScale } from './upscaleModels';
import type { Backend, CoreInput } from './upscaleCore';
import type { WorkerRequest, WorkerResponse } from './upscale.worker';

/** Phones/tablets: canvases above ~16.7 MP (4096²) fail or crash the tab */
export const MOBILE_MAX_SIDE = 4096;
export const MOBILE_MAX_PIXELS = 4096 * 4096;
/** Computers: keep outputs at or below ~8000 px a side */
export const DESKTOP_MAX_SIDE = 8000;
export const DESKTOP_MAX_PIXELS = 8000 * 8000;
/** A cover this big is already sharp enough for any poster */
export const NOT_NEEDED_PX = 4000;
/** Print target */
export const TARGET_DPI = 300;
/** Upscaling that gains less than this factor isn't worth the wait */
const MIN_GAIN = 1.2;

export interface ScalePlan {
  /** Model scale that will run */
  scale: ModelScale;
  /** Size the source is resized to before the AI runs (smaller than the source only when capped) */
  inWidth: number;
  inHeight: number;
  /** Final output size = in × scale */
  outWidth: number;
  outHeight: number;
  /** True when the device cap forced the input to be shrunk first */
  capped: boolean;
}

/**
 * Pick the model scale and sizes so the output never exceeds the device's canvas limit.
 * Prefers the biggest scale that fits without shrinking the source; if even 2× is too big,
 * the source is shrunk so 2× lands exactly on the cap. Returns null when the gain would be
 * too small to be worth it (or the image is empty).
 */
export function chooseScale(srcW: number, srcH: number, isMobile: boolean, wanted: 2 | 4 = 4): ScalePlan | null {
  if (!(srcW > 0 && srcH > 0)) return null;
  const maxSide = isMobile ? MOBILE_MAX_SIDE : DESKTOP_MAX_SIDE;
  const maxPixels = isMobile ? MOBILE_MAX_PIXELS : DESKTOP_MAX_PIXELS;
  const plan = (scale: ModelScale): ScalePlan => {
    const f = Math.min(
      1,
      maxSide / (srcW * scale),
      maxSide / (srcH * scale),
      Math.sqrt(maxPixels / (srcW * srcH * scale * scale)),
    );
    const inWidth = Math.max(1, Math.floor(srcW * f));
    const inHeight = Math.max(1, Math.floor(srcH * f));
    return { scale, inWidth, inHeight, outWidth: inWidth * scale, outHeight: inHeight * scale, capped: f < 1 };
  };
  const scales: ModelScale[] = wanted === 4 ? [4, 2] : [2];
  let chosen = scales.map(plan).find((p) => !p.capped);
  if (!chosen) chosen = plan(2);
  const gain = Math.min(chosen.outWidth / srcW, chosen.outHeight / srcH);
  return gain >= MIN_GAIN ? chosen : null;
}

/** Worth offering? Only when the print would be below 300 DPI and the cover isn't already huge */
export function isUpscaleUseful(srcShortSide: number, printedCoverWidthMm: number): boolean {
  if (!(srcShortSide > 0) || srcShortSide >= NOT_NEEDED_PX) return false;
  if (!(printedCoverWidthMm > 0)) return true;
  return effectiveDpi(srcShortSide, printedCoverWidthMm) < TARGET_DPI;
}

/** Phones and tablets (incl. iPads that pretend to be Macs) */
export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (uaData?.mobile) return true;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(ua)) return true;
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
}

/** Human-readable model download size, e.g. "2.8 MB" */
export function modelSizeLabel(scale: ModelScale): string {
  return `${(modelDownloadBytes(scale) / 1_000_000).toFixed(1)} MB`;
}

export interface UpscaleOptions {
  scale: 2 | 4;
  onProgress?(fraction: number): void;
  signal?: AbortSignal;
  /** which engine runs: 'wasm' / 'cpu' mean no graphics chip (slower) */
  onBackend?(backend: Backend): void;
  /** Defaults to isMobileDevice() */
  isMobile?: boolean;
}

export interface UpscaleResult {
  bytes: Uint8Array;
  mime: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
}

export class UpscaleNotNeededError extends Error {
  constructor() {
    super('This cover is already as big as this device can handle.');
    this.name = 'UpscaleNotNeededError';
  }
}

function abortError(): Error {
  const e = new Error('Upscale cancelled');
  e.name = 'AbortError';
  return e;
}

function makeCanvas(w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: OffscreenCanvas | HTMLCanvasElement) {
  const ctx = c.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error('out of memory: could not create a canvas');
  return ctx;
}

async function encode(c: OffscreenCanvas | HTMLCanvasElement, mime: string): Promise<Blob> {
  if ('convertToBlob' in c) return c.convertToBlob({ type: mime, quality: 0.95 });
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('out of memory: could not encode the image'))), mime, 0.95),
  );
}

/** `?engine=wasm` (or webgl / cpu) in the address forces one engine, for testing */
function engineOverride(): Backend[] | undefined {
  if (typeof location === 'undefined') return undefined;
  const e = new URLSearchParams(location.search).get('engine');
  return e === 'webgl' || e === 'wasm' || e === 'cpu' ? [e] : undefined;
}

/** Can the page itself use WebGL? */
function mainCanUseWebgl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/** Can tfjs use WebGL inside a worker? (needs OffscreenCanvas + WebGL2) */
function workerCanUseWebgl(): boolean {
  try {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return false;
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2') as WebGL2RenderingContext | null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

function runInWorker(input: CoreInput, opts: UpscaleOptions): Promise<Uint8ClampedArray> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./upscale.worker.ts', import.meta.url), { type: 'module' });
    const finish = () => {
      worker.terminate();
      opts.signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      finish();
      reject(abortError());
    };
    opts.signal?.addEventListener('abort', onAbort);
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const m = e.data;
      if (m.type === 'progress') opts.onProgress?.(m.fraction);
      else if (m.type === 'backend') opts.onBackend?.(m.backend);
      else if (m.type === 'done') {
        finish();
        resolve(m.rgba);
      } else if (m.type === 'error') {
        finish();
        reject(new Error(m.message));
      }
    };
    worker.onerror = (e) => {
      finish();
      reject(new Error(e.message || 'The upscaler could not start'));
    };
    const req: WorkerRequest = { type: 'run', ...input };
    worker.postMessage(req, [input.rgba.buffer]);
  });
}

async function runOnMainThread(input: CoreInput, opts: UpscaleOptions): Promise<Uint8ClampedArray> {
  const { runUpscale } = await import('./upscaleCore');
  return runUpscale(input, {
    onProgress: (f) => opts.onProgress?.(f),
    onBackend: (b) => opts.onBackend?.(b),
    isAborted: () => !!opts.signal?.aborted,
    yieldNow: () => new Promise((r) => setTimeout(r, 0)),
  });
}

/** Upscale an image with ESRGAN. See chooseScale() for how the actual scale is picked. */
export async function upscaleCover(bytes: Uint8Array, mime: string, opts: UpscaleOptions): Promise<UpscaleResult> {
  const { signal } = opts;
  if (signal?.aborted) throw abortError();
  const isMobile = opts.isMobile ?? isMobileDevice();

  const bmp = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }));
  const plan = chooseScale(bmp.width, bmp.height, isMobile, opts.scale);
  if (!plan) {
    bmp.close();
    throw new UpscaleNotNeededError();
  }

  // source pixels (shrunk first only if the device cap requires it)
  const src = makeCanvas(plan.inWidth, plan.inHeight);
  const sctx = ctx2d(src);
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(bmp, 0, 0, plan.inWidth, plan.inHeight);
  bmp.close();
  const rgba = sctx.getImageData(0, 0, plan.inWidth, plan.inHeight).data;
  src.width = src.height = 1; // free it

  let hasAlpha = false;
  if (mime === 'image/png') {
    for (let i = 3; i < rgba.length; i += 4) {
      if (rgba[i] < 255) {
        hasAlpha = true;
        break;
      }
    }
  }

  const input: CoreInput = {
    rgba,
    width: plan.inWidth,
    height: plan.inHeight,
    scale: plan.scale,
    hasAlpha,
    modelUrl: new URL(modelJsonPath(import.meta.env.BASE_URL, plan.scale), location.href).href,
    // 192-px tiles (224 with context) come back black from WebGL with the 4× model on some
    // graphics chips; 160 is safe and barely slower. Every tile is checked anyway (upscaleCore).
    tile: isMobile ? 128 : 160,
    engines: engineOverride(),
  };

  opts.onProgress?.(0);
  // The worker keeps the page smooth and can use WebGL or WebAssembly. Only when the page
  // has WebGL but a worker can't (older Safari) is the main thread faster.
  const inWorker = typeof Worker !== 'undefined' && (workerCanUseWebgl() || !mainCanUseWebgl());
  const out = inWorker ? await runInWorker(input, opts) : await runOnMainThread(input, opts);
  if (signal?.aborted) throw abortError();

  const outMime = hasAlpha ? 'image/png' : 'image/jpeg';
  const canvas = makeCanvas(plan.outWidth, plan.outHeight);
  const octx = ctx2d(canvas);
  octx.putImageData(new ImageData(out as Uint8ClampedArray<ArrayBuffer>, plan.outWidth, plan.outHeight), 0, 0);
  const blob = await encode(canvas, outMime);
  canvas.width = canvas.height = 1;
  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    mime: outMime,
    width: plan.outWidth,
    height: plan.outHeight,
  };
}

/** Turn any failure into a plain-English message (null = it was cancelled) */
export function friendlyUpscaleError(err: unknown): string | null {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err);
  if (name === 'AbortError' || /cancel|abort/i.test(msg)) return null;
  if (err instanceof UpscaleNotNeededError) return 'Not needed — the cover is already as big as this device can handle.';
  if (/memory|OOM|allocat|CONTEXT_LOST|context lost|texture|too large|Invalid array length|RangeError/i.test(msg + name)) {
    return 'Your device ran out of memory. Try it on a computer, or use the 2× option.';
  }
  if (/webgl|backend/i.test(msg)) {
    return 'Your browser can’t use the graphics chip (WebGL is off or missing). Try an up-to-date Chrome, Edge, Firefox or Safari, ideally on a computer.';
  }
  if (/fetch|network|load|404|Could not resolve/i.test(msg)) {
    return 'Couldn’t download the AI model. Check your internet connection and try again.';
  }
  if (/decode|createImageBitmap|InvalidState/i.test(msg + name)) {
    return 'This picture couldn’t be read. Try a JPEG or PNG cover.';
  }
  return `Upscaling failed: ${msg}`;
}
