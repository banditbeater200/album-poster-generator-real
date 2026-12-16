import { facesOf, getFontPair } from '../config/fonts';
import { ADVISORY_FACES } from './layouts/extras';
import { resolveSize } from '../config/sizes';
import { getTemplate } from '../config/templates';
import type { Metrics } from './fonts';
import type { BgSample, Layout } from './layout';
import { textureDef, textureOpacity } from './textures';
import { layoutWith } from './layouts';
import type { AlbumData, Design } from './model';
import type { SpotifyCode } from './spotify';
import { applyTitleOptions, exportFileName, formatDuration, formatLongDate, formatRuntime } from './text';

export const NEUTRAL_PALETTE = ['#9a9a9a', '#6f6f6f', '#c4c4c4', '#4a4a4a', '#dedede'];

export function totalRuntime(album: AlbumData): string {
  if (album.runtime.trim()) return album.runtime.trim();
  const ms = album.tracks.reduce((s, t) => s + (t.durationMs ?? 0), 0);
  return formatRuntime(ms);
}

export interface PosterOptions {
  /** colours sampled from the cover for the Spotify style (src/lib/spotifyBackground.ts) */
  bgSample?: BgSample | null;
  /** height / width of the sticker image; the sticker is only drawn when this is known */
  stickerAspect?: number | null;
}

export function buildLayout(
  m: Metrics,
  album: AlbumData,
  design: Design,
  palette: string[] | undefined,
  spotify: SpotifyCode | null,
  extra: PosterOptions = {},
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
        ...(t.disc ? { disc: t.disc } : {}),
      })),
    footer: [
      { label: 'Released', value: album.releaseDate },
      { label: 'Length', value: totalRuntime(album) },
      { label: 'Label', value: album.label },
      { label: 'Genre', value: album.genre },
    ],
    spotify,
    sf: {
      background: (['blur', 'full', 'fade', 'solid'] as const).includes(design.sfBackground) ? design.sfBackground : 'blur',
      darken: design.sfDarken,
      titleColor: design.sfTitleColor,
      detailColor: design.sfDetailColor,
      trackColor: design.sfTrackColor,
      barsColor: design.sfBarsColor,
      spotify: design.sfSpotify === 'code' ? 'code' : 'bars',
      showTracks: design.sfShowTracks !== false,
      showArtist: design.sfShowArtist !== false,
      showDate: design.sfShowDate !== false,
      showRuntime: design.sfShowRuntime !== false,
      showSpotify: design.sfShowSpotify !== false,
      showSwatches: design.sfShowSwatches !== false,
      date: formatLongDate(album.releaseDate),
      runtime: totalRuntime(album),
      sample: extra.bgSample ?? null,
    },
    extras: {
      advisory: design.advisory ? { corner: design.advisoryCorner ?? 'tr' } : null,
      sticker:
        design.stickerOn && extra.stickerAspect
          ? { x: design.stickerX, y: design.stickerY, size: design.stickerSize, aspect: extra.stickerAspect }
          : null,
      texture: (() => {
        const def = textureDef(design.textureId);
        const opacity = def ? textureOpacity(def.id, design.textureStrength) : 0;
        return def && opacity > 0 ? { opacity, blend: def.blend, tileMm: def.tileMm } : null;
      })(),
    },
  });
}

export function fileNameFor(album: AlbumData, design: Design, ext: string): string {
  const size = resolveSize(design.sizeId, design.customWidthCm, design.customHeightCm);
  const title = applyTitleOptions(album.title, { clean: design.cleanTitles, noFeat: design.removeFeat });
  return exportFileName(album.artist || 'Unknown Artist', title || 'Untitled', size.fileLabel, ext);
}

/** Every font face a poster with this design needs loaded before it can be laid out. */
export function requiredFaces(design: Design): string[] {
  const faces = facesOf(getFontPair(design.fontPairId));
  if (design.advisory) faces.push(ADVISORY_FACES.big, ADVISORY_FACES.small);
  return Array.from(new Set(faces));
}
