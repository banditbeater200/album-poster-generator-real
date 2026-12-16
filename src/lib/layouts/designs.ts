/**
 * The layout designs other than classic (which lives in ../layout.ts). Each one returns parts in
 * trim coordinates; finishLayout adds the background and shifts everything into the bleed page.
 *
 * Full-bleed primitives (they run into the bleed on purpose and are exempt from the safe area):
 *   - cover with role 'cover-bleed' (edge, backdrop)
 *   - rect with role 'band' (backdrop overlay) and 'swatch-bleed' (edge strip, stripe)
 * Everything else stays inside the safe area.
 */
import type { Metrics } from '../fonts';
import { fitTracks, type LayoutInput, type LayoutParts, type Prim, type Rect } from '../layout';
import { circle, coverFootprint, type Frame, merge, type Section, stack, standardSections, zeroRect } from './common';

type Design = (m: Metrics, input: LayoutInput, f: Frame) => LayoutParts;

const fillOf = (input: LayoutInput) => input.palette[0] ?? '#888888';

/** Cover across the top (or down the left on wide posters), bleeding off three edges. */
export const edge: Design = (m, input, f) => {
  const { W, H, b, unit: u, margin: M, n } = f;
  const items: Prim[] = [];
  const pal = input.palette.slice(0, 5);
  const strip = u * 1.4;
  let cover: Rect;
  let box: Rect;
  if (!f.wide) {
    const coverH = Math.min(W, H * (n > 16 ? 0.44 : 0.52));
    cover = { x: -b, y: -b, w: W + 2 * b, h: coverH + b };
    const sw = (W + 2 * b) / pal.length;
    pal.forEach((c, i) => items.push({ type: 'rect', x: -b + i * sw, y: coverH, w: sw, h: strip, fill: c, role: 'swatch-bleed' }));
    const top = Math.max(f.safe, coverH + strip + u * 4);
    box = { x: M, y: top, w: W - 2 * M, h: H - M - top };
  } else {
    const coverW = Math.min(H, W * 0.45);
    cover = { x: -b, y: -b, w: coverW + b, h: H + 2 * b };
    const sh = (H + 2 * b) / pal.length;
    pal.forEach((c, i) => items.push({ type: 'rect', x: coverW, y: -b + i * sh, w: strip, h: sh, fill: c, role: 'swatch-bleed' }));
    const left = Math.max(f.safe, coverW + strip + M * 0.8);
    box = { x: left, y: M, w: W - M - left, h: H - 2 * M };
  }
  items.unshift({ type: 'cover', ...cover, fill: fillOf(input), role: 'cover-bleed' });
  const s = stack(m, input, box, u, standardSections({ title: 5.6, swatches: false, track: 1.8 }));
  return { items: [...items, ...s.items], cover: coverFootprint(cover), trackBox: s.trackBox, footerBox: s.footerBox, fit: s.fit };
};

/** Cover fills the whole page; the text sits on a solid, slightly see-through band. */
export const backdrop: Design = (m, input, f) => {
  const { W, H, b, unit: u, margin: M, n } = f;
  const page: Rect = { x: -b, y: -b, w: W + 2 * b, h: H + 2 * b };
  const items: Prim[] = [{ type: 'cover', ...page, fill: fillOf(input), role: 'cover-bleed' }];
  let box: Rect;
  if (!f.wide) {
    const bandTop = H * (n > 16 ? 0.4 : n > 0 ? 0.48 : 0.6);
    items.push({ type: 'rect', x: -b, y: bandTop, w: W + 2 * b, h: H + b - bandTop, fill: input.colors.background, opacity: 0.9, role: 'band' });
    const top = bandTop + Math.max(M * 0.7, u * 4);
    box = { x: M, y: top, w: W - 2 * M, h: H - M - top };
  } else {
    const bandLeft = W * 0.5;
    items.push({ type: 'rect', x: bandLeft, y: -b, w: W + b - bandLeft, h: H + 2 * b, fill: input.colors.background, opacity: 0.9, role: 'band' });
    const left = bandLeft + Math.max(M * 0.7, u * 4);
    box = { x: left, y: M, w: W - M - left, h: H - 2 * M };
  }
  const s = stack(m, input, box, u, standardSections({ title: 5.6, track: 1.9 }));
  // DPI: the image's square is printed as large as the page's long side (it is cropped on the short side)
  const side = Math.max(page.w, page.h);
  const cover: Rect = { x: page.x + (page.w - side) / 2, y: page.y + (page.h - side) / 2, w: side, h: side };
  return { items: [...items, ...s.items], cover, trackBox: s.trackBox, footerBox: s.footerBox, fit: s.fit };
};

