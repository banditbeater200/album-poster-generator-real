/**
 * The poster layout engine. Pure function: data + size in millimetres → a list of drawing
 * primitives in millimetres. The SVG preview, the PNG/JPG canvas export and the PDF export
 * all draw exactly this list, so what you see is what prints.
 *
 * Every measurement is derived from the poster size, so any size or ratio works.
 */
import type { FontPair } from '../config/fonts';
import type { Metrics } from './fonts';
import type { SpotifyCode } from './spotify';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Prim =
  | {
      type: 'rect'; x: number; y: number; w: number; h: number; fill: string; role?: string;
      /** 0–1, default 1 */
      opacity?: number;
    }
  | {
      /** a circle, given by its bounding square: centre = (x + w/2, y + h/2), radius = w/2 (w = h) */
      type: 'circle'; x: number; y: number; w: number; h: number;
      /** omitted = no fill (outline only) */
      fill?: string;
      stroke?: string;
      /** stroke width */
      width?: number;
      role?: string;
    }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; width: number }
  | {
      type: 'text';
      /** left edge of the text (already adjusted for alignment) */
      x: number;
      /** baseline */
      y: number;
      text: string;
      face: string;
      size: number;
      fill: string;
      /** measured advance width */
      width: number;
      role: string;
    }
  /**
   * The album cover. Always `fit: cover`: the image is scaled to cover the rect and centre-cropped
   * to the rect's aspect ratio (a square rect gives a centred square crop).
   */
  | {
      type: 'cover'; x: number; y: number; w: number; h: number; fill: string; role?: string;
      /** rounded corners */
      radius?: number;
    }
  | { type: 'spotify'; x: number; y: number; w: number; h: number; fill: string; code: SpotifyCode }
  /**
   * A generated raster drawn stretched to exactly this rect (see src/lib/posterImages.ts for the
   * keys: 'sf-blur', 'ramp-v:#rrggbb', 'ramp-h:#rrggbb'). Without the image, renderers fill `fill`.
   */
  | {
      type: 'bgimage'; x: number; y: number; w: number; h: number; key: string; fill: string; role?: string;
      /** 0–1, default 1 */
      opacity?: number;
    }
  /**
   * A vector path. `d` is in millimetres relative to (x, y); w × h is its bounding box. Filled with
   * the nonzero rule (sub-paths wound the other way are holes).
   */
  | { type: 'path'; x: number; y: number; w: number; h: number; d: string; fill: string; role?: string }
  /** Texture overlay over the whole page, image key 'texture', tiled every `tileMm` */
  | {
      type: 'texture'; x: number; y: number; w: number; h: number; opacity: number;
      blend: 'multiply' | 'screen' | 'overlay' | 'soft-light'; tileMm: number; role?: string;
    }
  /** The user's sticker / logo, image key 'sticker', drawn stretched to the rect (keeps its alpha) */
  | { type: 'sticker'; x: number; y: number; w: number; h: number; role?: string };

/** Spotify style options + what the cover analysis found (see layouts/spotify.ts). */
export interface SpotifyStyleInput {
  background: 'blur' | 'full' | 'fade' | 'solid' | 'gallery';
  darken: number;
  titleColor: string;
  detailColor: string;
  trackColor: string;
  barsColor: string;
  spotify: 'bars' | 'code';
  showTracks: boolean;
  showArtist: boolean;
  showDate: boolean;
  showRuntime: boolean;
  showSpotify: boolean;
  showSwatches: boolean;
  /** face for artist + title; null/undefined = the font pair's bold body face */
  titleFace?: string | null;
  /** size multipliers, 1 = normal */
  titleScale?: number;
  trackScale?: number;
  detailScale?: number;
  upperTitle?: boolean;
  upperTracks?: boolean;
  align?: 'right' | 'left';
  /** cover size multiplier 0.5–1 (blur and solid backgrounds) */
  coverScale?: number;
  coverPos?: 'auto' | 'top' | 'middle' | 'low';
  /** tracklist on the right, title column on the left */
  swap?: boolean;
  /** 'title' = big album title with the artist small beneath it; 'equal' = both the same size */
  head?: 'title' | 'equal';
  /** background colour (same format as titleColor); 'auto' = measured from the cover. Not used by 'full'. */
  bgColor?: string;
  /** rounded cover corners, as a fraction of the cover's side (blur and solid backgrounds) */
  corner?: number;
  /** soft shadow behind the cover (blur and solid backgrounds) */
  shadow?: boolean;
  /** already formatted, e.g. "August 28, 2026" */
  date: string;
  /** already formatted, e.g. "51:02" */
  runtime: string;
  /** band members, one per line (only on 'gallery') */
  credits?: string[];
  /** colours sampled from the cover for this page shape; null before the cover is analysed */
  sample: BgSample | null;
}

