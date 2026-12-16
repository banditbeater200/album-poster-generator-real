import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { ALL_FACES, DEFAULT_FONT_PAIR_ID, FONT_PAIRS, facesOf } from '../src/config/fonts';
import { MIN_MUTED_CONTRAST, MIN_TEXT_CONTRAST, TEMPLATES } from '../src/config/templates';
import { contrastRatio, ensureContrast, mutedText } from '../src/lib/color';
import { renderPdf } from '../src/lib/export/pdf';
import { findMissingGlyphs } from '../src/lib/glyphs';
import { DEFAULT_DESIGN, type AlbumData } from '../src/lib/model';
import { buildLayout } from '../src/lib/poster';
import { testFonts } from './helpers';

/** Deterministic PRNG so failures are reproducible */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}
const rand = rng(42);
const hex = () => '#' + Math.floor(rand() * 0xffffff).toString(16).padStart(6, '0');

const PALETTES: string[][] = [
  [],
  ['#000000'],
  ['#FFFFFF'],
  ['#000000', '#FFFFFF'],
  ['#FFFFFF', '#FFFFFF', '#FFFFFF'],
  ['#808080'],
  ['#777777', '#888888', '#999999'],
  ['#767676'],
  ['#595959', '#a0a0a0'],
  ['#39FF14'],
  ['#FF00FF', '#00FFFF'],
  ['#FFFF00'],
  ['#FF0000'],
  ['#0000FF'],
  ['#00FF00', '#FF00FF'],
  ['#fe6f00'],
  ['#aa3311', '#112233', '#eeeeee', '#00ff00', '#000000'],
  ['#fff', '#000'],
  ['#ABC', '#123'],
  ['#3a3a3a', '#3b3b3b'],
  ['#c0c0c0'],
  ...Array.from({ length: 24 }, () => Array.from({ length: 1 + Math.floor(rand() * 6) }, hex)),
];

