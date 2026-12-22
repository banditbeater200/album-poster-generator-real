/**
 * Cover analysis and generated backgrounds for the Spotify style layout.
 *
 *   prepareCover()      cover bytes → small RGBA copy (≤ 256 px), cached per cover
 *   sampleBackground()  → BgSample: the colours the layout picks text colours / fills from (pure)
 *   blurredBackground() → image of the cover cropped to the page shape and heavily blurred
 *   rampImage()         → PNG of one colour fading from transparent to opaque (fade / darken gradient)
 *
 * The pure parts (sampling, blur, crop) work on plain pixel arrays and are unit-tested in node.
 */
import { resolveSize } from '../config/sizes';
import { rgbToHex } from './color';
import type { Design } from './model';
import type { BgSample, Rect } from './layout';
import { sfTextRegion } from './layouts/spotify';

export interface Pixels {
  width: number;
  height: number;
  /** RGBA, row-major */
  data: Uint8ClampedArray | Uint8Array;
}

/** Centre crop of an image to the page's aspect ratio (what `fit: cover` shows), in image pixels. */
export function cropToPage(imgW: number, imgH: number, pageW: number, pageH: number): Rect {
  const scale = Math.min(imgW / pageW, imgH / pageH);
  const w = pageW * scale;
  const h = pageH * scale;
  return { x: (imgW - w) / 2, y: (imgH - h) / 2, w, h };
}

function median(v: number[]): number {
  if (!v.length) return 0;
  const s = v.slice().sort((a, b) => a - b);
  return s[s.length >> 1];
}

function medianColor(p: Pixels, test: (x: number, y: number) => boolean): string {
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      if (!test(x, y)) continue;
      const i = (y * p.width + x) * 4;
      r.push(p.data[i]);
      g.push(p.data[i + 1]);
      b.push(p.data[i + 2]);
    }
  }
  return rgbToHex([median(r), median(g), median(b)]);
}

function averageColor(p: Pixels, rx: Rect): string {
  const x0 = Math.max(0, Math.floor(rx.x));
  const y0 = Math.max(0, Math.floor(rx.y));
  const x1 = Math.min(p.width, Math.max(x0 + 1, Math.ceil(rx.x + rx.w)));
  const y1 = Math.min(p.height, Math.max(y0 + 1, Math.ceil(rx.y + rx.h)));
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * p.width + x) * 4;
      r += p.data[i];
      g += p.data[i + 1];
      b += p.data[i + 2];
      n++;
    }
  }
  return n ? rgbToHex([r / n, g / n, b / n]) : '#808080';
}

/** The colours the Spotify layout needs, for a page of pageW × pageH (any unit). */
export function sampleBackground(p: Pixels, pageW: number, pageH: number): BgSample {
  const crop = cropToPage(p.width, p.height, pageW, pageH);
  const reg = sfTextRegion(pageW, pageH);
  const text = averageColor(p, { x: crop.x + reg.x * crop.w, y: crop.y + reg.y * crop.h, w: reg.w * crop.w, h: reg.h * crop.h });
  const ring = Math.max(1, Math.round(Math.min(p.width, p.height) * 0.03));
  const band = Math.max(1, Math.round(Math.min(p.width, p.height) * 0.04));
  return {
    text,
    edge: medianColor(p, (x, y) => x < ring || y < ring || x >= p.width - ring || y >= p.height - ring),
    bottom: medianColor(p, (_x, y) => y >= p.height - band),
    right: medianColor(p, (x) => x >= p.width - band),
    top: averageColor(p, { x: crop.x, y: crop.y, w: crop.w, h: crop.h * 0.13 }),
  };
}

