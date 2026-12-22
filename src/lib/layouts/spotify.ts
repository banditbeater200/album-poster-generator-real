/**
 * "Spotify style": the artwork fills the poster (blurred cover, the cover itself, a fade into a
 * colour, or a colour from the cover's edge), square cover on top, then a text block with the
 * tracklist on the left and, right-aligned on the right: artist, album title, release date,
 * running time, Spotify logo + sound-wave bars (or the real scannable code) and a gap-free row of
 * the 5 cover colours. Wide pages put the cover on the left and the text block on the right.
 *
 * Pure: geometry and colours come from the input (palette + the colours sampled from the cover in
 * src/lib/spotifyBackground.ts). Full-bleed primitives use roles 'cover-bleed' and 'band'.
 *
 * Darken: blur = a black overlay over the whole background (under the sharp cover); full = a soft
 * black gradient over the text area only (the artwork above stays untouched); fade / solid = the
 * fill colour itself is darkened, so the fade stays seamless.
 */
import { bestTextColor, contrastRatio, ensureContrast, hexToRgb, mix, rgbToHsl } from '../color';
import type { Metrics } from '../fonts';
import { ellipsize, wrap, type BgSample, type LayoutInput, type LayoutParts, type Prim, type Rect, type SpotifyStyleInput, type TrackFit } from '../layout';
import { roundedRectPath } from '../spotify';
import { coverFootprint, type Frame, NO_FIT, zeroRect } from './common';

export const SF_DEFAULTS: SpotifyStyleInput = {
  background: 'blur',
  darken: 25,
  titleColor: 'auto',
  detailColor: 'auto',
  trackColor: 'auto',
  barsColor: 'auto',
  spotify: 'bars',
  showTracks: true,
  showArtist: true,
  showDate: true,
  showRuntime: true,
  showSpotify: true,
  showSwatches: true,
  date: '',
  runtime: '',
  sample: null,
};

export const isWidePage = (W: number, H: number) => W > H * 1.15;

/** Where the text block sits, as fractions of the trim (what spotifyBackground.ts samples). */
export function sfTextRegion(W: number, H: number): Rect {
  return isWidePage(W, H) ? { x: 0.42, y: 0, w: 0.58, h: 1 } : { x: 0, y: 0.64, w: 1, h: 0.36 };
}

const NEAR_WHITE = '#F5F3EE';
const NEAR_BLACK = '#141414';
const MIN_CONTRAST = 4.5;
/** the title prefers this much, so it never looks dim */
const GOOD_CONTRAST = 6;
/** small text needs more */
const SMALL_CONTRAST = 7;

function sampleOrFallback(s: BgSample | null, palette: string[]): BgSample {
  if (s) return s;
  const c = palette[0] ?? '#444444';
  return { text: c, edge: c, bottom: c, right: c };
}

/** The flat colour behind the text block (after darkening) and the page fill for fade/solid. */
export function sfBackdrop(sf: Pick<SpotifyStyleInput, 'background' | 'darken' | 'sample' | 'bgColor'>, palette: string[], W: number, H: number): { behind: string; fill: string } {
  const s = sampleOrFallback(sf.sample, palette);
  const dk = Math.min(70, Math.max(0, Number(sf.darken) || 0)) / 100;
  const dark = (c: string) => mix(c, '#000000', dk);
  const own = resolveColorSpec(sf.bgColor ?? 'auto', palette);
  if (sf.background === 'fade') {
    const fill = dark(own ?? (isWidePage(W, H) ? s.right : s.bottom));
    return { behind: fill, fill };
  }
  if (sf.background === 'solid') {
    const fill = dark(own ?? s.edge);
    return { behind: fill, fill };
  }
  if (sf.background === 'full') {
    // text sits on the stretched bottom edge of the cover, under the bottom scrim
    return { behind: mix(isWidePage(W, H) ? s.right : s.bottom, '#000000', fullScrim(sf.darken) * 0.85), fill: s.bottom };
  }
  if (sf.background === 'gallery' && own) return { behind: dark(own), fill: dark(own) };
  const text = own ? mix(s.text, own, BLUR_TINT) : s.text;
  return { behind: dark(text), fill: text };
}

/** How strongly a picked background colour covers the blurred cover. */
const BLUR_TINT = 0.6;

/** Opacity of the black scrim at the bottom of 'Full image' (≈ 55 % at the default darken of 25 %). */
export function fullScrim(darken: number): number {
  const d = Math.min(70, Math.max(0, Number(darken) || 0)) / 100;
  return Math.min(0.85, d * 2.2);
}

