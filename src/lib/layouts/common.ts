/**
 * Building blocks shared by the layout designs: page geometry and a vertical "stack" that places
 * title, artist, swatches, tracklist and footer inside a box and scales itself down until it fits.
 * Everything is in trim coordinates (mm, 0,0 = top-left of the trimmed poster).
 */
import type { Metrics } from '../fonts';
import {
  ellipsize,
  fitBlock,
  fitTracks,
  TRACK_LINE_HEIGHT,
  type LayoutInput,
  type Prim,
  type Rect,
  type TrackFit,
} from '../layout';

export interface Frame {
  W: number;
  H: number;
  b: number;
  safe: number;
  unit: number;
  margin: number;
  n: number;
  /** landscape-ish pages get a side-by-side arrangement */
  wide: boolean;
}

export function frame(input: LayoutInput): Frame {
  const W = input.widthMm;
  const H = input.heightMm;
  const safe = Math.min(Math.max(0, input.safeMm), Math.min(W, H) * 0.25);
  return {
    W,
    H,
    b: input.bleedMm,
    safe,
    unit: Math.min(W, H / 1.4) / 100,
    margin: Math.max(safe, Math.min(W, H) * 0.08),
    n: input.tracks.length,
    wide: W > H * 1.15,
  };
}

/** The square an image's centre crop occupies when it covers `r` (for the DPI checker). */
export function coverFootprint(r: Rect): Rect {
  if (r.w >= r.h) return r;
  return { x: r.x - (r.h - r.w) / 2, y: r.y, w: r.h, h: r.h };
}

/** circle primitive from centre + radius */
export function circle(cx: number, cy: number, r: number, o: { fill?: string; stroke?: string; width?: number; role?: string }): Prim {
  return { type: 'circle', x: cx - r, y: cy - r, w: 2 * r, h: 2 * r, ...o };
}

export const NO_FIT: TrackFit = { cols: 0, size: 0, truncated: 0, forced: false };
export const zeroRect = (x: number, y: number): Rect => ({ x, y, w: 0, h: 0 });

export type Align = 'left' | 'center';

export type Section =
  | { kind: 'gap'; h: number }
  | { kind: 'divider' }
  | { kind: 'title'; max: number; min: number; lines: number }
  | { kind: 'artist'; max: number; min: number }
  | { kind: 'swatches'; h: number; style?: 'bar' | 'dots' }
  | { kind: 'tracks'; base: number; min: number; fitWidth?: boolean; bottom?: boolean }
  | { kind: 'spacer' }
  | { kind: 'footer'; style?: 'row' | 'stacked' }
  | { kind: 'block'; h: (u: number, w: number) => number; draw: (r: Rect, u: number) => Prim[] };

export interface StackResult {
  items: Prim[];
  trackBox: Rect;
  footerBox: Rect;
  fit: TrackFit;
  /** scale applied to `unit` to make everything fit */
  k: number;
}

const TITLE_LEAD = 1.05;
const isFlex = (s: Section) => s.kind === 'tracks' || s.kind === 'spacer';

function spotifySize(input: LayoutInput, u: number, w: number, maxH: number): { w: number; h: number } | null {
  const code = input.spotify;
  if (!code) return null;
  let h = Math.min(maxH, u * 3.6);
  let cw = (h * code.viewW) / code.viewH;
  if (cw > w * 0.4) {
    cw = w * 0.4;
    h = (cw * code.viewH) / code.viewW;
  }
  return { w: cw, h };
}

function footerFields(input: LayoutInput) {
  return input.footer.filter((f) => f.value.trim());
}

/**
 * Lay `sections` out top to bottom inside `box`. At most one flexible section (tracks or spacer)
 * takes the leftover height; sections after it end at the bottom of the box. If the fixed parts
 * plus a minimal tracklist don't fit, every size is scaled down together, so nothing can overflow.
 */
