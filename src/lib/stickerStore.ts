/**
 * Sticker / logo image per project, in IndexedDB (same approach as coverStore.ts).
 * Every store function fails soft: if IndexedDB is unavailable the sticker just isn't remembered.
 */
export interface StoredSticker {
  bytes: Uint8Array;
  mime: string;
  width: number;
  height: number;
}

const DB = 'apg-stickers';
const STORE = 'stickers';

/** Largest file we accept, in bytes */
export const STICKER_MAX_BYTES = 20 * 1024 * 1024;
/** Long side of the stored sticker, in px */
export const STICKER_MAX_PX = 1500;
export const STICKER_TYPES = ['image/png', 'image/webp', 'image/jpeg'];

let dbPromise: Promise<IDBDatabase> | null = null;

/** Forget the cached connection (Safari can drop it in the background); the next call reopens. */
function resetDb() {
  dbPromise = null;
}

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = resetDb;
        db.onversionchange = () => {
          db.close();
          resetDb();
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(resetDb);
  }
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open()
    .then(
      (db) =>
        new Promise<T>((resolve, reject) => {
          const t = db.transaction(STORE, mode);
          const req = run(t.objectStore(STORE));
          t.oncomplete = () => resolve(req.result);
          t.onerror = () => reject(t.error);
          t.onabort = () => reject(t.error);
        }),
    )
    .catch((e) => {
      resetDb();
      throw e;
    });
}

export const STICKER_SAVE_FAILED = 'Couldn’t save the sticker on this device (storage full or private mode).';

/** Rejects with STICKER_SAVE_FAILED (plain English) when the browser can't store it. */
export async function putSticker(id: string, s: StoredSticker): Promise<void> {
  try {
    await tx('readwrite', (st) => st.put({ bytes: s.bytes, mime: s.mime, width: s.width, height: s.height }, id));
  } catch {
    throw new Error(STICKER_SAVE_FAILED);
  }
}

export async function getSticker(id: string): Promise<StoredSticker | null> {
  try {
    const v = (await tx('readonly', (st) => st.get(id))) as StoredSticker | undefined;
    return v && v.bytes
      ? { bytes: new Uint8Array(v.bytes), mime: v.mime, width: v.width || 0, height: v.height || 0 }
      : null;
  } catch {
    return null;
  }
}

export async function deleteSticker(id: string): Promise<void> {
  try {
    await tx('readwrite', (st) => st.delete(id));
  } catch {
    /* not fatal */
  }
}

// ---------------------------------------------------------------------------------------------
// Pure helpers

/** Height ÷ width of the sticker (1 when unknown), so renderers can size it from a width. */
export function stickerAspect(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  return height / width;
}

/** Size that fits inside max×max keeping the aspect ratio (never upscales); whole pixels, ≥ 1. */
export function fitWithin(width: number, height: number, max = STICKER_MAX_PX): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** Plain-English problem with the file, or null if it looks acceptable. */
export function stickerFileProblem(file: { type: string; size: number; name?: string }): string | null {
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  const looksImage = type.startsWith('image/') || /\.(png|webp|jpe?g)$/.test(name);
  if (!looksImage) return 'That file isn’t an image. Choose a PNG (best, with a transparent background), WebP or JPEG.';
  if (type && type.startsWith('image/') && !STICKER_TYPES.includes(type))
    return 'That image type isn’t supported. Choose a PNG, WebP or JPEG.';
  if (file.size > STICKER_MAX_BYTES) return 'That image is larger than 20 MB. Choose a smaller file.';
  if (file.size === 0) return 'That file is empty.';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Browser-only

type Canvas2d = { canvas: OffscreenCanvas | HTMLCanvasElement; ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D };

/** OffscreenCanvas when it works (iOS 16.0–16.3 has one whose 2D context is null), else a <canvas>. */
function makeCanvas(width: number, height: number): Canvas2d {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (ctx) return { canvas, ctx };
  }
  if (typeof document === 'undefined') throw new Error('Your browser couldn’t process the image.');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser couldn’t process the image.');
  return { canvas, ctx };
}

function encodePng(canvas: OffscreenCanvas | HTMLCanvasElement): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: 'image/png' });
  return new Promise<Blob>((resolve, reject) =>
    (canvas as HTMLCanvasElement).toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Your browser couldn’t process the image.'))),
      'image/png',
    ),
  );
}

const UNREADABLE = 'That image couldn’t be opened. It may be damaged; try saving it again as a PNG.';

/** Load the file into an <img> (cheap way to learn its EXIF-rotated size; decoding is lazy). */
function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(UNREADABLE));
    img.src = url;
  });
}

/**
 * Read an uploaded image, downscale it to ≤ 1500 px on the long side and re-encode as PNG (keeps
 * transparency). EXIF orientation is respected and big phone photos are decoded already shrunk
 * where the browser supports it. Rejects with a plain-English Error for non-images, files over
 * 20 MB or images the browser can't decode.
 */
export async function prepareSticker(
  file: File,
): Promise<{ bytes: Uint8Array; mime: string; width: number; height: number }> {
  const problem = stickerFileProblem(file);
  if (problem) throw new Error(problem);
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImg(url);
    if (!img.naturalWidth || !img.naturalHeight) throw new Error(UNREADABLE);
    const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight);
    // Prefer a bitmap decoded straight at the target size; fall back to drawing the <img> scaled
    let source: CanvasImageSource = img;
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
        resizeWidth: width,
        resizeHeight: height,
        resizeQuality: 'high',
      });
      if (bitmap.width === width && bitmap.height === height) source = bitmap;
    } catch {
      /* options unsupported: draw the <img> */
    }
    try {
      const { canvas, ctx } = makeCanvas(width, height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, width, height);
      const blob = await encodePng(canvas);
      return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: 'image/png', width, height };
    } finally {
      bitmap?.close();
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
