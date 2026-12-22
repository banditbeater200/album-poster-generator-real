import { describe, expect, it } from 'vitest';
import { FONT_PAIRS } from '../src/config/fonts';
import { findMissingGlyphs } from '../src/lib/glyphs';
import { DEFAULT_DESIGN, type AlbumData } from '../src/lib/model';
import { buildLayout } from '../src/lib/poster';
import { testFonts } from './helpers';

const album = (title: string, artist: string): AlbumData => ({
  title,
  artist,
  tracks: [{ title: 'One More Time', durationMs: 320000 }],
  releaseDate: '12 March 2001',
  runtime: '',
  label: 'Virgin',
  genre: 'Electronic',
  spotifyUrl: '',
});

describe('findMissingGlyphs', () => {
  for (const fp of FONT_PAIRS) {
    it(`reports Japanese characters the bundled fonts can't draw · ${fp.id}`, () => {
      const m = testFonts();
      const l = buildLayout(m, album('東京', 'Daft Punk'), { ...DEFAULT_DESIGN, fontPairId: fp.id }, undefined, null);
      expect(findMissingGlyphs(l, m)).toEqual(['東', '京']);
    });

    it(`returns nothing for plain Latin text · ${fp.id}`, () => {
      const m = testFonts();
      const l = buildLayout(m, album('Discovery', 'Daft Punk'), { ...DEFAULT_DESIGN, fontPairId: fp.id }, undefined, null);
      expect(findMissingGlyphs(l, m)).toEqual([]);
    });
  }

  it('ignores whitespace and lists each character once', () => {
    const m = testFonts();
    const l = buildLayout(m, album('東 東 京', '京'), DEFAULT_DESIGN, undefined, null);
    expect(findMissingGlyphs(l, m)).toEqual(['東', '京']);
  });

  it('works with any glyph checker', () => {
    const l = buildLayout(testFonts(), album('Abc', 'X'), DEFAULT_DESIGN, undefined, null);
    expect(findMissingGlyphs(l, { hasGlyph: (_f, ch) => ch !== 'b' })).toEqual(['b']);
  });
});
