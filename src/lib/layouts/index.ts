import type { Metrics } from '../fonts';
import { finishLayout, type Layout, type LayoutInput } from '../layout';
import { frame } from './common';
import { advisoryBadge, placeAdvisory, stickerRect } from './extras';
import { galleryStyle } from './gallery';
import { spotifyStyle } from './spotify';

/** Lay the poster out in the Spotify style (or its Gallery arrangement), plus overlays. */
export function layoutWith(m: Metrics, input: LayoutInput): Layout {
  const f = frame(input);
  const safe = f.safe;
  const gallery = input.sf?.background === 'gallery';
  const parts = gallery ? galleryStyle(m, input, f) : spotifyStyle(m, input, f);
  const ex = input.extras;
  if (!ex?.advisory && !ex?.sticker && !ex?.texture) return finishLayout(input, safe, parts);

  const items = [...parts.items];
  const s = ex.sticker ? stickerRect(input.widthMm, input.heightMm, ex.sticker) : null;
  if (s) items.push({ type: 'sticker', ...s, role: 'sticker' });
  const badgeAt = ex.advisory ? placeAdvisory(m, input, safe, parts.items, ex.advisory.corner, gallery ? parts.cover : undefined) : null;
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
