import { deflateSync } from 'node:zlib';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { FONT_PAIRS } from '../src/config/fonts';
import { getSfType, SF_TYPES } from '../src/config/sfTypes';
import { SIZE_PRESETS } from '../src/config/sizes';
import { contrastRatio, hsl } from '../src/lib/color';
import { renderPdf } from '../src/lib/export/pdf';
import type { BgSample, Layout, Prim } from '../src/lib/layout';
import { stickerRect } from '../src/lib/layouts/extras';
import { artistLines, autoColors, deltaE, logoPath, MIN_SWATCH_DE, splitArtists, swatchColors, trackNumbers, waveHeights } from '../src/lib/layouts/spotify';
import { DEFAULT_DESIGN, type AlbumData, type Design } from '../src/lib/model';
import { buildLayout, totalRuntime } from '../src/lib/poster';
import { normalizeProject } from '../src/lib/projects';
import { boxBlur, cropToPage, extensionPixels, sampleBackground, shadowPixels } from '../src/lib/spotifyBackground';
import { parseSpotifySvg } from '../src/lib/spotify';
import { STYLE_FIELDS } from '../src/lib/styles';
import { formatLongDate } from '../src/lib/text';
import { longTracks, testFonts } from './helpers';

const PAL = ['#f2d64b', '#5b2a86', '#e9e4d8', '#1d1d3b', '#9a7fd1'];
const SAMPLE: BgSample = { text: '#2a2140', edge: '#1b1630', bottom: '#120f22', right: '#181428' };
const BACKGROUNDS = ['blur', 'full', 'fade', 'solid'] as const;
const spotify = parseSpotifySvg(`<svg viewBox="0 0 400 100"><rect x="0" y="0" width="400" height="100"/>${
  Array.from({ length: 23 }, (_, i) => `<rect x="${100 + i * 12}" y="40" width="6" height="20" rx="3"/>`).join('')
}</svg>`);

const album = (n: number, discs = false): AlbumData => ({
  title: 'A Fairly Long Album Title (Super Deluxe Edition) That Needs Two Lines Maybe',
  artist: 'YSL Records, Young Thug, Gunna and Friends',
  tracks: longTracks(n).map((t, i) => (discs ? { ...t, disc: i < n / 2 ? 1 : 2 } : t)),
  releaseDate: '2026-08-28',
  runtime: '',
  label: 'Label',
  genre: 'Hip-Hop',
  spotifyUrl: '',
});

const sf = (d: Partial<Design> = {}): Design => ({ ...DEFAULT_DESIGN, sfHead: 'equal', ...d });

type Text = Extract<Prim, { type: 'text' }>;
const texts = (l: Layout, role?: string) => l.items.filter((p): p is Text => p.type === 'text' && (!role || p.role === role));
const E = 1e-6;
const role = (p: Prim) => ('role' in p ? p.role : undefined);
const EXEMPT = new Set(['background', 'cover-bleed', 'band', 'swatch-bleed', 'texture']);

function box(p: Prim) {
  const m = testFonts();
  if (p.type === 'text') return { x: p.x, y: p.y - m.capHeight(p.face) * p.size, w: p.width, h: m.capHeight(p.face) * p.size };
  if (p.type === 'line') return { x: Math.min(p.x1, p.x2), y: Math.min(p.y1, p.y2), w: Math.abs(p.x2 - p.x1), h: Math.abs(p.y2 - p.y1) };
  return { x: p.x, y: p.y, w: p.w, h: p.h };
}
const overlaps = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) =>
  a.x < b.x + b.w - E && b.x < a.x + a.w - E && a.y < b.y + b.h - E && b.y < a.y + a.h - E;

const RIGHT_ROLES = ['artist', 'title', 'sf-date', 'sf-runtime'];

function check(l: Layout, n: number, where: 'safe' | 'trim' = 'safe', o: { left?: boolean; swap?: boolean } = {}) {
  const area = where === 'safe' ? l.safe : l.trim;
  for (const p of l.items) {
    if ('role' in p && p.role && EXEMPT.has(p.role)) continue;
    const r = box(p);
    const what = `${p.type} ${'role' in p ? p.role : ''}`;
    expect(r.x, `${what} left`).toBeGreaterThanOrEqual(area.x - E);
    expect(r.x + r.w, `${what} right`).toBeLessThanOrEqual(area.x + area.w + E);
    expect(r.y, `${what} top`).toBeGreaterThanOrEqual(area.y - E);
    expect(r.y + r.h, `${what} bottom`).toBeLessThanOrEqual(area.y + area.h + E);
  }
  expect(texts(l, 'track-title')).toHaveLength(n);
  // right column: one right edge (or one left edge when left-aligned)
  const right = texts(l).filter((t) => RIGHT_ROLES.includes(t.role));
  const edges = right.map((t) => (o.left ? t.x : t.x + t.width));
  for (const e of edges) expect(e).toBeCloseTo(edges[0], 6);
  // tracklist stays left of the right column, the swatches and the Spotify row
  const tracks = texts(l).filter((t) => t.role.startsWith('track-'));
  const rightStuff = [
    ...right.map(box),
    ...l.items.filter((p) => (p.type === 'rect' && p.role === 'swatch') || p.type === 'path' || p.type === 'spotify').map(box),
  ];
  if (tracks.length && rightStuff.length) {
    if (o.swap) {
      const minTrack = Math.min(...tracks.map((t) => t.x));
      const maxRight = Math.max(...rightStuff.map((r) => r.x + r.w));
      expect(maxRight).toBeLessThanOrEqual(minTrack + E);
    } else {
      const maxTrack = Math.max(...tracks.map((t) => t.x + t.width));
      const minRight = Math.min(...rightStuff.map((r) => r.x));
      expect(maxTrack).toBeLessThanOrEqual(minRight + E);
    }
  }
  const tb = texts(l).filter((t) => t.text).map(box);
  for (let i = 0; i < tb.length; i++) for (let j = i + 1; j < tb.length; j++) expect(overlaps(tb[i], tb[j]), `text ${i}/${j}`).toBe(false);
  // swatches: one gap-free row
  const sw = l.items.filter((p): p is Extract<Prim, { type: 'rect' }> => p.type === 'rect' && p.role === 'swatch');
  for (let i = 1; i < sw.length; i++) expect(sw[i].x).toBeLessThanOrEqual(sw[i - 1].x + sw[i - 1].w + E);
}