/** Three-pass box blur (≈ gaussian with sigma ≈ r), edges clamped. Returns a new array. */
export function boxBlur(p: Pixels, r: number): Uint8ClampedArray<ArrayBuffer> {
  const { width: w, height: h } = p;
  let src = new Float32Array(p.data.length);
  for (let i = 0; i < p.data.length; i++) src[i] = p.data[i];
  let dst = new Float32Array(src.length);
  const rad = Math.max(1, Math.round(r));
  const pass = (horizontal: boolean) => {
    const len = horizontal ? w : h;
    const lines = horizontal ? h : w;
    const at = (line: number, k: number) => (horizontal ? (line * w + k) * 4 : (k * w + line) * 4);
    const norm = 1 / (2 * rad + 1);
    for (let line = 0; line < lines; line++) {
      for (let c = 0; c < 4; c++) {
        let acc = 0;
        for (let k = -rad; k <= rad; k++) acc += src[at(line, Math.min(len - 1, Math.max(0, k))) + c];
        for (let k = 0; k < len; k++) {
          dst[at(line, k) + c] = acc * norm;
          acc += src[at(line, Math.min(len - 1, k + rad + 1)) + c] - src[at(line, Math.max(0, k - rad)) + c];
        }
      }
    }
    [src, dst] = [dst, src];
  };
  for (let i = 0; i < 3; i++) {
    pass(true);
    pass(false);
  }
  const out = new Uint8ClampedArray(new ArrayBuffer(src.length));
  for (let i = 0; i < src.length; i++) out[i] = Math.round(src[i]);
  return out;
}

/**
 * "Full image" extension below (dir 'v') or to the right of (dir 'h') the cover: the cover's last
 * rows (columns) stretched outwards, blurring more the further they go, with a transparent →
 * opaque ramp over the first `overlap` fraction so it melts into the cover. Returns RGBA pixels.
 */
export function extensionPixels(p: Pixels, dir: 'v' | 'h', outW: number, outH: number, overlap: number): Uint8ClampedArray<ArrayBuffer> {
  // the cover is drawn as its centred square
  const s = Math.min(p.width, p.height);
  const x0 = Math.floor((p.width - s) / 2);
  const y0 = Math.floor((p.height - s) / 2);
  const along = dir === 'v' ? outW : outH; // pixels along the edge
  const across = dir === 'v' ? outH : outW; // pixels away from the edge
  const band = Math.max(1, Math.round(s * 0.06));
  // average colour of the last `band` rows (columns) at each position along the edge
  const profile = new Float32Array(along * 3);
  for (let i = 0; i < along; i++) {
    const t = Math.min(s - 1, Math.floor(((i + 0.5) / along) * s));
    let r = 0;
    let g = 0;
    let b = 0;
    for (let k = 0; k < band; k++) {
      const px = dir === 'v' ? x0 + t : x0 + s - 1 - k;
      const py = dir === 'v' ? y0 + s - 1 - k : y0 + t;
      const o = (py * p.width + px) * 4;
      r += p.data[o];
      g += p.data[o + 1];
      b += p.data[o + 2];
    }
    profile.set([r / band, g / band, b / band], i * 3);
  }
  const blur1d = (src: Float32Array, rad: number) => {
    let a = src;
    const R = Math.max(1, Math.round(rad));
    for (let pass = 0; pass < 3; pass++) {
      const o = new Float32Array(a.length);
      for (let i = 0; i < along; i++) {
        for (let c = 0; c < 3; c++) {
          let acc = 0;
          for (let k = -R; k <= R; k++) acc += a[Math.min(along - 1, Math.max(0, i + k)) * 3 + c];
          o[i * 3 + c] = acc / (2 * R + 1);
        }
      }
      a = o;
    }
    return a;
  };
  const near = blur1d(profile, along * 0.01);
  const far = blur1d(profile, along * 0.12);
  const out = new Uint8ClampedArray(new ArrayBuffer(outW * outH * 4));
  const f = Math.min(1, Math.max(0.001, overlap));
  for (let j = 0; j < across; j++) {
    const d = j / Math.max(1, across - 1);
    const mixT = Math.min(1, Math.max(0, (d - f) / Math.max(0.05, 1 - f)) * 1.6);
    const ta = Math.min(1, (j + 0.5) / (across * f));
    const alpha = Math.round(ta * ta * (3 - 2 * ta) * 255);
    for (let i = 0; i < along; i++) {
      const o = (dir === 'v' ? j * outW + i : i * outW + j) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = near[i * 3 + c] + (far[i * 3 + c] - near[i * 3 + c]) * mixT;
      out[o + 3] = alpha;
    }
  }
  return out;
}

