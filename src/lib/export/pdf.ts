import fontkit from '@pdf-lib/fontkit';
import {
  clip,
  endPath,
  PDFDocument,
  type PDFFont,
  type PDFImage,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
} from 'pdf-lib';
import { hexToRgb } from '../color';
import type { Layout } from '../layout';
import { roundedRectPath } from '../spotify';

const PT_PER_MM = 72 / 25.4;
export const mmToPt = (mm: number) => mm * PT_PER_MM;

export interface PdfCoverImage {
  bytes: Uint8Array;
  kind: 'jpg' | 'png';
  width: number;
  height: number;
}

export interface PdfOptions {
  title?: string;
  author?: string;
  /** face id → TTF bytes for every face the layout uses */
  fontBytes: Map<string, Uint8Array>;
}

const color = (hex: string) => {
  const [r, g, b] = hexToRgb(hex);
  return rgb(r / 255, g / 255, b / 255);
};

/**
 * Vector PDF: page = trim size + bleed on every side; TrimBox/BleedBox set so printers know
 * where to cut. Text is real text in embedded TrueType fonts; the cover is embedded once with its
 * original bytes (no resampling) and centre-cropped (clipped) to each cover rect.
 */
export async function renderPdf(layout: Layout, cover: PdfCoverImage | null, opts: PdfOptions): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  if (opts.title) doc.setTitle(opts.title);
  if (opts.author) doc.setAuthor(opts.author);
  doc.setCreator('Album Poster Generator');
  doc.setProducer('Album Poster Generator (pdf-lib)');

  const W = mmToPt(layout.pageW);
  const H = mmToPt(layout.pageH);
  const page = doc.addPage([W, H]);
  page.setMediaBox(0, 0, W, H);
  page.setBleedBox(0, 0, W, H);
  page.setTrimBox(mmToPt(layout.trim.x), mmToPt(layout.bleed), mmToPt(layout.trim.w), mmToPt(layout.trim.h));
  page.setCropBox(0, 0, W, H);

  const fonts = new Map<string, PDFFont>();
  const font = async (face: string) => {
    let f = fonts.get(face);
    if (!f) {
      const bytes = opts.fontBytes.get(face);
      if (!bytes) throw new Error(`Font ${face} is not loaded`);
      // Full embedding (no subsetting): the most robust choice for print RIPs.
      f = await doc.embedFont(bytes, { subset: false });
      fonts.set(face, f);
    }
    return f;
  };

  let image: PDFImage | null = null;
  if (cover) image = cover.kind === 'jpg' ? await doc.embedJpg(cover.bytes) : await doc.embedPng(cover.bytes);

  // PDF origin is bottom-left; layout origin is top-left
  const X = (mm: number) => mmToPt(mm);
  const Y = (mm: number) => H - mmToPt(mm);

  for (const p of layout.items) {
    switch (p.type) {
      case 'rect':
        page.drawRectangle({
          x: X(p.x), y: Y(p.y + p.h), width: mmToPt(p.w), height: mmToPt(p.h), color: color(p.fill),
          ...(p.opacity !== undefined && p.opacity < 1 ? { opacity: p.opacity } : {}),
        });
        break;
      case 'circle':
        page.drawCircle({
          x: X(p.x + p.w / 2),
          y: Y(p.y + p.h / 2),
          size: mmToPt(p.w / 2),
          color: p.fill ? color(p.fill) : undefined,
          borderColor: p.stroke ? color(p.stroke) : undefined,
          borderWidth: p.stroke ? mmToPt(p.width ?? 0) : 0,
        });
        break;
      case 'line':
        page.drawLine({
          start: { x: X(p.x1), y: Y(p.y1) },
          end: { x: X(p.x2), y: Y(p.y2) },
          thickness: mmToPt(p.width),
          color: color(p.stroke),
        });
        break;
      case 'text': {
        const f = await font(p.face);
        page.drawText(p.text, { x: X(p.x), y: Y(p.y), size: mmToPt(p.size), font: f, color: color(p.fill) });
        break;
      }
      case 'cover': {
        const x = X(p.x);
        const y = Y(p.y + p.h);
        const w = mmToPt(p.w);
        const h = mmToPt(p.h);
        if (image && cover) {
          // scale to cover the rect, centre-crop by clipping
          const scale = Math.max(w / cover.width, h / cover.height);
          const dw = cover.width * scale;
          const dh = cover.height * scale;
          page.pushOperators(pushGraphicsState(), rectangle(x, y, w, h), clip(), endPath());
          page.drawImage(image, { x: x - (dw - w) / 2, y: y - (dh - h) / 2, width: dw, height: dh });
          page.pushOperators(popGraphicsState());
        } else {
          page.drawRectangle({ x, y, width: w, height: h, color: color(p.fill) });
        }
        break;
      }
      case 'spotify': {
        const s = mmToPt(p.w) / p.code.viewW;
        const ox = X(p.x);
        const oy = Y(p.y);
        for (const bar of p.code.bars) {
          page.drawSvgPath(roundedRectPath(bar.x, bar.y, bar.w, bar.h, bar.r), {
            x: ox, y: oy, scale: s, color: color(p.fill), borderWidth: 0,
          });
        }
        if (p.code.logo) {
          page.drawSvgPath(p.code.logo.d, {
            x: ox + p.code.logo.tx * s, y: oy - p.code.logo.ty * s, scale: s, color: color(p.fill), borderWidth: 0,
          });
        }
        break;
      }
    }
  }
  return doc.save();
}
