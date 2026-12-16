import { renderTrimCanvas } from './export/raster';
import { fontRegistry, loadFaces } from './fonts';
import { buildLayout, requiredFaces } from './poster';
import { buildPosterImages, type ExtraImages, stickerAspectOf } from './posterImages';
import { coverForProject } from './projectCover';
import type { Project } from './projects';
import { fetchSpotifyCode, parseSpotifyAlbumId } from './spotify';
import { bgSampleFor } from './spotifyBackground';
import { getSticker } from './stickerStore';
import { textureImage } from './textures';

/** A saved poster's texture tile and sticker, for pictures made without opening it */
export async function extrasForProject(p: Project): Promise<ExtraImages | null> {
  const tid = p.design.textureId;
  const texture =
    tid && tid !== 'none'
      ? await textureImage(tid).then(
          (t) => ({ bytes: t.bytes, mime: t.mime, url: t.url, tilePx: t.tilePx }),
          () => null,
        )
      : null;
  const sticker = p.design.stickerOn ? await getSticker(p.id) : null;
  return texture || sticker ? { texture, sticker } : null;
}

/** A saved poster drawn as a picture (trim area, no bleed) with its longer side `longPx`. */
export async function posterCanvasForProject(p: Project, longPx: number): Promise<HTMLCanvasElement> {
  await loadFaces(fontRegistry, requiredFaces(p.design));
  const cover = await coverForProject(p);
  try {
    const spotifyId = p.album.spotifyUrl.trim() ? parseSpotifyAlbumId(p.album.spotifyUrl) : null;
    const spotify = spotifyId ? await fetchSpotifyCode(spotifyId).catch(() => null) : null;
    const extras = await extrasForProject(p);
    const bgSample = await bgSampleFor(p.design, cover);
    const layout = buildLayout(fontRegistry, p.album, p.design, cover?.palette, spotify, {
      bgSample,
      stickerAspect: stickerAspectOf(extras),
    });
    const images = await buildPosterImages(layout, cover, extras);
    return await renderTrimCanvas(layout, cover ? new Blob([cover.bytes as BlobPart], { type: cover.mime }) : null, images, longPx);
  } finally {
    if (cover) URL.revokeObjectURL(cover.url);
  }
}