/** The part `r` of an image scaled smoothly (bilinear) to w × h, fully opaque. */
export function resample(p: Pixels, r: Rect, w: number, h: number): Pixels & { data: Uint8ClampedArray<ArrayBuffer> } {
  const W = Math.max(1, Math.round(w));
  const H = Math.max(1, Math.round(h));
  const data = new Uint8ClampedArray(new ArrayBuffer(W * H * 4));
  const axis = (n: number, from: number, size: number, max: number) =>
    Array.from({ length: n }, (_, i) => {
      const v = Math.min(max - 1, Math.max(0, from + ((i + 0.5) / n) * size - 0.5));
      const a = Math.floor(v);
      return { a, b: Math.min(max - 1, a + 1), t: v - a };
    });
  const xs = axis(W, r.x, r.w, p.width);
  const ys = axis(H, r.y, r.h, p.height);
  let o = 0;
  for (const y of ys) {
    const ra = y.a * p.width;
    const rb = y.b * p.width;
    for (const x of xs) {
      for (let c = 0; c < 3; c++) {
        const top = p.data[(ra + x.a) * 4 + c] * (1 - x.t) + p.data[(ra + x.b) * 4 + c] * x.t;
        const low = p.data[(rb + x.a) * 4 + c] * (1 - x.t) + p.data[(rb + x.b) * 4 + c] * x.t;
        data[o + c] = top * (1 - y.t) + low * y.t;
      }
      data[o + 3] = 255;
      o += 4;
    }
  }
  return { width: W, height: H, data };
}

/** Blurred cover in the page's shape, ~1200 px on the long side (blur radius ≈ 4.5 % of the width). */
export function blurredPixels(p: Pixels, pageW: number, pageH: number) {
  const crop = cropToPage(p.width, p.height, pageW, pageH);
  // work at ~160 px across the long side, blur there, then scale up smoothly
  const ws = 160 / Math.max(crop.w, crop.h);
  const work = resample(p, crop, crop.w * ws, crop.h * ws);
  const soft = { ...work, data: boxBlur(work, work.width * 0.045) };
  const os = 1200 / Math.max(pageW, pageH);
  return resample(soft, { x: 0, y: 0, w: soft.width, h: soft.height }, pageW * os, pageH * os);
}

/** Gallery's background: how far the cover is zoomed in, and the blur (sigma) as a fraction of its side. */
const GALLERY_ZOOM = 1.055;
const GALLERY_SIGMA = 0.02;

/** The cover filling the page, a little zoomed in and blurred just enough to keep its shapes (Gallery). */
export function galleryPixels(p: Pixels, pageW: number, pageH: number) {
  // blur the whole cover first, so the page's edges blend with what lies beyond them
  const k = 240 / Math.max(p.width, p.height);
  const work = resample(p, { x: 0, y: 0, w: p.width, h: p.height }, p.width * k, p.height * k);
  // three box passes of radius r ≈ a gaussian of sigma r + 0.5
  const r = Math.min(work.width, work.height) * GALLERY_SIGMA - 0.5;
  const soft = { ...work, data: boxBlur(work, r) };
  const crop = cropToPage(soft.width, soft.height, pageW, pageH);
  const w = crop.w / GALLERY_ZOOM;
  const h = crop.h / GALLERY_ZOOM;
  const os = 1200 / Math.max(pageW, pageH);
  return resample(soft, { x: crop.x + (crop.w - w) / 2, y: crop.y + (crop.h - h) / 2, w, h }, pageW * os, pageH * os);
}

