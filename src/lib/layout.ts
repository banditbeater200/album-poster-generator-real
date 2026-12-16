/**
 * The poster layout engine. Pure function: data + size in millimetres → a list of drawing
 * primitives in millimetres. The SVG preview, the PNG/JPG canvas export and the PDF export
 * all draw exactly this list, so what you see is what prints.
 *
 * Every measurement is derived from the poster size, so any size or ratio works.
 */
import type { FontPair } from '../config/fonts';
import type { TemplateColors } from '../config/templates';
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
  | { type: 'cover'; x: number; y: number; w: number; h: number; fill: string; role?: string }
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
  background: 'blur' | 'full' | 'fade' | 'solid';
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
  /** already formatted, e.g. "August 28, 2026" */
  date: string;
  /** already formatted, e.g. "51:02" */
  runtime: string;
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
}

/** Overlays every layout can carry (badge, sticker, texture). */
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
  colors: TemplateColors;
  palette: string[];
  fonts: FontPair;
  title: string;
  artist: string;
  tracks: { title: string; duration?: string; disc?: number }[];
  footer: { label: string; value: string }[];
  spotify?: SpotifyCode | null;
  /** see src/config/layouts.ts; anything unknown draws the classic layout */
  layoutId?: string;
  /** Spotify style settings (only read by the 'spotify' layout) */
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

/**
 * Fit a block of text to a width: shrink from maxSize, allowing up to maxLines lines.
 * Below minSize it keeps minSize and ellipsizes the last line, so it can never overflow.
 */
export function fitBlock(
  m: Metrics,
  text: string,
  face: string,
  maxSize: number,
  minSize: number,
  maxW: number,
  maxLines: number,
): { lines: string[]; size: number } {
  if (!text.trim()) return { lines: [], size: maxSize };
  for (let size = maxSize; size >= minSize; size *= 0.97) {
    // prefer a single line down to ~75% of the max size before wrapping
    const single = m.width(text, face, size) <= maxW;
    if (single) return { lines: [text], size };
    if (size < maxSize * 0.75 && maxLines > 1) {
      const lines = wrap(m, text, face, size, maxW);
      if (lines.length <= maxLines && lines.every((l) => m.width(l, face, size) <= maxW)) return { lines, size };
    }
  }
  const lines = wrap(m, text, face, minSize, maxW);
  const kept = lines.slice(0, maxLines);
  if (lines.length > maxLines) kept[maxLines - 1] = lines.slice(maxLines - 1).join(' ');
  return { lines: kept.map((l) => ellipsize(m, l, face, minSize, maxW)), size: minSize };
}

export const TRACK_LINE_HEIGHT = 1.5;

/**
 * Tracklist: 1–3 columns. Starts from the preferred column count for the track count, shrinks the
 * font, adds a column when that gives a bigger size, and as a last resort shrinks below the
 * minimum. Titles that still don't fit their column are ellipsized. Never overflows the box.
 */
export function fitTracks(
  m: Metrics,
  tracks: { title: string; duration?: string }[],
  box: Rect,
  fonts: { body: string; bodyBold: string },
  baseSize: number,
  minSize: number,
  colors: { text: string; muted: string },
): { items: Prim[]; fit: TrackFit } {
  const n = tracks.length;
  if (n === 0 || box.w <= 0 || box.h <= 0) return { items: [], fit: { cols: 0, size: 0, truncated: 0, forced: false } };

  const pref = n <= 10 ? 1 : n <= 24 ? 2 : 3;
  const numText = (i: number) => String(i + 1).padStart(n >= 100 ? 3 : 2, '0');
  const widestNum = numText(n - 1).replace(/\d/g, '0');

  const measure = (cols: number, size: number) => {
    const gap = size * 2.2;
    const colW = (box.w - gap * (cols - 1)) / cols;
    const numW = m.width(widestNum, fonts.bodyBold, size) + size * 0.8;
    let overflow = 0;
    for (const t of tracks) {
      const durW = t.duration ? m.width(t.duration, fonts.body, size) + size * 0.8 : 0;
      if (numW + m.width(t.title, fonts.body, size) + durW > colW) overflow++;
    }
    return { gap, colW, numW, overflow };
  };
  const heightFits = (cols: number, size: number) => Math.ceil(n / cols) * size * TRACK_LINE_HEIGHT <= box.h + 1e-9;

  let chosen: { cols: number; size: number } | null = null;
  let fallback: { cols: number; size: number } | null = null;
  for (let cols = pref; cols <= 3; cols++) {
    for (let size = baseSize; size >= minSize - 1e-9; size *= 0.96) {
      if (!heightFits(cols, size)) continue;
      if (!fallback || size > fallback.size) fallback = { cols, size };
      if (measure(cols, size).overflow === 0) {
        if (!chosen || size > chosen.size * 1.15) chosen = { cols, size };
        break;
      }
    }
    if (chosen && chosen.size >= baseSize * 0.75) break;
  }
  let forced = false;
  if (!chosen) chosen = fallback;
  if (!chosen) {
    // Even 3 columns at the minimum size are too tall: shrink until it fits. Never overflow.
    forced = true;
    const rows = Math.ceil(n / 3);
    chosen = { cols: 3, size: box.h / (rows * TRACK_LINE_HEIGHT) };
  }

  const { cols, size } = chosen;
  const { gap, colW, numW } = measure(cols, size);
  const rows = Math.ceil(n / cols);
  const lh = size * TRACK_LINE_HEIGHT;
  const cap = m.capHeight(fonts.body);
  const items: Prim[] = [];
  let truncated = 0;
  tracks.forEach((t, i) => {
    const col = Math.floor(i / rows);
    const row = i % rows;
    const x = box.x + col * (colW + gap);
    // centre the cap height inside the line box
    const baseline = box.y + row * lh + (lh + cap * size) / 2;
    const num = numText(i);
    items.push({
      type: 'text', x, y: baseline, text: num, face: fonts.bodyBold, size, fill: colors.muted,
      width: m.width(num, fonts.bodyBold, size), role: 'track-number',
    });
    let durW = 0;
    if (t.duration) {
      const w = m.width(t.duration, fonts.body, size);
      durW = w + size * 0.8;
      items.push({
        type: 'text', x: x + colW - w, y: baseline, text: t.duration, face: fonts.body, size, fill: colors.muted,
        width: w, role: 'track-duration',
      });
    }
    const maxTitle = colW - numW - durW;
    const title = ellipsize(m, t.title, fonts.body, size, maxTitle);
    if (title !== t.title) truncated++;
    items.push({
      type: 'text', x: x + numW, y: baseline, text: title, face: fonts.body, size, fill: colors.text,
      width: m.width(title, fonts.body, size), role: 'track-title',
    });
  });
  return { items, fit: { cols, size, truncated, forced } };
}

