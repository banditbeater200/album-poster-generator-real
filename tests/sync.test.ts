import { describe, expect, it } from 'vitest';
import { DEFAULT_DESIGN, EMPTY_ALBUM } from '../src/lib/model';
import type { Project } from '../src/lib/projects';
import {
  type CloudIndex,
  type CloudPoster,
  connect,
  decodePoster,
  emptyIndex,
  encodePoster,
  markDeleted,
  planSync,
  posterFile,
  readSync,
  runSync,
  SYNC_DESC,
  type SyncState,
  syncAll,
  writeSync,
} from '../src/lib/sync';

const proj = (id: string, updatedAt: number, title = id): Project => ({
  id,
  album: { ...EMPTY_ALBUM, title, artist: 'Artist' },
  design: { ...DEFAULT_DESIGN },
  ref: null,
  updatedAt,
});

const state = (over: Partial<SyncState> = {}): SyncState => ({
  token: 't',
  login: 'me',
  gistId: 'g1',
  on: {},
  pending: {},
  lastSync: null,
  ...over,
});

const index = (posters: Record<string, number>, removed: CloudIndex['removed'] = {}): CloudIndex => ({
  ...emptyIndex(),
  posters: Object.fromEntries(Object.entries(posters).map(([id, updatedAt]) => [id, { updatedAt, name: id }])),
  removed,
});

describe('planSync', () => {
  it('sends the posters listed as synced', () => {
    const plan = planSync([proj('a', 10), proj('b', 10), proj('c', 10)], state({ on: { a: 1, c: 1 } }), emptyIndex());
    expect(plan.push.sort()).toEqual(['a', 'c']);
    expect(Object.keys(plan.index.posters).sort()).toEqual(['a', 'c']);
    expect(plan.pull).toEqual([]);
  });

  it('newest edit wins', () => {
    const local = [proj('a', 20), proj('b', 10), proj('c', 10)];
    const plan = planSync(local, state({ on: { a: 1, b: 1, c: 1 } }), index({ a: 15, b: 30, c: 10 }));
    expect(plan.push).toEqual(['a']);
    expect(plan.pull).toEqual(['b']);
  });

  it('takes posters synced from another computer', () => {
    const plan = planSync([proj('a', 10)], state(), index({ x: 5 }));
    expect(plan.pull).toEqual(['x']);
    expect(plan.push).toEqual([]);
  });

  it('every poster takes part, also ones once switched off', () => {
    const s = syncAll(state({ on: { a: 1 }, pending: { b: { at: 5, deleted: false }, d: { at: 5, deleted: true } }, lastSync: 100 }), [proj('a', 10), proj('b', 10), proj('c', 10)], 50);
    expect(s.on).toEqual({ a: 1, b: 101, c: 101 });
    expect(s.pending).toEqual({ d: { at: 5, deleted: true } });
    const plan = planSync([proj('a', 10), proj('b', 10), proj('c', 10)], s, index({ a: 10 }, { b: { at: 50, deleted: false } }));
    expect(plan.push.sort()).toEqual(['b', 'c']);
    expect(plan.deleteLocal).toEqual([]);
  });

  it('sync switched off elsewhere in an older version: it syncs again', () => {
    const plan = planSync([proj('a', 10)], state({ on: { a: 1 }, lastSync: 5 }), index({}, { a: { at: 50, deleted: false } }));
    expect(plan.push).toEqual(['a']);
    expect(plan.index.removed).toEqual({});
  });

  it('a poster deleted elsewhere is deleted here too', () => {
    const s = markDeleted(state({ on: { a: 1 } }), ['a'], 50);
    const there = planSync([], s, index({ a: 10 }));
    expect(there.index.removed.a).toEqual({ at: 50, deleted: true });
    const here = planSync([proj('a', 10)], state({ on: { a: 1 }, lastSync: 5 }), there.index);
    expect(here.deleteLocal).toEqual(['a']);
  });

  it('keeps and sends a poster edited here after it was deleted elsewhere', () => {
    const plan = planSync([proj('a', 90)], state({ on: { a: 1 }, lastSync: 5 }), index({}, { a: { at: 50, deleted: true } }));
    expect(plan.deleteLocal).toEqual([]);
    expect(plan.push).toEqual(['a']);
    expect(plan.index.removed.a).toBeUndefined();
  });

  it('never deletes a poster that is new or restored on this device', () => {
    const s = syncAll(state({ lastSync: 50 }), [proj('a', 10)], 60);
    const plan = planSync([proj('a', 10)], s, index({}, { a: { at: 40, deleted: true } }));
    expect(plan.deleteLocal).toEqual([]);
    expect(plan.push).toEqual(['a']);
  });

  it('a poster deleted during its very first sync is still deleted everywhere', () => {
    expect(markDeleted(state(), ['b'], 50).pending).toEqual({ b: { at: 50, deleted: true } });
  });
});

