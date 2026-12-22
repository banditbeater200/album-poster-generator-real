/**
 * Font pairs. Every face is a static TTF in /public/fonts (OFL licensed),
 * so the exact same file is used for the preview, the PNG/JPG and the embedded PDF font.
 */
export interface FontPair {
  id: string;
  label: string;
  /** Face used for the album title */
  title: string;
  /** Regular body face (track titles, footer values) */
  body: string;
  /** Bold body face (artist, track numbers, footer labels) */
  bodyBold: string;
}

export const FONT_PAIRS: FontPair[] = [
  { id: 'inter', label: 'Inter — clean sans', title: 'Inter-800', body: 'Inter-400', bodyBold: 'Inter-600' },
  {
    id: 'montserrat',
    label: 'Montserrat — geometric',
    title: 'Montserrat-800',
    body: 'Montserrat-400',
    bodyBold: 'Montserrat-600',
  },
  {
    id: 'playfair',
    label: 'Playfair + Source Sans — editorial',
    title: 'PlayfairDisplay-800',
    body: 'SourceSans3-400',
    bodyBold: 'SourceSans3-600',
  },
  {
    id: 'space',
    label: 'Space Grotesk + Mono — technical',
    title: 'SpaceGrotesk-700',
    body: 'SpaceMono-400',
    bodyBold: 'SpaceMono-700',
  },
  {
    id: 'bebas',
    label: 'Bebas Neue + Work Sans — bold caps',
    title: 'BebasNeue-400',
    body: 'WorkSans-400',
    bodyBold: 'WorkSans-600',
  },
  {
    id: 'crimson',
    label: 'Crimson Text — classic serif',
    title: 'CrimsonText-700',
    body: 'CrimsonText-400',
    bodyBold: 'CrimsonText-600',
  },
  {
    id: 'dmserif',
    label: 'DM Serif + Work Sans — elegant',
    title: 'DMSerifDisplay-400',
    body: 'WorkSans-400',
    bodyBold: 'WorkSans-600',
  },
  {
    id: 'abril',
    label: 'Abril Fatface + Source Sans — high-contrast',
    title: 'AbrilFatface-400',
    body: 'SourceSans3-400',
    bodyBold: 'SourceSans3-600',
  },
  {
    id: 'anton',
    label: 'Anton + Inter — condensed poster',
    title: 'Anton-400',
    body: 'Inter-400',
    bodyBold: 'Inter-600',
  },
  {
    id: 'krona',
    label: 'Krona One + Montserrat — wide modern',
    title: 'KronaOne-400',
    body: 'Montserrat-400',
    bodyBold: 'Montserrat-600',
  },
  {
    id: 'archivo',
    label: 'Archivo Expanded + Montserrat — wide and heavy',
    title: 'ArchivoExpanded-900',
    body: 'Montserrat-400',
    bodyBold: 'Montserrat-600',
  },
  {
    id: 'courier',
    label: 'Courier Prime — typewriter',
    title: 'CourierPrime-700',
    body: 'CourierPrime-400',
    bodyBold: 'CourierPrime-700',
  },
  {
    id: 'sniglet',
    label: 'Sniglet — rounded & friendly',
    title: 'Sniglet-800',
    body: 'Sniglet-400',
    bodyBold: 'Sniglet-800',
  },
];

export const DEFAULT_FONT_PAIR_ID = 'inter';

export function getFontPair(id: string): FontPair {
  return FONT_PAIRS.find((f) => f.id === id) ?? FONT_PAIRS[0];
}

/** All distinct face ids used by any pair. */
export const ALL_FACES: string[] = Array.from(
  new Set(FONT_PAIRS.flatMap((p) => [p.title, p.body, p.bodyBold])),
);

export function facesOf(pair: FontPair): string[] {
  return Array.from(new Set([pair.title, pair.body, pair.bodyBold]));
}
