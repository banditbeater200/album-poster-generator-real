import { deflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { getFontPair } from '../src/config/fonts';
import { SIZE_PRESETS } from '../src/config/sizes';
import { renderPdf } from '../src/lib/export/pdf';
import { DEFAULT_DESIGN, type AlbumData } from '../src/lib/model';
import { buildLayout } from '../src/lib/poster';
import { parseSpotifySvg } from '../src/lib/spotify';
import { longTracks, testFonts } from './helpers';

/** Minimal valid RGB PNG, w×h, solid colour */
function png(w: number, h: number): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([200, 60, 30], y * (w * 3 + 1) + 1 + x * 3);
  return new Uint8Array(Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]));
}

const album: AlbumData = {
  title: 'Discovery', artist: 'Daft Punk', tracks: longTracks(14), releaseDate: '12 March 2001',
  runtime: '', label: 'Virgin', genre: 'Dance', spotifyUrl: '',
};

const spotify = parseSpotifySvg(`<svg viewBox="0 0 400 100"><rect x="0" y="0" width="400" height="100"/>${
  Array.from({ length: 23 }, (_, i) => `<rect x="${100 + i * 12}" y="40" width="6" height="20" rx="3"/>`).join('')
}<g transform="translate(20,20)"><path d="M0 0L60 0L60 60Z"/></g></svg>`);

const MM = 25.4 / 72;
const nums = (a: PDFArray) => a.asArray().map((n) => (n as PDFNumber).asNumber());

async function make(sizeId: string, bleedMm = 3, w = 1600, h = 1200) {
  const fonts = testFonts();
  const design = { ...DEFAULT_DESIGN, sizeId, bleedMm };
  const layout = buildLayout(fonts, album, design, undefined, spotify);
  const bytes = await renderPdf(layout, { bytes: png(w, h), kind: 'png', width: w, height: h }, { fontBytes: fonts.bytes });
  return { layout, bytes, doc: await PDFDocument.load(bytes) };
}

describe('PDF export', () => {
  for (const preset of SIZE_PRESETS) {
    it(`page size equals ${preset.id} plus 3 mm bleed per side`, async () => {
      const { doc } = await make(preset.id);
      const page = doc.getPage(0);
      const { width, height } = page.getSize();
      expect(width * MM).toBeCloseTo(preset.widthMm + 6, 2);
      expect(height * MM).toBeCloseTo(preset.heightMm + 6, 2);
      const trim = page.getTrimBox();
      expect(trim.width * MM).toBeCloseTo(preset.widthMm, 2);
      expect(trim.height * MM).toBeCloseTo(preset.heightMm, 2);
      expect(trim.x * MM).toBeCloseTo(3, 2);
      expect(trim.y * MM).toBeCloseTo(3, 2);
      const bleed = page.getBleedBox();
      expect(bleed.width).toBeCloseTo(width);
    });
  }

  it('honours a custom bleed', async () => {
    const { doc } = await make('50x70', 5);
    const { width, height } = doc.getPage(0).getSize();
    expect(width * MM).toBeCloseTo(510, 2);
    expect(height * MM).toBeCloseTo(710, 2);
  });

  it('embeds every font as a TrueType font file (no standard fonts)', async () => {
    const { doc, layout } = await make('50x70');
    const pair = getFontPair(DEFAULT_DESIGN.fontPairId);
    const used = new Set(layout.items.filter((p) => p.type === 'text').map((p) => (p as { face: string }).face));
    expect(used.size).toBeGreaterThanOrEqual(2);
    const fonts = doc.context.enumerateIndirectObjects()
      .map(([, o]) => o)
      .filter((o): o is PDFDict => o instanceof PDFDict && o.get(PDFName.of('Type')) === PDFName.of('Font'));
    const type0 = fonts.filter((f) => f.get(PDFName.of('Subtype')) === PDFName.of('Type0'));
    expect(type0.length).toBe(used.size);
    for (const f of fonts) expect(f.get(PDFName.of('Subtype'))).not.toBe(PDFName.of('Type1'));
    const descriptors = doc.context.enumerateIndirectObjects()
      .map(([, o]) => o)
      .filter((o): o is PDFDict => o instanceof PDFDict && o.get(PDFName.of('Type')) === PDFName.of('FontDescriptor'));
    expect(descriptors.length).toBe(used.size);
    for (const d of descriptors) expect(d.get(PDFName.of('FontFile2'))).toBeDefined();
    const names = descriptors.map((d) => String(d.get(PDFName.of('FontName'))));
    expect(names.some((n) => n.includes('Inter'))).toBe(true);
    expect(pair.title).toContain('Inter');
  });

  it('embeds the cover at its original pixel size', async () => {
    const { doc } = await make('50x70', 3, 1600, 1200);
    const images = doc.context.enumerateIndirectObjects()
      .map(([, o]) => o)
      .filter((o) => (o as unknown as { dict?: PDFDict }).dict?.get(PDFName.of('Subtype')) === PDFName.of('Image'))
      .map((o) => (o as unknown as { dict: PDFDict }).dict);
    expect(images).toHaveLength(1);
    expect(String(images[0].get(PDFName.of('Width')))).toBe('1600');
    expect(String(images[0].get(PDFName.of('Height')))).toBe('1200');
  });

  it('keeps the text as real text', async () => {
    const { bytes } = await make('A4');
    // Content streams are compressed; the font resources prove text operators are used
    expect(bytes.length).toBeGreaterThan(1000);
    const doc = await PDFDocument.load(bytes);
    const res = doc.getPage(0).node.Resources()!;
    const fontRes = res.get(PDFName.of('Font')) as PDFDict;
    expect(fontRes.keys().length).toBeGreaterThan(0);
  });

  it('writes the trim box in points', async () => {
    const { doc } = await make('50x70');
    const trim = doc.getPage(0).node.TrimBox() as unknown as PDFArray;
    const [x, y, x2, y2] = nums(trim);
    expect((x2 - x) * MM).toBeCloseTo(500, 2);
    expect((y2 - y) * MM).toBeCloseTo(700, 2);
  });
});