describe('Spotify style: config and saved designs', () => {
  it('has five poster types; anything unknown is the blurred cover', () => {
    expect(SF_TYPES.map((t) => t.id)).toEqual(['blur', 'full', 'fade', 'solid', 'gallery']);
    expect(getSfType('fade').label).toBe('Fade');
    expect(getSfType('nope').id).toBe('blur');
  });
  it('posters saved with a removed layout open in the Spotify style and lose nothing', () => {
    const saved = { ...DEFAULT_DESIGN, layoutId: 'vinyl', templateId: 'dark', fontPairId: 'bebas', sizeId: 'A4' } as Design;
    const d = normalizeProject({ id: 'x', design: saved }).design;
    expect(d).toEqual(saved);
    const draw = (x: Design) => buildLayout(testFonts(), album(12), x, PAL, null, { bgSample: SAMPLE });
    expect(draw(d)).toEqual(draw(sf({ fontPairId: 'bebas', sizeId: 'A4', sfHead: DEFAULT_DESIGN.sfHead })));
    check(draw(d), 12);
  });
  it('switching the type keeps every other setting', () => {
    const mine = sf({ sfDarken: 40, sfSwap: true, sfTitleSize: 120, sizeId: 'A3' });
    for (const t of SF_TYPES) expect({ ...mine, sfBackground: t.id }).toMatchObject({ sfDarken: 40, sfSwap: true, sfTitleSize: 120, sizeId: 'A3' });
    const sigs = SF_TYPES.map((t) => JSON.stringify(buildLayout(testFonts(), album(9), { ...mine, sfBackground: t.id }, PAL, null, { bgSample: SAMPLE }).items));
    expect(new Set(sigs).size).toBe(5);
  });
  it('old saves get the new defaults; style fields include the Spotify options', () => {
    const old = { ...DEFAULT_DESIGN } as Partial<Design>;
    const added = Object.keys(DEFAULT_DESIGN).filter((k) => k.startsWith('sf') || ['textureId', 'textureStrength', 'advisory', 'advisoryCorner', 'stickerOn', 'stickerX', 'stickerY', 'stickerSize'].includes(k)) as (keyof Design)[];
    for (const k of added) delete old[k];
    const d = normalizeProject({ id: 'x', design: old as Design }).design;
    for (const k of added) expect(d[k]).toEqual(DEFAULT_DESIGN[k]);
    expect(d).toMatchObject({ sfBackground: 'blur', sfDarken: 25, sfTitleColor: 'auto', sfSpotify: 'bars', sfShowTracks: true, advisory: false, advisoryCorner: 'tr', textureId: 'none', textureStrength: 40, stickerOn: false, stickerX: 15, stickerY: 85, stickerSize: 18 });
    for (const k of ['sfBackground', 'sfDarken', 'sfTitleColor', 'sfDetailColor', 'sfTrackColor', 'sfBarsColor', 'sfSpotify', 'sfShowTracks', 'sfShowArtist', 'sfShowDate', 'sfShowRuntime', 'sfShowSpotify', 'sfShowSwatches', 'textureId', 'textureStrength'])
      expect(STYLE_FIELDS).toContain(k);
    for (const k of ['advisory', 'advisoryCorner', 'stickerOn', 'stickerX', 'stickerY', 'stickerSize']) expect(STYLE_FIELDS).not.toContain(k);
  });
});

