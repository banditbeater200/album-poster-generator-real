import type { Design } from '../lib/model';
import { DEFAULT_FONT_PAIR_ID } from './fonts';

/** The kinds of Spotify style poster: what fills the page behind the text. */
export interface SfType {
  id: Design['sfBackground'];
  label: string;
  description: string;
}

export const SF_TYPES: SfType[] = [
  { id: 'blur', label: 'Blurred cover', description: 'The cover on top of a soft, blurred copy of itself. Works for every album.' },
  { id: 'full', label: 'Full image', description: 'The cover fills the whole poster, with the text on top of it.' },
  { id: 'fade', label: 'Fade', description: 'The cover runs edge to edge and melts into a solid colour.' },
  { id: 'solid', label: 'Solid colour', description: 'The cover on a plain colour taken from its own edge.' },
  { id: 'gallery', label: 'Gallery', description: 'Artist on top, a colour strip under the cover, a wide heavy title and the band members.' },
];

/** The font Gallery is designed for */
const GALLERY_FONT = 'archivo';

const NORMAL_DARKEN = 25;
const GALLERY_DARKEN = 8;

/**
 * What changes when a type is picked: Gallery always starts with its own font and a brighter
 * background (both can be changed afterwards); leaving it goes back to the normal ones, or to
 * `fontBefore` when that is known.
 */
export function typePatch(d: Pick<Design, 'fontPairId' | 'sfBackground' | 'sfDarken'>, id: SfType['id'], fontBefore?: string | null): Partial<Design> {
  const was = d.sfBackground === 'gallery';
  if (id === 'gallery' && !was)
    return { sfBackground: id, fontPairId: GALLERY_FONT, sfTitleFont: 'same', ...(d.sfDarken === NORMAL_DARKEN ? { sfDarken: GALLERY_DARKEN } : {}) };
  if (id !== 'gallery' && was)
    return {
      sfBackground: id,
      ...(d.fontPairId === GALLERY_FONT ? { fontPairId: fontBefore || DEFAULT_FONT_PAIR_ID } : {}),
      ...(d.sfDarken === GALLERY_DARKEN ? { sfDarken: NORMAL_DARKEN } : {}),
    };
  return { sfBackground: id };
}

/** Anything unknown counts as the first type (blurred cover). */
export function getSfType(id: string): SfType {
  return SF_TYPES.find((t) => t.id === id) ?? SF_TYPES[0];
}
