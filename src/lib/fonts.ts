import fontkit from '@pdf-lib/fontkit';

/**
 * Text measurement shared by the layout engine and every renderer.
 * Widths are computed from the real TTF files with fontkit, the same library pdf-lib uses
 * to embed them, so line breaks and shrink-to-fit decisions are identical in preview and PDF.
 */
export interface Metrics {
  /** width in mm of `text` set at `size` mm */
  width(text: string, face: string, size: number): number;
  /** cap height as a fraction of font size */
  capHeight(face: string): number;
  /** descender depth (positive) as a fraction of font size */
  descent(face: string): number;
}

interface FontkitFont {
  unitsPerEm: number;
  capHeight: number;
  descent: number;
  ascent: number;
  layout(text: string): { glyphs: { advanceWidth: number }[] };
  hasGlyphForCodePoint(codePoint: number): boolean;
}

export class FontRegistry implements Metrics {
  private fonts = new Map<string, FontkitFont>();
  readonly bytes = new Map<string, Uint8Array>();
  private cache = new Map<string, number>();

  add(face: string, data: Uint8Array): void {
    this.bytes.set(face, data);
    this.fonts.set(face, fontkit.create(data) as unknown as FontkitFont);
  }

  has(face: string): boolean {
    return this.fonts.has(face);
  }

  private font(face: string): FontkitFont {
    const f = this.fonts.get(face);
    if (!f) throw new Error(`Font not loaded: ${face}`);
    return f;
  }

  width(text: string, face: string, size: number): number {
    if (!text) return 0;
    const key = face + '\u0000' + text;
    let units = this.cache.get(key);
    if (units === undefined) {
      const f = this.font(face);
      // Same measure as pdf-lib's widthOfTextAtSize: sum of advances, no kerning
      units = f.layout(text).glyphs.reduce((s, g) => s + g.advanceWidth, 0) / f.unitsPerEm;
      if (this.cache.size > 20000) this.cache.clear();
      this.cache.set(key, units);
    }
    return units * size;
  }

  /** true when the face has a real glyph (not .notdef) for the first code point of `char` */
  hasGlyph(face: string, char: string): boolean {
    const cp = char.codePointAt(0);
    if (cp === undefined) return true;
    return this.font(face).hasGlyphForCodePoint(cp);
  }

  capHeight(face: string): number {
    const f = this.font(face);
    return (f.capHeight || f.ascent * 0.7) / f.unitsPerEm;
  }

  descent(face: string): number {
    const f = this.font(face);
    return Math.abs(f.descent) / f.unitsPerEm;
  }
}

/** Browser loader: fetches TTFs from /public/fonts and registers them with the page too. */
const loading = new Map<string, Promise<void>>();

export function fontUrl(face: string): string {
  return `${import.meta.env.BASE_URL}fonts/${face}.ttf`;
}

export function loadFaces(registry: FontRegistry, faces: string[]): Promise<void> {
  return Promise.all(
    faces.map((face) => {
      if (registry.has(face)) return Promise.resolve();
      let p = loading.get(face);
      if (!p) {
        p = (async () => {
          const res = await fetch(fontUrl(face));
          if (!res.ok) throw new Error(`Could not load font ${face} (HTTP ${res.status})`);
          const buf = new Uint8Array(await res.arrayBuffer());
          registry.add(face, buf);
          // Make the same face available to SVG preview and canvas export
          if (typeof FontFace !== 'undefined' && typeof document !== 'undefined') {
            const ff = new FontFace(face, buf);
            await ff.load();
            document.fonts.add(ff);
          }
        })();
        loading.set(face, p);
        p.catch(() => loading.delete(face));
      }
      return p;
    }),
  ).then(() => undefined);
}

export const fontRegistry = new FontRegistry();
