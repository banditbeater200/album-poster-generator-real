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

/** What changes when a type is picked: Gallery brings its own font, unless another font was chosen. */
export function typePatch(d: Pick<Design, 'fontPairId'>, id: SfType['id']): Partial<Design> {
  if (id === 'gallery' && d.fontPairId === DEFAULT_FONT_PAIR_ID) return { sfBackground: id, fontPairId: GALLERY_FONT };
  if (id !== 'gallery' && d.fontPairId === GALLERY_FONT) return { sfBackground: id, fontPairId: DEFAULT_FONT_PAIR_ID };
  return { sfBackground: id };
}

/** Anything unknown counts as the first type (blurred cover). */
export function getSfType(id: string): SfType {
  return SF_TYPES.find((t) => t.id === id) ?? SF_TYPES[0];
}
