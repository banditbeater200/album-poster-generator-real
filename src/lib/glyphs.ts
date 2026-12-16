import type { Layout } from './layout';

export interface GlyphChecker {
  hasGlyph(face: string, char: string): boolean;
}

/**
 * Characters in the layout's text that the bundled font used for them can't draw.
 * The preview shows such characters through the browser's font fallback, but the PDF
 * prints an empty box, so the app warns about them. Unique, in order of appearance,
 * whitespace ignored.
 */
export function findMissingGlyphs(layout: Layout, m: GlyphChecker): string[] {
  const missing = new Set<string>();
  for (const p of layout.items) {
    if (p.type !== 'text') continue;
    for (const ch of p.text) {
      if (/\s/u.test(ch) || missing.has(ch)) continue;
      if (!m.hasGlyph(p.face, ch)) missing.add(ch);
    }
  }
  return [...missing];
}
