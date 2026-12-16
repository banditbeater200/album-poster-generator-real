import { normalizeProject, type Project } from './projects';

export const BACKUP_APP = 'album-poster-generator';
export const BACKUP_VERSION = 1;

const NOT_A_BACKUP = 'This file is not an Album Poster Generator backup.';

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  projects: Project[];
  styles?: unknown[];
  covers: Record<string, { mime: string; base64: string }>;
  /** user-uploaded sticker images (always embedded: they exist nowhere else). Optional: older backups have none. */
  stickers?: Record<string, { mime: string; base64: string; width: number; height: number }>;
}

export interface BackupSticker {
  bytes: Uint8Array;
  mime: string;
  width: number;
  height: number;
}

export interface BackupCover {
  bytes: Uint8Array;
  mime: string;
  /** true when the user uploaded the image (it cannot be fetched again from anywhere) */
  uploaded: boolean;
}

const CHUNK = 0x8000;

/** Base64 without Buffer, chunked so 10+ MB never overflows the call stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK) as unknown as number[]));
  }
  return btoa(parts.join(''));
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Serialises saved posters. Cover bytes are embedded only when they cannot be fetched again:
 * uploaded covers, or projects without a ref.coverUrl. The rest are refetched on restore.
 */
export function buildBackup(
  projects: Project[],
  covers: Map<string, BackupCover>,
  styles?: unknown[],
  stickers?: Map<string, BackupSticker>,
): string {
  const embedded: BackupFile['covers'] = {};
  for (const p of projects) {
    const c = covers.get(p.id);
    if (!c) continue;
    if (c.uploaded || !p.ref?.coverUrl) embedded[p.id] = { mime: c.mime, base64: bytesToBase64(c.bytes) };
  }
  const embeddedStickers: NonNullable<BackupFile['stickers']> = {};
  for (const p of projects) {
    const st = stickers?.get(p.id);
    if (st) embeddedStickers[p.id] = { mime: st.mime, base64: bytesToBase64(st.bytes), width: st.width, height: st.height };
  }
  const file: BackupFile = {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    projects,
    ...(styles ? { styles } : {}),
    covers: embedded,
    ...(Object.keys(embeddedStickers).length ? { stickers: embeddedStickers } : {}),
  };
  return JSON.stringify(file);
}

export function parseBackup(json: string): {
  projects: Project[];
  covers: Map<string, { bytes: Uint8Array; mime: string }>;
  styles: unknown[];
  stickers: Map<string, BackupSticker>;
} {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error(NOT_A_BACKUP);
  }
  if (!raw || typeof raw !== 'object') throw new Error(NOT_A_BACKUP);
  const f = raw as Partial<BackupFile>;
  if (f.app !== BACKUP_APP || !Array.isArray(f.projects)) throw new Error(NOT_A_BACKUP);
  if (f.version !== BACKUP_VERSION) {
    throw new Error('This backup was made by a newer version of Album Poster Generator.');
  }
  const projects = f.projects
    .filter((p): p is Project => !!p && typeof p === 'object' && typeof (p as Project).id === 'string')
    .map(normalizeProject);
  const covers = new Map<string, { bytes: Uint8Array; mime: string }>();
  const rawCovers = f.covers && typeof f.covers === 'object' ? f.covers : {};
  for (const [id, c] of Object.entries(rawCovers)) {
    if (!c || typeof c.base64 !== 'string') continue;
    try {
      covers.set(id, { bytes: base64ToBytes(c.base64), mime: typeof c.mime === 'string' ? c.mime : 'image/jpeg' });
    } catch {
      // a damaged cover should not lose the whole backup
    }
  }
  const stickers = new Map<string, BackupSticker>();
  const rawStickers = f.stickers && typeof f.stickers === 'object' ? f.stickers : {};
  const dim = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  for (const [id, st] of Object.entries(rawStickers)) {
    if (!st || typeof st.base64 !== 'string') continue;
    try {
      stickers.set(id, {
        bytes: base64ToBytes(st.base64),
        mime: typeof st.mime === 'string' ? st.mime : 'image/png',
        width: dim(st.width),
        height: dim(st.height),
      });
    } catch {
      // a damaged sticker should not lose the whole backup
    }
  }
  return { projects, covers, styles: Array.isArray(f.styles) ? f.styles : [], stickers };
}