/** Colours measured from the cover (see src/lib/spotifyBackground.ts). */
export interface BgSample {
  /** average colour of the cover-filled page where the text block sits */
  text: string;
  /** median colour of the cover's outer edge pixels */
  edge: string;
  /** median colour of the cover's bottom rows / right columns */
  bottom: string;
  right: string;
  /** average colour of the top strip of the cover-filled page (the header of 'gallery') */
  top?: string;
}

/** Overlays every poster can carry (badge, sticker, texture). */
export interface ExtrasInput {
  advisory?: { corner: 'tl' | 'tr' | 'bl' | 'br' } | null;
  /** centre and width in % of the trim; aspect = height / width of the image */
  sticker?: { x: number; y: number; size: number; aspect: number } | null;
  texture?: { opacity: number; blend: 'multiply' | 'screen' | 'overlay' | 'soft-light'; tileMm: number } | null;
}

export interface LayoutInput {
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  safeMm: number;
  palette: string[];
  fonts: FontPair;
  title: string;
  artist: string;
  tracks: { title: string; duration?: string; disc?: number }[];
  spotify?: SpotifyCode | null;
  /** Spotify style settings */
  sf?: SpotifyStyleInput;
  extras?: ExtrasInput;
}

export interface TrackFit {
  cols: number;
  size: number;
  truncated: number;
  forced: boolean;
}

export interface Layout {
  pageW: number;
  pageH: number;
  bleed: number;
  trim: Rect;
  safe: Rect;
  cover: Rect;
  trackBox: Rect;
  footerBox: Rect;
  trackFit: TrackFit;
  items: Prim[];
  notes?: LayoutNotes;
}

/** What a layout design produces, in trim coordinates (0,0 = top-left of the trimmed poster). */
export interface LayoutParts {
  items: Prim[];
  /**
   * Printed rect of the cover's square crop, used by the DPI checker (its `w` is the printed
   * width of the image's square). Equal to the on-page cover rect whenever that is at least as
   * wide as it is tall.
   */
  cover: Rect;
  trackBox: Rect;
  footerBox: Rect;
  fit: TrackFit;
  /** extra information for the UI (e.g. Spotify style colour picks that fell back to Auto) */
  notes?: LayoutNotes;
}

export interface LayoutNotes {
  /** Spotify style text colours that were too hard to read and use Auto instead */
  sfFallback?: ('title' | 'detail' | 'track' | 'bars')[];
}

const ELLIPSIS = '…';

export function ellipsize(m: Metrics, text: string, face: string, size: number, maxW: number): string {
  if (m.width(text, face, size) <= maxW) return text;
  const chars = Array.from(text);
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (m.width(chars.slice(0, mid).join('').trimEnd() + ELLIPSIS, face, size) <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return lo === 0 ? '' : chars.slice(0, lo).join('').trimEnd() + ELLIPSIS;
}

/** Greedy word wrap; words wider than the line are kept whole (caller shrinks). */
export function wrap(m: Metrics, text: string, face: string, size: number, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (!cur || m.width(next, face, size) <= maxW) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Under everything; the Spotify style always paints its own full page on top. */
const PAGE_FILL = '#141414';

/** Background over the whole page (bleed included), then everything shifted from trim to page coordinates. */
export function finishLayout(input: LayoutInput, safe: number, c: LayoutParts): Layout {
  const { widthMm: W, heightMm: H, bleedMm: b } = input;
  const pageW = W + 2 * b;
  const pageH = H + 2 * b;
  const items: Prim[] = [
    { type: 'rect', x: 0, y: 0, w: pageW, h: pageH, fill: PAGE_FILL, role: 'background' },
  ];
  for (const p of c.items) {
    if (p.type === 'line') items.push({ ...p, x1: p.x1 + b, x2: p.x2 + b, y1: p.y1 + b, y2: p.y2 + b });
    else items.push({ ...p, x: p.x + b, y: p.y + b });
  }
  const sh = (r: Rect): Rect => ({ x: r.x + b, y: r.y + b, w: r.w, h: r.h });
  return {
    pageW,
    pageH,
    bleed: b,
    trim: { x: b, y: b, w: W, h: H },
    safe: { x: b + safe, y: b + safe, w: W - 2 * safe, h: H - 2 * safe },
    cover: sh(c.cover),
    trackBox: sh(c.trackBox),
    footerBox: sh(c.footerBox),
    trackFit: c.fit,
    items,
    ...(c.notes ? { notes: c.notes } : {}),
  };
}
