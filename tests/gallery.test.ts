import { describe, expect, it } from 'vitest';
import { FONT_PAIRS } from '../src/config/fonts';
import { typePatch } from '../src/config/sfTypes';
import { SIZE_PRESETS } from '../src/config/sizes';
import { contrastRatio, mix } from '../src/lib/color';
import type { BgSample, Layout, Prim } from '../src/lib/layout';
import { type AlbumData, DEFAULT_DESIGN, type Design } from '../src/lib/model';
import { darkenForWhite } from '../src/lib/layouts/gallery';
import { buildLayout, requiredFaces } from '../src/lib/poster';
import { membersIn } from '../src/lib/sources/musicbrainz';
import { longTracks, testFonts } from './helpers';

const PAL = ['#0b0c0c', '#e9eceb', '#7d8a86', '#4a5451', '#b9bfbe'];
const SAMPLE: BgSample = { text: '#5b6562', edge: '#101212', bottom: '#4a5451', right: '#4a5451', top: '#0b0c0c' };
const NAMES = 'Abe Cunningham\nChino Moreno\nFrank Delgado\nSergio Vega\nStephen Carpenter';
const album = (n: number, d: Partial<AlbumData> = {}): AlbumData => ({
  title: 'Diamond Eyes', artist: 'Deftones', tracks: longTracks(n), releaseDate: '2010-05-04', runtime: '41:22', label: '', genre: '', spotifyUrl: '', credits: NAMES, ...d,
});
const design = (d: Partial<Design> = {}): Design => ({ ...DEFAULT_DESIGN, ...typePatch(DEFAULT_DESIGN, 'gallery'), ...d });
const make = (a: AlbumData, d: Partial<Design> = {}) => buildLayout(testFonts(), a, design(d), PAL, null, { bgSample: SAMPLE });

type Text = Extract<Prim, { type: 'text' }>;
const texts = (l: Layout, role?: string) => l.items.filter((p): p is Text => p.type === 'text' && (!role || p.role === role));
const rects = (l: Layout, role: string) => l.items.filter((p): p is Extract<Prim, { type: 'rect' }> => p.type === 'rect' && p.role === role);
const E = 1e-6;
const box = (p: Exclude<Prim, { type: 'line' }>) => {
  if (p.type !== 'text') return { x: p.x, y: p.y, w: p.w, h: p.h };
  const cap = testFonts().capHeight(p.face) * p.size;
  return { x: p.x, y: p.y - cap, w: p.width, h: cap };
};
type Box = ReturnType<typeof box>;
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w - E && b.x < a.x + a.w - E && a.y < b.y + b.h - E && b.y < a.y + a.h - E;

/** Everything inside the safe area and nothing on top of anything else (cover, strip, lines, text). */
function problems(l: Layout): string[] {
  const parts = l.items
    .filter((p): p is Exclude<Prim, { type: 'line' }> => p.type !== 'line' && !['background', 'band', 'cover-bleed'].includes(('role' in p && p.role) || ''))
    .map((p) => ({ what: `${p.type} ${('role' in p && p.role) || ''} ${p.type === 'text' ? p.text : ''}`, swatch: 'role' in p && p.role === 'swatch', b: box(p) }));
  const out: string[] = [];
  for (const { what, b } of parts)
    if (b.x < l.safe.x - E || b.y < l.safe.y - E || b.x + b.w > l.safe.x + l.safe.w + E || b.y + b.h > l.safe.y + l.safe.h + E) out.push(`${what}: outside`);
  for (let i = 0; i < parts.length; i++)
    for (let j = i + 1; j < parts.length; j++)
      if (!(parts[i].swatch && parts[j].swatch) && overlaps(parts[i].b, parts[j].b)) out.push(`${parts[i].what} × ${parts[j].what}`);
  return out;
}

