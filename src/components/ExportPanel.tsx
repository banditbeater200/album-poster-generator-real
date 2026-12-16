import { useState } from 'react';
import { getFontPair, facesOf } from '../config/fonts';
import { resolveSize } from '../config/sizes';
import { type Cover, pdfReadyImage } from '../lib/cover';
import { downloadBlob } from '../lib/download';
import { renderPdf } from '../lib/export/pdf';
import { achievableDpi, isMobileBrowser, renderRaster } from '../lib/export/raster';
import { fontRegistry } from '../lib/fonts';
import type { Layout } from '../lib/layout';
import type { AlbumData, Design } from '../lib/model';
import { fileNameFor } from '../lib/poster';

interface Props {
  layout: Layout;
  album: AlbumData;
  design: Design;
  cover: Cover | null;
}

export async function exportPdfBlob(layout: Layout, album: AlbumData, design: Design, cover: Cover | null): Promise<Blob> {
  const faces = facesOf(getFontPair(design.fontPairId));
  const fontBytes = new Map(faces.map((f) => [f, fontRegistry.bytes.get(f)!] as const));
  const img = cover ? await pdfReadyImage(cover) : null;
  const bytes = await renderPdf(
    layout,
    img && cover ? { ...img, width: cover.width, height: cover.height } : null,
    { fontBytes, title: `${album.artist} — ${album.title}`, author: album.artist },
  );
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}

export function ExportPanel({ layout, album, design, cover }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error' | 'warn'; text: string } | null>(null);
  const size = resolveSize(design.sizeId, design.customWidthCm, design.customHeightCm);
  const pdfName = fileNameFor(album, design, 'pdf');
  const dpi = achievableDpi(layout.pageW, layout.pageH);
  const mobile = isMobileBrowser();

  async function doPdf() {
    setBusy('pdf');
    setMsg(null);
    try {
      const blob = await exportPdfBlob(layout, album, design, cover);
      downloadBlob(blob, pdfName);
      setMsg({
        kind: 'ok',
        text: `Saved “${pdfName}” (${(blob.size / 1e6).toFixed(1)} MB). Page: ${(layout.pageW / 10).toFixed(1)} × ${(layout.pageH / 10).toFixed(1)} cm including ${design.bleedMm} mm bleed.`,
      });
    } catch (e) {
      setMsg({ kind: 'error', text: `PDF failed: ${(e as Error).message}` });
    } finally {
      setBusy(null);
    }
  }

  async function doRaster(type: 'image/png' | 'image/jpeg') {
    setBusy(type);
    setMsg(null);
    try {
      const r = await renderRaster(layout, cover ? new Blob([cover.bytes as BlobPart], { type: cover.mime }) : null, type);
      const name = fileNameFor(album, design, type === 'image/png' ? 'png' : 'jpg');
      downloadBlob(r.blob, name);
      setMsg({
        kind: r.dpi < 300 ? 'warn' : 'ok',
        text: `Saved “${name}”: ${r.widthPx} × ${r.heightPx} px at ${r.dpi} DPI (${(r.blob.size / 1e6).toFixed(1)} MB).${
          r.dpi < 300 ? ' This browser can’t make a bigger image. Use the PDF for printing.' : ''
        }`,
      });
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="panel">
      {!cover && (
        <p className="warn">
          No cover image yet, so the PDF would have a grey square. Wait a moment for it to load, or upload one in Edit.
        </p>
      )}
      <button type="button" className="primary big" onClick={doPdf} disabled={!!busy}>
        {busy === 'pdf' ? 'Making PDF…' : 'Download PDF for Gelato'}
      </button>
      <p className="muted small">
        {pdfName}
        <br />
        {size.label} + {design.bleedMm} mm bleed per side · vector text with embedded fonts · cover at full resolution
      </p>

      <h3>Backup image</h3>
      <div className="row">
        <button type="button" onClick={() => doRaster('image/jpeg')} disabled={!!busy}>
          {busy === 'image/jpeg' ? 'Rendering…' : 'JPG'}
        </button>
        <button type="button" onClick={() => doRaster('image/png')} disabled={!!busy}>
          {busy === 'image/png' ? 'Rendering…' : 'PNG'}
        </button>
      </div>
      <p className="muted small">
        sRGB, including bleed. {dpi >= 300 ? 'Rendered at 300 DPI.' : `This ${mobile ? 'phone' : 'browser'} can render this size at up to about ${dpi} DPI${mobile ? ' (phones limit image size)' : ''}. On a computer you get 300 DPI. The PDF is always full quality.`}
      </p>
      {msg && <p className={msg.kind}>{msg.text}</p>}
    </div>
  );
}
