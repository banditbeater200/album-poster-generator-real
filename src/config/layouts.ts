/**
 * Poster layouts. Every layout prints the same content (cover, title, artist, 5 palette colours,
 * numbered tracklist, footer, optional Spotify code); only the arrangement differs.
 * The drawing code for each id lives in src/lib/layouts/.
 */
export interface LayoutInfo {
  id: string;
  label: string;
  description: string;
}

export const LAYOUTS: LayoutInfo[] = [
  { id: 'classic', label: 'Classic', description: 'Centred square cover, text block underneath.' },
  {
    id: 'spotify',
    label: 'Spotify style',
    description: 'Cover art with a matching background; tracklist left, title right, Spotify bars and colour blocks.',
  },
  { id: 'edge', label: 'Edge', description: 'Cover runs edge to edge across the top, colour strip below it.' },
  { id: 'backdrop', label: 'Backdrop', description: 'Cover fills the whole poster; text sits on a solid band.' },
  { id: 'bigtype', label: 'Big type', description: 'Huge title at the top, smaller cover and colours below.' },
  { id: 'vinyl', label: 'Vinyl', description: 'Cover with a vinyl record sliding out from behind it.' },
  { id: 'centered', label: 'Centred', description: 'Everything centred on one axis, colour dots.' },
  { id: 'gallery', label: 'Gallery', description: 'Framed cover with a wide mat and a small museum label.' },
  { id: 'tracklist', label: 'Tracklist', description: 'Big tracklist first; cover and title below.' },
  { id: 'stripe', label: 'Stripe', description: 'The 5 cover colours as a stripe down the left edge.' },
];

export const DEFAULT_LAYOUT_ID = 'classic';

export function getLayout(id: string): LayoutInfo {
  return LAYOUTS.find((l) => l.id === id) ?? LAYOUTS[0];
}