describe('Gallery', () => {
  it('has the parts in the right places', () => {
    const l = make(album(12), { sizeId: '50x70' });
    const [topLine, bottomLine] = rects(l, 'rule');
    const strip = rects(l, 'swatch');
    const [artist] = texts(l, 'artist');
    const [date] = texts(l, 'sf-date');
    const title = texts(l, 'title');
    const [len] = texts(l, 'sf-runtime');
    const left = topLine.x;
    const right = topLine.x + topLine.w;
    expect(artist).toMatchObject({ text: 'DEFTONES', x: left, face: 'ArchivoExpanded-900' });
    expect(date.text).toBe('MAY 4, 2010');
    expect(date.x + date.width).toBeCloseTo(right);
    expect(title.map((t) => t.text).join(' ')).toBe('DIAMOND EYES');
    expect(title[0].size).toBeGreaterThan(artist.size);
    for (const t of title) expect(t.x + t.width).toBeCloseTo(right);
    expect(len.text).toBe('ALBUM LENGTH 41:22');
    expect(texts(l, 'credit').map((t) => t.text)).toEqual(NAMES.toUpperCase().split('\n'));
    // top to bottom
    const order = [topLine.y, artist.y, l.cover.y, strip[0].y, title[0].y, texts(l, 'credit')[0].y, bottomLine.y, len.y];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // the cover, strip and line share their edges
    for (const [x, r] of [[l.cover.x, l.cover.x + l.cover.w], [strip[0].x, strip[4].x + strip[4].w]]) {
      expect(x).toBeCloseTo(left);
      expect(r).toBeCloseTo(right);
    }
    // strip runs light → dark
    expect(contrastRatio(strip[0].fill, '#000000')).toBeGreaterThan(contrastRatio(strip[4].fill, '#000000'));
  });

  it('nothing overlaps or leaves the safe area: every size and track count', () => {
    for (const p of SIZE_PRESETS)
      for (const n of [0, 1, 7, 12, 14, 15, 24, 41, 60]) {
        const l = make(album(n), { sizeId: p.id });
        expect(problems(l), `${p.id} ${n}`).toEqual([]);
        expect(texts(l, 'track-title')).toHaveLength(n);
      }
  });

  it('… every font, long and short names, big text, custom shapes', () => {
    const albums = [
      album(13, { title: 'Random Access Memories', artist: 'Daft Punk', credits: '' }),
      album(41, { title: 'Slime Language 3', artist: 'Young Stoner Life & Young Thug' }),
      album(10, { title: 'The Rise and Fall of Ziggy Stardust and the Spiders from Mars', artist: 'David Bowie', credits: undefined }),
      album(18, { title: 'Supercalifragilisticexpialidocious', credits: longTracks(15).map((t) => t.title).join('\n') }),
      album(9, { title: 'X', artist: '', releaseDate: '', runtime: '' }),
    ];
    const shapes: Partial<Design>[] = [
      { sizeId: '50x70' },
      { sizeId: 'custom', customWidthCm: 70, customHeightCm: 50 },
      { sizeId: 'custom', customWidthCm: 50, customHeightCm: 50 },
    ];
    for (const fp of FONT_PAIRS)
      for (const a of albums)
        for (const s of shapes)
          for (const big of [{}, { sfTitleSize: 150, sfTrackSize: 130, sfDetailSize: 150 }])
            expect(problems(make(a, { ...s, ...big, fontPairId: fp.id })), `${fp.id} ${a.title} ${JSON.stringify({ ...s, ...big })}`).toEqual([]);
  });

  it('uses the blurred cover, or one plain colour when a background is picked, with readable text', () => {
    expect(make(album(12)).items.some((p) => p.type === 'bgimage' && p.key === 'gallery-blur')).toBe(true);
    for (const [bg, fill] of [['white', '#FFFFFF'], ['p2', PAL[2]], ['black', '#000000']]) {
      const l = make(album(12), { sfBgColor: bg, sfDarken: 0 });
      expect(l.items.some((p) => p.type === 'bgimage')).toBe(false);
      expect(rects(l, 'band')[0].fill.toLowerCase()).toBe(fill.toLowerCase());
      for (const t of texts(l)) expect(contrastRatio(t.fill, fill), `${bg} ${t.role}`).toBeGreaterThanOrEqual(4.4);
    }
  });

  it('darkens only the blurred covers that need it, and long artist names are not cut', () => {
    expect(darkenForWhite('#5b6562')).toBe(0);
    expect(darkenForWhite('#f0f0ee')).toBe(0);
    expect(darkenForWhite('#918a68')).toBeGreaterThan(0);
    for (const c of ['#111111', '#5b6562', '#918a68', '#b5ad8c', '#d8d2c0', '#f4f1ea']) {
      const l = buildLayout(testFonts(), album(12), design(), PAL, null, { bgSample: { ...SAMPLE, text: c, top: c } });
      const dark = rects(l, 'band')[0]?.opacity ?? 0;
      const track = texts(l, 'track-title')[0].fill;
      expect(contrastRatio(track, mix(c, '#000000', dark)), c).toBeGreaterThanOrEqual(4.4);
    }
    expect(texts(make(album(41, { artist: 'Young Stoner Life & Young Thug' })), 'artist')[0].text).toBe('YOUNG STONER LIFE & YOUNG THUG');
  });

  it('brings its own font and a brighter background, and gives the old ones back', () => {
    const from = { ...DEFAULT_DESIGN, fontPairId: 'anton' };
    const g = { ...from, ...typePatch(from, 'gallery') };
    expect(g).toMatchObject({ fontPairId: 'archivo', sfTitleFont: 'same', sfDarken: 0 });
    expect({ ...g, ...typePatch(g, 'fade', 'anton') }).toEqual({ ...from, sfBackground: 'fade' });
    expect(typePatch(g, 'blur').fontPairId).toBe('inter');
    expect(typePatch({ ...g, fontPairId: 'krona', sfDarken: 40 }, 'blur', 'anton')).toEqual({ sfBackground: 'blur' });
    expect(typePatch({ ...g, fontPairId: 'krona' }, 'gallery')).toEqual({ sfBackground: 'gallery' });
    expect(requiredFaces(design())).toEqual(expect.arrayContaining(['ArchivoExpanded-900', 'Montserrat-400', 'BebasNeue-400']));
  });

  it('switches and hidden parts work', () => {
    const l = make(album(12), { sfShowArtist: false, sfShowDate: false, sfShowRuntime: false, sfShowTracks: false, sfShowSwatches: false });
    expect(texts(l).map((t) => t.role).filter((r) => r !== 'title' && r !== 'credit')).toEqual([]);
    expect(rects(l, 'swatch')).toEqual([]);
    expect(problems(l)).toEqual([]);
  });
});

describe('band members', () => {
  const rel = (name: string, begin: string | null, end: string | null = null, ended = !!end) => ({ type: 'member of band', direction: 'backward', begin, end, ended, artist: { name } });
  const all = [rel('Chi Cheng', '1988', '2008'), rel('Sergio Vega', '2009', '2021'), rel('Chino Moreno', '1988'), rel('Chino Moreno', '1988'), rel('Unknown', null, null, true)];
  it('are the ones in the band in the release year', () => {
    expect(membersIn(all, 2010)).toEqual(['Chino Moreno', 'Sergio Vega']);
    expect(membersIn(all, 1995)).toEqual(['Chi Cheng', 'Chino Moreno']);
    expect(membersIn(all)).toEqual(['Chino Moreno']);
    expect(membersIn([{ ...rel('X', '1990'), type: 'tribute' }], 2000)).toEqual([]);
  });
});