/** 'p0'…'p4' → palette colour, 'white' / 'black', '#rrggbb' → itself, anything else (incl. 'auto') → null */
export function resolveColorSpec(spec: string, palette: string[]): string | null {
  const p = /^p([0-4])$/.exec(spec ?? '');
  if (p) return palette[Number(p[1])] ?? null;
  if (spec === 'white') return '#FFFFFF';
  if (spec === 'black') return '#000000';
  if (/^#[0-9a-f]{6}$/i.test(spec ?? '')) return spec;
  return null;
}

const vivid = (c: string) => {
  const [, s, l] = rgbToHsl(hexToRgb(c));
  return s * (1 - Math.abs(l - 0.5));
};
const dist = (a: string, b: string) => {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
};

export interface SfColors {
  title: string;
  detail: string;
  track: string;
  bars: string;
}

/**
 * Automatic text colours, all with ≥ 4.5:1 contrast against `behind`:
 *   title  = the most vivid palette colour that is easy to read (≥ 6:1, else ≥ 4.5:1, else near-white / near-black)
 *   track  = a light/dark low-saturation palette colour with ≥ 7:1 (a cream from the cover), else near-white / near-black
 *   detail = another palette colour with ≥ 7:1 (small text), clearly different from the title, else the track colour
 *   bars   = the title colour
 */
export function autoColors(palette: string[], behind: string): SfColors {
  const neutral = ensureContrast(bestTextColor(behind, NEAR_WHITE, NEAR_BLACK), behind, MIN_CONTRAST);
  const readable = palette.filter((c) => contrastRatio(c, behind) >= MIN_CONTRAST).sort((a, b) => vivid(b) - vivid(a));
  const title = readable.find((c) => contrastRatio(c, behind) >= GOOD_CONTRAST) ?? readable[0] ?? neutral;
  const calm = palette
    .filter((c) => rgbToHsl(hexToRgb(c))[1] < 0.35 && contrastRatio(c, behind) >= 7)
    .sort((a, b) => contrastRatio(b, behind) - contrastRatio(a, behind));
  const track = calm[0] ?? neutral;
  const detail = readable.find((c) => c !== title && contrastRatio(c, behind) >= SMALL_CONTRAST && dist(c, title) > 80) ?? track;
  return { title, detail, track, bars: title };
}

/** A picked colour below this contrast against the background is replaced by the automatic one. */
export const MIN_PICK_CONTRAST = 3;

/**
 * Auto colours, overridden by the user's picks (cover colour, white/black or custom hex). A pick
 * that would be hard to read (< 3:1 against the background) falls back to Auto; `fallback` lists those.
 */
export function sfColors(sf: SpotifyStyleInput, palette: string[], behind: string): SfColors & { fallback: (keyof SfColors)[] } {
  const auto = autoColors(palette, behind);
  const fallback: (keyof SfColors)[] = [];
  const pick = (key: keyof SfColors, spec: string) => {
    const c = resolveColorSpec(spec, palette);
    if (!c) return auto[key];
    if (contrastRatio(c, behind) < MIN_PICK_CONTRAST) {
      fallback.push(key);
      return auto[key];
    }
    return c;
  };
  return {
    title: pick('title', sf.titleColor),
    detail: pick('detail', sf.detailColor),
    track: pick('track', sf.trackColor),
    bars: pick('bars', sf.barsColor),
    fallback,
  };
}

// ---- swatches ---------------------------------------------------------------------------------

function toLab(hex: string): [number, number, number] {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = hexToRgb(hex).map(lin);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** CIE76 colour difference */
export function deltaE(a: string, b: string): number {
  const A = toLab(a);
  const B = toLab(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
}

export const MIN_SWATCH_DE = 10;

/**
 * The colour blocks: the palette sorted dark → light, with any colour that would vanish into the
 * background (ΔE < 10) replaced by the next distinct palette colour, else nudged lighter / darker.
 */
export function swatchColors(palette: string[], behind: string): string[] {
  const pal = palette.slice(0, 5);
  const ok = (c: string, used: string[]) => deltaE(c, behind) >= MIN_SWATCH_DE && used.every((u) => deltaE(u, c) >= 3);
  const out: string[] = [];
  const spare = palette.filter((c) => !pal.includes(c));
  for (const c of pal) {
    if (ok(c, out)) {
      out.push(c);
      continue;
    }
    const alt = spare.find((x) => ok(x, out));
    if (alt) {
      spare.splice(spare.indexOf(alt), 1);
      out.push(alt);
      continue;
    }
    const toward = hexLum(behind) < 0.4 ? '#FFFFFF' : '#000000';
    let v = c;
    for (let t = 0.08; t <= 1 && !ok(v, out); t += 0.08) v = mix(c, toward, t);
    out.push(v);
  }
  return out.sort((a, b) => toLab(a)[0] - toLab(b)[0]);
}
const hexLum = (c: string) => toLab(c)[0] / 100;

/** Small deterministic PRNG (mulberry32) seeded from a string. */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const WAVE_BARS = 36;

/** Bar heights (0–1) of the sound wave: random, shaped like a waveform, same for the same seed. */
export function waveHeights(seed: string, n = WAVE_BARS): number[] {
  const rnd = seededRandom(seed);
  const r = Array.from({ length: n }, () => rnd());
  return r.map((v, i) => {
    const env = 0.35 + 0.65 * Math.pow(Math.sin((Math.PI * (i + 0.5)) / n), 0.7);
    const mixed = 0.6 * v + 0.4 * r[n - 1 - i];
    return Math.min(1, 0.16 + 0.84 * env * (0.4 + 0.6 * mixed));
  });
}

/** Sound-wave bars as one path (mm, relative to its own top-left), vertically centred in h. */
export function wavePath(seed: string, w: number, h: number): string {
  const hs = waveHeights(seed);
  const pitch = w / hs.length;
  const bw = pitch * 0.55;
  return hs
    .map((k, i) => {
      const bh = Math.max(bw, h * k);
      return roundedRectPath(i * pitch + (pitch - bw) / 2, (h - bh) / 2, bw, bh, bw / 2);
    })
    .join('');
}

/**
 * The Spotify-like logo: a filled circle of diameter d with three curved bars cut out of it
 * (wound the other way, so the nonzero rule makes them holes). Relative to its top-left.
 */
export function logoPath(d: number): string {
  const r = d / 2;
  const f = (n: number) => +n.toFixed(4);
  const tilt = 0.1;
  const rot = (x: number, y: number): [number, number] => [
    f(r + x * Math.cos(tilt) - y * Math.sin(tilt)),
    f(r + x * Math.sin(tilt) + y * Math.cos(tilt)),
  ];
  let out = `M${f(0)} ${f(r)}A${f(r)} ${f(r)} 0 1 1 ${f(d)} ${f(r)}A${f(r)} ${f(r)} 0 1 1 ${f(0)} ${f(r)}Z`;
  const arcs = [
    { hw: 0.6, py: -0.4, sag: 0.2, t: 0.17 },
    { hw: 0.5, py: -0.08, sag: 0.15, t: 0.14 },
    { hw: 0.4, py: 0.22, sag: 0.11, t: 0.115 },
  ];
  for (const a of arcs) {
    const hw = a.hw * r;
    const sag = a.sag * r;
    const R = (hw * hw + sag * sag) / (2 * sag);
    const cy = a.py * r + R;
    const sin = hw / R;
    const cos = Math.sqrt(1 - sin * sin);
    const t = a.t * r;
    const ro = R + t / 2;
    const ri = R - t / 2;
    const pt = (rad: number, side: number) => rot(side * rad * sin, cy - rad * cos);
    const [rox, roy] = pt(ro, 1);
    const [lox, loy] = pt(ro, -1);
    const [lix, liy] = pt(ri, -1);
    const [rix, riy] = pt(ri, 1);
    out +=
      `M${rox} ${roy}A${f(ro)} ${f(ro)} 0 0 0 ${lox} ${loy}` +
      `A${f(t / 2)} ${f(t / 2)} 0 0 0 ${lix} ${liy}` +
      `A${f(ri)} ${f(ri)} 0 0 1 ${rix} ${riy}` +
      `A${f(t / 2)} ${f(t / 2)} 0 0 0 ${rox} ${roy}Z`;
  }
  return out;
}

const TRACK_LH = 1.35;

/** Track numbers "1." "2." …, restarting at 1 for each disc when the tracks carry disc numbers. */
export function trackNumbers(tracks: { disc?: number }[]): string[] {
  const discs = tracks.some((t) => t.disc);
  let prev: number | undefined;
  let k = 0;
  return tracks.map((t, i) => {
    if (!discs) return `${i + 1}.`;
    if (t.disc !== prev) k = 0;
    prev = t.disc;
    return `${++k}.`;
  });
}

/** Which column (and row) each track goes in. Two discs on two columns: one disc per column. */
function columnsOf(tracks: { disc?: number }[], cols: number): { col: number; row: number; rows: number }[] {
  const n = tracks.length;
  const discs = [...new Set(tracks.map((t) => t.disc ?? 0))];
  if (cols === 2 && discs.length === 2 && tracks.every((t) => t.disc)) {
    const first = tracks.filter((t) => t.disc === discs[0]).length;
    const rows = Math.max(first, n - first);
    return tracks.map((_, i) => (i < first ? { col: 0, row: i, rows } : { col: 1, row: i - first, rows }));
  }
  const rows = Math.ceil(n / cols);
  return tracks.map((_, i) => ({ col: Math.floor(i / rows), row: i % rows, rows }));
}

// ---- tracklist ----------------------------------------------------------------------------------

/** Tracklist size as a fraction of the poster's reference width: 2.2 % up to 14 tracks, down to 1.5 % at 40+. */
export function trackSizeFraction(n: number): number {
  const t = Math.min(1, Math.max(0, (n - 14) / 26));
  return 0.022 - 0.007 * t;
}

interface TrackPlan {
  size: number;
  cols: number;
  w: number;
  h: number;
  truncated: number;
  forced: boolean;
  /** line height, × size (default TRACK_LH) */
  lh?: number;
}

/** Size, columns and footprint of the tracklist (bottom-aligned; last baseline = bottom). */
export function planTracks(m: Metrics, tracks: LayoutInput['tracks'], face: string, nominal: number, maxW: number, maxH: number): TrackPlan {
  const n = tracks.length;
  if (!n || maxW <= 0 || maxH <= 0) return { size: 0, cols: 0, w: 0, h: 0, truncated: 0, forced: false };
  const cols = n <= 14 ? 1 : 2;
  const pos = columnsOf(tracks, cols);
  const rows = pos[0].rows;
  const labels = trackNumbers(tracks);
  const cap = m.capHeight(face);
  const geom = (s: number) => {
    const numW = Math.max(...labels.map((l) => m.width(l, face, s))) + s * 0.45;
    const colW = Array.from({ length: cols }, (_, c) =>
      Math.max(0, ...tracks.map((t, i) => (pos[i].col === c ? numW + m.width(t.title, face, s) + (t.duration ? m.width(t.duration, face, s) + s * 0.8 : 0) : 0))),
    );
    const gap = s * 1.4;
    return { numW, colW, gap, w: colW.reduce((a, b) => a + b, 0) + gap * (cols - 1), h: cap * s + (rows - 1) * s * TRACK_LH };
  };
  let size = nominal;
  // shrink (down to 75 %) to fit the height and the width; below that, titles get "…"
  for (; size > nominal * 0.75; size *= 0.97) {
    const g = geom(size);
    if (g.h <= maxH + 1e-9 && g.w <= maxW + 1e-9) break;
  }
  let forced = false;
  if (geom(size).h > maxH + 1e-9) {
    forced = true;
    size = maxH / (cap + (rows - 1) * TRACK_LH);
  }
  const g = geom(size);
  const w = Math.min(maxW, g.w);
  let truncated = 0;
  if (g.w > maxW + 1e-9) {
    const colW = (maxW - g.gap * (cols - 1)) / cols;
    for (const t of tracks) if (g.numW + m.width(t.title, face, size) > colW) truncated++;
  }
  return { size, cols, w, h: g.h, truncated, forced };
}

export function drawTracks(m: Metrics, tracks: LayoutInput['tracks'], face: string, plan: TrackPlan, x: number, bottom: number, fill: string): Prim[] {
  const n = tracks.length;
  if (!n || !plan.size) return [];
  const { size, cols } = plan;
  const pos = columnsOf(tracks, cols);
  const rows = pos[0].rows;
  const labels = trackNumbers(tracks);
  const numW = Math.max(...labels.map((l) => m.width(l, face, size))) + size * 0.45;
  const gap = size * 1.4;
  const natural = Array.from({ length: cols }, (_, c) =>
    Math.max(0, ...tracks.map((t, i) => (pos[i].col === c ? numW + m.width(t.title, face, size) + (t.duration ? m.width(t.duration, face, size) + size * 0.8 : 0) : 0))),
  );
  const total = natural.reduce((a, b) => a + b, 0) + gap * (cols - 1);
  // columns keep their natural widths when they fit, else share the width equally
  const colW = total <= plan.w + 1e-9 ? natural : natural.map(() => (plan.w - gap * (cols - 1)) / cols);
  const colX = colW.map((_, c) => x + colW.slice(0, c).reduce((a, b) => a + b, 0) + gap * c);
  const items: Prim[] = [];
  tracks.forEach((t, i) => {
    const { col, row } = pos[i];
    const cx = colX[col];
    const y = bottom - (rows - 1 - row) * size * (plan.lh ?? TRACK_LH);
    items.push({ type: 'text', x: cx, y, text: labels[i], face, size, fill, width: m.width(labels[i], face, size), role: 'track-number' });
    let dw = 0;
    if (t.duration) {
      const w = m.width(t.duration, face, size);
      dw = w + size * 0.8;
      items.push({ type: 'text', x: cx + colW[col] - w, y, text: t.duration, face, size, fill, width: w, role: 'track-duration' });
    }
    const title = ellipsize(m, t.title, face, size, colW[col] - numW - dw);
    items.push({ type: 'text', x: cx + numW, y, text: title, face, size, fill, width: m.width(title, face, size), role: 'track-title' });
  });
  return items;
}

// ---- artist / title -----------------------------------------------------------------------------

const ARTIST_SEP = /\s*(?:,|&|\+|\/|\s(?:x|X|and|with|feat\.?|ft\.?|featuring)\s)\s*/;

/** "21 Savage & Metro Boomin" → ["21 Savage", "Metro Boomin"] */
export function splitArtists(artist: string): string[] {
  return artist.split(ARTIST_SEP).map((a) => a.trim()).filter(Boolean);
}

/**
 * Artist lines: one line when it fits, else one artist per line (names packed with ", " when there
 * are more than 3), never breaking inside a name unless a single name is wider than the column.
 */
export function artistLines(m: Metrics, artist: string, face: string, size: number, w: number): string[] {
  const a = artist.trim();
  if (!a) return [];
  if (m.width(a, face, size) <= w) return [a];
  const names = splitArtists(a);
  if (names.length < 2) return wrap(m, a, face, size, w);
  const lines: string[] = [];
  let cur = '';
  for (const name of names) {
    const next = cur ? `${cur}, ${name}` : name;
    if (cur && (names.length <= 3 || m.width(next, face, size) > w)) {
      lines.push(cur);
      cur = name;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.flatMap((l) => (m.width(l, face, size) <= w ? [l] : wrap(m, l, face, size, w)));
}

/** Artist size next to the album title when the title leads. */
const ARTIST_RATIO = 0.55;

interface HeadLine {
  text: string;
  role: string;
  size: number;
}

function headLines(m: Metrics, face: string, artist: string, title: string, w: number, size: number, lead: boolean): { lines: HeadLine[]; fits: boolean } {
  const as = lead && title.trim() ? size * ARTIST_RATIO : size;
  const a = artistLines(m, artist, face, as, w);
  const t = title.trim() ? wrap(m, title, face, size, w) : [];
  // A single artist name too wide for the column would break mid-name ("Young Stoner / Life"): shrink instead
  const nameFits = splitArtists(artist.trim()).every((n) => m.width(n, face, as) <= w + 1e-9);
  const fits =
    nameFits &&
    a.length <= 3 &&
    t.length <= 3 &&
    a.every((l) => m.width(l, face, as) <= w + 1e-9) &&
    t.every((l) => m.width(l, face, size) <= w + 1e-9);
  const clip = (ls: string[], max: number, s: number) => {
    const kept = ls.slice(0, max);
    if (ls.length > max) kept[max - 1] = ls.slice(max - 1).join(' ');
    return kept.map((l) => ellipsize(m, l, face, s, w));
  };
  const A = clip(a, 3, as).map((text) => ({ text, role: 'artist', size: as }));
  const T = clip(t, 3, size).map((text) => ({ text, role: 'title', size }));
  return { lines: (lead ? [...T, ...A] : [...A, ...T]).filter((l) => l.text), fits };
}

/** Baseline-to-baseline distance from line i - 1 to line i (1.12 × the size when both are equal). */
const headStep = (lines: HeadLine[], i: number) => lines[i - 1].size * 0.3 + lines[i].size * 0.82 + (lines[i].size < lines[i - 1].size ? lines[i].size * 0.2 : 0);

// ---- right column -------------------------------------------------------------------------------

interface RightPlan {
  lines: HeadLine[];
  D: number;
  details: { text: string; role: string }[];
  sw: number;
  sh: number;
  hs: number;
  rowW: number;
  code: LayoutInput['spotify'] | null;
  g1: number;
  g2: number;
  g3: number;
  h: number;
  /** artist + title face */
  face: string;
  /** width of the column (for left alignment) */
  rw: number;
  align: 'right' | 'left';
}

/** Sizes of the right column (all in % of the reference width P, scaled by k), bottom-up. */
function planRight(m: Metrics, input: LayoutInput, sf: SpotifyStyleInput, P: number, k: number, rw: number): RightPlan {
  const face = sf.titleFace || input.fonts.bodyBold;
  const dface = input.fonts.body;
  const pal = input.palette.slice(0, 5);
  const sw = sf.showSwatches && pal.length ? Math.min(rw, 0.43 * P * k) : 0;
  const sh = sw * 0.2;
  const code = sf.showSpotify && sf.spotify === 'code' ? input.spotify ?? null : null;
  const rowW = sf.showSpotify ? Math.min(rw, 0.25 * P * k) : 0;
  const hs = !sf.showSpotify ? 0 : code ? (rowW * code.viewH) / code.viewW : rowW * 0.16;
  const details = [
    sf.showDate && sf.date.trim() ? { text: sf.date.trim(), role: 'sf-date' } : null,
    sf.showRuntime && sf.runtime.trim() ? { text: sf.runtime.trim(), role: 'sf-runtime' } : null,
  ].filter((d): d is { text: string; role: string } => !!d);
  const D = 0.021 * P * k * (sf.detailScale ?? 1);
  const up = (t: string) => (sf.upperTitle ? t.toUpperCase() : t);
  const artist = sf.showArtist ? up(input.artist) : '';
  const title = up(input.title);
  const lead = sf.head === 'title';
  const S = (lead ? 0.066 : 0.05) * P * k * (sf.titleScale ?? 1);
  let head = headLines(m, face, artist, title, rw, S, lead);
  for (let s = S; s >= S * (lead ? 0.5 : 0.6) && !head.fits; s *= 0.96) head = headLines(m, face, artist, title, rw, s, lead);
  const capB = m.capHeight(face);
  const capD = m.capHeight(dface);
  const headH = head.lines.length ? head.lines.reduce((y, _, i) => y + (i ? headStep(head.lines, i) : 0), capB * head.lines[0].size) : 0;
  const detH = details.length ? capD * D + (details.length - 1) * D * 1.3 : 0;
  const g1 = headH && detH ? 0.033 * P * k : 0;
  const parts = [headH + g1 + detH, hs, sh].filter((x) => x > 0);
  const g2 = 0.034 * P * k;
  const h = parts.reduce((a, b) => a + b, 0) + g2 * Math.max(0, parts.length - 1);
  return { lines: head.lines, D, details, sw, sh, hs, rowW, code, g1, g2, g3: g2, h, face, rw, align: sf.align === 'left' ? 'left' : 'right' };
}

function drawRight(m: Metrics, input: LayoutInput, plan: RightPlan, right: number, bottom: number, col: SfColors, swatches: string[]): Prim[] {
  const face = plan.face;
  const dface = input.fonts.body;
  const items: Prim[] = [];
  const left = plan.align === 'left';
  const colL = right - plan.rw;
  /** x of something w wide, on the column's right edge (or its left edge when left-aligned) */
  const at = (w: number) => (left ? colL : right - w);
  const txt = (text: string, y: number, f: string, size: number, fill: string, role: string) => {
    const t = text;
    const w = m.width(t, f, size);
    items.push({ type: 'text', x: at(w), y, text: t, face: f, size, fill, width: w, role });
  };
  let y = bottom;
  if (plan.sh) {
    const n = swatches.length;
    const bw = plan.sw / n;
    swatches.forEach((c, i) =>
      items.push({ type: 'rect', x: at(plan.sw) + i * bw, y: bottom - plan.sh, w: bw + (i < n - 1 ? 0.01 : 0), h: plan.sh, fill: c, role: 'swatch' }),
    );
    y = bottom - plan.sh - plan.g2;
  }
  if (plan.hs) {
    const top = y - plan.hs;
    if (plan.code) {
      items.push({ type: 'spotify', x: at(plan.rowW), y: top, w: plan.rowW, h: plan.hs, fill: col.bars, code: plan.code });
    } else {
      const x0 = at(plan.rowW);
      items.push({ type: 'path', x: x0, y: top, w: plan.hs, h: plan.hs, d: logoPath(plan.hs), fill: col.bars, role: 'sf-logo' });
      const bx = x0 + plan.hs * 1.35;
      const bw = x0 + plan.rowW - bx;
      if (bw > plan.hs) {
        items.push({ type: 'path', x: bx, y: top, w: bw, h: plan.hs, d: wavePath(`${input.artist}|${input.title}`, bw, plan.hs), fill: col.bars, role: 'sf-bars' });
      }
    }
    y = top - plan.g2;
  }
  // details: last baseline sits on y
  const dn = plan.details.length;
  plan.details.forEach((d, i) => txt(d.text, y - (dn - 1 - i) * plan.D * 1.3, dface, plan.D, col.detail, d.role));
  if (dn) y -= m.capHeight(dface) * plan.D + (dn - 1) * plan.D * 1.3 + plan.g1;
  // artist + title: last baseline sits on y
  plan.lines.forEach((_, i) => i && (y -= headStep(plan.lines, i)));
  plan.lines.forEach((l, i) => {
    if (i) y += headStep(plan.lines, i);
    txt(l.text, y, face, l.size, col.title, l.role);
  });
  return items;
}

// ---- the layout -------------------------------------------------------------------------------

type DesignFn = (m: Metrics, input: LayoutInput, f: Frame) => LayoutParts;

/**
 * 'Fade': the ramp is fully opaque a little before the cover ends and carries on past its edge, so
 * the edge itself is always covered (ending exactly on it left a thin line of cover showing).
 */
const FADE_OVER = 1.1;
const FADE_KEY = (dir: 'v' | 'h', fill: string) => `ramp-${dir}:${fill}:${(0.94 / FADE_OVER).toFixed(3)}`;

export const spotifyStyle: DesignFn = (m, input, f) => {
  const { W, H, b, safe } = f;
  const sf = input.sf ?? SF_DEFAULTS;
  const wide = isWidePage(W, H);
  /** reference width: the width of an A-ratio portrait poster of this height */
  const P = Math.min(W, H / Math.SQRT2);
  const mg = Math.max(safe, Math.min(W, H) * 0.055);
  const page: Rect = { x: -b, y: -b, w: W + 2 * b, h: H + 2 * b };
  const tracks = sf.showTracks
    ? sf.upperTracks
      ? input.tracks.map((t) => ({ ...t, title: t.title.toUpperCase() }))
      : input.tracks
    : [];
  const coverScale = Math.min(1, Math.max(0.5, sf.coverScale ?? 1));
  const n = tracks.length;
  const { behind, fill } = sfBackdrop(sf, input.palette, W, H);
  const col = sfColors(sf, input.palette, behind);
  const swatches = swatchColors(input.palette, behind);
  const dk = Math.min(70, Math.max(0, Number(sf.darken) || 0)) / 100;
  const own = resolveColorSpec(sf.bgColor ?? 'auto', input.palette);
  const coverFill = input.palette[0] ?? '#888888';
  const tface = input.fonts.body;

  // text block: tracks bottom-left, right column bottom-right, both ending on the bottom margin
  const bottom = H - mg;
  let side = 0;
  let boxL = mg;
  let boxW = W - 2 * mg;
  let tp: TrackPlan = { size: 0, cols: 0, w: 0, h: 0, truncated: 0, forced: false };
  let rp: RightPlan | null = null;
  let gapCT = 0;
  for (let k = 1; ; k *= 0.92) {
    gapCT = 0.064 * P * k;
    if (!wide) {
      side = W - 2 * mg;
      boxL = mg;
      boxW = W - 2 * mg;
    } else {
      const full = Math.max(Math.min(W, H) * 0.2, Math.min(H - 2 * mg, W * 0.45));
      side = full * coverScale;
      boxL = mg + full + gapCT;
      boxW = W - mg - boxL;
    }
    const gutter = 0.04 * P * k;
    const minRight = Math.min(boxW * 0.55, 0.43 * P * k);
    const textRoom = wide ? H - 2 * mg : Math.max(H - 2 * mg - 0.045 * P * k - side, 0.3 * W);
    tp = planTracks(m, tracks, tface, trackSizeFraction(n) * P * k * (sf.trackScale ?? 1), Math.max(0, boxW - minRight - gutter), textRoom);
    const rw = tp.w ? boxW - tp.w - gutter : boxW;
    rp = planRight(m, input, sf, P, k, rw);
    const textH = Math.max(tp.h, rp.h);
    if (wide) {
      if (textH <= H - 2 * mg + 1e-9 || k < 0.05) break;
    } else {
      // the cover→text gap may tighten from 6.4 % to 4.5 % before anything shrinks
      const sideMax = (W - 2 * mg) * coverScale;
      gapCT = Math.min(0.064 * P * k, Math.max(0.045 * P * k, H - 2 * mg - sideMax - textH));
      side = Math.min(sideMax, H - 2 * mg - gapCT - textH);
      // keep the cover full width (edges on the text margins) by setting the text up to 12 % smaller
      if (side >= sideMax - 1e-9 || k < 0.05) break;
      if (k > 0.88) {
        k *= 0.97 / 0.92;
        continue;
      }
      if (side >= (W - 2 * mg) * 0.5 || side >= sideMax - 1e-9) break;
    }
  }
  side = Math.max(side, 1);
  const plan = rp!;
  const textH = Math.max(tp.h, plan.h);
  const textTop = bottom - textH;
  const cover: Rect = coverRect();
  /** the square cover; a smaller one sits where sfCoverPos says in the room above (or beside) the text */
  function coverRect(): Rect {
    const pos = sf.coverPos ?? 'auto';
    if (wide) {
      const fullW = boxL - gapCT - mg;
      const x = mg + (fullW - side) / 2;
      const y = pos === 'top' ? mg : pos === 'low' ? H - mg - side : (H - side) / 2;
      return { x, y, w: side, h: side };
    }
    const room = textTop - gapCT - mg;
    const free = Math.max(0, room - side);
    const y = mg + (pos === 'middle' ? free / 2 : pos === 'low' ? free : 0);
    return { x: (W - side) / 2, y, w: side, h: side };
  }

  const items: Prim[] = [];
  /** the square cover with its optional shadow and rounded corners */
  const framed = (): Prim[] => {
    const corner = Math.min(0.5, Math.max(0, sf.corner ?? 0));
    const out: Prim[] = [];
    if (sf.shadow) {
      const pad = side * 0.12;
      out.push({ type: 'bgimage', x: cover.x - pad, y: cover.y - pad + side * 0.02, w: side + 2 * pad, h: side + 2 * pad, key: `shadow:${corner.toFixed(3)}`, fill: '#000000', opacity: 0.6, role: 'band' });
    }
    out.push({ type: 'cover', ...cover, fill: coverFill, ...(corner ? { radius: side * corner } : {}) });
    return out;
  };
  let dpiCover: Rect = cover;
  switch (sf.background) {
    case 'full': {
      // the cover across the full width at the top, its bottom edge stretched down to fill the page
      const scrim = fullScrim(sf.darken);
      if (!wide) {
        const c: Rect = { x: -b, y: -b, w: W + 2 * b, h: W + 2 * b };
        items.push({ type: 'rect', ...page, fill, role: 'band' });
        items.push({ type: 'cover', ...c, fill: coverFill, role: 'cover-bleed' });
        const overlap = c.h * 0.14;
        const y0 = c.y + c.h - overlap;
        if (y0 < H + b) {
          const frac = overlap / (H + b - y0);
          items.push({ type: 'bgimage', x: -b, y: y0, w: W + 2 * b, h: H + b - y0, key: `sf-ext-v:${frac.toFixed(3)}`, fill, role: 'band' });
        }
        if (scrim > 0) {
          const sy = H * 0.6;
          items.push({ type: 'bgimage', x: -b, y: sy, w: W + 2 * b, h: H + b - sy, key: 'ramp-v:#000000:1', fill: '#000000', opacity: scrim, role: 'band' });
        }
        dpiCover = c;
      } else {
        const c: Rect = { x: -b, y: -b, w: H + 2 * b, h: H + 2 * b };
        items.push({ type: 'rect', ...page, fill, role: 'band' });
        items.push({ type: 'cover', ...c, fill: coverFill, role: 'cover-bleed' });
        const overlap = c.w * 0.14;
        const x0 = c.x + c.w - overlap;
        if (x0 < W + b) {
          const frac = overlap / (W + b - x0);
          items.push({ type: 'bgimage', x: x0, y: -b, w: W + b - x0, h: H + 2 * b, key: `sf-ext-h:${frac.toFixed(3)}`, fill, role: 'band' });
        }
        if (scrim > 0) {
          const sx = Math.max(0, boxL - W * 0.08);
          items.push({ type: 'bgimage', x: sx, y: -b, w: W + b - sx, h: H + 2 * b, key: `ramp-h:#000000:${Math.min(1, (W * 0.12) / (W + b - sx)).toFixed(3)}`, fill: '#000000', opacity: scrim, role: 'band' });
        }
        dpiCover = c;
      }
      break;
    }
    case 'fade': {
      items.push({ type: 'rect', ...page, fill, role: 'band' });
      if (!wide) {
        const c: Rect = { x: -b, y: -b, w: W + 2 * b, h: Math.max(1, Math.min(W + 2 * b, textTop - gapCT * 0.4 + b)) };
        items.push({ type: 'cover', ...c, fill: coverFill, role: 'cover-bleed' });
        const fh = Math.min(c.h * 0.5, H * 0.14);
        items.push({ type: 'bgimage', x: c.x, y: c.y + c.h - fh, w: c.w, h: fh * FADE_OVER, key: FADE_KEY('v', fill), fill, role: 'band' });
        dpiCover = coverFootprint(c);
      } else {
        const c: Rect = { x: -b, y: -b, w: Math.max(1, Math.min(H + 2 * b, boxL - gapCT * 0.4 + b)), h: H + 2 * b };
        items.push({ type: 'cover', ...c, fill: coverFill, role: 'cover-bleed' });
        const fw = Math.min(c.w * 0.5, W * 0.14);
        items.push({ type: 'bgimage', x: c.x + c.w - fw, y: c.y, w: fw * FADE_OVER, h: c.h, key: FADE_KEY('h', fill), fill, role: 'band' });
        dpiCover = coverFootprint(c);
      }
      break;
    }
    case 'solid':
      items.push({ type: 'rect', ...page, fill, role: 'band' });
      items.push(...framed());
      break;
    default:
      items.push({ type: 'bgimage', ...page, key: 'sf-blur', fill, role: 'cover-bleed' });
      if (own) items.push({ type: 'rect', ...page, fill: own, opacity: BLUR_TINT, role: 'band' });
      if (dk > 0) items.push({ type: 'rect', ...page, fill: '#000000', opacity: dk, role: 'band' });
      items.push(...framed());
  }

  const boxR = boxL + boxW;
  // normally tracks on the left and the title column on the right; swapped, the other way round
  const trackX = sf.swap && tp.w ? boxR - tp.w : boxL;
  const right = sf.swap && tp.w ? boxL + plan.rw : boxR;
  items.push(...drawTracks(m, tracks, tface, tp, trackX, bottom, col.track));
  items.push(...drawRight(m, input, plan, right, bottom, col, swatches));
  const trackBox: Rect = n ? { x: trackX, y: bottom - tp.h, w: tp.w, h: tp.h } : zeroRect(boxL, bottom);
  const fw = Math.max(plan.sw, plan.rowW);
  return {
    items,
    cover: dpiCover,
    trackBox,
    footerBox: { x: plan.align === 'left' ? right - plan.rw : right - fw, y: bottom - plan.h, w: fw, h: plan.h },
    fit: { cols: tp.cols, size: tp.size, truncated: tp.truncated, forced: tp.forced },
    notes: col.fallback.length ? { sfFallback: col.fallback } : undefined,
  };
};