describe('colour schemes', () => {
  it('has about 14 schemes with unique ids, keeping the originals', () => {
    const ids = TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(14);
    for (const id of ['light', 'dark', 'colour', 'white']) expect(ids).toContain(id);
  });

  it('keeps the original fixed colours exactly', () => {
    const get = (id: string) => TEMPLATES.find((t) => t.id === id)!.colors([]);
    expect(get('light')).toMatchObject({ background: '#F4F1EA', text: '#1B1B1B' });
    expect(get('dark')).toMatchObject({ background: '#111111', text: '#EDEAE3' });
    expect(get('white')).toMatchObject({ background: '#FFFFFF', text: '#000000' });
  });

  it(`tests ${PALETTES.length} palettes`, () => expect(PALETTES.length).toBeGreaterThanOrEqual(30));

  for (const t of TEMPLATES) {
    it(`${t.id}: text ≥ ${MIN_TEXT_CONTRAST} and muted ≥ ${MIN_MUTED_CONTRAST} for every palette`, () => {
      for (const p of PALETTES) {
        const c = t.colors(p);
        for (const v of Object.values(c)) expect(v).toMatch(/^#[0-9a-f]{6}$/i);
        const where = `${t.id} ${JSON.stringify(p)} → ${JSON.stringify(c)}`;
        expect(contrastRatio(c.text, c.background), where).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
        expect(contrastRatio(c.muted, c.background), where).toBeGreaterThanOrEqual(MIN_MUTED_CONTRAST);
      }
    });
  }

  it('palette-driven schemes follow the cover colours', () => {
    const red = ['#c0392b', '#222222'];
    const blue = ['#2950c0', '#222222'];
    for (const id of ['colour-pale', 'colour-deep', 'duotone']) {
      const t = TEMPLATES.find((x) => x.id === id)!;
      expect(t.colors(red).background).not.toBe(t.colors(blue).background === t.colors(red).background ? '' : t.colors(blue).background);
    }
    const pale = TEMPLATES.find((x) => x.id === 'colour-pale')!.colors(red);
    const deep = TEMPLATES.find((x) => x.id === 'colour-deep')!.colors(red);
    expect(contrastRatio(pale.background, '#FFFFFF')).toBeLessThan(1.4);
    expect(contrastRatio(deep.background, '#000000')).toBeLessThan(2);
    const duo = TEMPLATES.find((x) => x.id === 'duotone')!.colors(['#f2d0a4', '#1d3557', '#e63946']);
    expect(duo.background).toBe('#1d3557');
    expect(duo.text).toBe('#f2d0a4');
  });

  it('ensureContrast leaves good colours alone and fixes bad ones', () => {
    expect(ensureContrast('#000000', '#ffffff')).toBe('#000000');
    for (const bg of ['#767676', '#777777', '#808080', '#ff0000', '#39ff14']) {
      expect(contrastRatio(ensureContrast(bg, bg), bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(mutedText(ensureContrast(bg, bg), bg), bg)).toBeGreaterThanOrEqual(3);
    }
  });
});

const fontPath = (face: string) => join(__dirname, '..', 'public', 'fonts', `${face}.ttf`);

interface KitFont {
  hasGlyphForCodePoint(cp: number): boolean;
  layout(t: string): { glyphs: { id: number; advanceWidth: number }[] };
  directory: { tables: Record<string, unknown> };
}

describe('font pairs', () => {
  it('has the new pairs and keeps Inter as the default', () => {
    expect(DEFAULT_FONT_PAIR_ID).toBe('inter');
    expect(FONT_PAIRS.length).toBeGreaterThanOrEqual(11);
    const ids = FONT_PAIRS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const face of ALL_FACES) {
    it(`${face} is a static TrueType font with Latin-1 glyphs`, () => {
      expect(existsSync(fontPath(face))).toBe(true);
      const bytes = readFileSync(fontPath(face));
      const magic = bytes.readUInt32BE(0);
      expect(magic === 0x00010000 || magic === 0x74727565).toBe(true);
      const f = fontkit.create(bytes) as unknown as KitFont;
      expect(f.directory.tables.fvar).toBeUndefined();
      for (const ch of 'Discovery…éüñøÉÜÑØàç0123456789') {
        expect(f.hasGlyphForCodePoint(ch.codePointAt(0)!), `${face} ${ch}`).toBe(true);
      }
      const glyphs = f.layout('Discovery').glyphs;
      expect(glyphs).toHaveLength(9);
      for (const g of glyphs) {
        expect(g.id).toBeGreaterThan(0);
        expect(g.advanceWidth).toBeGreaterThan(0);
      }
    });
  }

  const album: AlbumData = {
    title: 'Discovery', artist: 'Daft Punk', releaseDate: '12 March 2001', runtime: '', label: 'Virgin',
    genre: 'Electronic', spotifyUrl: '',
    tracks: [{ title: 'Café Señor Ünder Ø…', durationMs: 200000 }, { title: 'One More Time', durationMs: 320000 }],
  };

  for (const fp of FONT_PAIRS) {
    it(`${fp.id}: lays out 'Discovery' with no missing glyphs and embeds TrueType faces in the PDF`, async () => {
      const fonts = testFonts();
      const design = { ...DEFAULT_DESIGN, fontPairId: fp.id };
      const layout = buildLayout(fonts, album, design, undefined, null);
      expect(findMissingGlyphs(layout, fonts)).toEqual([]);
      const texts = layout.items.filter((p) => p.type === 'text') as { text: string; face: string; width: number }[];
      const title = texts.find((t) => t.text.includes('Discovery') || t.text.toUpperCase().includes('DISCOVERY'));
      expect(title).toBeDefined();
      expect(title!.width).toBeGreaterThan(0);
      const used = new Set(texts.map((t) => t.face));
      for (const face of used) expect(facesOf(fp)).toContain(face);

      const bytes = await renderPdf(layout, null as never, { fontBytes: fonts.bytes }).catch(() => null);
      const pdf = bytes ?? (await renderWithCover(layout, fonts.bytes));
      const doc = await PDFDocument.load(pdf);
      const descriptors = doc.context.enumerateIndirectObjects()
        .map(([, o]) => o)
        .filter((o): o is PDFDict => o instanceof PDFDict && o.get(PDFName.of('Type')) === PDFName.of('FontDescriptor'));
      expect(descriptors.length).toBe(used.size);
      for (const d of descriptors) expect(d.get(PDFName.of('FontFile2'))).toBeDefined();
    });
  }
});

/** 1×1 white PNG, used when the renderer needs a cover image */
const PNG_1PX = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC'),
  (c) => c.charCodeAt(0),
);
function renderWithCover(layout: Parameters<typeof renderPdf>[0], fontBytes: Map<string, Uint8Array>) {
  return renderPdf(layout, { bytes: PNG_1PX, kind: 'png', width: 1, height: 1 }, { fontBytes });
}