describe('state and files', () => {
  it('saves and reads the sync settings', () => {
    const m = new Map<string, string>();
    const kv = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    expect(readSync(kv)).toBeNull();
    writeSync(kv, state({ on: { a: 5 } }));
    expect(readSync(kv)?.on).toEqual({ a: 5 });
    writeSync(kv, null);
    expect(readSync(kv)).toBeNull();
  });

  it('a poster file keeps its cover and sticker bytes', () => {
    const p: CloudPoster = {
      project: proj('a', 10, 'Ünïcode – “title”'),
      cover: { bytes: new Uint8Array([1, 2, 255]), mime: 'image/png', uploaded: true },
      sticker: { bytes: new Uint8Array([9, 8]), mime: 'image/webp', width: 30, height: 20 },
    };
    const back = decodePoster(encodePoster(p));
    expect(back.project.album.title).toBe('Ünïcode – “title”');
    expect([...back.cover!.bytes]).toEqual([1, 2, 255]);
    expect(back.cover!.uploaded).toBe(true);
    expect(back.sticker).toMatchObject({ mime: 'image/webp', width: 30, height: 20 });
  });
});

/** A tiny pretend GitHub that keeps gists in memory. */
function fakeGitHub(opts: { token?: string; truncateOver?: number } = {}) {
  const gists = new Map<string, { description: string; files: Record<string, string> }>();
  let n = 0;
  const calls: string[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const view = (id: string) => {
    const g = gists.get(id)!;
    return {
      id,
      description: g.description,
      files: Object.fromEntries(
        Object.entries(g.files).map(([name, content]) => {
          const cut = opts.truncateOver !== undefined && content.length > opts.truncateOver;
          return [name, { content: cut ? content.slice(0, opts.truncateOver) : content, truncated: cut, raw_url: `https://raw.test/${id}/${name}` }];
        }),
      ),
    };
  };
  const f = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${url}`);
    const raw = url.match(/^https:\/\/raw\.test\/([^/]+)\/(.+)$/);
    if (raw) return new Response(gists.get(raw[1])!.files[raw[2]]);
    const auth = (init?.headers as Record<string, string>)?.Authorization;
    if (auth !== `Bearer ${opts.token ?? 'good'}`) return json({ message: 'Bad credentials' }, 401);
    const path = url.replace('https://api.github.com', '');
    if (path === '/user') return json({ login: 'me' });
    if (path.startsWith('/gists?')) return json([...gists.keys()].map(view));
    if (path === '/gists' && method === 'POST') {
      const b = JSON.parse(String(init!.body));
      const id = `g${++n}`;
      gists.set(id, { description: b.description, files: Object.fromEntries(Object.entries(b.files).map(([k, v]) => [k, (v as { content: string }).content])) });
      return json(view(id), 201);
    }
    const m = path.match(/^\/gists\/(\w+)$/);
    if (m) {
      const g = gists.get(m[1]);
      if (!g) return json({}, 404);
      if (method === 'PATCH') {
        const b = JSON.parse(String(init!.body));
        for (const [k, v] of Object.entries(b.files as Record<string, { content: string } | null>)) {
          if (v === null) delete g.files[k];
          else g.files[k] = v.content;
        }
      }
      return json(view(m[1]));
    }
    return json({}, 404);
  }) as unknown as typeof fetch;
  return { f, gists, calls };
}

const deps = (f: typeof fetch) => ({ fetch: f, loadPoster: async (p: Project): Promise<CloudPoster> => ({ project: p }) });

describe('runSync with a pretend GitHub', () => {
  it('connect makes one secret gist and finds it again next time', async () => {
    const gh = fakeGitHub();
    const a = await connect(gh.f, ' good ');
    expect(a.gistId).toBe('g1');
    expect(gh.gists.get('g1')!.description).toBe(SYNC_DESC);
    const b = await connect(gh.f, 'good');
    expect(b.gistId).toBe('g1');
    expect(gh.gists.size).toBe(1);
  });

  it('explains a wrong key', async () => {
    const gh = fakeGitHub();
    await expect(connect(gh.f, 'nope')).rejects.toThrow(/didn’t accept the key/);
  });

  it('moves every poster from the laptop to the PC, and edits back', async () => {
    const gh = fakeGitHub();
    const laptopLocal = [proj('p1', 10, 'First'), proj('p2', 10, 'Second'), proj('p3', 10, 'Third')];
    let laptop = await connect(gh.f, 'good');
    const r1 = await runSync(laptop, laptopLocal, deps(gh.f));
    laptop = r1.state;
    expect(r1.sent).toBe(3);
    expect(Object.keys(gh.gists.get('g1')!.files).sort()).toEqual(['index.json', posterFile('p1'), posterFile('p2'), posterFile('p3')]);

    let pc = await connect(gh.f, 'good');
    const r2 = await runSync(pc, [], deps(gh.f));
    pc = r2.state;
    expect(r2.pulled.map((p) => p.project.album.title).sort()).toEqual(['First', 'Second', 'Third']);
    expect(Object.keys(pc.on).sort()).toEqual(['p1', 'p2', 'p3']);

    // edit on the PC, then the laptop picks it up
    const pcLocal = r2.pulled.map((p) => p.project);
    pcLocal[0] = { ...pcLocal[0], album: { ...pcLocal[0].album, title: 'First (edited)' }, updatedAt: 99 };
    await runSync(pc, pcLocal, deps(gh.f));
    const r3 = await runSync(laptop, laptopLocal, deps(gh.f));
    expect(r3.pulled.map((p) => p.project.album.title)).toEqual(['First (edited)']);
    expect(r3.sent).toBe(0);
  });

  it('reads big files that GitHub cuts short', async () => {
    const gh = fakeGitHub({ truncateOver: 50 });
    let s = await connect(gh.f, 'good');
    const big: CloudPoster = { project: proj('p1', 10), cover: { bytes: new Uint8Array(5000).fill(7), mime: 'image/jpeg', uploaded: true } };
    s = (await runSync(s, [big.project], { fetch: gh.f, loadPoster: async () => big })).state;
    const other = await runSync(await connect(gh.f, 'good'), [], deps(gh.f));
    expect(other.pulled[0].cover!.bytes.length).toBe(5000);
    expect(gh.calls.some((c) => c.startsWith('GET https://raw.test/'))).toBe(true);
  });

  it('a deletion reaches the other computer', async () => {
    const gh = fakeGitHub();
    let a = await connect(gh.f, 'good');
    a = (await runSync(a, [proj('p1', 10)], deps(gh.f))).state;
    let b = (await runSync(await connect(gh.f, 'good'), [], deps(gh.f))).state;
    a = markDeleted(a, ['p1']);
    await runSync(a, [], deps(gh.f));
    expect(Object.keys(gh.gists.get('g1')!.files)).toEqual(['index.json']);
    const r = await runSync(b, [proj('p1', 10)], deps(gh.f));
    b = r.state;
    expect(r.deleteLocal).toEqual(['p1']);
    expect(b.on).toEqual({});
  });

  it('one poster failing does not stop the others', async () => {
    const gh = fakeGitHub();
    const s = await connect(gh.f, 'good');
    const r = await runSync(s, [proj('p1', 10), proj('p2', 10)], {
      fetch: gh.f,
      loadPoster: async (p) => {
        if (p.id === 'p1') throw new Error('too big');
        return { project: p };
      },
    });
    expect(r.sent).toBe(1);
    expect(r.failed).toEqual([{ name: 'Artist – p1', reason: 'too big' }]);
    const idx = JSON.parse(gh.gists.get('g1')!.files['index.json']);
    expect(Object.keys(idx.posters)).toEqual(['p2']);
    expect(r.state.on.p1).toBeDefined(); // tried again next time
  });

  it('one damaged poster on GitHub does not stop the others', async () => {
    const gh = fakeGitHub();
    await runSync(await connect(gh.f, 'good'), [proj('p1', 10), proj('p2', 10)], deps(gh.f));
    gh.gists.get('g1')!.files[posterFile('p1')] = '{oops';
    const r = await runSync(await connect(gh.f, 'good'), [], deps(gh.f));
    expect(r.pulled.map((p) => p.project.id)).toEqual(['p2']);
    expect(r.failed).toHaveLength(1);
    expect(Object.keys(JSON.parse(gh.gists.get('g1')!.files['index.json']).posters).sort()).toEqual(['p1', 'p2']);
  });
});
