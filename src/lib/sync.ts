import { base64ToBytes, bytesToBase64, type BackupCover, type BackupSticker } from './backup';
import { type KeyValue, normalizeProject, type Project, projectName } from './projects';

/**
 * Sync between devices through the user's own GitHub account.
 *
 * Every saved poster is kept in one secret gist ("Album Poster Generator sync"): an index.json
 * listing them, plus one poster-<id>.json per poster. The newest edit of a poster wins. Deleting a
 * poster is written to the index, so the other devices delete it at their next sync.
 */

export const SYNC_KEY = 'apg:sync:v1';
export const SYNC_DESC = 'Album Poster Generator sync (made by the website, safe to keep)';
const INDEX_FILE = 'index.json';
const INDEX_APP = 'album-poster-generator-sync';
const API = 'https://api.github.com';

/** Where to make a GitHub key that can only read and write gists. */
export const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=Album%20poster%20sync';

/** A removal made on one device. deleted: false comes from older versions, which could switch sync off per poster. */
export interface Removal {
  at: number;
  deleted: boolean;
}

/** What this device remembers about sync (in localStorage). */
export interface SyncState {
  token: string;
  login: string;
  gistId: string;
  /** posters this device syncs (all of them, see syncAll): id → when it was added */
  on: Record<string, number>;
  /** removals made here, sent at the next sync */
  pending: Record<string, Removal>;
  lastSync: number | null;
}

export interface CloudIndex {
  app: typeof INDEX_APP;
  version: 1;
  posters: Record<string, { updatedAt: number; name: string }>;
  removed: Record<string, Removal>;
}

/** One synced poster as stored in the gist. Covers are embedded only when they can't be fetched again. */
export interface CloudPoster {
  project: Project;
  cover?: BackupCover;
  sticker?: BackupSticker;
}

export const emptyIndex = (): CloudIndex => ({ app: INDEX_APP, version: 1, posters: {}, removed: {} });
export const posterFile = (id: string) => `poster-${id}.json`;

export function readSync(kv: KeyValue): SyncState | null {
  try {
    const s = JSON.parse(kv.getItem(SYNC_KEY) ?? 'null') as Partial<SyncState> | null;
    if (!s || typeof s.token !== 'string' || typeof s.gistId !== 'string') return null;
    return {
      token: s.token,
      login: typeof s.login === 'string' ? s.login : '',
      gistId: s.gistId,
      on: s.on && typeof s.on === 'object' ? s.on : {},
      pending: s.pending && typeof s.pending === 'object' ? s.pending : {},
      lastSync: typeof s.lastSync === 'number' ? s.lastSync : null,
    };
  } catch {
    return null;
  }
}

export function writeSync(kv: KeyValue & { removeItem?(key: string): void }, s: SyncState | null): void {
  if (s) kv.setItem(SYNC_KEY, JSON.stringify(s));
  else if (kv.removeItem) kv.removeItem(SYNC_KEY);
  else kv.setItem(SYNC_KEY, 'null');
}

/** Every poster on this device takes part in sync: adds the ones that don't yet. */
export function syncAll(s: SyncState, local: Project[], now = Date.now()): SyncState {
  const next = { ...s, on: { ...s.on }, pending: { ...s.pending } };
  // later than the last sync, so planSync can tell it is new here
  const at = Math.max(now, (s.lastSync ?? 0) + 1);
  for (const p of local) {
    // left over from when sync could be switched off for one poster
    if (next.pending[p.id] && !next.pending[p.id].deleted) delete next.pending[p.id];
    if (!(p.id in next.on) && !next.pending[p.id]) next.on[p.id] = at;
  }
  return next;
}

/** Posters deleted on this device: they are deleted on the other devices too. */
export function markDeleted(s: SyncState, ids: string[], now = Date.now()): SyncState {
  const next = { ...s, on: { ...s.on }, pending: { ...s.pending } };
  for (const id of ids) {
    next.pending[id] = { at: now, deleted: true };
    delete next.on[id];
  }
  return next;
}

export interface SyncPlan {
  /** send this device's copy */
  push: string[];
  /** take the cloud's copy */
  pull: string[];
  /** deleted on another computer */
  deleteLocal: string[];
  /** poster files to remove from the gist */
  dropFiles: string[];
  /** the index after this sync (pushes included) */
  index: CloudIndex;
}

