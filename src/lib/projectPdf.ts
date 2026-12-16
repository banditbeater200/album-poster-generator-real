import { exportPdfBlob } from '../components/ExportPanel';
import type { Cover } from './cover';
import { fontRegistry, loadFaces } from './fonts';
import { buildLayout, fileNameFor, requiredFaces } from './poster';
import { type ExtraImages, stickerAspectOf } from './posterImages';
import { coverForProject } from './projectCover';
import type { Project } from './projects';
import { fetchSpotifyCode, parseSpotifyAlbumId } from './spotify';
import { bgSampleFor } from './spotifyBackground';

/**
 * Everything needed to make one saved poster's PDF, without it being open in the editor.
 * `extraImages` = that poster's texture tile and sticker (same shape ExportPanel takes).
 */
export async function pdfForProject(
  p: Project,
  signal?: AbortSignal,
  extraImages?: ExtraImages | null,
): Promise<{ name: string; blob: Blob; hasCover: boolean }> {
  await loadFaces(fontRegistry, requiredFaces(p.design));
  const cover: Cover | null = await coverForProject(p, signal);
  const spotifyId = p.album.spotifyUrl.trim() ? parseSpotifyAlbumId(p.album.spotifyUrl) : null;
  const spotify = spotifyId ? await fetchSpotifyCode(spotifyId) : null;
  const bgSample = await bgSampleFor(p.design, cover);
  const layout = buildLayout(fontRegistry, p.album, p.design, cover?.palette, spotify, {
    bgSample,
    stickerAspect: stickerAspectOf(extraImages),
  });
  const blob = await exportPdfBlob(layout, p.album, p.design, cover, extraImages);
  if (cover) URL.revokeObjectURL(cover.url);
  return { name: fileNameFor(p.album, p.design, 'pdf'), blob, hasCover: !!cover };
}