describe('Spotify style: every preset × font pair × track count × background', () => {
  for (const preset of SIZE_PRESETS) {
    for (const bg of BACKGROUNDS) {
      it(`${preset.id} · ${bg}`, () => {
        for (const fp of FONT_PAIRS) {
          for (const n of [0, 9, 13, 21, 39]) {
            const l = buildLayout(testFonts(), album(n), sf({ sizeId: preset.id, fontPairId: fp.id, sfBackground: bg }), PAL, null, { bgSample: SAMPLE });
            check(l, n);
            expect(texts(l, 'sf-date')[0]?.text).toBe('August 28, 2026');
            expect(l.cover.w).toBeGreaterThanOrEqual(l.cover.h - E);
          }
        }
      });
    }
  }
  it('uses 1 column up to 14 tracks, 2 above', () => {
    expect(buildLayout(testFonts(), album(14), sf(), PAL, null).trackFit.cols).toBe(1);
    expect(buildLayout(testFonts(), album(15), sf(), PAL, null).trackFit.cols).toBe(2);
  });
  it('A-ratio posters: cover edges line up with the text margins, ~89 % wide', () => {
    for (const size of ['50x70', 'A4', 'A3', 'A2', '70x100']) {
      for (const n of [9, 13, 21]) {
        const l = buildLayout(testFonts(), { ...album(n), title: 'Slime Language 3', artist: 'YSL, Young Thug' }, sf({ sizeId: size }), PAL, null, { bgSample: SAMPLE });
        const c = l.cover;
        expect(c.w / l.trim.w).toBeCloseTo(0.89, 2);
        const left = Math.min(...texts(l, 'track-number').map((t) => t.x));
        expect(left).toBeCloseTo(c.x, 6);
        const rightEdge = Math.max(...l.items.filter((p) => p.type === 'rect' && p.role === 'swatch').map((p) => box(p).x + box(p).w));
        expect(rightEdge).toBeCloseTo(c.x + c.w, 1);
        const title = texts(l, 'title').at(-1)!;
        expect(title.x + title.width).toBeCloseTo(c.x + c.w, 6);
      }
    }
  });
  it('proportions (50×70, short title): title 5 %, date 2.1 %, tracks 2.2 %, swatches 43 % × 0.2', () => {
    const short = ['all-american bitch', 'bad idea right?', 'vampire', 'lacy', 'ballad of a homeschooled girl', 'making the bed', 'logical', 'get him back!', 'love is embarrassing', 'the grudge', 'pretty isn\'t pretty', 'teenage dream'];
    const l = buildLayout(testFonts(), { ...album(0), tracks: short.map((title) => ({ title })), title: 'GUTS', artist: 'Olivia Rodrigo' }, sf({ bleedMm: 0 }), PAL, null, { bgSample: SAMPLE });
    const P = Math.min(500, 700 / Math.SQRT2);
    expect(texts(l, 'title')[0].size / P).toBeCloseTo(0.05, 3);
    expect(texts(l, 'artist')[0].size).toBeCloseTo(texts(l, 'title')[0].size, 6);
    expect(texts(l, 'sf-date')[0].size / P).toBeCloseTo(0.021, 3);
    expect(texts(l, 'track-title')[0].size / P).toBeCloseTo(0.022, 3);
    const sw = l.items.filter((p) => p.type === 'rect' && p.role === 'swatch').map(box);
    const rowW = sw.at(-1)!.x + sw.at(-1)!.w - sw[0].x;
    expect(rowW / P).toBeCloseTo(0.43, 2);
    expect(sw[0].h / rowW).toBeCloseTo(0.2, 2);
    const logo = box(l.items.find((p) => p.type === 'path' && p.role === 'sf-logo')!);
    const bars = box(l.items.find((p) => p.type === 'path' && p.role === 'sf-bars')!);
    expect((bars.x + bars.w - logo.x) / P).toBeCloseTo(0.25, 2);
    expect(texts(l, 'track-title').every((t) => !t.text.endsWith('…'))).toBe(true);
  });
  it('bottom alignment: last track baseline on the swatches\' bottom edge', () => {
    for (const n of [5, 13, 30]) {
      const l = buildLayout(testFonts(), album(n), sf(), PAL, null, { bgSample: SAMPLE });
      const sw = box(l.items.find((p) => p.type === 'rect' && p.role === 'swatch')!);
      const lastBase = Math.max(...texts(l, 'track-title').map((t) => t.y));
      expect(lastBase).toBeCloseTo(sw.y + sw.h, 6);
    }
  });
  it('blur: blurred background + darken + sharp square cover with even side margins', () => {
    const l = buildLayout(testFonts(), album(12), sf({ sizeId: '50x70', bleedMm: 3 }), PAL, null, { bgSample: SAMPLE });
    const bg = l.items.find((p) => p.type === 'bgimage');
    expect(bg).toMatchObject({ key: 'sf-blur', x: 0, y: 0, w: l.pageW, h: l.pageH });
    expect(l.items.find((p) => p.type === 'rect' && p.role === 'band')).toMatchObject({ opacity: 0.25 });
    const c = l.items.find((p) => p.type === 'cover')!;
    expect(c.x - l.trim.x).toBeCloseTo(l.trim.x + l.trim.w - (c.x + (c as { w: number }).w), 6);
    expect(l.cover).toMatchObject({ x: c.x, y: c.y });
  });
  it('full: cover across the page width at the top, stretched edge below, bottom scrim', () => {
    const l = buildLayout(testFonts(), album(12), sf({ sfBackground: 'full', bleedMm: 3 }), PAL, null, { bgSample: SAMPLE });
    expect(l.items.find((p) => p.type === 'cover')).toMatchObject({ x: 0, y: 0, w: l.pageW, h: l.pageW });
    expect(l.cover).toMatchObject({ x: 0, y: 0, w: l.pageW, h: l.pageW });
    const ext = box(l.items.find((p) => p.type === 'bgimage' && p.key.startsWith('sf-ext-v:'))!);
    expect(ext.y).toBeLessThan(l.pageW);
    expect(ext.y + ext.h).toBeCloseTo(l.pageH, 6);
    const scrimP = l.items.find((p) => p.type === 'bgimage' && p.key.startsWith('ramp-v:#000000'))!;
    expect(scrimP).toMatchObject({ opacity: 0.55 });
    expect(box(scrimP).y).toBeGreaterThan(l.pageH * 0.55);
  });
  it('fade: the gradient covers ~14 % of the page height', () => {
    const l = buildLayout(testFonts(), album(12), sf({ sfBackground: 'fade' }), PAL, null, { bgSample: SAMPLE });
    const ramp = box(l.items.find((p) => p.type === 'bgimage')!);
    expect(ramp.h / l.trim.h).toBeGreaterThan(0.11);
  });
  it('fade / solid: fill colour from the cover (darkened)', () => {
    const f = buildLayout(testFonts(), album(12), sf({ sfBackground: 'fade', sfDarken: 0 }), PAL, null, { bgSample: SAMPLE });
    expect(f.items.find((p) => p.type === 'rect' && p.role === 'band')).toMatchObject({ fill: SAMPLE.bottom });
    expect(f.items.some((p) => p.type === 'bgimage' && p.key.startsWith(`ramp-v:${SAMPLE.bottom}:`))).toBe(true);
    const s = buildLayout(testFonts(), album(12), sf({ sfBackground: 'solid', sfDarken: 0 }), PAL, null, { bgSample: SAMPLE });
    expect(s.items.find((p) => p.type === 'rect' && p.role === 'band')).toMatchObject({ fill: SAMPLE.edge });
  });
});

