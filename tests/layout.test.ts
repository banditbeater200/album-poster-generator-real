import { describe, expect, it } from 'vitest';
import { FONT_PAIRS } from '../src/config/fonts';
import { SIZE_PRESETS } from '../src/config/sizes';
import { TEMPLATES } from '../src/config/templates';
import type { Layout, Prim } from '../src/lib/layout';
import { DEFAULT_DESIGN, type AlbumData, type Design } from '../src/lib/model';
import { buildLayout } from '../src/lib/poster';
import { longTracks, testFonts } from './helpers';

const album = (n: number): AlbumData => ({
  title: 'A Fairly Long Album Title (Super Deluxe Edition) That Needs Two Lines Maybe',
  artist: 'The Artist Formerly Known As Somebody With A Long Name',
  tracks: longTracks(n),
  releaseDate: '12 March 2001',
  runtime: '',
  label: 'Daft Life Limited under exclusive licence to Parlophone Records Limited',
  genre: 'Electronic',
  spotifyUrl: '',
});

const texts = (l: Layout, role?: string) =>
  l.items.filter((p): p is Extract<Prim, { type: 'text' }> => p.type === 'text' && (!role || p.role === role));

function assertInside(l: Layout, role: string, box: { x: number; y: number; w: number; h: number }) {
  const m = testFonts();
  for (const t of texts(l, role)) {
    expect(t.x).toBeGreaterThanOrEqual(box.x - 1e-6);
    expect(t.x + t.width).toBeLessThanOrEqual(box.x + box.w + 1e-6);
    const top = t.y - m.capHeight(t.face) * t.size;
    expect(top).toBeGreaterThanOrEqual(box.y - 1e-6);
    expect(t.y).toBeLessThanOrEqual(box.y + box.h + 1e-6);
  }
}

const sizes: Partial<Design>[] = [
  ...SIZE_PRESETS.map((p) => ({ sizeId: p.id })),
  { sizeId: 'custom', customWidthCm: 20, customHeightCm: 100 }, // very tall
  { sizeId: 'custom', customWidthCm: 60, customHeightCm: 60 }, // square
  { sizeId: 'custom', customWidthCm: 40, customHeightCm: 45 }, // nearly square
];

describe('tracklist never overflows', () => {
  for (const s of sizes) {
    for (const fp of FONT_PAIRS) {
      it(`30 tracks · ${s.sizeId}${s.customWidthCm ? ` ${s.customWidthCm}x${s.customHeightCm}` : ''} · ${fp.id}`, () => {
        const design = { ...DEFAULT_DESIGN, ...s, fontPairId: fp.id, showDurations: true };
        const l = buildLayout(testFonts(), album(30), design, undefined, null);
        expect(texts(l, 'track-title')).toHaveLength(30);
        for (const role of ['track-title', 'track-number', 'track-duration']) assertInside(l, role, l.trackBox);
        // track box sits above the footer
        expect(l.trackBox.y + l.trackBox.h).toBeLessThanOrEqual(l.footerBox.y);
        expect(l.trackFit.cols).toBeGreaterThanOrEqual(1);
        expect(l.trackFit.cols).toBeLessThanOrEqual(3);
      });
    }
  }

  it('handles 99 tracks without overflowing', () => {
    const l = buildLayout(testFonts(), album(99), DEFAULT_DESIGN, undefined, null);
    for (const role of ['track-title', 'track-number']) assertInside(l, role, l.trackBox);
  });

  it('uses 1 column for a short album and more for a long one', () => {
    const short = buildLayout(testFonts(), { ...album(8), tracks: longTracks(8).map((t) => ({ ...t, title: 'Short' })) }, DEFAULT_DESIGN, undefined, null);
    expect(short.trackFit.cols).toBe(1);
    const long = buildLayout(testFonts(), album(30), DEFAULT_DESIGN, undefined, null);
    expect(long.trackFit.cols).toBeGreaterThanOrEqual(2);
  });
});

describe('safe area', () => {
  for (const s of sizes) {
    for (const t of TEMPLATES) {
      it(`all text and the cover stay inside the safe margin · ${s.sizeId} · ${t.id}`, () => {
        const design = { ...DEFAULT_DESIGN, ...s, templateId: t.id, safeMm: 10, bleedMm: 3 };
        const l = buildLayout(testFonts(), album(30), design, ['#aa3311', '#112233', '#eeeeee', '#00ff00', '#000000'], null);
        for (const p of l.items) {
          if (p.type === 'text' || p.type === 'cover' || p.type === 'spotify') {
            const w = p.type === 'text' ? p.width : p.w;
            expect(p.x).toBeGreaterThanOrEqual(l.safe.x - 1e-6);
            expect(p.x + w).toBeLessThanOrEqual(l.safe.x + l.safe.w + 1e-6);
            expect(p.y).toBeLessThanOrEqual(l.safe.y + l.safe.h + 1e-6);
          }
        }
        // background runs into the bleed
        const bg = l.items[0];
        expect(bg).toMatchObject({ type: 'rect', x: 0, y: 0, w: l.pageW, h: l.pageH });
        // cover is square
        expect(l.cover.w).toBeCloseTo(l.cover.h);
        // even side margins
        expect(l.cover.x - l.trim.x).toBeCloseTo(l.trim.x + l.trim.w - (l.cover.x + l.cover.w));
      });
    }
  }
});

