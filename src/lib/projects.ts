import { type AlbumData, type AlbumRef, DEFAULT_DESIGN, type Design, EMPTY_ALBUM } from './model';

/**
 * A saved poster. The metadata lives in localStorage (small, synchronous); the cover image
 * bytes live in IndexedDB under the same id (see coverStore.ts), because they can be 10 MB+.
 */
export interface Project {
  id: string;
  album: AlbumData;
  design: Design;
  ref: AlbumRef | null;
  /** small JPEG data URL for lists, made from the cover */
  thumb?: string;
  updatedAt: number;
}

export const PROJECTS_KEY = 'apg:projects:v1';

/** The storage the functions below use: localStorage in the app, a Map-backed fake in tests. */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function newId(): string {
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Fills in fields that older saves or hand-edited backups may lack. */
export function normalizeProject(p: Partial<Project> & { id: string }): Project {
  return {
    id: String(p.id),
    album: { ...EMPTY_ALBUM, ...(p.album ?? {}), tracks: Array.isArray(p.album?.tracks) ? p.album!.tracks : [] },
    design: { ...DEFAULT_DESIGN, ...(p.design ?? {}) },
    ref: p.ref ?? null,
    thumb: typeof p.thumb === 'string' ? p.thumb : undefined,
    updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
  };
}

export function readProjects(kv: KeyValue): Project[] {
  try {
    const raw = JSON.parse(kv.getItem(PROJECTS_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((p) => p && typeof p.id === 'string').map(normalizeProject);
  } catch {
    return [];
  }
}

export function writeProjects(kv: KeyValue, list: Project[]): void {
  kv.setItem(PROJECTS_KEY, JSON.stringify(list));
}

/** Insert or replace by id, keeping the list order (new ones go to the end). */
export function upsertProject(list: Project[], p: Project): Project[] {
  const i = list.findIndex((x) => x.id === p.id);
  if (i < 0) return [...list, p];
  const out = list.slice();
  out[i] = p;
  return out;
}

export function projectName(p: Pick<Project, 'album'>): string {
  const { artist, title } = p.album;
  return [artist, title].filter((s) => s.trim()).join(' – ') || 'Untitled poster';
}
