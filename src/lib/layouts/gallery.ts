/**
 * "Gallery": a thin line across the top with the artist (heavy, wide capitals) on the left and the
 * release date on the right, the square cover, a full-width strip of the 5 cover colours (light →
 * dark), then the album title on the right with a small tracklist on the left, and at the bottom
 * right the band members, a second line and "ALBUM LENGTH 41:22". All text is in capitals.
 *
 * The page is the blurred cover, or one plain colour when a background colour is picked. On wide
 * pages the cover stands on the left and everything else in a column on the right.
 *
 * Sizes are fractions of P, the width of an A-ratio poster of this height.
 */
import { bestTextColor, contrastRatio, mix } from '../color';
import type { Metrics } from '../fonts';
import { ellipsize, wrap, type LayoutInput, type LayoutParts, type Prim, type Rect } from '../layout';
import { type Frame, zeroRect } from './common';
import { drawTracks, trackNumbers, isWidePage, MIN_PICK_CONTRAST, planTracks, resolveColorSpec, sfBackdrop, SF_DEFAULTS, swatchColors, trackSizeFraction } from './spotify';

/** Condensed face of the date and the album length */
export const GALLERY_DETAIL_FACE = 'BebasNeue-400';

const LINE = 0.0058;
/** width of the lower line, × the column */
const FOOT = 0.555;
/** a tracklist beside the title may open up to this line height, to end level with the album length */
const MAX_LH = 1.6;
/** gap between the tracklist and what stands to its right */
const GUTTER = 0.04;

interface TitlePlan {
  lines: string[];
  size: number;
  h: number;
  w: number;
}

/** The title on one line if it fits at 75 % or more, else on up to 3 lines, never broken inside a word. */
function planTitle(m: Metrics, text: string, face: string, size: number, w: number): TitlePlan & { scale: number } {
  const cap = m.capHeight(face);
  const done = (lines: string[], s: number) => ({
    lines,
    size: s,
    scale: s / size,
    h: lines.length ? (cap + (lines.length - 1) * 1.02) * s : 0,
    w: Math.max(0, ...lines.map((l) => m.width(l, face, s))),
  });
  if (!text.trim()) return done([], size);
  const natural = m.width(text, face, size);
  if (natural * 0.75 <= w) return done([text], size * Math.min(1, w / natural));
  for (let s = size; s > size * 0.35; s *= 0.97) {
    const lines = wrap(m, text, face, s, w);
    if (lines.length <= (s > size * 0.6 ? 2 : 3) && lines.every((l) => m.width(l, face, s) <= w + 1e-9)) return done(lines, s);
  }
  const s = size * 0.35;
  const lines = wrap(m, text, face, s, w);
  const kept = lines.slice(0, 3);
  if (lines.length > 3) kept[2] = lines.slice(2).join(' ');
  return done(kept.map((l) => ellipsize(m, l, face, s, w)), s);
}

/**
 * How much a lightish blurred cover has to be darkened for small white text (0 when it is dark
 * enough already). Really light covers are left alone: they get black text.
 */
export function darkenForWhite(behind: string): number {
  if (contrastRatio('#FFFFFF', behind) < 2.2) return 0;
  let d = 0;
  while (d < 0.5 && contrastRatio('#FFFFFF', mix(behind, '#000000', d)) < 5.7) d += 0.01;
  return d;
}