describe('extreme custom sizes', () => {
  const extremes: [number, number][] = [
    [200, 40],
    [200, 10],
    [10, 200],
    [40, 200],
    [200, 200],
    [10, 10],
    [200, 100],
  ];
  for (const [w, h] of extremes) {
    for (const n of [0, 12, 30]) {
      it(`${w}×${h} cm · ${n} tracks stays inside the safe area without overlaps`, () => {
        const m = testFonts();
        const design = { ...DEFAULT_DESIGN, sizeId: 'custom', customWidthCm: w, customHeightCm: h, showDurations: true };
        const l = buildLayout(m, album(n), design, ['#aa3311', '#112233', '#eeeeee', '#00ff00', '#000000'], null);
        const s = l.safe;
        expect(s.w).toBeGreaterThan(0);
        expect(s.h).toBeGreaterThan(0);
        for (const p of l.items) {
          if (p.type === 'text') {
            expect(p.x).toBeGreaterThanOrEqual(s.x - 1e-6);
            expect(p.x + p.width).toBeLessThanOrEqual(s.x + s.w + 1e-6);
            expect(p.y - m.capHeight(p.face) * p.size).toBeGreaterThanOrEqual(s.y - 1e-6);
            expect(p.y).toBeLessThanOrEqual(s.y + s.h + 1e-6);
          } else if (p.type === 'line') {
            expect(Math.min(p.x1, p.x2)).toBeGreaterThanOrEqual(s.x - 1e-6);
            expect(Math.max(p.x1, p.x2)).toBeLessThanOrEqual(s.x + s.w + 1e-6);
            expect(p.y1).toBeGreaterThanOrEqual(s.y - 1e-6);
            expect(p.y1).toBeLessThanOrEqual(s.y + s.h + 1e-6);
          } else if (!(p.type === 'rect' && p.role === 'background')) {
            expect(p.x).toBeGreaterThanOrEqual(s.x - 1e-6);
            expect(p.x + p.w).toBeLessThanOrEqual(s.x + s.w + 1e-6);
            expect(p.y).toBeGreaterThanOrEqual(s.y - 1e-6);
            expect(p.y + p.h).toBeLessThanOrEqual(s.y + s.h + 1e-6);
          }
        }
        // stacking order: cover, then the text block, then tracks, then the footer — no overlaps
        const coverBottom = l.cover.y + l.cover.h;
        const below = l.items.filter((p) => p.type !== 'cover' && !(p.type === 'rect' && p.role === 'background'));
        for (const p of below) {
          const top = p.type === 'line' ? p.y1 : p.type === 'text' ? p.y - m.capHeight(p.face) * p.size : p.y;
          expect(top).toBeGreaterThanOrEqual(coverBottom - 1e-6);
        }
        expect(l.trackBox.y).toBeGreaterThanOrEqual(coverBottom - 1e-6);
        expect(l.trackBox.y + l.trackBox.h).toBeLessThanOrEqual(l.footerBox.y + 1e-6);
        expect(l.footerBox.y + l.footerBox.h).toBeLessThanOrEqual(s.y + s.h + 1e-6);
        for (const sw of l.items.filter((p) => p.type === 'rect' && p.role === 'swatch')) {
          if (sw.type === 'rect') expect(sw.y + sw.h).toBeLessThanOrEqual(l.footerBox.y + 1e-6);
        }
        // the existing tracklist guarantees
        expect(texts(l, 'track-title')).toHaveLength(n);
        for (const role of ['track-title', 'track-number', 'track-duration']) assertInside(l, role, l.trackBox);
        if (n) expect(l.trackBox.h).toBeGreaterThan(0);
      });
    }
  }
});

describe('scaling', () => {
  it('scales proportionally between sizes with the same ratio', () => {
    const a = buildLayout(testFonts(), album(12), { ...DEFAULT_DESIGN, sizeId: 'A3', safeMm: 0, bleedMm: 0 }, undefined, null);
    const b = buildLayout(testFonts(), album(12), { ...DEFAULT_DESIGN, sizeId: 'A2', safeMm: 0, bleedMm: 0 }, undefined, null);
    const k = 420 / 297;
    expect(b.cover.w / a.cover.w).toBeCloseTo(k, 2);
    expect(b.trackFit.size / a.trackFit.size).toBeCloseTo(k, 1);
  });
});