describe('Spotify style: show / hide switches', () => {
  const keys = ['sfShowTracks', 'sfShowArtist', 'sfShowDate', 'sfShowRuntime', 'sfShowSpotify', 'sfShowSwatches'] as const;
  it('every combination reflows inside the safe area', () => {
    for (let mask = 0; mask < 64; mask++) {
      const d: Partial<Design> = {};
      keys.forEach((k, i) => (d[k] = !!(mask & (1 << i))));
      for (const size of ['50x70', 'A4']) {
        for (const n of [0, 13, 39]) {
          const l = buildLayout(testFonts(), album(n), sf({ ...d, sizeId: size }), PAL, spotify, { bgSample: SAMPLE });
          check(l, d.sfShowTracks ? n : 0);
          expect(texts(l, 'artist').length > 0).toBe(!!d.sfShowArtist);
          expect(texts(l, 'sf-date').length > 0).toBe(!!d.sfShowDate);
          expect(texts(l, 'sf-runtime').length > 0).toBe(!!d.sfShowRuntime && n > 0);
          expect(l.items.some((p) => p.type === 'path')).toBe(!!d.sfShowSpotify);
          expect(l.items.some((p) => role(p) === 'swatch')).toBe(!!d.sfShowSwatches);
        }
      }
    }
  });
  it('without colour blocks the Spotify row drops to the bottom', () => {
    const l = buildLayout(testFonts(), album(12), sf({ sfShowSwatches: false, bleedMm: 0 }), PAL, null);
    const logo = box(l.items.find((p) => p.type === 'path')!);
    const with_ = buildLayout(testFonts(), album(12), sf({ bleedMm: 0 }), PAL, null);
    const sw = box(with_.items.find((p) => p.type === 'rect' && p.role === 'swatch')!);
    expect(logo.y + logo.h).toBeCloseTo(sw.y + sw.h, 6);
  });
  it('scannable code replaces the bars when there is a code, else bars', () => {
    const a = buildLayout(testFonts(), album(12), sf({ sfSpotify: 'code' }), PAL, spotify);
    expect(a.items.some((p) => p.type === 'spotify')).toBe(true);
    expect(a.items.some((p) => p.type === 'path')).toBe(false);
    const b = buildLayout(testFonts(), album(12), sf({ sfSpotify: 'code' }), PAL, null);
    expect(b.items.filter((p) => p.type === 'path')).toHaveLength(2);
  });
});

describe('Spotify style: extreme custom sizes', () => {
  for (const [w, h] of [[10, 200], [200, 10], [200, 40], [10, 10]] as const) {
    it(`${w}×${h} cm`, () => {
      for (const bg of BACKGROUNDS) {
        for (const n of [0, 13, 39]) {
          const l = buildLayout(testFonts(), album(n), sf({ sizeId: 'custom', customWidthCm: w, customHeightCm: h, sfBackground: bg }), PAL, null, { bgSample: SAMPLE });
          check(l, n, 'trim');
        }
      }
    });
  }
});

describe('Spotify style: text helpers', () => {
  it('formats dates as "August 28, 2026"', () => {
    for (const s of ['2026-08-28', '28 August 2026', 'August 28, 2026', '28 Aug 2026', 'Aug 28 2026', '2026-08-28T07:00:00Z'])
      expect(formatLongDate(s)).toBe('August 28, 2026');
    expect(formatLongDate('2026-08')).toBe('August 2026');
    expect(formatLongDate('2026')).toBe('2026');
    expect(formatLongDate('summer of 69')).toBe('summer of 69');
    expect(formatLongDate('2026-13-01')).toBe('2026-13-01');
    expect(formatLongDate('')).toBe('');
  });
  it('totals the running time from the tracks', () => {
    const base = album(0);
    const s = (h: number, m: number, sec: number) => ((h * 60 + m) * 60 + sec) * 1000;
    expect(totalRuntime({ ...base, tracks: [{ title: 'a', durationMs: s(1, 0, 0) }, { title: 'b', durationMs: s(1, 14, 13) }] })).toBe('2:14:13');
    expect(totalRuntime({ ...base, tracks: [{ title: 'a', durationMs: s(0, 50, 0) }, { title: 'b', durationMs: s(0, 1, 2) }] })).toBe('51:02');
    expect(totalRuntime({ ...base, runtime: '44 min' })).toBe('44 min');
  });
  it('numbers restart on disc 2, which gets its own column', () => {
    expect(trackNumbers([{ disc: 1 }, { disc: 1 }, { disc: 2 }, { disc: 2 }, { disc: 2 }])).toEqual(['1.', '2.', '1.', '2.', '3.']);
    expect(trackNumbers([{}, {}, {}])).toEqual(['1.', '2.', '3.']);
    const l = buildLayout(testFonts(), album(20, true), sf(), PAL, null);
    const nums = texts(l, 'track-number');
    expect(nums.map((t) => t.text).filter((t) => t === '1.')).toHaveLength(2);
    expect(nums[10].x).toBeGreaterThan(nums[9].x);
    expect(nums[10].text).toBe('1.');
  });
});