/** Do two images of the same size look alike? Compares the average (alpha-weighted) colour of an 8 × 8 grid. */
export function looksLike(a: Pixels, b: Pixels): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  const grid = (p: Pixels) => {
    const sum = new Float64Array(64 * 4);
    const count = new Float64Array(64);
    for (let y = 0; y < p.height; y += p.height > 300 ? 3 : 1) {
      for (let x = 0; x < p.width; x += p.width > 300 ? 3 : 1) {
        const cell = Math.floor((y / p.height) * 8) * 8 + Math.floor((x / p.width) * 8);
        const i = (y * p.width + x) * 4;
        const al = p.data[i + 3];
        for (let c = 0; c < 3; c++) sum[cell * 4 + c] += (p.data[i + c] * al) / 255;
        sum[cell * 4 + 3] += al;
        count[cell]++;
      }
    }
    return sum.map((v, i) => v / Math.max(1, count[i >> 2]));
  };
  const B = grid(b);
  return grid(a).every((v, i) => Math.abs(v - B[i]) <= 8);
}

/** A PNG file made without any canvas. */
export async function encodePng(p: Pixels): Promise<Blob> {
  const crcOf = (bytes: Uint8Array) => {
    let c = ~0;
    for (const v of bytes) {
      c ^= v;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, body: Uint8Array) => {
    const out = new Uint8Array(new ArrayBuffer(body.length + 12));
    const v = new DataView(out.buffer);
    v.setUint32(0, body.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(body, 8);
    v.setUint32(body.length + 8, crcOf(out.subarray(4, body.length + 8)));
    return out;
  };
  const row = p.width * 4;
  const raw = new Uint8Array(new ArrayBuffer((row + 1) * p.height));
  for (let y = 0; y < p.height; y++) raw.set(p.data.subarray(y * row, (y + 1) * row), y * (row + 1) + 1);
  const packed = await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  const head = new Uint8Array(13);
  const hv = new DataView(head.buffer);
  hv.setUint32(0, p.width);
  hv.setUint32(4, p.height);
  head.set([8, 6, 0, 0, 0], 8);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Blob([sig, chunk('IHDR', head), chunk('IDAT', new Uint8Array(packed)), chunk('IEND', new Uint8Array(0))], { type: 'image/png' });
}

// ---------------------------------------------------------------------------------------------
// Browser-only parts (canvas)
//
// Some graphics chips now and then hand back an empty canvas, which became a plain black
// background. So all drawing happens on pixel arrays, canvases are only used to read and write
// image files (kept off the graphics chip by willReadFrequently), and every file is checked.

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

const cpuContext = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

/** Pixels → image file, read back to make sure it isn't blank; if it is, a PNG made without a canvas. */
async function encode(p: Pixels, type: 'image/jpeg' | 'image/png', q?: number): Promise<Blob> {
  try {
    const c = canvas(p.width, p.height);
    cpuContext(c).putImageData(new ImageData(Uint8ClampedArray.from(p.data), p.width, p.height), 0, 0);
    const blob = await toBlob(c, type, q);
    const bmp = await createImageBitmap(blob);
    const back = canvas(bmp.width, bmp.height);
    const ctx = cpuContext(back);
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    if (looksLike(p, ctx.getImageData(0, 0, back.width, back.height))) return blob;
  } catch {
    /* use the PNG below */
  }
  return encodePng(p);
}

function toBlob(c: HTMLCanvasElement, type: string, q?: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode the background'))), type, q));
}

const prepared = new WeakMap<Uint8Array, Promise<Pixels>>();

/** A small RGBA copy of the cover (≤ 256 px long side), made once per cover. */
export function prepareCover(bytes: Uint8Array, mime: string): Promise<Pixels> {
  let p = prepared.get(bytes);
  if (!p) {
    p = (async () => {
      const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }));
      const k = 256 / Math.max(bmp.width, bmp.height);
      const c = canvas(bmp.width * Math.min(1, k), bmp.height * Math.min(1, k));
      const ctx = cpuContext(c);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close();
      const d = ctx.getImageData(0, 0, c.width, c.height);
      return { width: d.width, height: d.height, data: d.data };
    })();
    prepared.set(bytes, p);
    p.catch(() => prepared.delete(bytes));
  }
  return p;
}