/** Huge title first, then a smaller cover with the colours beside it, tracks below. */
export const bigtype: Design = (m, input, f) => {
  const { W, H, unit: u, margin: M } = f;
  let coverRect: Rect = zeroRect(M, M);
  const coverRow: Section = {
    kind: 'block',
    h: (k, w) => Math.min(w * 0.5, k * 30),
    draw: (r, k) => {
      const side = r.h;
      coverRect = { x: r.x, y: r.y, w: side, h: side };
      const out: Prim[] = [{ type: 'cover', ...coverRect, fill: fillOf(input) }];
      const pal = input.palette.slice(0, 5);
      const g = k * 0.6;
      const sq = Math.min((side - g * 4) / 5, r.w - side - k * 2);
      if (sq > 0) {
        pal.forEach((c, i) => out.push({ type: 'rect', x: r.x + side + k * 2, y: r.y + side - sq - (4 - i) * (sq + g), w: sq, h: sq, fill: c, role: 'swatch' }));
      }
      return out;
    },
  };
  const head: Section[] = [
    { kind: 'title', max: 13, min: 3, lines: 3 },
    { kind: 'gap', h: 2 },
    { kind: 'artist', max: 2.8, min: 1.2 },
    { kind: 'gap', h: 3.4 },
    coverRow,
  ];
  const tail: Section[] = [
    { kind: 'tracks', base: 1.8, min: 0.85 },
    { kind: 'gap', h: 2.6 },
    { kind: 'divider' },
    { kind: 'gap', h: 2.2 },
    { kind: 'footer' },
  ];
  if (!f.wide) {
    const s = stack(m, input, { x: M, y: M, w: W - 2 * M, h: H - 2 * M }, u, [...head, { kind: 'gap', h: 3.4 }, ...tail]);
    return { ...s, cover: coverRect };
  }
  const colW = (W - 2 * M - u * 4) / 2;
  const a = stack(m, input, { x: M, y: M, w: colW, h: H - 2 * M }, u, [...head, { kind: 'spacer' }]);
  const bb = stack(m, input, { x: M + colW + u * 4, y: M, w: colW, h: H - 2 * M }, u, tail);
  return { ...merge(a, bb), cover: coverRect };
};

/** Cover on the left with a vinyl record sliding out to the right behind it. */
export const vinyl: Design = (m, input, f) => {
  const { W, H, unit: u, margin: M, n } = f;
  const recordAt = (side: number, x: number, y: number): Prim[] => {
    const r = side * 0.47;
    const cx = x + side * 0.86;
    const cy = y + side / 2;
    const gw = Math.max(0.1, side * 0.0035);
    // the rim keeps the record visible on dark backgrounds
    const out: Prim[] = [circle(cx, cy, r, { fill: '#141414', stroke: input.colors.divider, width: gw * 2, role: 'vinyl' })];
    for (const k of [0.93, 0.85, 0.77, 0.69, 0.61, 0.53, 0.45]) {
      out.push(circle(cx, cy, r * k, { stroke: '#2e2e2e', width: gw, role: 'vinyl' }));
    }
    out.push(circle(cx, cy, r * 0.34, { fill: input.palette[1] ?? input.palette[0] ?? '#888888', role: 'vinyl' }));
    out.push(circle(cx, cy, r * 0.04, { fill: input.colors.background, role: 'vinyl' }));
    return out;
  };
  // record right edge = x + side·(0.86 + 0.47)
  const reach = 1.34;
  if (!f.wide) {
    const side = Math.max(5, Math.min((W - 2 * M) / reach, H * (n > 16 ? 0.34 : 0.42)));
    const cover: Rect = { x: M, y: M, w: side, h: side };
    const top = M + side + u * 4.5;
    const s = stack(m, input, { x: M, y: top, w: W - 2 * M, h: H - M - top }, u, standardSections({ title: 5.4, divider: true }));
    return { ...s, items: [...recordAt(side, M, M), { type: 'cover', ...cover, fill: fillOf(input) }, ...s.items], cover };
  }
  const side = Math.max(5, Math.min(H - 2 * M, (W * 0.5 - M) / reach));
  const cover: Rect = { x: M, y: (H - side) / 2, w: side, h: side };
  const left = M + side * reach + M * 0.8;
  const s = stack(m, input, { x: left, y: M, w: W - M - left, h: H - 2 * M }, u, standardSections({ title: 5.4 }));
  return { ...s, items: [...recordAt(side, cover.x, cover.y), { type: 'cover', ...cover, fill: fillOf(input) }, ...s.items], cover };
};

