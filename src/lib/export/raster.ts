import type { Layout } from '../layout';
import { roundedRectPath } from '../spotify';

/**
 * Canvas size limits. iOS Safari refuses canvases above ~16.7 million pixels; Android browsers
 * are similar. Desktop browsers allow far more (Chrome ~268M) but memory runs out first.
 */
export const MOBILE_MAX_PIXELS = 16_000_000;
export const DESKTOP_MAX_PIXELS = 110_000_000;

export function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))
  );
}

export function maxPixels(): number {
  return isMobileBrowser() ? MOBILE_MAX_PIXELS : DESKTOP_MAX_PIXELS;
}

/** The DPI we can actually render at for this page size, capped at `target`. */
export function achievableDpi(pageWmm: number, pageHmm: number, target = 300, limit = maxPixels()): number {
  const inch = (mm: number) => mm / 25.4;
  const maxDpi = Math.sqrt(limit / (inch(pageWmm) * inch(pageHmm)));
  return Math.floor(Math.min(target, maxDpi));
}

export interface RasterResult {
  blob: Blob;
  dpi: number;
  widthPx: number;
  heightPx: number;
}

async function draw(layout: Layout, cover: ImageBitmap | null, dpi: number, type: string): Promise<RasterResult> {
  const k = dpi / 25.4; // px per mm
  const w = Math.round(layout.pageW * k);
  const h = Math.round(layout.pageH * k);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' } as CanvasRenderingContext2DSettings);
  if (!ctx) throw new Error('canvas');
  ctx.scale(k, k);
  if ('fontKerning' in ctx) (ctx as CanvasRenderingContext2D & { fontKerning: string }).fontKerning = 'none';
  ctx.textBaseline = 'alphabetic';
  ctx.imageSmoothingQuality = 'high';

  for (const p of layout.items) {
    switch (p.type) {
      case 'rect':
        ctx.fillStyle = p.fill;
        ctx.globalAlpha = p.opacity ?? 1;
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.globalAlpha = 1;
        break;
      case 'circle':
        ctx.beginPath();
        ctx.arc(p.x + p.w / 2, p.y + p.h / 2, p.w / 2, 0, Math.PI * 2);
        if (p.fill) {
          ctx.fillStyle = p.fill;
          ctx.fill();
        }
        if (p.stroke && p.width) {
          ctx.strokeStyle = p.stroke;
          ctx.lineWidth = p.width;
          ctx.stroke();
        }
        break;
      case 'line':
        ctx.strokeStyle = p.stroke;
        ctx.lineWidth = p.width;
        ctx.beginPath();
        ctx.moveTo(p.x1, p.y1);
        ctx.lineTo(p.x2, p.y2);
        ctx.stroke();
        break;
      case 'text':
        ctx.fillStyle = p.fill;
        // Canvas font sizes are in (scaled) px; our unit is mm
        ctx.font = `${p.size}px "${p.face}"`;
        ctx.fillText(p.text, p.x, p.y);
        break;
      case 'cover':
        if (cover) {
          // centre-crop the image to the rect's aspect ratio (a square rect → centred square)
          const scale = Math.min(cover.width / p.w, cover.height / p.h);
          const sw = p.w * scale;
          const sh = p.h * scale;
          ctx.drawImage(cover, (cover.width - sw) / 2, (cover.height - sh) / 2, sw, sh, p.x, p.y, p.w, p.h);
        } else {
          ctx.fillStyle = p.fill;
          ctx.fillRect(p.x, p.y, p.w, p.h);
        }
        break;
      case 'spotify': {
        ctx.save();
        ctx.translate(p.x, p.y);
        const s = p.w / p.code.viewW;
        ctx.scale(s, s);
        ctx.fillStyle = p.fill;
        for (const b of p.code.bars) ctx.fill(new Path2D(roundedRectPath(b.x, b.y, b.w, b.h, b.r)));
        if (p.code.logo) {
          ctx.translate(p.code.logo.tx, p.code.logo.ty);
          ctx.fill(new Path2D(p.code.logo.d));
        }
        ctx.restore();
        break;
      }
    }
  }
  const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, type, 0.95));
  // free the memory straight away (matters on phones)
  canvas.width = 1;
  canvas.height = 1;
  if (!blob) throw new Error('toBlob');
  return { blob, dpi, widthPx: w, heightPx: h };
}

/** Render at the best DPI this browser allows; steps down if the browser still refuses. */
export async function renderRaster(
  layout: Layout,
  coverBytes: Blob | null,
  type: 'image/png' | 'image/jpeg',
): Promise<RasterResult> {
  const cover = coverBytes ? await createImageBitmap(coverBytes) : null;
  try {
    let dpi = achievableDpi(layout.pageW, layout.pageH);
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        return await draw(layout, cover, dpi, type);
      } catch {
        dpi = Math.floor(dpi * 0.75);
      }
    }
    throw new Error('This browser could not create the image. Try the PDF instead, or use a computer.');
  } finally {
    cover?.close();
  }
}
