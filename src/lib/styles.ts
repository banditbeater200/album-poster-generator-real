import { LAYOUTS } from '../config/layouts';
import { DEFAULT_DESIGN, type Design } from './model';
import type { KeyValue } from './projects';

/** The parts of a Design that make up a "series style". Everything else (advisory badge, sticker) stays per poster. */
export const STYLE_FIELDS = [
  'layoutId',
  'templateId',
  'fontPairId',
  'sizeId',
  'customWidthCm',
  'customHeightCm',
  'bleedMm',
  'safeMm',
  'cleanTitles',
  'removeFeat',
  'showDurations',
  'sfBackground',
  'sfDarken',
  'sfTitleColor',
  'sfDetailColor',
  'sfTrackColor',
  'sfBarsColor',
  'sfSpotify',
  'sfShowTracks',
  'sfShowArtist',
  'sfShowDate',
  'sfShowRuntime',
  'sfShowSpotify',
  'sfShowSwatches',
  'sfTitleFont',
  'sfTitleSize',
  'sfTrackSize',
  'sfDetailSize',
  'sfUpperTitle',
  'sfUpperTracks',
  'sfAlign',
  'sfCoverSize',
  'sfCoverPos',
  'sfSwap',
  'textureId',
  'textureStrength',
] as const satisfies readonly (keyof Design)[];

export type StyleFields = Pick<Design, (typeof STYLE_FIELDS)[number]>;

export interface StylePreset extends StyleFields {
  id: string;
  name: string;
}

export const STYLES_KEY = 'apg:styles:v1';

export function styleFrom(design: Design, name: string, id: string): StylePreset {
  const s = { id, name } as StylePreset;
  for (const k of STYLE_FIELDS) (s as unknown as Record<string, unknown>)[k] = design[k];
  return s;
}

export function applyStyle(design: Design, style: Partial<StyleFields>): Design {
  const out = { ...design };
  for (const k of STYLE_FIELDS) if (style[k] !== undefined) (out as unknown as Record<string, unknown>)[k] = style[k];
  return out;
}

export function readStyles(kv: KeyValue): StylePreset[] {
  try {
    const raw = JSON.parse(kv.getItem(STYLES_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string') : [];
  } catch {
    return [];
  }
}

export function writeStyles(kv: KeyValue, list: StylePreset[]): void {
  kv.setItem(STYLES_KEY, JSON.stringify(list));
}

/** Size and margins: ready-made styles leave these alone so a poster keeps its own paper size. */
const SIZE_FIELDS: readonly string[] = ['sizeId', 'customWidthCm', 'customHeightCm', 'bleedMm', 'safeMm'];

/** A built-in style: only the look (layout, colours, fonts, options), never the paper size. */
export interface ReadyStyle extends Partial<StyleFields> {
  id: string;
  name: string;
}

function ready(id: string, name: string, patch: Partial<Design>): ReadyStyle {
  const s = { id: `ready:${id}`, name } as ReadyStyle;
  const base = { ...DEFAULT_DESIGN, ...patch };
  for (const k of STYLE_FIELDS) if (!SIZE_FIELDS.includes(k)) (s as unknown as Record<string, unknown>)[k] = base[k];
  return s;
}

/** Ready-made styles, always in the style lists: one per layout, plus a few Spotify-style looks. */
export const READY_STYLES: ReadyStyle[] = [
  ready('spotify', 'Spotify style — blurred cover', { layoutId: 'spotify', sfBackground: 'blur' }),
  ready('spotify-full', 'Spotify style — full image', { layoutId: 'spotify', sfBackground: 'full' }),
  ready('spotify-fade', 'Spotify style — fade', { layoutId: 'spotify', sfBackground: 'fade' }),
  ready('spotify-solid', 'Spotify style — solid colour', { layoutId: 'spotify', sfBackground: 'solid' }),
  ...LAYOUTS.filter((l) => l.id !== 'spotify').map((l) => ready(l.id, l.label, { layoutId: l.id })),
];

export function isReadyStyle(id: string): boolean {
  return id.startsWith('ready:');
}
