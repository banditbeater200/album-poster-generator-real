/**
 * Overlays any layout can carry: the Parental Advisory badge, the user's sticker and a texture.
 * Badge and sticker are placed in trim coordinates; the texture covers the whole page (bleed too).
 * Draw order (bottom → top): layout, sticker, texture, badge.
 */
import type { Metrics } from '../fonts';
import type { LayoutInput, Prim, Rect } from '../layout';

/** Faces the badge uses; they must be loaded before laying out a poster with the badge on. */
export const ADVISORY_FACES = { big: 'Anton-400', small: 'Inter-800' } as const;

type Corner = 'tl' | 'tr' | 'bl' | 'br';

/** The classic black-and-white badge as plain primitives (real text in the PDF). */
export function advisoryBadge(m: Metrics, r: Rect): Prim[] {
  const { x, y, w, h } = r;
  const t = h * 0.05;
  const barH = h * 0.2;
  const iw = w - 2 * t;
  const out: Prim[] = [
    { type: 'rect', x, y, w, h, fill: '#000000', role: 'advisory' },
    { type: 'rect', x: x + t, y: y + t, w: iw, h: barH, fill: '#FFFFFF', role: 'advisory' },
    { type: 'rect', x: x + t, y: y + h - t - barH, w: iw, h: barH, fill: '#FFFFFF', role: 'advisory' },
  ];
  const line = (text: string, face: string, top: number, boxH: number, fill: string, fillH: number, fillW: number) => {
    const cap = m.capHeight(face);
    const w1 = m.width(text, face, 1);
    const size = Math.min((boxH * fillH) / cap, (iw * fillW) / w1);
    const tw = w1 * size;
    out.push({ type: 'text', x: x + t + (iw - tw) / 2, y: top + (boxH + cap * size) / 2, text, face, size, fill, width: m.width(text, face, size), role: 'advisory-text' });
  };
  line('PARENTAL', ADVISORY_FACES.small, y + t, barH, '#000000', 0.62, 0.8);
  const midTop = y + t + barH;
  line('ADVISORY', ADVISORY_FACES.big, midTop, h - 2 * t - 2 * barH, '#FFFFFF', 0.78, 0.94);
  line('EXPLICIT CONTENT', ADVISORY_FACES.small, y + h - t - barH, barH, '#000000', 0.55, 0.9);
  return out;
}

const OBSTACLE_ROLES = new Set(['swatch', 'sf-logo', 'sf-bars']);

function obstacles(m: Metrics, items: Prim[]): Rect[] {
  const out: Rect[] = [];
  for (const p of items) {
    if (p.type === 'text') {
      const cap = m.capHeight(p.face) * p.size;
      out.push({ x: p.x, y: p.y - cap, w: p.width, h: cap + m.descent(p.face) * p.size });
    } else if (p.type === 'line') {
      out.push({ x: Math.min(p.x1, p.x2) - p.width, y: Math.min(p.y1, p.y2) - p.width, w: Math.abs(p.x2 - p.x1) + 2 * p.width, h: Math.abs(p.y2 - p.y1) + 2 * p.width });
    } else if (p.type === 'spotify' || ((p.type === 'rect' || p.type === 'circle' || p.type === 'path') && p.role && OBSTACLE_ROLES.has(p.role))) {
      out.push({ x: p.x, y: p.y, w: p.w, h: p.h });
    }
  }
  return out;
}

const hit = (a: Rect, b: Rect, pad: number) =>
  a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

/**
 * Badge rect in the chosen corner, inside the safe area. If it would touch any text (or swatches,
 * Spotify code, dividers) it shrinks, then tries the other corners; null if nowhere is free.
 * With `on` the corners are those of that rect (the cover) instead of the page's.
 */
export function placeAdvisory(m: Metrics, input: LayoutInput, safe: number, items: Prim[], corner: Corner, on?: Rect): Rect | null {
  const W = input.widthMm;
  const H = input.heightMm;
  const short = Math.min(W, H);
  const baseW = Math.min(W * 0.09, short * 0.22);
  const inset = Math.max(safe, short * 0.055) + short * 0.02;
  const obs = obstacles(m, items);
  const pad = short * 0.01;
  const flipV: Record<Corner, Corner> = { tl: 'bl', tr: 'br', bl: 'tl', br: 'tr' };
  const flipH: Record<Corner, Corner> = { tl: 'tr', tr: 'tl', bl: 'br', br: 'bl' };
  if (on) {
    const w = Math.min(baseW, on.w * 0.2);
    const h = w * 0.62;
    const ins = on.w * 0.03;
    return { x: corner[1] === 'l' ? on.x + ins : on.x + on.w - ins - w, y: corner[0] === 't' ? on.y + ins : on.y + on.h - ins - h, w, h };
  }
  const order = [corner, flipH[corner], flipV[corner], flipH[flipV[corner]]];
  for (const c of order) {
    for (const k of [1, 0.8, 0.65, 0.5]) {
      const w = baseW * k;
      const h = w * 0.62;
      const ins = Math.min(inset, (W - w) / 2, (H - h) / 2);
      if (ins < safe - 1e-9) continue;
      const r: Rect = { x: c[1] === 'l' ? ins : W - ins - w, y: c[0] === 't' ? ins : H - ins - h, w, h };
      if (!obs.some((o) => hit(r, o, pad))) return r;
    }
  }
  return null;
}

/** The sticker's rect: centre at (x %, y %) of the trim, width size % of the trim width, kept inside the trim. */
export function stickerRect(W: number, H: number, s: { x: number; y: number; size: number; aspect: number }): Rect | null {
  if (!(s.aspect > 0) || !Number.isFinite(s.aspect)) return null;
  let w = (Math.min(100, Math.max(1, Number(s.size) || 18)) / 100) * W;
  let h = w * s.aspect;
  if (h > H) {
    h = H;
    w = h / s.aspect;
  }
  const cx = (Math.min(100, Math.max(0, Number(s.x) || 0)) / 100) * W;
  const cy = (Math.min(100, Math.max(0, Number(s.y) || 0)) / 100) * H;
  return { x: Math.min(W - w, Math.max(0, cx - w / 2)), y: Math.min(H - h, Math.max(0, cy - h / 2)), w, h };
}