describe('Spotify style: bars, logo and colours', () => {
  it('bars are deterministic per album', () => {
    expect(waveHeights('YSL|Slime Season')).toEqual(waveHeights('YSL|Slime Season'));
    expect(waveHeights('YSL|Slime Season')).not.toEqual(waveHeights('Olivia|GUTS'));
    expect(waveHeights('x')).toHaveLength(36);
    const a = buildLayout(testFonts(), album(9), sf(), PAL, null);
    const b = buildLayout(testFonts(), album(9), sf(), PAL, null);
    expect(a.items.filter((p) => p.type === 'path')).toEqual(b.items.filter((p) => p.type === 'path'));
    expect(logoPath(10).match(/M/g)).toHaveLength(4);
  });
  it('auto colours reach 4.5:1 against the background for random palettes', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 400; i++) {
      const pal = Array.from({ length: 5 }, () => hsl(rnd(), rnd(), rnd()));
      const behind = hsl(rnd(), rnd(), rnd());
      const c = autoColors(pal, behind);
      for (const v of Object.values(c)) expect(contrastRatio(v, behind)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('auto title prefers a vivid readable cover colour; picks and custom colours override', () => {
    const c = autoColors(PAL, '#141022');
    expect(c.title).toBe('#f2d64b');
    const l = buildLayout(testFonts(), album(9), sf({ sfTitleColor: 'p2', sfTrackColor: '#eeddcc', sfDetailColor: 'white' }), PAL, null, { bgSample: SAMPLE });
    expect(texts(l, 'title')[0].fill).toBe('#e9e4d8');
    expect(texts(l, 'track-title')[0].fill).toBe('#eeddcc');
    expect(texts(l, 'sf-date')[0].fill).toBe('#FFFFFF');
    expect(l.notes).toBeUndefined();
  });
  it('a hard-to-read pick (< 3:1) falls back to Auto and is reported', () => {
    const l = buildLayout(testFonts(), album(9), sf({ sfTitleColor: 'p1', sfTrackColor: 'black' }), PAL, null, { bgSample: SAMPLE });
    const auto = buildLayout(testFonts(), album(9), sf(), PAL, null, { bgSample: SAMPLE });
    expect(texts(l, 'title')[0].fill).toBe(texts(auto, 'title')[0].fill);
    expect(texts(l, 'track-title')[0].fill).toBe(texts(auto, 'track-title')[0].fill);
    expect(l.notes?.sfFallback).toEqual(['title', 'track']);
  });
  it('colour blocks never vanish into the background and run dark → light', () => {
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 300; i++) {
      const behind = hsl(rnd(), rnd(), rnd());
      const pal = [behind, ...Array.from({ length: 4 }, () => hsl(rnd(), rnd(), rnd()))];
      const sw = swatchColors(pal, behind);
      expect(sw).toHaveLength(5);
      for (const c of sw) expect(deltaE(c, behind)).toBeGreaterThanOrEqual(MIN_SWATCH_DE - 1e-6);
    }
    const sorted = swatchColors(['#ffffff', '#000000', '#808080', '#ff0000', '#0000ff'], '#336699');
    expect(sorted[0]).toBe('#000000');
    expect(sorted[4]).toBe('#ffffff');
  });
  it('splits several artists onto lines, never inside a name', () => {
    expect(splitArtists('21 Savage & Metro Boomin')).toEqual(['21 Savage', 'Metro Boomin']);
    expect(splitArtists('YSL, Young Thug')).toEqual(['YSL', 'Young Thug']);
    expect(splitArtists('A x B and C feat. D')).toEqual(['A', 'B', 'C', 'D']);
    expect(splitArtists('Xavier Wulf')).toEqual(['Xavier Wulf']);
    const m = testFonts();
    const face = 'Inter-600';
    const w = m.width('Metro Boomin', face, 10) * 1.2;
    expect(artistLines(m, '21 Savage & Metro Boomin', face, 10, w)).toEqual(['21 Savage', 'Metro Boomin']);
    expect(artistLines(m, 'Drake', face, 10, w)).toEqual(['Drake']);
    const l = buildLayout(m, { ...album(9), artist: '21 Savage & Metro Boomin', title: 'Savage Mode II' }, sf({ sizeId: 'A4' }), PAL, null);
    const lines = texts(l, 'artist').map((t) => t.text);
    expect(lines.join(' / ') === '21 Savage & Metro Boomin' || lines.join(' / ') === '21 Savage / Metro Boomin').toBe(true);
  });
  it('shrinks rather than breaking a long single artist name ("Young Stoner Life")', () => {
    const m = testFonts();
    for (const sizeId of ['50x70', 'A4', '30x40']) {
      const l = buildLayout(m, { ...album(41), artist: 'Young Stoner Life & Young Thug', title: 'Slime Language 3' }, sf({ sizeId }), PAL, null);
      const lines = texts(l, 'artist').map((t) => t.text);
      for (const line of lines) expect(['Young Stoner Life', 'Young Thug', 'Young Stoner Life & Young Thug']).toContain(line);
    }
  });
});

describe('new poster defaults', () => {
  it('clean titles and remove feat. are on for new posters; saved posters keep theirs', () => {
    expect(DEFAULT_DESIGN.cleanTitles).toBe(true);
    expect(DEFAULT_DESIGN.removeFeat).toBe(true);
    const p = normalizeProject({ id: 'x', design: { ...DEFAULT_DESIGN, cleanTitles: false, removeFeat: false } });
    expect(p.design.cleanTitles).toBe(false);
    expect(p.design.removeFeat).toBe(false);
    const old = { ...DEFAULT_DESIGN } as Partial<Design>;
    delete old.removeFeat;
    expect(normalizeProject({ id: 'y', design: old as Design }).design.removeFeat).toBe(true);
  });
});

describe('cover analysis (pure)', () => {
  it('the Full image extension is the cover\'s edge colour, fading in at the top', () => {
    const w = 16;
    const data = new Uint8ClampedArray(w * w * 4);
    for (let i = 0; i < w * w; i++) data.set([40, 80, 120, 255], i * 4);
    const out = extensionPixels({ width: w, height: w, data }, 'v', 20, 40, 0.25);
    expect(Array.from(out.slice(0, 3))).toEqual([40, 80, 120]);
    expect(out[3]).toBeLessThan(20);
    expect(out[(39 * 20 + 5) * 4 + 3]).toBe(255);
    expect(out[(39 * 20 + 5) * 4]).toBe(40);
  });
  const solid = (w: number, h: number, rgb: [number, number, number]) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
    return { width: w, height: h, data };
  };
  it('samples a flat cover as its colour', () => {
    const s = sampleBackground(solid(40, 40, [200, 60, 30]), 500, 700);
    expect(s).toEqual({ text: '#c83c1e', edge: '#c83c1e', bottom: '#c83c1e', right: '#c83c1e', top: '#c83c1e' });
  });
  it('the blur keeps a flat image flat and the crop matches the page shape', () => {
    const out = boxBlur(solid(20, 10, [10, 20, 30]), 3);
    expect(Array.from(out.slice(0, 4))).toEqual([10, 20, 30, 255]);
    const c = cropToPage(1000, 1000, 500, 700);
    expect(c.w / c.h).toBeCloseTo(500 / 700);
    expect(c.h).toBe(1000);
  });
});

