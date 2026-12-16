import { extractPalette } from './palette';
import { fetchWithTimeout, type SourceId } from './sources/http';

/** A cover image kept at full original resolution (the bytes go into the PDF untouched). */
export interface Cover {
  bytes: Uint8Array;
  mime: string;
  width: number;
  height: number;
  /** object URL for <img>/<image> */
  url: string;
  palette: string[];
  origin: 'itunes' | 'coverart' | 'upload';
  /** Pixels along the shorter side, i.e. what ends up in the square */
  squarePx: number;
}

function sniffMime(b: Uint8Array, fallback: string): string {
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return 'image/webp';
  return fallback;
}

export async function coverFromBytes(bytes: Uint8Array, mimeHint: string, origin: Cover['origin']): Promise<Cover> {
  const mime = sniffMime(bytes, mimeHint);
  const blob = new Blob([bytes as BlobPart], { type: mime });
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new Error('This image could not be read. Try a JPG or PNG file.');
  }
  const { width, height } = bitmap;
  // Palette from a small copy (fast, and smooths out noise)
  const s = 80;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const side = Math.min(width, height);
  ctx.drawImage(bitmap, (width - side) / 2, (height - side) / 2, side, side, 0, 0, s, s);
  bitmap.close();
  const palette = extractPalette(ctx.getImageData(0, 0, s, s).data, 5);
  return { bytes, mime, width, height, url: URL.createObjectURL(blob), palette, origin, squarePx: side };
}

/** Try each URL in turn (largest first) and keep the first one that loads. */
export async function fetchCover(urls: string[], source: SourceId, signal?: AbortSignal): Promise<Cover> {
  let lastErr: unknown;
  for (const url of urls) {
    try {
      const res = await fetchWithTimeout(url, { source, signal, timeoutMs: 30000 });
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length < 1000) throw new Error('Image too small');
      return await coverFromBytes(bytes, res.headers.get('content-type') ?? 'image/jpeg', source === 'itunes' ? 'itunes' : 'coverart');
    } catch (e) {
      lastErr = e;
      if (signal?.aborted) break;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('No cover image found');
}

export async function coverFromFile(file: File): Promise<Cover> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return coverFromBytes(bytes, file.type || 'image/jpeg', 'upload');
}

/** PDF can embed JPEG and PNG directly; anything else (WebP, HEIC via Safari) becomes PNG. */
export async function pdfReadyImage(cover: Cover): Promise<{ bytes: Uint8Array; kind: 'jpg' | 'png' }> {
  if (cover.mime === 'image/jpeg') return { bytes: cover.bytes, kind: 'jpg' };
  if (cover.mime === 'image/png') return { bytes: cover.bytes, kind: 'png' };
  const bmp = await createImageBitmap(new Blob([cover.bytes as BlobPart], { type: cover.mime }));
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  bmp.close();
  const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG failed'))), 'image/png'));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), kind: 'png' };
}