export function galleryStyle(m: Metrics, input: LayoutInput, f: Frame): LayoutParts {
  const { W, H, b, safe } = f;
  const sf = input.sf ?? SF_DEFAULTS;
  const wide = isWidePage(W, H);
  const P = Math.min(W, H / Math.SQRT2);
  const mg = Math.max(safe, Math.min(W, H) * 0.062);
  const page: Rect = { x: -b, y: -b, w: W + 2 * b, h: H + 2 * b };

  // ---- colours: white (or black) everywhere unless picked
  const own = resolveColorSpec(sf.bgColor ?? 'auto', input.palette);
  const picked = Math.min(70, Math.max(0, Number(sf.darken) || 0)) / 100;
  const dk = own ? picked : Math.max(picked, darkenForWhite(sfBackdrop({ ...sf, darken: 0 }, input.palette, W, H).behind));
  const { behind, fill } = sfBackdrop({ ...sf, darken: dk * 100 }, input.palette, W, H);
  // the header stands on another part of the blurred cover than the rest of the text
  const behindTop = own || wide ? behind : mix(sf.sample?.top ?? behind, '#000000', dk);
  const fallback = new Set<'title' | 'detail' | 'track' | 'bars'>();
  const colorOn = (key: 'title' | 'detail' | 'track' | 'bars', spec: string, back: string) => {
    const c = resolveColorSpec(spec, input.palette);
    if (c && contrastRatio(c, back) >= MIN_PICK_CONTRAST) return c;
    if (c) fallback.add(key);
    // on the blurred cover white wins unless the cover is really light
    if (!own && contrastRatio('#FFFFFF', back) >= 3) return '#FFFFFF';
    return bestTextColor(back, '#FFFFFF', '#141414');
  };
  const col = {
    artist: colorOn('title', sf.titleColor, behindTop),
    title: colorOn('title', sf.titleColor, behind),
    date: colorOn('detail', sf.detailColor, behindTop),
    length: colorOn('detail', sf.detailColor, behind),
    track: colorOn('track', sf.trackColor, behind),
    topLine: colorOn('bars', sf.barsColor, behindTop),
    line: colorOn('bars', sf.barsColor, behind),
  };

  // ---- text
  const hface = sf.titleFace || input.fonts.title;
  const bface = input.fonts.body;
  const dface = GALLERY_DETAIL_FACE;
  const capH = m.capHeight(hface);
  const capB = m.capHeight(bface);
  const capD = m.capHeight(dface);
  const artist = sf.showArtist ? input.artist.trim().toUpperCase() : '';
  const title = input.title.trim().toUpperCase();
  const date = sf.showDate ? sf.date.trim().toUpperCase() : '';
  const runtime = sf.showRuntime && sf.runtime.trim() ? `ALBUM LENGTH ${sf.runtime.trim().toUpperCase()}` : '';
  const names = (sf.credits ?? []).map((c) => c.trim().toUpperCase()).filter(Boolean);
  const tracks = sf.showTracks ? input.tracks.map((t) => ({ ...t, title: t.title.toUpperCase() })) : [];
  const n = tracks.length;
  const strip = sf.showSwatches && input.palette.length ? swatchColors(input.palette, behind).reverse() : [];
  const bottom = H - mg;
  const fullW = W - 2 * mg;

  /** Everything at text scale k and (portrait) a column q × the full width. */
  const plan = (k: number, q: number) => {
    const u = P * k;
    const lineH = LINE * u;
    // header
    const headCap = 0.031 * u * Math.min(1.25, sf.titleScale ?? 1);
    const headH = lineH + (artist || date ? 0.012 * u + headCap : 0);
    const stripH = strip.length ? 0.045 * u : 0;
    // cover + column
    let boxX: number;
    let boxW: number;
    let cover: Rect;
    let stripY: number;
    let top: number;
    if (wide) {
      const side = Math.max(1, Math.min(H - 2 * mg, W * 0.46));
      cover = { x: mg, y: (H - side) / 2, w: side, h: side };
      boxX = mg + side + 0.05 * P;
      boxW = W - mg - boxX;
      stripY = mg + headH + 0.024 * u;
      top = strip.length ? stripY + stripH + 0.028 * u : stripY + 0.01 * u;
    } else {
      boxW = fullW * q;
      boxX = (W - boxW) / 2;
      const y = mg + headH + 0.024 * u;
      const below = (strip.length ? 0.019 * u + stripH : 0) + 0.028 * u;
      const side = Math.max(1, Math.min(boxW, bottom - y - below - 0.2 * u));
      cover = { x: (W - side) / 2, y, w: side, h: side };
      stripY = y + side + 0.019 * u;
      top = y + side + below;
    }
    const avail = bottom - top;
    const gutter = GUTTER * u;
    const nominal = 0.86 * trackSizeFraction(n) * u * (sf.trackScale ?? 1);

    // length, line and names, from the bottom up
    const dScale = sf.detailScale ?? 1;
    let lenSize = 0.038 * u * dScale;
    if (runtime) lenSize = Math.min(lenSize, (lenSize * boxW * 0.42) / m.width(runtime, dface, lenSize));
    const lenH = runtime ? capD * lenSize + 0.016 * u : 0;
    const nameSize = 0.0175 * u * dScale;
    const footH = lenH + lineH;
    const minFoot = Math.max(boxW * 0.42, runtime ? m.width(runtime, dface, lenSize) : 0);

    // title beside the tracklist when that leaves it big enough, else on a row of its own above it
    const tSize = (0.0665 * u * (sf.titleScale ?? 1) * 0.686) / capH;
    let stacked = n > 14;
    let tp = planTracks(m, tracks, bface, nominal, stacked ? boxW - minFoot - gutter : boxW * 0.4, avail);
    let tt = planTitle(m, title, hface, tSize, boxW);
    if (!stacked && tp.size) {
      const lh = n > 1 ? Math.min(MAX_LH, Math.max(1.35, (avail / tp.size - capB) / (n - 1))) : 1.35;
      tp = { ...tp, lh, h: (capB + (n - 1) * lh) * tp.size };
      // the title only has to keep clear of the tracks at its own height
      const numW = Math.max(...trackNumbers(tracks).map((l) => m.width(l, bface, tp.size))) + tp.size * 0.45;
      const rowW = tracks.map((t) => Math.min(tp.w, t.duration ? tp.w : numW + m.width(t.title, bface, tp.size)));
      for (let rows = 1; ; rows++) {
        tt = planTitle(m, title, hface, tSize, boxW - Math.max(...rowW.slice(0, rows)) - gutter);
        if (rows >= n || rows * lh * tp.size >= tt.h + 0.012 * u) break;
      }
      if (tt.scale < 0.6) stacked = true;
    }
    if (stacked) {
      tt = planTitle(m, title, hface, tSize, boxW);
      const room = avail - (tt.h ? tt.h + 0.028 * u : 0);
      tp = planTracks(m, tracks, bface, nominal, boxW - minFoot - gutter, Math.max(room, u * 0.02));
    }
    const footW = Math.max(minFoot, Math.min(boxW * FOOT, boxW - (tp.w ? tp.w + gutter : 0)));
    const namesRoom = avail - tt.h - footH - 0.06 * u;
    const perName = nameSize * 1.4;
    const shown = names.slice(0, Math.max(0, Math.min(10, Math.floor(namesRoom / perName))));
    const small = n > 0 && tp.size < nominal * 0.93 - 1e-9;
    const fits = avail >= tt.h + 0.03 * u + footH && (!stacked || !n || avail >= tt.h + 0.028 * u + tp.h - 1e-6);
    return { u, lineH, headCap, headH, stripH, boxX, boxW, cover, stripY, top, avail, lenSize, lenH, nameSize, perName, footW, stacked, tp, tt, shown, small, fits };
  };

  // Full width first; a long tracklist makes the whole column (cover included) a little narrower,
  // and only then does the text get smaller.
  let p = plan(1, 1);
  search: for (let k = 1; k > 0.2; k *= 0.93) {
    for (let q = 1; q > 0.785; q -= 0.02) {
      p = plan(k, q);
      if (p.fits && (!p.small || k < 0.9)) break search;
      if (wide) break;
    }
  }

  // ---- drawing
  const items: Prim[] = [];
  if (own) items.push({ type: 'rect', ...page, fill, role: 'band' });
  else {
    items.push({ type: 'bgimage', ...page, key: 'gallery-blur', fill, role: 'cover-bleed' });
    if (dk > 0) items.push({ type: 'rect', ...page, fill: '#000000', opacity: dk, role: 'band' });
  }
  const { cover, boxX, boxW, u } = p;
  const right = boxX + boxW;
  const corner = Math.min(0.5, Math.max(0, sf.corner ?? 0));
  if (sf.shadow) {
    const pad = cover.w * 0.12;
    items.push({ type: 'bgimage', x: cover.x - pad, y: cover.y - pad + cover.w * 0.02, w: cover.w + 2 * pad, h: cover.h + 2 * pad, key: `shadow:${corner.toFixed(3)}`, fill: '#000000', opacity: 0.6, role: 'band' });
  }
  items.push({ type: 'cover', ...cover, fill: input.palette[0] ?? '#888888', ...(corner ? { radius: cover.w * corner } : {}) });

  const txt = (text: string, x: number, y: number, face: string, size: number, color: string, role: string, end = false) => {
    if (!text) return;
    const width = m.width(text, face, size);
    items.push({ type: 'text', x: end ? x - width : x, y, text, face, size, fill: color, width, role });
  };

  // header
  items.push({ type: 'rect', x: boxX, y: mg, w: boxW, h: p.lineH, fill: col.topLine, role: 'rule' });
  const textTop = mg + p.lineH + 0.012 * u;
  const dateSize = (0.031 * u * (sf.detailScale ?? 1) * boxW) / Math.max(boxW, 0.7 * u);
  const dateW = date ? Math.min(boxW, m.width(date, dface, dateSize)) : 0;
  txt(ellipsize(m, date, dface, dateSize, boxW), right, textTop + capD * dateSize, dface, dateSize, col.date, 'sf-date', true);
  if (artist) {
    const room = boxW - (dateW ? dateW + 0.03 * u : 0);
    const nominal = p.headCap / capH;
    const size = Math.max(nominal * 0.34, Math.min(nominal, (nominal * room * 0.999) / m.width(artist, hface, nominal)));
    // a smaller name stays centred on the height a normal one has
    txt(ellipsize(m, artist, hface, size, room), boxX, textTop + (p.headCap + capH * size) / 2, hface, size, col.artist, 'artist');
  }
  // colour strip
  strip.forEach((c, i) => {
    const w = boxW / strip.length;
    items.push({ type: 'rect', x: boxX + i * w, y: p.stripY, w: w + (i < strip.length - 1 ? 0.01 : 0), h: p.stripH, fill: c, role: 'swatch' });
  });
  // title
  p.tt.lines.forEach((l, i) => txt(l, right, p.top + (capH + i * 1.02) * p.tt.size, hface, p.tt.size, col.title, 'title', true));
  // tracklist: starts level with the title; under the title it ends on the bottom margin
  const tracksBottom = p.stacked ? bottom : Math.min(bottom, p.top + p.tp.h);
  items.push(...drawTracks(m, tracks, bface, p.tp, boxX, tracksBottom, col.track));
  // names, line, length
  let y = bottom;
  if (runtime) txt(runtime, right, y, dface, p.lenSize, col.length, 'sf-runtime', true);
  y -= p.lenH;
  if (runtime || p.shown.length) {
    items.push({ type: 'rect', x: right - p.footW, y: y - p.lineH, w: p.footW, h: p.lineH, fill: col.line, role: 'rule' });
    y -= p.lineH + 0.03 * u;
    p.shown.forEach((name, i) => {
      txt(ellipsize(m, name, bface, p.nameSize, p.footW), right, y - (p.shown.length - 1 - i) * p.perName, bface, p.nameSize, col.track, 'credit', true);
    });
  }

  return {
    items,
    cover,
    trackBox: n ? { x: boxX, y: tracksBottom - p.tp.h, w: p.tp.w, h: p.tp.h } : zeroRect(boxX, bottom),
    footerBox: { x: right - p.footW, y: y - capB * p.nameSize, w: p.footW, h: bottom - y + capB * p.nameSize },
    fit: { cols: p.tp.cols, size: p.tp.size, truncated: p.tp.truncated, forced: p.tp.forced },
    notes: fallback.size ? { sfFallback: [...fallback] } : undefined,
  };
}