/** The blurred cover as an image file (see blurredPixels). */
export const blurredBackground = async (p: Pixels, pageW: number, pageH: number) => encode(blurredPixels(p, pageW, pageH), 'image/jpeg', 0.9);

/** Gallery's background as an image file (see galleryPixels). */
export const galleryBackground = async (p: Pixels, pageW: number, pageH: number) => encode(galleryPixels(p, pageW, pageH), 'image/jpeg', 0.92);

/**
 * One colour going from transparent to opaque: 'v' = top → bottom, 'h' = left → right. The ramp
 * (smoothstep) spans the first `frac` of the image; the rest is opaque.
 */
export async function rampImage(hex: string, dir: 'v' | 'h', frac: number): Promise<Blob> {
  const n = 256;
  const w = dir === 'v' ? 4 : n;
  const h = dir === 'v' ? n : 4;
  const img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const f = Math.min(1, Math.max(0.01, frac));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = Math.min(1, ((dir === 'v' ? y : x) + 0.5) / n / f);
      const a = t * t * (3 - 2 * t);
      const i = (y * w + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  return encode(img, 'image/png');
}

/** How far the shadow image reaches past the cover, as a fraction of the cover's side (see framed() in layouts/spotify.ts). */
const SHADOW_PAD = 0.12;

/** Alpha pixels of a soft black shadow of a square with rounded corners (corner = fraction of its side). */
export function shadowPixels(n: number, corner: number): Uint8ClampedArray<ArrayBuffer> {
  const side = n / (1 + 2 * SHADOW_PAD);
  // the solid part is a little smaller, so the blur has faded out completely at the image's edge
  const half = side * 0.485;
  const r = Math.min(half, corner * side);
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = Math.max(0, Math.abs(x + 0.5 - n / 2) - (half - r));
      const dy = Math.max(0, Math.abs(y + 0.5 - n / 2) - (half - r));
      if (Math.hypot(dx, dy) <= r || (dx === 0 && dy <= r) || (dy === 0 && dx <= r)) data[(y * n + x) * 4 + 3] = 255;
    }
  }
  return boxBlur({ width: n, height: n, data }, side * 0.035);
}

export async function shadowImage(corner: number): Promise<Blob> {
  const n = 256;
  return encode({ width: n, height: n, data: shadowPixels(n, corner) }, 'image/png');
}

/** The cover colours the Spotify style needs for this design, or null without a cover. */
export async function bgSampleFor(design: Design, cover: { bytes: Uint8Array; mime: string } | null): Promise<BgSample | null> {
  if (!cover) return null;
  try {
    const size = resolveSize(design.sizeId, design.customWidthCm, design.customHeightCm);
    return sampleBackground(await prepareCover(cover.bytes, cover.mime), size.widthMm, size.heightMm);
  } catch {
    return null;
  }
}

/** PNG of the 'Full image' extension for a rect of rectW × rectH (any unit). */
export async function extensionImage(p: Pixels, dir: 'v' | 'h', rectW: number, rectH: number, overlap: number): Promise<Blob> {
  const k = 480 / Math.max(rectW, rectH);
  const w = Math.max(2, Math.round(rectW * k));
  const h = Math.max(2, Math.round(rectH * k));
  return encode({ width: w, height: h, data: extensionPixels(p, dir, w, h, overlap) }, 'image/png');
}