/** Decides what to send, take and remove. Pure, so it can be tested without GitHub. */
export function planSync(local: Project[], s: SyncState, cloud: CloudIndex): SyncPlan {
  const index: CloudIndex = { ...cloud, posters: { ...cloud.posters }, removed: { ...cloud.removed } };
  const plan: SyncPlan = { push: [], pull: [], deleteLocal: [], dropFiles: [], index };
  const byId = new Map(local.map((p) => [p.id, p]));
  const done = new Set<string>();

  // 1. Removals made here
  for (const [id, r] of Object.entries(s.pending)) {
    done.add(id);
    if (id in index.posters) plan.dropFiles.push(id);
    delete index.posters[id];
    const prev = index.removed[id];
    // a deletion beats an earlier "sync off"
    if (!prev || r.at >= prev.at || (r.deleted && !prev.deleted)) index.removed[id] = r;
  }

  // 2. Posters synced from here
  for (const [id, onAt] of Object.entries(s.on)) {
    if (done.has(id)) continue;
    const p = byId.get(id);
    if (!p) continue;
    done.add(id);
    const removed = index.removed[id];
    // Added here since the last sync (a new, restored or reconnected copy): never delete it.
    // (Compares two times from this device's clock only, so clocks that differ can't confuse it.)
    const isNew = onAt > (s.lastSync ?? 0);
    if (removed?.deleted && !isNew && p.updatedAt <= removed.at) {
      plan.deleteLocal.push(id);
      continue;
    }
    // edited here after it was deleted elsewhere: the edit wins and it is sent again
    if (removed) delete index.removed[id];
    const c = index.posters[id];
    if (!c || p.updatedAt > c.updatedAt) {
      plan.push.push(id);
      index.posters[id] = { updatedAt: p.updatedAt, name: projectName(p) };
    } else if (c.updatedAt > p.updatedAt) {
      plan.pull.push(id);
    }
  }

  // 3. Posters synced from another computer
  for (const [id, c] of Object.entries(index.posters)) {
    if (done.has(id)) continue;
    const p = byId.get(id);
    if (p && p.updatedAt > c.updatedAt) {
      plan.push.push(id);
      index.posters[id] = { updatedAt: p.updatedAt, name: projectName(p) };
    } else {
      plan.pull.push(id);
    }
  }
  return plan;
}

// ---------- GitHub ----------

export class SyncError extends Error {}

type Fetch = typeof fetch;