/** One centred axis: cover, title, dots, tracklist and footer all centred. */
export const centered: Design = (m, input, f) => {
  const { W, H, unit: u, margin: M, n } = f;
  const sections = standardSections({ title: 4.6, swatches: 'dots', track: 1.5, fitWidth: true });
  if (!f.wide) {
    const top = M * 1.2;
    const side = Math.max(5, Math.min(W * 0.58, H * (n > 16 ? 0.34 : 0.42)));
    const cover: Rect = { x: (W - side) / 2, y: top, w: side, h: side };
    const y = top + side + u * 4;
    const s = stack(m, input, { x: M, y, w: W - 2 * M, h: H - M - y }, u, sections, 'center');
    return { ...s, items: [{ type: 'cover', ...cover, fill: fillOf(input) }, ...s.items], cover };
  }
  const side = Math.max(5, Math.min(H - 2 * M, W * 0.4));
  const cover: Rect = { x: M, y: (H - side) / 2, w: side, h: side };
  const left = M + side + M;
  const s = stack(m, input, { x: left, y: M, w: W - M - left, h: H - 2 * M }, u, sections, 'center');
  return { ...s, items: [{ type: 'cover', ...cover, fill: fillOf(input) }, ...s.items], cover };
};

/** Cover in a thin keyline frame with a wide mat; small museum label bottom-left, compact tracks. */
export const gallery: Design = (m, input, f) => {
  const { W, H, unit: u, margin: M, n } = f;
  const framed = (x: number, y: number, size: number): { items: Prim[]; cover: Rect } => {
    const mat = size * 0.11;
    const cover: Rect = { x: x + mat, y: y + mat, w: size - 2 * mat, h: size - 2 * mat };
    const lw = Math.max(0.12, u * 0.07);
    const i = lw / 2; // keep the stroke inside the frame rect
    const stroke = input.colors.divider;
    const l = (x1: number, y1: number, x2: number, y2: number): Prim => ({ type: 'line', x1, y1, x2, y2, stroke, width: lw });
    return {
      cover,
      items: [
        l(x, y + i, x + size, y + i),
        l(x, y + size - i, x + size, y + size - i),
        l(x + i, y, x + i, y + size),
        l(x + size - i, y, x + size - i, y + size),
        { type: 'cover', ...cover, fill: fillOf(input) },
      ],
    };
  };
  const label: Section[] = [
    { kind: 'spacer' },
    { kind: 'title', max: 2.8, min: 1.3, lines: 3 },
    { kind: 'gap', h: 1.2 },
    { kind: 'artist', max: 1.6, min: 1 },
    { kind: 'gap', h: 1.8 },
    { kind: 'swatches', h: 0.7 },
    { kind: 'gap', h: 2 },
    { kind: 'footer', style: 'stacked' },
  ];
  const tracks: Section[] = [{ kind: 'tracks', base: 1.15, min: 0.7, bottom: true }];
  const columns = (x: number, y: number, w: number, h: number) => {
    const lw = w * 0.36;
    const g = u * 3;
    const a = stack(m, input, { x, y, w: lw, h }, u, label);
    const bb = stack(m, input, { x: x + lw + g, y, w: w - lw - g, h }, u, tracks);
    return merge(a, bb);
  };
  if (!f.wide) {
    const size = Math.max(6, Math.min(W - 2 * M * 1.5, H * (n > 16 ? 0.46 : 0.54)));
    const fr = framed((W - size) / 2, M * 1.2, size);
    const y = M * 1.2 + size + u * 5;
    const c = columns(M, y, W - 2 * M, H - M - y);
    return { ...c, items: [...fr.items, ...c.items], cover: fr.cover };
  }
  const size = Math.max(6, Math.min(H - 2 * M, W * 0.4));
  const fr = framed(M, (H - size) / 2, size);
  const x = M + size + M;
  const c = columns(x, M, W - M - x, H - 2 * M);
  return { ...c, items: [...fr.items, ...c.items], cover: fr.cover };
};

