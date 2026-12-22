import { DEFAULT_FONT_PAIR_ID } from '../config/fonts';
import { DEFAULT_BLEED_MM, DEFAULT_SAFE_MM, DEFAULT_SIZE_ID } from '../config/sizes';

export interface Track {
  title: string;
  durationMs?: number;
  /** disc / medium number (1-based) for multi-disc albums; absent on single discs and manual entries */
  disc?: number;
}

/** Everything printed on the poster. Every field is editable by the user. */
export interface AlbumData {
  title: string;
  artist: string;
  tracks: Track[];
  /** Display text, e.g. "12 March 2001" */
  releaseDate: string;
  /** Leave empty to use the sum of track durations */
  runtime: string;
  label: string;
  genre: string;
  spotifyUrl: string;
  /** band members, one per line (printed by the Gallery type). Missing = not looked up yet */
  credits?: string;
}

/**
 * How a poster looks. Posters saved before the Spotify style became the only one may still carry
 * layoutId / templateId in storage; nothing reads them.
 */
export interface Design {
  fontPairId: string;
  sizeId: string;
  customWidthCm: number;
  customHeightCm: number;
  bleedMm: number;
  safeMm: number;
  cleanTitles: boolean;
  removeFeat: boolean;
  showDurations: boolean;

  // Spotify style, see src/lib/layouts/spotify.ts
  /** the poster type: what fills the page around/behind the cover (src/config/sfTypes.ts) */
  sfBackground: 'blur' | 'full' | 'fade' | 'solid' | 'gallery';
  /** 0–70 %: darkens the background behind the text */
  sfDarken: number;
  /** 'auto' | 'p0'…'p4' (cover palette) | 'white' | 'black' | '#rrggbb' */
  sfTitleColor: string;
  sfDetailColor: string;
  sfTrackColor: string;
  sfBarsColor: string;
  /** Spotify row: sound-wave bars, or the real scannable code when the album has a Spotify link */
  sfSpotify: 'bars' | 'code';
  sfShowTracks: boolean;
  sfShowArtist: boolean;
  sfShowDate: boolean;
  sfShowRuntime: boolean;
  sfShowSpotify: boolean;
  sfShowSwatches: boolean;
  /** 'same' (the font pair's bold body face) or a font pair id whose title face is used for artist + title */
  sfTitleFont: string;
  /** text sizes, % of normal: title + artist 70–150, tracklist 70–130, date + time 70–150 */
  sfTitleSize: number;
  sfTrackSize: number;
  sfDetailSize: number;
  sfUpperTitle: boolean;
  sfUpperTracks: boolean;
  /** title column alignment */
  sfAlign: 'right' | 'left';
  /** cover size, 50–100 % (Blurred cover and Solid colour backgrounds) */
  sfCoverSize: number;
  /** where a smaller cover sits in the space above (or beside) the text */
  sfCoverPos: 'auto' | 'top' | 'middle' | 'low';
  /** tracklist on the right, title column on the left */
  sfSwap: boolean;
  /** 'title' = big album title, small artist beneath; 'equal' = same size */
  sfHead: 'title' | 'equal';
  /** background colour: 'auto' (from the cover's edge) or a colour like the text colours (not for Full image) */
  sfBgColor: string;
  /** cover finish (Blurred cover and Solid colour) */
  sfCorners: 'square' | 'soft' | 'round';
  sfShadow: boolean;

  // Overlays
  textureId: 'none' | 'paper' | 'grain' | 'grunge' | 'dust';
  /** 0–100 */
  textureStrength: number;
  /** Parental Advisory badge (per album, not part of a style) */
  advisory: boolean;
  advisoryCorner: 'tl' | 'tr' | 'bl' | 'br';
  /** sticker / logo image (per album) */
  stickerOn: boolean;
  /** centre, % of trim width / height */
  stickerX: number;
  stickerY: number;
  /** % of trim width */
  stickerSize: number;
}

/** Where an album came from (used to describe it and to refetch the cover). */
export interface AlbumRef {
  source: 'itunes' | 'musicbrainz' | 'manual';
  id: string;
  coverUrl?: string;
}

export const DEFAULT_DESIGN: Design = {
  fontPairId: DEFAULT_FONT_PAIR_ID,
  sizeId: DEFAULT_SIZE_ID,
  customWidthCm: 50,
  customHeightCm: 70,
  bleedMm: DEFAULT_BLEED_MM,
  safeMm: DEFAULT_SAFE_MM,
  cleanTitles: true,
  removeFeat: true,
  showDurations: false,
  sfBackground: 'blur',
  sfDarken: 25,
  sfTitleColor: 'auto',
  sfDetailColor: 'auto',
  sfTrackColor: 'auto',
  sfBarsColor: 'auto',
  sfSpotify: 'bars',
  sfShowTracks: true,
  sfShowArtist: true,
  sfShowDate: true,
  sfShowRuntime: true,
  sfShowSpotify: true,
  sfShowSwatches: true,
  sfTitleFont: 'same',
  sfTitleSize: 100,
  sfTrackSize: 100,
  sfDetailSize: 100,
  sfUpperTitle: false,
  sfUpperTracks: false,
  sfAlign: 'right',
  sfCoverSize: 100,
  sfCoverPos: 'auto',
  sfSwap: false,
  sfHead: 'title',
  sfBgColor: 'auto',
  sfCorners: 'square',
  sfShadow: false,
  textureId: 'none',
  textureStrength: 40,
  advisory: false,
  advisoryCorner: 'tr',
  stickerOn: false,
  stickerX: 15,
  stickerY: 85,
  stickerSize: 18,
};

export const EMPTY_ALBUM: AlbumData = {
  title: '',
  artist: '',
  tracks: [],
  releaseDate: '',
  runtime: '',
  label: '',
  genre: '',
  spotifyUrl: '',
};
