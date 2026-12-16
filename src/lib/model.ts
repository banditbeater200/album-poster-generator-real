import { DEFAULT_FONT_PAIR_ID } from '../config/fonts';
import { DEFAULT_LAYOUT_ID } from '../config/layouts';
import { DEFAULT_BLEED_MM, DEFAULT_SAFE_MM, DEFAULT_SIZE_ID } from '../config/sizes';
import { DEFAULT_TEMPLATE_ID } from '../config/templates';

export interface Track {
  title: string;
  durationMs?: number;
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
}

export interface Design {
  /** poster arrangement, see src/config/layouts.ts */
  layoutId: string;
  templateId: string;
  fontPairId: string;
  sizeId: string;
  customWidthCm: number;
  customHeightCm: number;
  bleedMm: number;
  safeMm: number;
  cleanTitles: boolean;
  removeFeat: boolean;
  showDurations: boolean;
}

/** Where an album came from (used to describe it and to refetch the cover). */
export interface AlbumRef {
  source: 'itunes' | 'musicbrainz' | 'manual';
  id: string;
  coverUrl?: string;
}

export const DEFAULT_DESIGN: Design = {
  layoutId: DEFAULT_LAYOUT_ID,
  templateId: DEFAULT_TEMPLATE_ID,
  fontPairId: DEFAULT_FONT_PAIR_ID,
  sizeId: DEFAULT_SIZE_ID,
  customWidthCm: 50,
  customHeightCm: 70,
  bleedMm: DEFAULT_BLEED_MM,
  safeMm: DEFAULT_SAFE_MM,
  cleanTitles: true,
  removeFeat: false,
  showDurations: false,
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