interface Composed {
  items: Prim[];
  cover: Rect;
  trackBox: Rect;
  footerBox: Rect;
  fit: TrackFit;
  /** free height between the swatches and the footer; negative when they would overlap */
  slack: number;
}

/** Lay out everything (in trim coordinates) for a given cover size. */
function compose(m: Metrics, input: LayoutInput, coverSide: number, unit: number, top: number): Composed {
  const { widthMm: W, heightMm: H, colors, fonts } = input;
  const cx = (W - coverSide) / 2; // even side margins
  const left = cx;
  const contentW = coverSide;
  const bottom = top;
  const items: Prim[] = [];

  items.push({ type: 'cover', x: cx, y: top, w: coverSide, h: coverSide, fill: input.palette[0] ?? '#888888' });

  // Divider
  let y = top + coverSide + unit * 2.6;
  const lineW = Math.max(0.15, unit * 0.1);
  items.push({ type: 'line', x1: left, y1: y, x2: left + contentW, y2: y, stroke: colors.divider, width: lineW });
  y += unit * 2.6;

  // Title + artist
  const titleFit = fitBlock(m, input.title, fonts.title, unit * 5, unit * 2.2, contentW, 2);
  const tCap = m.capHeight(fonts.title);
  titleFit.lines.forEach((line, i) => {
    const baseline = y + tCap * titleFit.size + i * titleFit.size * 1.05;
    items.push({
      type: 'text', x: left, y: baseline, text: line, face: fonts.title, size: titleFit.size, fill: colors.text,
      width: m.width(line, fonts.title, titleFit.size), role: 'title',
    });
  });
  if (titleFit.lines.length) y += tCap * titleFit.size + (titleFit.lines.length - 1) * titleFit.size * 1.05;
  const artistFit = fitBlock(m, input.artist, fonts.bodyBold, unit * 2.2, unit * 1.2, contentW, 1);
  if (artistFit.lines.length) {
    y += unit * 1.7;
    y += m.capHeight(fonts.bodyBold) * artistFit.size;
    items.push({
      type: 'text', x: left, y, text: artistFit.lines[0], face: fonts.bodyBold, size: artistFit.size, fill: colors.text,
      width: m.width(artistFit.lines[0], fonts.bodyBold, artistFit.size), role: 'artist',
    });
  }
  y += unit * 2.4;

  // Swatches: a strip of 5 equal blocks across the content width
  const swH = unit * 1.2;
  const swGap = unit * 0.5;
  const sw = (contentW - swGap * 4) / 5;
  input.palette.slice(0, 5).forEach((c, i) => {
    items.push({ type: 'rect', x: left + i * (sw + swGap), y, w: sw, h: swH, fill: c, role: 'swatch' });
  });
  y += swH + unit * 2.6;

  // Footer (from the bottom up)
  const fLabel = unit * 0.9;
  const fValue = unit * 1.3;
  const footerH = fLabel * 1.6 + fValue * 1.1;
  const footerBottom = H - bottom;
  const footerTop = footerBottom - footerH;
  let footerTextW = contentW;
  if (input.spotify) {
    const codeH = Math.min(footerH * 1.3, unit * 3.6);
    const codeW = (codeH * input.spotify.viewW) / input.spotify.viewH;
    items.push({
      type: 'spotify', x: left + contentW - codeW, y: footerBottom - codeH, w: codeW, h: codeH,
      fill: colors.text, code: input.spotify,
    });
    footerTextW = contentW - codeW - unit * 2;
  }
  const fields = input.footer.filter((f) => f.value.trim());
  if (fields.length && footerTextW > 0) {
    const gap = unit * 1.4;
    const cellW = (footerTextW - gap * (fields.length - 1)) / fields.length;
    const labelBase = footerTop + m.capHeight(fonts.bodyBold) * fLabel;
    const valueBase = footerBottom - m.descent(fonts.body) * fValue;
    fields.forEach((f, i) => {
      const x = left + i * (cellW + gap);
      const lt = ellipsize(m, f.label.toUpperCase(), fonts.bodyBold, fLabel, cellW);
      const vt = ellipsize(m, f.value, fonts.body, fValue, cellW);
      items.push({
        type: 'text', x, y: labelBase, text: lt, face: fonts.bodyBold, size: fLabel, fill: colors.muted,
        width: m.width(lt, fonts.bodyBold, fLabel), role: 'footer-label',
      });
      items.push({
        type: 'text', x, y: valueBase, text: vt, face: fonts.body, size: fValue, fill: colors.text,
        width: m.width(vt, fonts.body, fValue), role: 'footer-value',
      });
    });
  }

  // Tracklist fills the space between the swatches and the footer
  const slack = footerTop - unit * 2.6 - y;
  const trackBox: Rect = { x: left, y, w: contentW, h: Math.max(0, slack) };
  const tracks = fitTracks(m, input.tracks, trackBox, fonts, unit * 1.6, unit * 0.85, colors);
  items.push(...tracks.items);
  return {
    items,
    cover: { x: cx, y: top, w: coverSide, h: coverSide },
    trackBox,
    footerBox: { x: left, y: footerTop, w: contentW, h: footerH },
    fit: tracks.fit,
    slack,
  };
}

