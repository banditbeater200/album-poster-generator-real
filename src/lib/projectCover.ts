import { type Cover, coverFromBytes, fetchCover } from './cover';
import { getCover, putCover } from './coverStore';
import type { Project } from './projects';

/** The cover of a saved poster: from IndexedDB, or refetched from its URL (and then stored). */
export async function coverForProject(p: Project, signal?: AbortSignal): Promise<Cover | null> {
  const stored = await getCover(p.id);
  if (stored) {
    try {
      return await coverFromBytes(stored.bytes, stored.mime, stored.uploaded ? 'upload' : p.ref?.source === 'itunes' ? 'itunes' : 'coverart');
    } catch {
      /* corrupt entry: fall through to refetch */
    }
  }
  const url = p.ref?.coverUrl;
  if (!url) return null;
  try {
    const c = await fetchCover([url], p.ref?.source === 'itunes' ? 'itunes' : 'coverart', signal);
    await putCover(p.id, { bytes: c.bytes, mime: c.mime, uploaded: false });
    return c;
  } catch {
    return null;
  }
}

/** A ~120 px square JPEG data URL (a few KB) for lists. */
export async function thumbFromCover(cover: Cover, size = 120): Promise<string | undefined> {
  try {
    const bmp = await createImageBitmap(new Blob([cover.bytes as BlobPart], { type: cover.mime }));
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const side = Math.min(bmp.width, bmp.height);
    c.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
    bmp.close();
    return c.toDataURL('image/jpeg', 0.75);
  } catch {
    return undefined;
  }
}
