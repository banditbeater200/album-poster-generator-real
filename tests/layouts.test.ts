import { describe, expect, it } from 'vitest';
import { FONT_PAIRS } from '../src/config/fonts';
import { getLayout, LAYOUTS } from '../src/config/layouts';
import { SIZE_PRESETS } from '../src/config/sizes';
import { renderPdf } from '../src/lib/export/pdf';
import type { Layout, Prim } from '../src/lib/layout';
import { DEFAULT_DESIGN, type AlbumData, type Design } from '../src/lib/model';
import { buildLayout } from '../src/lib/poster';
import { normalizeProject } from '../src/lib/projects';
import { parseSpotifySvg } from '../src/lib/spotify';
import { STYLE_FIELDS } from '../src/lib/styles';
import { longTracks, testFonts } from './helpers';

const PAL = ['#aa3311', '#112233', '#eeeeee', '#00ff00', '#000000'];
const spotify = parseSpotifySvg(`<svg viewBox="0 0 400 100"><rect x="0" y="0" width="400" height="100"/>${
  Array.from({ length: 23 }, (_, i) => `<rect x="${100 + i * 12}" y="40" width="6" height="20" rx="3"/>`).join('')
}</svg>`);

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

type Text = Extract<Prim, { type: 'text' }>;
const texts = (l: Layout, role?: string) => l.items.filter((p): p is Text => p.type === 'text' && (!role || p.role === role));

/** Intentionally full-bleed primitives (documented in src/lib/layouts/designs.ts) */
const BLEED_ROLES = new Set(['background', 'cover-bleed', 'band', 'swatch-bleed']);
const E = 1e-6;

function box(p: Prim, m = testFonts()) {
  switch (p.type) {
    case 'text':
      return { x: p.x, y: p.y - m.capHeight(p.face) * p.size, w: p.width, h: m.capHeight(p.face) * p.size };
    case 'line':
      return { x: Math.min(p.x1, p.x2), y: Math.min(p.y1, p.y2), w: Math.abs(p.x2 - p.x1), h: Math.abs(p.y2 - p.y1) };
    default:
      return { x: p.x, y: p.y, w: p.w, h: p.h };
  }
}

function check(l: Layout, n: number, where: 'safe' | 'trim' = 'safe') {
  const m = testFonts();
  const area = where === 'safe' ? l.safe : l.trim;
  for (const p of l.items) {
    if ('role' in p && p.role && BLEED_ROLES.has(p.role)) continue;
    const r = box(p, m);
    expect(r.x, `${p.type} ${'role' in p ? p.role : ''} left`).toBeGreaterThanOrEqual(area.x - E);
    expect(r.x + r.w, `${p.type} ${'role' in p ? p.role : ''} right`).toBeLessThanOrEqual(area.x + area.w + E);
    expect(r.y, `${p.type} ${'role' in p ? p.role : ''} top`).toBeGreaterThanOrEqual(area.y - E);
    expect(r.y + r.h, `${p.type} ${'role' in p ? p.role : ''} bottom`).toBeLessThanOrEqual(area.y + area.h + E);
  }
  // every track is drawn and stays inside its box
  expect(texts(l, 'track-title')).toHaveLength(n);
  for (const t of texts(l).filter((t) => t.role.startsWith('track-'))) {
    const r = box(t, m);
    expect(r.x).toBeGreaterThanOrEqual(l.trackBox.x - E);
    expect(r.x + r.w).toBeLessThanOrEqual(l.trackBox.x + l.trackBox.w + E);
    expect(r.y).toBeGreaterThanOrEqual(l.trackBox.y - E);
    expect(t.y).toBeLessThanOrEqual(l.trackBox.y + l.trackBox.h + E);
  }
  // no two text items overlap (cap-height boxes)
  const tb = texts(l).filter((t) => t.text).map((t) => box(t, m));
  for (let i = 0; i < tb.length; i++) {
    for (let j = i + 1; j < tb.length; j++) {
      const a = tb[i];
      const b = tb[j];
      const overlap = a.x < b.x + b.w - E && b.x < a.x + a.w - E && a.y < b.y + b.h - E && b.y < a.y + a.h - E;
      expect(overlap, `text ${i} overlaps ${j}`).toBe(false);
    }
  }
}