export function stack(m: Metrics, input: LayoutInput, box: Rect, unit: number, sections: Section[], align: Align = 'left'): StackResult {
  const empty: StackResult = { items: [], trackBox: zeroRect(box.x, box.y), footerBox: zeroRect(box.x, box.y + box.h), fit: NO_FIT, k: 1 };
  if (box.w <= 0 || box.h <= 0) return empty;
  const { fonts, colors } = input;
  const w = box.w;
  const n = input.tracks.length;

  const measure = (s: Section, u: number): number => {
    switch (s.kind) {
      case 'gap':
        return s.h * u;
      case 'divider':
        return 0;
      case 'title': {
        const t = fitBlock(m, input.title, fonts.title, s.max * u, s.min * u, w, s.lines);
        return t.lines.length ? m.capHeight(fonts.title) * t.size + (t.lines.length - 1) * t.size * TITLE_LEAD : 0;
      }
      case 'artist': {
        const a = fitBlock(m, input.artist, fonts.bodyBold, s.max * u, s.min * u, w, 1);
        return a.lines.length ? m.capHeight(fonts.bodyBold) * a.size : 0;
      }
      case 'swatches':
        return s.h * u;
      case 'footer':
        return footerHeight(s, u);
      case 'block':
        return s.h(u, w);
      default:
        return 0;
    }
  };
  const footerHeight = (s: Extract<Section, { kind: 'footer' }>, u: number) => {
    const fields = footerFields(input);
    if (s.style === 'stacked') {
      const rows = fields.length * 1.05 * u * 1.55;
      const sp = spotifySize(input, u, w, u * 3);
      return rows + (sp ? (rows ? u * 1.2 : 0) + sp.h : 0);
    }
    const fh = fields.length ? 0.9 * u * 1.6 + 1.3 * u * 1.1 : 0;
    const sp = spotifySize(input, u, w, Math.max(fh, 2.6 * u) * 1.3);
    if (!sp) return fh;
    return align === 'center' ? sp.h + (fh ? u * 1.4 + fh : 0) : Math.max(fh, sp.h);
  };
  const flexMin = (u: number) => {
    const t = sections.find((s) => s.kind === 'tracks');
    return t && t.kind === 'tracks' && n ? Math.ceil(n / 3) * t.min * u * TRACK_LINE_HEIGHT : 0;
  };

  let k = 1;
  let heights: number[] = [];
  for (;;) {
    const u = unit * k;
    heights = sections.map((s) => (isFlex(s) ? 0 : measure(s, u)));
    const need = heights.reduce((a, h) => a + h, 0) + flexMin(u);
    if (need <= box.h + 1e-9 || k < 0.01) break;
    k *= 0.92;
  }
  const u = unit * k;
  const fixed = heights.reduce((a, h) => a + h, 0);
  const flexH = Math.max(0, box.h - fixed);

  const items: Prim[] = [];
  let trackBox = empty.trackBox;
  let footerBox = empty.footerBox;
  let fit = NO_FIT;
  const ax = (width: number, x = box.x, cw = w) => (align === 'center' ? x + (cw - width) / 2 : x);
  const text = (t: string, x: number, y: number, face: string, size: number, fill: string, role: string): Prim => ({
    type: 'text', x, y, text: t, face, size, fill, width: m.width(t, face, size), role,
  });

  let y = box.y;
  sections.forEach((s, i) => {
    const h = isFlex(s) ? flexH : heights[i];
    const r: Rect = { x: box.x, y, w, h };
    switch (s.kind) {
      case 'divider': {
        const lw = Math.max(0.15, u * 0.1);
        items.push({ type: 'line', x1: box.x, y1: y, x2: box.x + w, y2: y, stroke: colors.divider, width: lw });
        break;
      }
      case 'title': {
        const t = fitBlock(m, input.title, fonts.title, s.max * u, s.min * u, w, s.lines);
        const cap = m.capHeight(fonts.title);
        t.lines.forEach((line, j) => {
          const lw = m.width(line, fonts.title, t.size);
          items.push(text(line, ax(lw), y + cap * t.size + j * t.size * TITLE_LEAD, fonts.title, t.size, colors.text, 'title'));
        });
        break;
      }
      case 'artist': {
        const a = fitBlock(m, input.artist, fonts.bodyBold, s.max * u, s.min * u, w, 1);
        if (a.lines.length) {
          const lw = m.width(a.lines[0], fonts.bodyBold, a.size);
          items.push(text(a.lines[0], ax(lw), y + m.capHeight(fonts.bodyBold) * a.size, fonts.bodyBold, a.size, colors.text, 'artist'));
        }
        break;
      }
      case 'swatches': {
        const pal = input.palette.slice(0, 5);
        if (s.style === 'dots') {
          const d = Math.min(h, w / (pal.length * 1.5));
          const g = d * 0.5;
          const total = pal.length * d + (pal.length - 1) * g;
          const x0 = ax(total);
          pal.forEach((c, j) => items.push(circle(x0 + d / 2 + j * (d + g), y + h / 2, d / 2, { fill: c, role: 'swatch' })));
        } else {
          const g = u * 0.5;
          const sw = (w - g * 4) / 5;
          pal.forEach((c, j) => items.push({ type: 'rect', x: box.x + j * (sw + g), y, w: sw, h, fill: c, role: 'swatch' }));
        }
        break;
      }
      case 'tracks': {
        let tb = r;
        if (s.fitWidth && n) {
          const size = s.base * u;
          const pref = n <= 10 ? 1 : n <= 24 ? 2 : 3;
          const numW = m.width('00', fonts.bodyBold, size) + size * 0.8;
          let row = 0;
          for (const t of input.tracks) {
            const dw = t.duration ? m.width(t.duration, fonts.body, size) + size * 0.8 : 0;
            row = Math.max(row, numW + m.width(t.title, fonts.body, size) + dw);
          }
          const natural = pref * row + (pref - 1) * size * 2.2;
          const tw = Math.min(w, natural);
          tb = { x: box.x + (w - tw) / 2, y, w: tw, h };
        }
        const tr = fitTracks(m, input.tracks, tb, fonts, s.base * u, s.min * u, colors);
        if (s.bottom && tr.fit.cols) {
          // sit the list on the bottom of its box: shrink the box to the rows actually used
          const used = Math.min(tb.h, Math.ceil(n / tr.fit.cols) * tr.fit.size * TRACK_LINE_HEIGHT);
          const dy = tb.h - used;
          tb = { ...tb, y: tb.y + dy, h: used };
          for (const p of tr.items) if (p.type === 'text') p.y += dy;
        }
        items.push(...tr.items);
        trackBox = tb;
        fit = tr.fit;
        break;
      }
      case 'footer':
        items.push(...drawFooter(m, input, r, u, s.style ?? 'row', align));
        footerBox = r;
        break;
      case 'block':
        items.push(...s.draw(r, u));
        break;
    }
    y += h;
  });
  return { items, trackBox, footerBox, fit, k };
}