/** The classic layout: centred square cover, text block below. */
export function layoutPoster(m: Metrics, input: LayoutInput): Layout {
  const c = classicParts(m, input);
  return finishLayout(input, c.safe, c.parts);
}

/** The classic layout's parts in trim coordinates, plus the clamped safe margin. */
export function classicParts(m: Metrics, input: LayoutInput): { safe: number; parts: LayoutParts } {
  const { widthMm: W, heightMm: H } = input;
  // A safe margin eating more than half of either side leaves no room for anything
  const safe = Math.min(Math.max(0, input.safeMm), Math.min(W, H) * 0.25);

  const unit = Math.min(W, H / 1.4) / 100; // 5 mm on a 50×70 poster
  // From the short side, so wide (landscape) posters don't get a top margin bigger than half the height
  const margin = Math.max(safe, Math.min(W, H) * 0.08);
  const maxCover = Math.max(10, Math.min(W - 2 * margin, H * 0.6));
  const minCover = Math.min(maxCover, Math.max(10, H * 0.38));
  const top = Math.max(safe, Math.min((W - maxCover) / 2, margin * 1.3));

  // The cover is as large as possible, but shrinks (down to minCover) when the tracklist
  // would otherwise have to be set smaller than its base size.
  const n = input.tracks.length;
  const pref = n <= 10 ? 1 : n <= 24 ? 2 : 3;
  const wanted = Math.ceil(n / pref) * unit * 1.6 * TRACK_LINE_HEIGHT;
  let side = maxCover;
  let c = compose(m, input, side, unit, top);
  for (let i = 0; i < 6 && n > 0; i++) {
    const deficit = wanted - c.trackBox.h;
    if (deficit <= 0.5 || side <= minCover + 1e-6) break;
    side = Math.max(minCover, side - deficit);
    c = compose(m, input, side, unit, top);
  }
  // Very wide posters: if the text block still collides with the footer, the cover gives way
  // (everything else scales with `unit`, so shrinking the cover by the overlap is exact).
  for (let i = 0; i < 3 && c.slack < 0 && side > 10; i++) {
    side = Math.max(10, side + c.slack);
    c = compose(m, input, side, unit, top);
  }

  return { safe, parts: { items: c.items, cover: c.cover, trackBox: c.trackBox, footerBox: c.footerBox, fit: c.fit } };
}

/** Background over the whole page (bleed included), then everything shifted from trim to page coordinates. */
export function finishLayout(input: LayoutInput, safe: number, c: LayoutParts): Layout {
  const { widthMm: W, heightMm: H, bleedMm: b, colors } = input;
  const pageW = W + 2 * b;
  const pageH = H + 2 * b;
  const items: Prim[] = [
    { type: 'rect', x: 0, y: 0, w: pageW, h: pageH, fill: colors.background, role: 'background' },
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
