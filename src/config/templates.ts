import {
  bestTextColor,
  contrastRatio,
  ensureContrast,
  hexLuminance,
  hexToRgb,
  hsl,
  mix,
  muted,
  mutedText,
  rgbToHex,
  rgbToHsl,
} from '../lib/color';

export interface TemplateColors {
  background: string;
  text: string;
  /** Secondary text (footer labels, durations) */
  muted: string;
  divider: string;
}

export interface Template {
  id: string;
  label: string;
  colors: (palette: string[]) => TemplateColors;
}

/** Minimum WCAG contrast of the main text and the muted text against the background. */
export const MIN_TEXT_CONTRAST = 4.5;
export const MIN_MUTED_CONTRAST = 3;

/**
 * Background + text → full colour set. Colours that already meet the contrast minimums are
 * kept exactly; only failing ones are nudged (text towards black/white, muted back towards text).
 */
function fromBgFg(background: string, preferredText: string): TemplateColors {
  const text = ensureContrast(preferredText, background, MIN_TEXT_CONTRAST);
  const m = mix(text, background, 0.42);
  return {
    background,
    text,
    muted: contrastRatio(m, background) >= MIN_MUTED_CONTRAST ? m : mutedText(text, background, 0.42, MIN_MUTED_CONTRAST),
    divider: mix(text, background, 0.25),
  };
}

/** The most common colour, unless it is near-grey/black/white and a more colourful one exists. */
export function pickBackgroundColour(palette: string[]): string {
  if (!palette.length) return '#808080';
  const sat = (hex: string) => {
    const [, s, l] = rgbToHsl(hexToRgb(hex));
    return l < 0.08 || l > 0.94 ? 0 : s;
  };
  if (sat(palette[0]) >= 0.18) return palette[0];
  return palette.find((c) => sat(c) >= 0.18) ?? palette[0];
}

/** Hue and (capped) saturation of the main cover colour; greys stay grey. */
function mainHue(palette: string[], maxSat: number): [number, number] {
  const [h, s] = rgbToHsl(hexToRgb(pickBackgroundColour(palette)));
  return [h, Math.min(s, maxSat)];
}

const fixed = (id: string, label: string, bg: string, fg: string): Template => ({
  id,
  label,
  colors: () => fromBgFg(bg, fg),
});

export const TEMPLATES: Template[] = [
  fixed('light', 'Light', '#F4F1EA', '#1B1B1B'),
  fixed('dark', 'Dark', '#111111', '#EDEAE3'),
  {
    id: 'colour',
    label: 'Colour-match',
    colors: (palette) => {
      const bg = muted(pickBackgroundColour(palette));
      return fromBgFg(bg, bestTextColor(bg));
    },
  },
  fixed('white', 'Pure white', '#FFFFFF', '#000000'),
  fixed('cream', 'Cream', '#F3E9D2', '#2B2118'),
  fixed('sand', 'Sand', '#E4D5B7', '#33281A'),
  fixed('blush', 'Blush', '#F4DCD6', '#3B1F24'),
  fixed('sage', 'Sage', '#CBD5C0', '#1F2A1C'),
  fixed('terracotta', 'Terracotta', '#9C4221', '#FBF1E6'),
  fixed('charcoal', 'Charcoal', '#2E2E30', '#F0EEE9'),
  fixed('navy', 'Navy', '#14213D', '#F4EBD9'),
  fixed('forest', 'Forest', '#1F3A2E', '#EDE6D3'),
  fixed('midnight', 'Midnight', '#0D1B2A', '#E0E1DD'),
  {
    id: 'colour-pale',
    label: 'Colour-match pale',
    colors: (palette) => {
      const [h, s] = mainHue(palette, 0.55);
      return fromBgFg(hsl(h, s, 0.91), hsl(h, Math.min(s, 0.45), 0.14));
    },
  },
  {
    id: 'colour-deep',
    label: 'Colour-match deep',
    colors: (palette) => {
      const [h, s] = mainHue(palette, 0.6);
      return fromBgFg(hsl(h, s, 0.15), hsl(h, Math.min(s, 0.3), 0.93));
    },
  },
  {
    id: 'duotone',
    label: 'Duotone',
    colors: (palette) => {
      if (!palette.length) return fromBgFg('#141414', '#F5F3EE');
      const cols = palette.map((c) => rgbToHex(hexToRgb(c)));
      const bg = cols.reduce((a, b) => (hexLuminance(b) < hexLuminance(a) ? b : a));
      const fg = cols.reduce((a, b) => (contrastRatio(b, bg) > contrastRatio(a, bg) ? b : a));
      return fromBgFg(bg, fg);
    },
  },
];

export const DEFAULT_TEMPLATE_ID = 'light';

export function getTemplate(id: string): Template {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];
}
