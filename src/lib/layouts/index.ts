import { getLayout } from '../../config/layouts';
import type { Metrics } from '../fonts';
import { classicParts, finishLayout, type Layout, type LayoutInput, type LayoutParts } from '../layout';
import { frame } from './common';
import { DESIGNS } from './designs';
import { advisoryBadge, placeAdvisory, stickerRect } from './extras';
import { spotifyStyle } from './spotify';

const ALL: Record<string, (typeof DESIGNS)[string]> = { ...DESIGNS, spotify: spotifyStyle };

/** Lay the poster out with the design named by `input.layoutId` (classic when unknown), plus overlays. */
export function layoutWith(m: Metrics, input: LayoutInput): Layout {
  const id = getLayout(input.layoutId ?? 'classic').id;
  const design = ALL[id];
  let safe: number;
  let parts: LayoutParts;
  if (design) {
    const f = frame(input);
    safe = f.safe;
    parts = design(m, input, f);
  } else {
    const c = classicParts(m, input);
    safe = c.safe;
    parts = c.parts;
  }
  const ex = input.extras;
  if (!ex?.advisory && !ex?.sticker && !ex?.texture) return finishLayout(input, safe, parts);

  const items = [...parts.items];
  const s = ex.sticker ? stickerRect(input.widthMm, input.heightMm, ex.sticker) : null;
  if (s) items.push({ type: 'sticker', ...s, role: 'sticker' });
  const badgeAt = ex.advisory ? placeAdvisory(m, input, safe, parts.items, ex.advisory.corner) : null;
  const layout = finishLayout(input, safe, { ...parts, items });
  if (ex.texture && ex.texture.opacity > 0) {
    layout.items.push({ type: 'texture', x: 0, y: 0, w: layout.pageW, h: layout.pageH, ...ex.texture, role: 'texture' });
  }
  if (badgeAt) {
    const b = layout.bleed;
    for (const p of advisoryBadge(m, badgeAt)) layout.items.push(p.type === 'line' ? p : { ...p, x: p.x + b, y: p.y + b });
  }
  return layout;
}