describe('layout config', () => {
  it('has at least 8 layouts with unique ids, classic first', () => {
    expect(LAYOUTS.length).toBeGreaterThanOrEqual(8);
    expect(new Set(LAYOUTS.map((l) => l.id)).size).toBe(LAYOUTS.length);
    expect(LAYOUTS[0].id).toBe('classic');
    for (const id of ['classic', 'edge', 'backdrop', 'bigtype', 'vinyl', 'centered', 'gallery', 'tracklist']) {
      expect(getLayout(id).id).toBe(id);
    }
  });
  it('falls back to classic', () => {
    expect(getLayout('nope').id).toBe('classic');
    const a = buildLayout(testFonts(), album(12), { ...DEFAULT_DESIGN, layoutId: 'nope' }, PAL, null);
    const b = buildLayout(testFonts(), album(12), { ...DEFAULT_DESIGN, layoutId: 'classic' }, PAL, null);
    expect(a).toEqual(b);
  });
  it('is part of the design, saved styles and old saves', () => {
    expect(DEFAULT_DESIGN.layoutId).toBe('classic');
    expect(STYLE_FIELDS).toContain('layoutId');
    const old = { ...DEFAULT_DESIGN } as Partial<Design>;
    delete old.layoutId;
    const p = normalizeProject({ id: 'x', design: old as Design });
    expect(p.design.layoutId).toBe('classic');
  });
  it('layouts differ from each other', () => {
    const sigs = LAYOUTS.map((l) => {
      const lay = buildLayout(testFonts(), album(12), { ...DEFAULT_DESIGN, layoutId: l.id }, PAL, null);
      return JSON.stringify([lay.cover, texts(lay, 'title')[0]?.x, texts(lay, 'title')[0]?.y]);
    });
    expect(new Set(sigs).size).toBe(LAYOUTS.length);
  });
});

describe('every layout × preset × font pair × track count', () => {
  for (const lay of LAYOUTS) {
    for (const preset of SIZE_PRESETS) {
      it(`${lay.id} · ${preset.id}`, () => {
        for (const fp of FONT_PAIRS) {
          for (const n of [0, 12, 30]) {
            const design = { ...DEFAULT_DESIGN, layoutId: lay.id, sizeId: preset.id, fontPairId: fp.id, showDurations: true };
            const l = buildLayout(testFonts(), album(n), design, PAL, n === 12 ? spotify : null);
            check(l, n);
            expect(l.items[0]).toMatchObject({ type: 'rect', x: 0, y: 0, w: l.pageW, h: l.pageH, role: 'background' });
            expect(l.cover.w).toBeGreaterThan(0);
            expect(l.cover.w).toBeGreaterThanOrEqual(l.cover.h - E);
          }
        }
      });
    }
  }
});

describe('cover rect for the DPI checker', () => {
  const at = (id: string) => buildLayout(testFonts(), album(12), { ...DEFAULT_DESIGN, layoutId: id, sizeId: '50x70', bleedMm: 3 }, PAL, null);
  it('backdrop: the square crop is printed as wide as the page is tall', () => {
    const l = at('backdrop');
    expect(l.cover.w).toBeCloseTo(706);
    const c = l.items.find((p) => p.type === 'cover');
    expect(c).toMatchObject({ x: 0, y: 0, w: l.pageW, h: l.pageH });
  });
  it('edge: the cover spans the full page width', () => {
    const l = at('edge');
    expect(l.cover.w).toBeCloseTo(506);
    const c = l.items.find((p) => p.type === 'cover');
    expect(c).toMatchObject({ x: 0, y: 0, w: l.pageW });
  });
  it('other layouts: the cover rect is the drawn square', () => {
    for (const id of ['classic', 'bigtype', 'vinyl', 'centered', 'gallery', 'tracklist', 'stripe']) {
      const l = at(id);
      const c = l.items.find((p) => p.type === 'cover');
      expect(c).toMatchObject({ x: l.cover.x, y: l.cover.y, w: l.cover.w, h: l.cover.h });
      expect(l.cover.w).toBeCloseTo(l.cover.h);
    }
  });
});

describe('extreme custom sizes', () => {
  for (const lay of LAYOUTS) {
    for (const [w, h] of [[10, 200], [200, 10], [200, 40]] as const) {
      it(`${lay.id} · ${w}×${h} cm`, () => {
        for (const n of [0, 12, 30]) {
          const design = { ...DEFAULT_DESIGN, layoutId: lay.id, sizeId: 'custom', customWidthCm: w, customHeightCm: h, showDurations: true };
          const l = buildLayout(testFonts(), album(n), design, PAL, n === 12 ? spotify : null);
          check(l, n, 'trim');
        }
      });
    }
  }
});

describe('PDF export of every layout', () => {
  const MM = 25.4 / 72;
  for (const lay of LAYOUTS) {
    it(`${lay.id}: page = preset + bleed for every preset`, async () => {
      const fonts = testFonts();
      const { PDFDocument } = await import('pdf-lib');
      for (const preset of SIZE_PRESETS) {
        const l = buildLayout(fonts, album(14), { ...DEFAULT_DESIGN, layoutId: lay.id, sizeId: preset.id, bleedMm: 3 }, PAL, spotify);
        const bytes = await renderPdf(l, null, { fontBytes: fonts.bytes });
        const page = (await PDFDocument.load(bytes)).getPage(0);
        const { width, height } = page.getSize();
        expect(width * MM).toBeCloseTo(preset.widthMm + 6, 2);
        expect(height * MM).toBeCloseTo(preset.heightMm + 6, 2);
        expect(page.getTrimBox().width * MM).toBeCloseTo(preset.widthMm, 2);
      }
    });
  }
});