/** Minimal RGB PNG */
function png(w: number, h: number): Uint8Array {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 90);
  for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

describe('Spotify style PDF', () => {
  const MM = 25.4 / 72;
  const xobjects = async (bytes: Uint8Array) => {
    const page = (await PDFDocument.load(bytes)).getPage(0);
    const res = page.node.Resources()!;
    const xo = res.lookup(PDFName.of('XObject'), PDFDict);
    // distinct embedded images (one image drawn many times = many names, one object)
    const refs = new Set(xo ? xo.keys().map((k) => String(xo.get(k))) : []);
    return { page, count: refs.size };
  };
  for (const preset of SIZE_PRESETS) {
    it(`${preset.id}: page = size + bleed, background image + cover embedded`, async () => {
      const fonts = testFonts();
      const l = buildLayout(fonts, album(14), sf({ sizeId: preset.id, bleedMm: 3, advisory: true }), PAL, null, { bgSample: SAMPLE });
      const images = new Map([['sf-blur', { bytes: png(40, 56), kind: 'png' as const }]]);
      const bytes = await renderPdf(l, { bytes: png(64, 64), kind: 'png', width: 64, height: 64 }, { fontBytes: fonts.bytes, images });
      const { page, count } = await xobjects(bytes);
      expect(page.getSize().width * MM).toBeCloseTo(preset.widthMm + 6, 2);
      expect(page.getSize().height * MM).toBeCloseTo(preset.heightMm + 6, 2);
      expect(count).toBe(2);
    });
  }
  it('texture is embedded once however often it tiles; sticker drawn', async () => {
    const fonts = testFonts();
    const l = buildLayout(fonts, album(9), sf({ textureId: 'grain', textureStrength: 60, stickerOn: true, sfBackground: 'solid' }), PAL, null, { bgSample: SAMPLE, stickerAspect: 1 });
    const texture = l.items.find((p) => p.type === 'texture')!;
    expect(texture).toMatchObject({ x: 0, y: 0, w: l.pageW, h: l.pageH, blend: 'overlay' });
    const images = new Map([
      ['texture', { bytes: png(16, 16), kind: 'png' as const }],
      ['sticker', { bytes: png(16, 16), kind: 'png' as const }],
    ]);
    const bytes = await renderPdf(l, null, { fontBytes: fonts.bytes, images });
    expect((await xobjects(bytes)).count).toBe(2);
  });
});

describe('overlays on every poster type', () => {
  it('Parental Advisory badge: inside the safe area, never over text, drawn last', () => {
    const m = testFonts();
    let placed = 0;
    let total = 0;
    for (const lay of SF_TYPES) {
      for (const corner of ['tl', 'tr', 'bl', 'br'] as const) {
        for (const size of ['50x70', 'A4', '30x40']) {
          for (const n of [0, 12, 30]) {
            const l = buildLayout(m, album(n), { ...DEFAULT_DESIGN, sfBackground: lay.id, sizeId: size, advisory: true, advisoryCorner: corner, textureId: 'paper' }, PAL, null, { bgSample: SAMPLE });
            const badge = l.items.filter((p) => role(p) === 'advisory' || role(p) === 'advisory-text');
            total++;
            if (!badge.length) continue;
            placed++;
            const frame = box(badge[0]);
            expect(frame.x).toBeGreaterThanOrEqual(l.safe.x - E);
            expect(frame.y).toBeGreaterThanOrEqual(l.safe.y - E);
            expect(frame.x + frame.w).toBeLessThanOrEqual(l.safe.x + l.safe.w + E);
            expect(frame.y + frame.h).toBeLessThanOrEqual(l.safe.y + l.safe.h + E);
            for (const t of texts(l).filter((t) => t.role !== 'advisory-text')) expect(overlaps(box(t), frame), `${lay.id} ${corner} ${t.role}`).toBe(false);
            // order: … texture, then the badge on top
            const ti = l.items.findIndex((p) => p.type === 'texture');
            expect(ti).toBeLessThan(l.items.indexOf(badge[0]));
            expect(role(l.items.at(-1)!)).toBe('advisory-text');
          }
        }
      }
    }
    // it only gives up when every corner is taken by text, even at half size
    expect(placed / total).toBeGreaterThan(0.95);
  });
  it('the badge is placed in the chosen corner when that corner is free', () => {
    const l = buildLayout(testFonts(), album(12), sf({ advisory: true, advisoryCorner: 'tr', bleedMm: 0 }), PAL, null);
    const b = box(l.items.find((p) => role(p) === 'advisory')!);
    expect(b.x + b.w).toBeGreaterThan(l.trim.w * 0.8);
    expect(b.y).toBeLessThan(l.trim.h * 0.2);
  });
  it('sticker: only with an image, kept inside the trim', () => {
    expect(buildLayout(testFonts(), album(3), sf({ stickerOn: true }), PAL, null).items.some((p) => p.type === 'sticker')).toBe(false);
    const r = stickerRect(500, 700, { x: 100, y: 100, size: 30, aspect: 0.5 })!;
    expect(r).toEqual({ x: 350, y: 625, w: 150, h: 75 });
    const tall = stickerRect(500, 700, { x: 50, y: 50, size: 100, aspect: 3 })!;
    expect(tall.h).toBeCloseTo(700);
    expect(stickerRect(500, 700, { x: 50, y: 50, size: 20, aspect: 0 })).toBeNull();
  });
});

