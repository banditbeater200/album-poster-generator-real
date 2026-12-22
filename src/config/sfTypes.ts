import type { Design } from '../lib/model';

/** The four kinds of Spotify style poster: what fills the page behind the text. */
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
];

/** Anything unknown counts as the first type (blurred cover). */
export function getSfType(id: string): SfType {
  return SF_TYPES.find((t) => t.id === id) ?? SF_TYPES[0];
}
