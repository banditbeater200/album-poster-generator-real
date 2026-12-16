import { describe, expect, it } from 'vitest';
import { base64ToBytes, buildBackup, bytesToBase64, parseBackup, type BackupCover } from '../src/lib/backup';
import { DEFAULT_DESIGN, EMPTY_ALBUM } from '../src/lib/model';
import type { Project } from '../src/lib/projects';

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  let s = 12345;
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) >>> 0;
    out[i] = s >>> 24;
  }
  return out;
}

const uploaded: Project = {
  id: 'p1',
  album: { ...EMPTY_ALBUM, title: 'Home Tapes', artist: 'Me', tracks: [{ title: 'One', durationMs: 1000 }] },
  design: { ...DEFAULT_DESIGN, sizeId: 'A4' },
  ref: null,
  thumb: 'data:image/jpeg;base64,AAAA',
  updatedAt: 1700000000000,
};

const itunes: Project = {
  id: 'p2',
  album: { ...EMPTY_ALBUM, title: 'Discovery', artist: 'Daft Punk' },
  design: DEFAULT_DESIGN,
  ref: { source: 'itunes', id: '123', coverUrl: 'https://example.com/cover.jpg' },
  updatedAt: 1700000001000,
};

describe('backup', () => {
  it('round-trips projects and embeds only covers that cannot be refetched', () => {
    const big = randomBytes(200 * 1024);
    const covers = new Map<string, BackupCover>([
      ['p1', { bytes: big, mime: 'image/png', uploaded: true }],
      ['p2', { bytes: randomBytes(1000), mime: 'image/jpeg', uploaded: false }],
    ]);
    const styles = [{ name: 'Mine', design: DEFAULT_DESIGN }];
    const json = buildBackup([uploaded, itunes], covers, styles);
    const meta = JSON.parse(json);
    expect(meta.app).toBe('album-poster-generator');
    expect(meta.version).toBe(1);
    expect(Number.isNaN(Date.parse(meta.exportedAt))).toBe(false);

    const back = parseBackup(json);
    expect(back.projects).toEqual([{ ...uploaded }, { ...itunes, thumb: undefined }]);
    expect(back.covers.size).toBe(1);
    expect(back.covers.get('p1')!.mime).toBe('image/png');
    expect(back.covers.get('p1')!.bytes).toEqual(big);
    expect(back.covers.has('p2')).toBe(false);
    expect(back.styles).toEqual(styles);
  });

  it('embeds a non-uploaded cover when there is no URL to refetch it from', () => {
    const covers = new Map<string, BackupCover>([['p1', { bytes: new Uint8Array([1, 2, 3]), mime: 'image/jpeg', uploaded: false }]]);
    const back = parseBackup(buildBackup([uploaded], covers));
    expect(Array.from(back.covers.get('p1')!.bytes)).toEqual([1, 2, 3]);
    expect(back.styles).toEqual([]);
  });

  it('round-trips stickers (all embedded) and skips damaged or orphan ones', () => {
    const stickers = new Map([
      ['p2', { bytes: new Uint8Array([137, 80, 78, 71]), mime: 'image/png', width: 300, height: 120 }],
      ['gone', { bytes: new Uint8Array([9]), mime: 'image/png', width: 1, height: 1 }],
    ]);
    const json = buildBackup([uploaded, itunes], new Map(), undefined, stickers);
    const back = parseBackup(json);
    expect(back.stickers.size).toBe(1);
    expect(back.stickers.get('p2')).toEqual({ bytes: new Uint8Array([137, 80, 78, 71]), mime: 'image/png', width: 300, height: 120 });
    const raw = JSON.parse(json);
    raw.stickers.bad = { mime: 'image/png', base64: '***not base64***', width: 1, height: 1 };
    raw.stickers.odd = { base64: 'AQI=', width: -4 };
    const again = parseBackup(JSON.stringify(raw));
    expect(again.stickers.has('bad')).toBe(false);
    expect(again.stickers.get('odd')).toEqual({ bytes: new Uint8Array([1, 2]), mime: 'image/png', width: 0, height: 0 });
  });

  it('older backups without stickers still load', () => {
    const json = buildBackup([uploaded], new Map());
    expect(JSON.parse(json).stickers).toBeUndefined();
    expect(parseBackup(json).stickers.size).toBe(0);
  });

  it('base64 handles 10+ MB', () => {
    const big = randomBytes(11 * 1024 * 1024);
    const b64 = bytesToBase64(big);
    expect(b64).toBe(Buffer.from(big).toString('base64'));
    expect(base64ToBytes(b64)).toEqual(big);
  });

  it('rejects garbage and other apps', () => {
    const msg = 'This file is not an Album Poster Generator backup.';
    expect(() => parseBackup('not json {')).toThrow(msg);
    expect(() => parseBackup('null')).toThrow(msg);
    expect(() => parseBackup('[]')).toThrow(msg);
    expect(() => parseBackup(JSON.stringify({ app: 'other', version: 1, projects: [], covers: {} }))).toThrow(msg);
  });
});