/** Tracklist first and big; cover lower right, title block lower left. */
export const tracklist: Design = (m, input, f) => {
  const { W, H, unit: u, margin: M, n } = f;
  const { fonts, colors } = input;
  const text: Section[] = [
    { kind: 'title', max: 4.4, min: 1.8, lines: 3 },
    { kind: 'gap', h: 1.6 },
    { kind: 'artist', max: 2, min: 1.1 },
    { kind: 'gap', h: 2.2 },
    { kind: 'swatches', h: 1 },
    { kind: 'spacer' },
    { kind: 'footer' },
  ];
  const lw = Math.max(0.15, u * 0.1);
  if (!f.wide) {
    const cw = W - 2 * M;
    const th = n ? (H - 2 * M) * 0.5 : 0;
    const trackBox: Rect = { x: M, y: M, w: cw, h: th };
    const tr = fitTracks(m, input.tracks, trackBox, fonts, u * 2.6, u * 0.85, colors);
    const items: Prim[] = [...tr.items];
    let y = M;
    if (n) {
      y = M + th + u * 3;
      items.push({ type: 'line', x1: M, y1: y, x2: W - M, y2: y, stroke: colors.divider, width: lw });
      y += u * 3;
    }
    const lowerH = H - M - y;
    const side = Math.max(5, Math.min(lowerH, cw * 0.46));
    const cover: Rect = { x: W - M - side, y: H - M - side, w: side, h: side };
    const s = stack(m, input, { x: M, y, w: cw - side - u * 3, h: lowerH }, u, text);
    return { items: [...items, { type: 'cover', ...cover, fill: fillOf(input) }, ...s.items], cover, trackBox, footerBox: s.footerBox, fit: tr.fit };
  }
  const ch = H - 2 * M;
  const tw = n ? (W - 2 * M) * 0.48 : 0;
  const trackBox: Rect = { x: M, y: M, w: tw, h: ch };
  const tr = fitTracks(m, input.tracks, trackBox, fonts, u * 2.6, u * 0.85, colors);
  const items: Prim[] = [...tr.items];
  let x = M;
  if (n) {
    x = M + tw + u * 3;
    items.push({ type: 'line', x1: x, y1: M, x2: x, y2: H - M, stroke: colors.divider, width: lw });
    x += u * 3;
  }
  const side = Math.max(5, Math.min(ch, (W - M - x) * 0.45));
  const cover: Rect = { x: W - M - side, y: H - M - side, w: side, h: side };
  const s = stack(m, input, { x, y: M, w: W - M - x - side - u * 3, h: ch }, u, text);
  return { items: [...items, { type: 'cover', ...cover, fill: fillOf(input) }, ...s.items], cover, trackBox, footerBox: s.footerBox, fit: tr.fit };
};

/** The five cover colours as a stripe down the left edge; cover and text to the right of it. */
export const stripe: Design = (m, input, f) => {
  const { W, H, b, unit: u, margin: M, n } = f;
  const pal = input.palette.slice(0, 5);
  const sw = Math.max(u * 3, Math.min(W, H) * 0.05);
  const sh = (H + 2 * b) / Math.max(1, pal.length);
  const items: Prim[] = pal.map((c, i) => ({ type: 'rect', x: -b, y: -b + i * sh, w: sw + b, h: sh, fill: c, role: 'swatch-bleed' }) as Prim);
  const x0 = Math.max(f.safe, sw + M);
  const cw = W - M - x0;
  const sections = standardSections({ title: 5.4, swatches: false, divider: true });
  if (!f.wide) {
    const side = Math.max(5, Math.min(cw, H * (n > 16 ? 0.36 : 0.46)));
    const cover: Rect = { x: x0, y: M, w: side, h: side };
    const top = M + side + u * 4;
    const s = stack(m, input, { x: x0, y: top, w: cw, h: H - M - top }, u, sections);
    return { ...s, items: [...items, { type: 'cover', ...cover, fill: fillOf(input) }, ...s.items], cover };
  }
  const side = Math.max(5, Math.min(H - 2 * M, cw * 0.4));
  const cover: Rect = { x: x0, y: M, w: side, h: side };
  const left = x0 + side + M;
  const s = stack(m, input, { x: left, y: M, w: W - M - left, h: H - 2 * M }, u, sections);
  return { ...s, items: [...items, { type: 'cover', ...cover, fill: fillOf(input) }, ...s.items], cover };
};

export const DESIGNS: Record<string, Design> = { edge, backdrop, bigtype, vinyl, centered, gallery, tracklist, stripe };

