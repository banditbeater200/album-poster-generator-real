import { getFontPair } from '../config/fonts';
import { resolveSize } from '../config/sizes';
import { getTemplate } from '../config/templates';
import type { Metrics } from './fonts';
import type { Layout } from './layout';
import { layoutWith } from './layouts';
import type { AlbumData, Design } from './model';
import type { SpotifyCode } from './spotify';
import { applyTitleOptions, exportFileName, formatDuration, formatRuntime } from './text';

export const NEUTRAL_PALETTE = ['#9a9a9a', '#6f6f6f', '#c4c4c4', '#4a4a4a', '#dedede'];

export function totalRuntime(album: AlbumData): string {
  if (album.runtime.trim()) return album.runtime.trim();
  const ms = album.tracks.reduce((s, t) => s + (t.durationMs ?? 0), 0);
  return formatRuntime(ms);
}

export function buildLayout(
  m: Metrics,
  album: AlbumData,
  design: Design,
  palette: string[] | undefined,
  spotify: SpotifyCode | null,
): Layout {
  const size = resolveSize(design.sizeId, design.customWidthCm, design.customHeightCm);
  const pal = palette && palette.length ? palette : NEUTRAL_PALETTE;
  const opts = { clean: design.cleanTitles, noFeat: design.removeFeat };
  return layoutWith(m, {
    layoutId: design.layoutId,
    widthMm: size.widthMm,
    heightMm: size.heightMm,
    bleedMm: Math.max(0, design.bleedMm),
    safeMm: Math.max(0, design.safeMm),
    colors: getTemplate(design.templateId).colors(pal),
    palette: pal,
    fonts: getFontPair(design.fontPairId),
    title: applyTitleOptions(album.title, opts),
    artist: album.artist,
    tracks: album.tracks
      .filter((t) => t.title.trim())
      .map((t) => ({
        title: applyTitleOptions(t.title, opts),
        duration: design.showDurations && t.durationMs ? formatDuration(t.durationMs) : undefined,
      })),
    footer: [
      { label: 'Released', value: album.releaseDate },
      { label: 'Length', value: totalRuntime(album) },
      { label: 'Label', value: album.label },
      { label: 'Genre', value: album.genre },
    ],
    spotify,
  });
}

export function fileNameFor(album: AlbumData, design: Design, ext: string): string {
  const size = resolveSize(design.sizeId, design.customWidthCm, design.customHeightCm);
  const title = applyTitleOptions(album.title, { clean: design.cleanTitles, noFeat: design.removeFeat });
  return exportFileName(album.artist || 'Unknown Artist', title || 'Untitled', size.fileLabel, ext);
}