describe('Big album title, background colour and cover finish', () => {
  it('new and older posters get the big album title', () => {
    expect(DEFAULT_DESIGN.sfHead).toBe('title');
    expect(normalizeProject({ id: 'x', design: { sizeId: 'A4' } as Design }).design.sfHead).toBe('title');
    for (const k of ['sfHead', 'sfBgColor', 'sfCorners', 'sfShadow']) expect(STYLE_FIELDS).toContain(k);
  });
  it('title above the smaller artist, inside the safe area, at every size and font', () => {
    for (const preset of SIZE_PRESETS) {
      for (const fp of FONT_PAIRS) {
        for (const n of [0, 13, 39]) {
          for (const sfTitleSize of [70, 100, 150]) {
            const l = buildLayout(testFonts(), album(n), sf({ sizeId: preset.id, fontPairId: fp.id, sfHead: 'title', sfTitleSize }), PAL, spotify, { bgSample: SAMPLE });
            const t = texts(l, 'title');
            const a = texts(l, 'artist');
            expect(a[0].size).toBeLessThan(t[0].size * 0.6);
            expect(a[0].y).toBeGreaterThan(t.at(-1)!.y);
            const all = l.items.filter((p) => p.type === 'text').map(box);
            for (const b of all) {
              expect(b.x).toBeGreaterThanOrEqual(l.safe.x - E);
              expect(b.x + b.w).toBeLessThanOrEqual(l.safe.x + l.safe.w + E);
              expect(b.y + b.h).toBeLessThanOrEqual(l.safe.y + l.safe.h + E);
            }
            for (const x of [...t, ...a]) expect(overlaps(box(x), l.cover)).toBe(false);
          }
        }
      }
    }
  });
  it('a picked background colour is used as it is, and the text stays readable on it', () => {
    PAL.slice(0, 5).forEach((c, i) => {
      for (const bg of ['fade', 'solid'] as const) {
        const l = buildLayout(testFonts(), album(9), sf({ sfBackground: bg, sfBgColor: `p${i}`, sfDarken: 0 }), PAL, null, { bgSample: SAMPLE });
        expect(l.items.find((p) => p.type === 'rect' && p.role === 'band')).toMatchObject({ fill: c });
        for (const t of texts(l)) expect(contrastRatio(t.fill, c), `${c} ${t.role}`).toBeGreaterThanOrEqual(4.4);
      }
    });
    const draw = (d: Partial<Design>) => buildLayout(testFonts(), album(9), sf(d), PAL, null, { bgSample: SAMPLE }).items;
    expect(draw({ sfBackground: 'full', sfBgColor: 'p1' })).toEqual(draw({ sfBackground: 'full' }));
    expect(draw({ sfBackground: 'blur', sfBgColor: 'p1' })).not.toEqual(draw({ sfBackground: 'blur' }));
  });
  it('small text is never dim', () => {
    for (const behind of ['#050909', '#141022', '#f4f1ea', '#335544']) {
      const c = autoColors(['#050909', '#4a4e5e', '#76839f', '#b0c4e3', '#e4ecf4'], behind);
      expect(contrastRatio(c.detail, behind)).toBeGreaterThanOrEqual(contrastRatio('#FFFFFF', behind) < 7 && contrastRatio('#141414', behind) < 7 ? 4.5 : 7);
    }
  });
  it('corners and shadow: only for the types with a square cover, shadow under it', () => {
    for (const bg of BACKGROUNDS) {
      const l = buildLayout(testFonts(), album(9), sf({ sfBackground: bg, sfCorners: 'round', sfShadow: true }), PAL, null, { bgSample: SAMPLE });
      const cover = l.items.findIndex((p) => p.type === 'cover');
      const shadow = l.items.findIndex((p) => p.type === 'bgimage' && p.key.startsWith('shadow:'));
      const c = l.items[cover] as Extract<Prim, { type: 'cover' }>;
      if (bg === 'blur' || bg === 'solid') {
        expect(c.radius! / c.w).toBeCloseTo(0.07);
        expect(shadow).toBe(cover - 1);
      } else {
        expect(c.radius).toBeUndefined();
        expect(shadow).toBe(-1);
      }
    }
  });
  it('the shadow has faded out before the edge of its picture', () => {
    const n = 128;
    const px = shadowPixels(n, 0.07);
    const a = (x: number, y: number) => px[(y * n + x) * 4 + 3];
    expect(a(n / 2, n / 2)).toBe(255);
    for (let i = 0; i < n; i++) for (const v of [a(i, 0), a(0, i), a(i, n - 1), a(n - 1, i)]) expect(v).toBeLessThanOrEqual(2);
  });
});

