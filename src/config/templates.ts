import { bestTextColor, hexToRgb, mix, muted, rgbToHsl } from '../lib/color';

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

function fromBgFg(background: string, text: string): TemplateColors {
  return { background, text, muted: mix(text, background, 0.42), divider: mix(text, background, 0.25) };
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

export const TEMPLATES: Template[] = [
  { id: 'light', label: 'Light', colors: () => fromBgFg('#F4F1EA', '#1B1B1B') },
  { id: 'dark', label: 'Dark', colors: () => fromBgFg('#111111', '#EDEAE3') },
  {
    id: 'colour',
    label: 'Colour-match',
    colors: (palette) => {
      const bg = muted(pickBackgroundColour(palette));
      return fromBgFg(bg, bestTextColor(bg));
    },
  },
  { id: 'white', label: 'Pure white', colors: () => fromBgFg('#FFFFFF', '#000000') },
];

export const DEFAULT_TEMPLATE_ID = 'light';

export function getTemplate(id: string): Template {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];
}
