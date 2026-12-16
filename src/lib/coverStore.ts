/**
 * Cover image bytes per project, in IndexedDB (localStorage is too small for 10 MB images).
 * Every function fails soft: if IndexedDB is unavailable (private mode on some browsers),
 * covers are simply refetched from their URL next time.
 */
export interface StoredCover {
  bytes: Uint8Array;
  mime: string;
  /** true when the user uploaded it, i.e. it can't be refetched from a URL */
  uploaded: boolean;
}

const DB = 'apg-covers';
const STORE = 'covers';

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const db = req.result;
        // Safari can drop the connection in the background: forget it so the next call reopens
        db.onclose = () => (dbPromise = null);
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => (dbPromise = null));
  }
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open()
    .then(
      (db) =>
        new Promise<T>((resolve, reject) => {
          const t = db.transaction(STORE, mode);
          const req = run(t.objectStore(STORE));
          t.oncomplete = () => resolve(req.result);
          t.onerror = () => reject(t.error);
          t.onabort = () => reject(t.error);
        }),
    )
    .catch((e) => {
      dbPromise = null;
      throw e;
    });
}

export async function putCover(id: string, c: StoredCover): Promise<void> {
  try {
    await tx('readwrite', (s) => s.put({ bytes: c.bytes, mime: c.mime, uploaded: c.uploaded }, id));
  } catch {
    /* not fatal */
  }
}

export async function getCover(id: string): Promise<StoredCover | null> {
  try {
    const v = (await tx('readonly', (s) => s.get(id))) as StoredCover | undefined;
    return v && v.bytes ? { bytes: new Uint8Array(v.bytes), mime: v.mime, uploaded: !!v.uploaded } : null;
  } catch {
    return null;
  }
}

export async function deleteCover(id: string): Promise<void> {
  try {
    await tx('readwrite', (s) => s.delete(id));
  } catch {
    /* not fatal */
  }
}