describe('Fade: no line where the cover ends', () => {
  it('the fade is fully opaque before the cover edge and covers past it, at every size', () => {
    for (const preset of SIZE_PRESETS) {
      for (const [w, h] of [[0, 0], [100, 50]]) {
        const l = buildLayout(testFonts(), album(20), sf({ sfBackground: 'fade', ...(w ? { sizeId: 'custom', customWidthCm: w, customHeightCm: h } : { sizeId: preset.id }) }), PAL, null, { bgSample: SAMPLE });
        const c = l.items.find((p) => p.type === 'cover') as Extract<Prim, { type: 'cover' }>;
        const r = l.items.find((p) => p.type === 'bgimage') as Extract<Prim, { type: 'bgimage' }>;
        const [, dir, frac] = /^ramp-([vh]):#[0-9a-f]{6}:([\d.]+)$/i.exec(r.key)!;
        const [start, len, edge] = dir === 'v' ? [r.y, r.h, c.y + c.h] : [r.x, r.w, c.x + c.w];
        expect(start + len * Number(frac)).toBeLessThan(edge - 0.5);
        expect(start + len).toBeGreaterThan(edge + 0.5);
      }
    }
  });
});

describe('Spotify style: arrange and text options', () => {
  it('every size × option combination stays inside the safe area without overlaps', () => {
    for (const preset of SIZE_PRESETS) {
      for (const swap of [false, true]) {
        for (const left of [false, true]) {
          for (const [ts, tr, dt] of [[70, 70, 70], [150, 130, 150]]) {
            for (const n of [0, 13, 39]) {
              const d = sf({ sizeId: preset.id, sfSwap: swap, sfAlign: left ? 'left' : 'right', sfTitleSize: ts, sfTrackSize: tr, sfDetailSize: dt, sfUpperTitle: true, sfUpperTracks: true, sfTitleFont: 'bebas', sfCoverSize: 60, sfCoverPos: 'middle' });
              const l = buildLayout(testFonts(), album(n), d, PAL, spotify, { bgSample: SAMPLE });
              check(l, n, 'safe', { left, swap });
            }
          }
        }
      }
    }
  });

  it('title font, capitals and sizes are applied', () => {
    const base = buildLayout(testFonts(), album(9), sf(), PAL, null, { bgSample: SAMPLE });
    const l = buildLayout(testFonts(), album(9), sf({ sfTitleFont: 'bebas', sfUpperTitle: true, sfUpperTracks: true, sfTrackSize: 120, sfDetailSize: 130 }), PAL, null, { bgSample: SAMPLE });
    const bebas = FONT_PAIRS.find((f) => f.id === 'bebas')!.title;
    for (const t of [...texts(l, 'artist'), ...texts(l, 'title')]) {
      expect(t.face).toBe(bebas);
      expect(t.text).toBe(t.text.toUpperCase());
    }
    for (const t of texts(l, 'track-title')) expect(t.text).toBe(t.text.toUpperCase());
    expect(texts(l, 'track-title')[0].size).toBeGreaterThan(texts(base, 'track-title')[0].size * 1.1);
    expect(texts(l, 'sf-date')[0].size).toBeGreaterThan(texts(base, 'sf-date')[0].size * 1.2);
    // 'same' keeps the normal face
    expect(texts(base, 'title')[0].face).toBe(FONT_PAIRS.find((f) => f.id === DEFAULT_DESIGN.fontPairId)!.bodyBold);
  });

  it('cover size shrinks the square cover and the position moves it', () => {
    const full = buildLayout(testFonts(), album(9), sf(), PAL, null, { bgSample: SAMPLE });
    const ys: Record<string, number> = {};
    for (const pos of ['top', 'middle', 'low'] as const) {
      const l = buildLayout(testFonts(), album(9), sf({ sfCoverSize: 60, sfCoverPos: pos }), PAL, null, { bgSample: SAMPLE });
      // 60 % of the full text width (50×70: 500 − 2 × 27.5 mm margins)
      expect(l.cover.w).toBeCloseTo((l.trim.w - 2 * Math.min(l.trim.w, l.trim.h) * 0.055) * 0.6, 3);
      expect(l.cover.w).toBeLessThan(full.cover.w);
      expect(l.cover.x + l.cover.w / 2).toBeCloseTo(l.trim.x + l.trim.w / 2, 6);
      ys[pos] = l.cover.y;
    }
    expect(ys.top).toBeLessThan(ys.middle);
    expect(ys.middle).toBeLessThan(ys.low);
  });

  it('swap puts the tracklist on the right', () => {
    const l = buildLayout(testFonts(), album(9), sf({ sfSwap: true }), PAL, null, { bgSample: SAMPLE });
    const tx = Math.min(...texts(l, 'track-number').map((t) => t.x));
    const title = texts(l, 'title')[0];
    expect(title.x).toBeLessThan(tx);
  });

  it('old saves get the new defaults and the options are part of a saved style', () => {
    for (const k of ['sfTitleFont', 'sfTitleSize', 'sfTrackSize', 'sfDetailSize', 'sfUpperTitle', 'sfUpperTracks', 'sfAlign', 'sfCoverSize', 'sfCoverPos', 'sfSwap'])
      expect(STYLE_FIELDS).toContain(k);
    const d = normalizeProject({ id: 'x', design: { sizeId: 'A4' } as Design }).design;
    expect(d).toMatchObject({ sfTitleFont: 'same', sfTitleSize: 100, sfAlign: 'right', sfCoverSize: 100, sfCoverPos: 'auto', sfSwap: false });
  });
});