function drawFooter(m: Metrics, input: LayoutInput, r: Rect, u: number, style: 'row' | 'stacked', align: Align): Prim[] {
  const { fonts, colors } = input;
  const fields = footerFields(input);
  const items: Prim[] = [];
  const text = (t: string, x: number, y: number, face: string, size: number, fill: string, role: string): Prim => ({
    type: 'text', x, y, text: t, face, size, fill, width: m.width(t, face, size), role,
  });

  if (style === 'stacked') {
    const fl = 0.8 * u;
    const fv = 1.05 * u;
    const rowH = fv * 1.55;
    const labels = fields.map((f) => f.label.toUpperCase());
    const labelCol = Math.min(Math.max(0, ...labels.map((l) => m.width(l, fonts.bodyBold, fl))) + u * 1.2, r.w * 0.45);
    const cap = m.capHeight(fonts.body);
    fields.forEach((f, i) => {
      const base = r.y + i * rowH + (rowH + cap * fv) / 2;
      const lt = ellipsize(m, labels[i], fonts.bodyBold, fl, labelCol - u * 0.6);
      const vt = ellipsize(m, f.value, fonts.body, fv, r.w - labelCol);
      if (lt) items.push(text(lt, r.x, base, fonts.bodyBold, fl, colors.muted, 'footer-label'));
      if (vt) items.push(text(vt, r.x + labelCol, base, fonts.body, fv, colors.text, 'footer-value'));
    });
    const sp = spotifySize(input, u, r.w, u * 3);
    if (sp && input.spotify) {
      items.push({ type: 'spotify', x: r.x, y: r.y + r.h - sp.h, w: sp.w, h: sp.h, fill: colors.text, code: input.spotify });
    }
    return items;
  }

  const fl = 0.9 * u;
  const fv = 1.3 * u;
  const fh = fields.length ? fl * 1.6 + fv * 1.1 : 0;
  const bottom = r.y + r.h;
  let textW = r.w;
  const sp = spotifySize(input, u, r.w, Math.max(fh, 2.6 * u) * 1.3);
  if (sp && input.spotify) {
    if (align === 'center') {
      items.push({ type: 'spotify', x: r.x + (r.w - sp.w) / 2, y: r.y, w: sp.w, h: sp.h, fill: colors.text, code: input.spotify });
    } else {
      items.push({ type: 'spotify', x: r.x + r.w - sp.w, y: bottom - sp.h, w: sp.w, h: sp.h, fill: colors.text, code: input.spotify });
      textW = r.w - sp.w - u * 2;
    }
  }
  if (!fields.length || textW <= 0) return items;
  const gap = u * 1.4;
  const cellW = (textW - gap * (fields.length - 1)) / fields.length;
  if (cellW <= 0) return items;
  const top = bottom - fh;
  const labelBase = top + m.capHeight(fonts.bodyBold) * fl;
  const valueBase = bottom - m.descent(fonts.body) * fv;
  fields.forEach((f, i) => {
    const x = r.x + i * (cellW + gap);
    const lt = ellipsize(m, f.label.toUpperCase(), fonts.bodyBold, fl, cellW);
    const vt = ellipsize(m, f.value, fonts.body, fv, cellW);
    const lw = m.width(lt, fonts.bodyBold, fl);
    const vw = m.width(vt, fonts.body, fv);
    const cx = (tw: number) => (align === 'center' ? x + (cellW - tw) / 2 : x);
    if (lt) items.push(text(lt, cx(lw), labelBase, fonts.bodyBold, fl, colors.muted, 'footer-label'));
    if (vt) items.push(text(vt, cx(vw), valueBase, fonts.body, fv, colors.text, 'footer-value'));
  });
  return items;
}

