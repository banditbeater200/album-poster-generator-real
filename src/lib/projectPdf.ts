import { exportPdfBlob } from '../components/ExportPanel';
import { facesOf, getFontPair } from '../config/fonts';
import type { Cover } from './cover';
import { fontRegistry, loadFaces } from './fonts';
import { buildLayout, fileNameFor } from './poster';
import { coverForProject } from './projectCover';
import type { Project } from './projects';
import { fetchSpotifyCode, parseSpotifyAlbumId } from './spotify';

/** Everything needed to make one saved poster's PDF, without it being open in the editor. */
export async function pdfForProject(p: Project, signal?: AbortSignal): Promise<{ name: string; blob: Blob; hasCover: boolean }> {
  await loadFaces(fontRegistry, facesOf(getFontPair(p.design.fontPairId)));
  const cover: Cover | null = await coverForProject(p, signal);
  const spotifyId = p.album.spotifyUrl.trim() ? parseSpotifyAlbumId(p.album.spotifyUrl) : null;
  const spotify = spotifyId ? await fetchSpotifyCode(spotifyId) : null;
  const layout = buildLayout(fontRegistry, p.album, p.design, cover?.palette, spotify);
  const blob = await exportPdfBlob(layout, p.album, p.design, cover);
  if (cover) URL.revokeObjectURL(cover.url);
  return { name: fileNameFor(p.album, p.design, 'pdf'), blob, hasCover: !!cover };
}
