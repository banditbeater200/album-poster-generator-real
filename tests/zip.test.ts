import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { renderPdf } from '../src/lib/export/pdf';
import { DEFAULT_DESIGN, type AlbumData } from '../src/lib/model';
import { buildLayout, fileNameFor } from '../src/lib/poster';
import { uniqueNames, zipSequential, type ZipJob } from '../src/lib/zip';
import { longTracks, testFonts } from './helpers';

const albums: AlbumData[] = [
  { title: 'Discovery', artist: 'Daft Punk', tracks: longTracks(8), releaseDate: '2001', runtime: '', label: '', genre: '', spotifyUrl: '' },
  { title: 'Discovery', artist: 'Daft Punk', tracks: longTracks(3), releaseDate: '2001', runtime: '', label: '', genre: '', spotifyUrl: '' },
  { title: 'Kid A', artist: 'Radiohead', tracks: longTracks(10), releaseDate: '2000', runtime: '', label: '', genre: '', spotifyUrl: '' },
];

describe('uniqueNames', () => {
  it('keeps order and numbers duplicates before the extension, case-insensitively', () => {
    expect(uniqueNames(['A - B - 50x70cm.pdf', 'x.pdf', 'a - b - 50x70CM.pdf', 'A - B - 50x70cm.pdf', 'noext', 'noext']))
      .toEqual(['A - B - 50x70cm.pdf', 'x.pdf', 'a - b - 50x70CM (2).pdf', 'A - B - 50x70cm (3).pdf', 'noext', 'noext (2)']);
  });
  it('skips a number that is already taken', () => {
    expect(uniqueNames(['a.pdf', 'a (2).pdf', 'a.pdf'])).toEqual(['a.pdf', 'a (2).pdf', 'a (3).pdf']);
  });
});

describe('zipSequential', () => {
  it('zips real PDFs one at a time with unique names', async () => {
    const fonts = testFonts();
    let running = 0;
    let maxRunning = 0;
    const progress: number[] = [];
    const jobs: ZipJob[] = albums.map((album) => ({
      name: fileNameFor(album, DEFAULT_DESIGN, 'pdf'),
      make: async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        try {
          const layout = buildLayout(fonts, album, DEFAULT_DESIGN, undefined, null);
          return await renderPdf(layout, null, { fontBytes: fonts.bytes });
        } finally {
          running--;
        }
      },
    }));
    const out = await zipSequential(jobs, (done) => progress.push(done));
    expect(maxRunning).toBe(1);
    expect(progress).toEqual([1, 2, 3]);

    const zip = await JSZip.loadAsync(out);
    const files = Object.values(zip.files).filter((f) => !f.dir);
    expect(files).toHaveLength(3);
    expect(files.map((f) => f.name)).toEqual([
      'Daft Punk - Discovery - 50x70cm.pdf',
      'Daft Punk - Discovery - 50x70cm (2).pdf',
      'Radiohead - Kid A - 50x70cm.pdf',
    ]);
    for (const f of files) {
      expect(f.name.endsWith('.pdf')).toBe(true);
      const bytes = await f.async('uint8array');
      expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe('%PDF');
    }
  }, 60000);

  it('accepts Blobs', async () => {
    const out = await zipSequential([{ name: 'a.txt', make: async () => new Blob(['hello']) }]);
    const zip = await JSZip.loadAsync(out);
    expect(await zip.file('a.txt')!.async('string')).toBe('hello');
  });

  it('stops between jobs when aborted', async () => {
    const ctrl = new AbortController();
    let made = 0;
    const jobs: ZipJob[] = [1, 2, 3].map((i) => ({
      name: `${i}.pdf`,
      make: async () => {
        made++;
        if (i === 1) ctrl.abort();
        return new Uint8Array([i]);
      },
    }));
    await expect(zipSequential(jobs, undefined, ctrl.signal)).rejects.toThrow('Cancelled');
    expect(made).toBe(1);
  });

  it('names the file that failed', async () => {
    const jobs: ZipJob[] = [
      { name: 'ok.pdf', make: async () => new Uint8Array([1]) },
      { name: 'bad.pdf', make: async () => { throw new Error('boom'); } },
    ];
    await expect(zipSequential(jobs)).rejects.toThrow('bad.pdf: boom');
  });
});
