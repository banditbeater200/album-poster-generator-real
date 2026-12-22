/**
 * Images a layout needs besides the cover, as one key → image map that all three renderers
 * (SVG preview, PNG/JPG canvas, PDF) read:
 *
 *   'sf-blur'                 blurred cover for the Spotify style background (JPEG)
 *   'sf-ext-v:<frac>'         'Full image': the cover's bottom edge stretched downwards (PNG, top ramp)
 *   'sf-ext-h:<frac>'         same, to the right of the cover on wide pages
 *   'ramp-v:#rrggbb:<frac>'   colour fading in top → bottom (PNG with alpha)
 *   'ramp-h:#rrggbb:<frac>'   colour fading in left → right (PNG with alpha)
 *   'gallery-blur'            the lighter blur of the Gallery type (JPEG)
 *   'shadow:<corner>'         soft shadow behind the cover (PNG with alpha)
 *   'texture'                 the texture tile (from ExtraImages.texture)
 *   'sticker'                 the user's sticker (from ExtraImages.sticker)
 */
import type { Layout } from './layout';
import { blurredBackground, galleryBackground, extensionImage, prepareCover, rampImage, shadowImage } from './spotifyBackground';

export interface PosterImage {
  bytes: Uint8Array;
  mime: string;
  /** object URL for the SVG preview */
  url: string;
}

export type PosterImages = Map<string, PosterImage>;

/** Images the user supplies / the app generates outside the layout: texture tile and sticker. */
export interface ExtraImages {
  texture?: { bytes: Uint8Array; mime: string; url?: string; tilePx?: number } | null;
  sticker?: { bytes: Uint8Array; mime: string; url?: string; width?: number; height?: number } | null;
}

/** The image keys a layout draws. */
export function imageKeys(layout: Layout): string[] {
  const keys = new Set<string>();
  for (const p of layout.items) {
    if (p.type === 'bgimage') keys.add(p.key);
    else if (p.type === 'texture') keys.add('texture');
    else if (p.type === 'sticker') keys.add('sticker');
  }
  return [...keys];
}

/** A string that changes whenever the generated images would (for React effects). */
export function imageSignature(layout: Layout): string {
  return layout.items
    .map((p) => (p.type === 'bgimage' ? `${p.key}@${p.w.toFixed(1)}x${p.h.toFixed(1)}` : p.type === 'texture' || p.type === 'sticker' ? p.type : ''))
    .filter(Boolean)
    .join('|');
}

const urls = new WeakMap<Uint8Array, string>();
function urlFor(bytes: Uint8Array, mime: string): string {
  let u = urls.get(bytes);
  if (!u) {
    u = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    urls.set(bytes, u);
  }
  return u;
}

async function fromBlob(blob: Blob): Promise<PosterImage> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes, mime: blob.type, url: URL.createObjectURL(blob) };
}

const ramps = new Map<string, Promise<PosterImage>>();
/** last few blurred backgrounds, keyed by cover + page shape */
const blurs = new Map<string, Promise<PosterImage>>();
const coverIds = new WeakMap<Uint8Array, number>();
let nextCoverId = 1;

function cached(map: Map<string, Promise<PosterImage>>, key: string, make: () => Promise<PosterImage>, max = 64) {
  let p = map.get(key);
  if (!p) {
    p = make();
    map.set(key, p);
    p.catch(() => map.delete(key));
    if (map.size > max) {
      const [oldKey, old] = map.entries().next().value as [string, Promise<PosterImage>];
      map.delete(oldKey);
      // give anything still showing it a moment before freeing the memory
      old.then((img) => setTimeout(() => URL.revokeObjectURL(img.url), 60000), () => undefined);
    }
  }
  return p;
}

/**
 * Make every image `layout` needs. Never throws: an image that can't be made is left out and the
 * renderers fall back to the primitive's flat `fill` colour.
 */
export async function buildPosterImages(
  layout: Layout,
  cover: { bytes: Uint8Array; mime: string } | null,
  extra?: ExtraImages | null,
): Promise<PosterImages> {
  const out: PosterImages = new Map();
  const jobs: Promise<void>[] = [];
  for (const p of layout.items) {
    if (p.type !== 'bgimage' || out.has(p.key)) continue;
    const key = p.key;
    const ramp = /^ramp-([vh]):(#[0-9a-fA-F]{6}):([\d.]+)$/.exec(key);
    let job: Promise<PosterImage> | null = null;
    if (ramp) {
      job = cached(ramps, key, async () => fromBlob(await rampImage(ramp[2], ramp[1] as 'v' | 'h', Number(ramp[3]))));
    } else if (key.startsWith('shadow:')) {
      job = cached(ramps, key, async () => fromBlob(await shadowImage(Number(key.slice(7)))));
    } else if (key.startsWith('sf-ext-') && cover) {
      const ext = /^sf-ext-([vh]):([\d.]+)$/.exec(key);
      if (ext) {
        let id = coverIds.get(cover.bytes);
        if (!id) coverIds.set(cover.bytes, (id = nextCoverId++));
        const w = p.w;
        const h = p.h;
        job = cached(blurs, `${id}|${key}|${(w / h).toFixed(3)}`, async () =>
          fromBlob(await extensionImage(await prepareCover(cover.bytes, cover.mime), ext[1] as 'v' | 'h', w, h, Number(ext[2]))), 12);
      }
    } else if ((key === 'sf-blur' || key === 'gallery-blur') && cover) {
      let id = coverIds.get(cover.bytes);
      if (!id) coverIds.set(cover.bytes, (id = nextCoverId++));
      const w = p.w;
      const h = p.h;
      const make = key === 'sf-blur' ? blurredBackground : galleryBackground;
      job = cached(blurs, `${id}|${key}|${(w / h).toFixed(3)}`, async () => fromBlob(await make(await prepareCover(cover.bytes, cover.mime), w, h)), 12);
    }
    if (job) jobs.push(job.then((img) => void out.set(key, img), () => undefined));
  }
  await Promise.all(jobs);
  const keys = imageKeys(layout);
  if (extra?.texture && keys.includes('texture')) {
    const t = extra.texture;
    out.set('texture', { bytes: t.bytes, mime: t.mime, url: t.url ?? urlFor(t.bytes, t.mime) });
  }
  if (extra?.sticker && keys.includes('sticker')) {
    const s = extra.sticker;
    out.set('sticker', { bytes: s.bytes, mime: s.mime, url: s.url ?? urlFor(s.bytes, s.mime) });
  }
  return out;
}

/** Sticker aspect (height / width) from its stored size, for the layout. */
export function stickerAspectOf(extra?: ExtraImages | null): number | null {
  const s = extra?.sticker;
  return s && s.width && s.height ? s.height / s.width : null;
}

/** PDF can embed only JPEG and PNG: anything else is converted to PNG (browser only). */
export async function pdfEmbeddable(img: PosterImage): Promise<{ bytes: Uint8Array; kind: 'jpg' | 'png' } | null> {
  if (img.mime === 'image/jpeg') return { bytes: img.bytes, kind: 'jpg' };
  if (img.mime === 'image/png') return { bytes: img.bytes, kind: 'png' };
  if (typeof document === 'undefined') return null;
  try {
    const bmp = await createImageBitmap(new Blob([img.bytes as BlobPart], { type: img.mime }));
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d')!.drawImage(bmp, 0, 0);
    bmp.close();
    const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG'))), 'image/png'));
    return { bytes: new Uint8Array(await blob.arrayBuffer()), kind: 'png' };
  } catch {
    return null;
  }
}
