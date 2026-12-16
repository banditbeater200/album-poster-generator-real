import { describe, expect, it, vi } from 'vitest';
import { STICKER_MAX_BYTES, STICKER_SAVE_FAILED, fitWithin, getSticker, putSticker, stickerAspect, stickerFileProblem } from '../src/lib/stickerStore';

describe('stickerAspect', () => {
  it('is height ÷ width, 1 when unknown', () => {
    expect(stickerAspect(200, 100)).toBe(0.5);
    expect(stickerAspect(100, 300)).toBe(3);
    expect(stickerAspect(0, 100)).toBe(1);
    expect(stickerAspect(NaN, 100)).toBe(1);
  });
});

describe('fitWithin', () => {
  it('downscales the long side to 1500 keeping the ratio', () => {
    expect(fitWithin(3000, 1500)).toEqual({ width: 1500, height: 750 });
    expect(fitWithin(1000, 4000)).toEqual({ width: 375, height: 1500 });
  });
  it('never upscales and never returns 0', () => {
    expect(fitWithin(400, 300)).toEqual({ width: 400, height: 300 });
    expect(fitWithin(100000, 1)).toEqual({ width: 1500, height: 1 });
  });
});

describe('stickerFileProblem', () => {
  it('accepts PNG, WebP and JPEG', () => {
    expect(stickerFileProblem({ type: 'image/png', size: 1000 })).toBeNull();
    expect(stickerFileProblem({ type: 'image/webp', size: 1000 })).toBeNull();
    expect(stickerFileProblem({ type: 'image/jpeg', size: 1000 })).toBeNull();
    expect(stickerFileProblem({ type: '', size: 1000, name: 'logo.PNG' })).toBeNull();
  });
  it('rejects non-images, unsupported types, empty and huge files in plain English', () => {
    expect(stickerFileProblem({ type: 'application/pdf', size: 1000, name: 'a.pdf' })).toMatch(/isn’t an image/);
    expect(stickerFileProblem({ type: 'image/gif', size: 1000 })).toMatch(/PNG, WebP or JPEG/);
    expect(stickerFileProblem({ type: 'image/png', size: STICKER_MAX_BYTES + 1 })).toMatch(/20 MB/);
    expect(stickerFileProblem({ type: 'image/png', size: 0 })).toMatch(/empty/);
  });
});

describe('sticker store without IndexedDB', () => {
  it('save reports a plain-English error; reads fail soft', async () => {
    await expect(putSticker('p1', { bytes: new Uint8Array([1]), mime: 'image/png', width: 1, height: 1 })).rejects.toThrow(
      STICKER_SAVE_FAILED,
    );
    await expect(getSticker('p1')).resolves.toBeNull();
  });
});

describe('sticker store reconnects after the browser drops IndexedDB', () => {
  it('reopens after a failed transaction and after the connection closes', async () => {
    const data = new Map<string, unknown>();
    let opens = 0;
    let failNext = true;
    let lastDb: { onclose?: () => void } | null = null;
    const request = (t: { oncomplete?: () => void }, act: () => unknown) => {
      const r: { result?: unknown } = {};
      queueMicrotask(() => {
        r.result = act();
        t.oncomplete?.();
      });
      return r;
    };
    const fake = {
      open() {
        opens++;
        const db = {
          onclose: undefined as undefined | (() => void),
          close() {},
          transaction() {
            if (failNext) {
              failNext = false;
              throw new Error('InvalidStateError: connection is closing');
            }
            const t: { oncomplete?: () => void; objectStore?: () => unknown } = {};
            t.objectStore = () => ({
              get: (k: string) => request(t, () => data.get(k)),
              put: (v: unknown, k: string) => request(t, () => data.set(k, v)),
              delete: (k: string) => request(t, () => data.delete(k)),
            });
            return t;
          },
        };
        lastDb = db;
        const req: { result: unknown; onsuccess?: () => void } = { result: db };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    };
    const g = globalThis as { indexedDB?: unknown };
    const before = g.indexedDB;
    g.indexedDB = fake;
    try {
      vi.resetModules();
      const store = await import('../src/lib/stickerStore');
      const s = { bytes: new Uint8Array([1, 2]), mime: 'image/png', width: 2, height: 1 };
      await expect(store.putSticker('p1', s)).rejects.toThrow(store.STICKER_SAVE_FAILED);
      await store.putSticker('p1', s);
      expect(opens).toBe(2);
      expect((await store.getSticker('p1'))?.width).toBe(2);
      expect(opens).toBe(2);
      lastDb!.onclose?.();
      expect((await store.getSticker('p1'))?.height).toBe(1);
      expect(opens).toBe(3);
    } finally {
      g.indexedDB = before;
      vi.resetModules();
    }
  });
});