/** The standard text block (title → artist → swatches → tracks → footer). */
export function standardSections(opts: { title?: number; divider?: boolean; swatches?: false | 'bar' | 'dots'; track?: number; fitWidth?: boolean } = {}): Section[] {
  const out: Section[] = [];
  if (opts.divider) out.push({ kind: 'divider' }, { kind: 'gap', h: 2.6 });
  out.push({ kind: 'title', max: opts.title ?? 5, min: 2.2, lines: 2 }, { kind: 'gap', h: 1.7 }, { kind: 'artist', max: 2.2, min: 1.2 });
  if (opts.swatches !== false) {
    out.push({ kind: 'gap', h: 2.4 }, { kind: 'swatches', h: opts.swatches === 'dots' ? 1.4 : 1.2, style: opts.swatches || 'bar' });
  }
  out.push(
    { kind: 'gap', h: 2.6 },
    { kind: 'tracks', base: opts.track ?? 1.6, min: 0.85, fitWidth: opts.fitWidth },
    { kind: 'gap', h: 2.6 },
    { kind: 'footer' },
  );
  return out;
}

/** Merge two stacks (e.g. left and right column) into one set of parts. */
export function merge(a: StackResult, b: StackResult): Omit<StackResult, 'k'> {
  const tracks = a.fit.cols ? a : b.fit.cols ? b : a.trackBox.h ? a : b;
  const footer = a.footerBox.h ? a : b;
  return { items: [...a.items, ...b.items], trackBox: tracks.trackBox, footerBox: footer.footerBox, fit: tracks.fit };
}