async function gh<T>(f: Fetch, token: string, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await f(`${API}${path}`, {
      method: init?.method ?? 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init?.body ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new SyncError('Couldn’t reach GitHub. Check your internet connection and try again.');
  }
  if (res.status === 401) throw new SyncError('GitHub didn’t accept the key. It may have expired or been deleted: make a new one and connect again.');
  if (res.status === 403 || res.status === 404) {
    const limited = res.headers.get('x-ratelimit-remaining') === '0';
    if (limited) throw new SyncError('GitHub says to slow down. Try again in an hour.');
    throw new SyncError(
      path.startsWith('/gists/')
        ? 'The sync storage on GitHub is missing or the key can’t open it. Disconnect, then connect again.'
        : 'This key isn’t allowed to save gists. Make a new key with the “gist” box ticked.',
    );
  }
  if (res.status === 422) throw new SyncError('GitHub refused the data (a poster may be too big).');
  if (!res.ok) throw new SyncError(`GitHub had a problem (error ${res.status}). Try again in a minute.`);
  return (res.status === 204 ? null : await res.json()) as T;
}

interface GistFile {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}
interface Gist {
  id: string;
  /** more files than GitHub lists in one answer */
  truncated?: boolean;
  description: string | null;
  files: Record<string, GistFile | null>;
}

/** The GitHub account a key belongs to. */
export async function keyOwner(f: Fetch, token: string): Promise<string> {
  return (await gh<{ login: string }>(f, token, '/user')).login;
}

/** Checks the key, then finds this site's gist on the account, or makes a new secret one. */
export async function connect(f: Fetch, rawToken: string): Promise<SyncState> {
  const token = rawToken.trim();
  if (!token) throw new SyncError('Paste the key first.');
  if (/\s/.test(token)) throw new SyncError('That doesn’t look like a GitHub key. Copy it again, without spaces.');
  const login = await keyOwner(f, token);
  let gistId: string | null = null;
  for (let page = 1; page <= 30 && !gistId; page++) {
    const list = await gh<Gist[]>(f, token, `/gists?per_page=100&page=${page}`);
    gistId = list.find((g) => g.description === SYNC_DESC && g.files?.[INDEX_FILE])?.id ?? null;
    if (list.length < 100) break;
  }
  if (!gistId) {
    const made = await gh<Gist>(f, token, '/gists', {
      method: 'POST',
      body: { description: SYNC_DESC, public: false, files: { [INDEX_FILE]: { content: JSON.stringify(emptyIndex()) } } },
    });
    gistId = made.id;
  }
  return { token, login, gistId, on: {}, pending: {}, lastSync: null };
}

async function fileText(f: Fetch, file: GistFile): Promise<string> {
  if (!file.truncated && typeof file.content === 'string') return file.content;
  if (!file.raw_url) throw new SyncError('GitHub sent an incomplete file. Try again.');
  try {
    const res = await f(file.raw_url, { cache: 'no-store' });
    if (!res.ok) throw new Error();
    return await res.text();
  } catch {
    throw new SyncError('Couldn’t download a synced poster from GitHub. Try again.');
  }
}

export function parseIndex(text: string): CloudIndex {
  try {
    const raw = JSON.parse(text) as Partial<CloudIndex>;
    if (raw?.app !== INDEX_APP) return emptyIndex();
    return {
      ...emptyIndex(),
      posters: raw.posters && typeof raw.posters === 'object' ? raw.posters : {},
      removed: raw.removed && typeof raw.removed === 'object' ? raw.removed : {},
    };
  } catch {
    return emptyIndex();
  }
}

export function encodePoster(p: CloudPoster): string {
  return JSON.stringify({
    project: p.project,
    ...(p.cover ? { cover: { mime: p.cover.mime, uploaded: p.cover.uploaded, base64: bytesToBase64(p.cover.bytes) } } : {}),
    ...(p.sticker
      ? { sticker: { mime: p.sticker.mime, width: p.sticker.width, height: p.sticker.height, base64: bytesToBase64(p.sticker.bytes) } }
      : {}),
  });
}

export function decodePoster(text: string): CloudPoster {
  const raw = JSON.parse(text);
  if (!raw?.project || typeof raw.project.id !== 'string') throw new SyncError('A synced poster is damaged.');
  const out: CloudPoster = { project: normalizeProject(raw.project) };
  if (raw.cover && typeof raw.cover.base64 === 'string') {
    out.cover = { bytes: base64ToBytes(raw.cover.base64), mime: String(raw.cover.mime || 'image/jpeg'), uploaded: !!raw.cover.uploaded };
  }
  if (raw.sticker && typeof raw.sticker.base64 === 'string') {
    out.sticker = {
      bytes: base64ToBytes(raw.sticker.base64),
      mime: String(raw.sticker.mime || 'image/png'),
      width: Number(raw.sticker.width) || 0,
      height: Number(raw.sticker.height) || 0,
    };
  }
  return out;
}

export interface SyncDeps {
  fetch: Fetch;
  /** this device's poster with the images the cloud copy needs */
  loadPoster(p: Project): Promise<CloudPoster>;
  progress?(text: string): void;
}

export interface SyncResult {
  state: SyncState;
  pulled: CloudPoster[];
  deleteLocal: string[];
  sent: number;
  /** posters that couldn't be sent or taken, with the reason */
  failed: { name: string; reason: string }[];
}

/** One full sync: read the gist, send and take posters, then write the new index. */
export async function runSync(state: SyncState, local: Project[], deps: SyncDeps): Promise<SyncResult> {
  const s = syncAll(state, local);
  const f = deps.fetch;
  deps.progress?.('Checking GitHub…');
  const gist = await gh<Gist>(f, s.token, `/gists/${s.gistId}`);
  const files = gist.files ?? {};
  const indexFile = files[INDEX_FILE];
  const cloud = indexFile ? parseIndex(await fileText(f, indexFile)) : emptyIndex();
  const plan = planSync(local, s, cloud);
  const byId = new Map(local.map((p) => [p.id, p]));
  const failed: SyncResult['failed'] = [];

  // take
  const pulled: CloudPoster[] = [];
  for (const [i, id] of plan.pull.entries()) {
    deps.progress?.(`Getting poster ${i + 1} of ${plan.pull.length}…`);
    const file = files[posterFile(id)];
    if (!file) {
      if (!gist.truncated) delete plan.index.posters[id]; // listed but missing: drop the entry
      continue;
    }
    try {
      pulled.push(decodePoster(await fileText(f, file)));
    } catch (e) {
      // one bad file must not stop the rest; it is tried again next time
      failed.push({ name: cloud.posters[id]?.name ?? 'A poster', reason: e instanceof SyncError ? e.message : 'Its synced copy is damaged.' });
    }
  }

  // send, one poster per request so one big cover can't sink the rest
  let sent = 0;
  for (const [i, id] of plan.push.entries()) {
    deps.progress?.(`Sending poster ${i + 1} of ${plan.push.length}…`);
    const p = byId.get(id)!;
    try {
      const body = encodePoster(await deps.loadPoster(p));
      await gh(f, s.token, `/gists/${s.gistId}`, { method: 'PATCH', body: { files: { [posterFile(id)]: { content: body } } } });
      sent++;
    } catch (e) {
      failed.push({ name: projectName(p), reason: (e as Error).message });
      if (cloud.posters[id]) plan.index.posters[id] = cloud.posters[id];
      else delete plan.index.posters[id];
    }
  }

  // index last, so it never lists a poster that wasn't stored
  deps.progress?.('Finishing…');
  const out: Record<string, { content: string } | null> = { [INDEX_FILE]: { content: JSON.stringify(plan.index) } };
  for (const id of plan.dropFiles) if (files[posterFile(id)]) out[posterFile(id)] = null;
  await gh(f, s.token, `/gists/${s.gistId}`, { method: 'PATCH', body: { files: out } });

  const now = Date.now();
  const on = { ...s.on };
  for (const p of pulled) on[p.project.id] = on[p.project.id] ?? now;
  for (const id of plan.deleteLocal) delete on[id];
  // a failed send is tried again next time
  return {
    state: { ...s, on, pending: {}, lastSync: now },
    pulled,
    deleteLocal: plan.deleteLocal,
    sent,
    failed,
  };
}
