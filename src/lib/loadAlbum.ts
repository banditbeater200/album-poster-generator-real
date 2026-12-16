import { type Cover, fetchCover } from './cover';
import type { AlbumData, AlbumRef } from './model';
import { type FetchedAlbum, fetchItunesAlbum, searchItunes } from './sources/itunes';
import { fetchMusicBrainzAlbum, lookupLabel, searchMusicBrainz } from './sources/musicbrainz';
import type { SearchResult } from './sources/types';

export type SearchMode = 'auto' | 'musicbrainz';

export interface SearchOutcome {
  results: SearchResult[];
  /** shown under the search box, e.g. "iTunes failed, showing MusicBrainz results" */
  notice?: string;
}

/** iTunes first; MusicBrainz when iTunes fails or finds nothing. */
export async function search(term: string, mode: SearchMode, signal?: AbortSignal): Promise<SearchOutcome> {
  if (mode === 'auto') {
    try {
      const results = await searchItunes(term, signal);
      if (results.length) return { results };
      const mb = await searchMusicBrainz(term, signal);
      return { results: mb, notice: mb.length ? 'Nothing on iTunes, showing MusicBrainz results.' : undefined };
    } catch (e) {
      if (signal?.aborted) throw e;
      const mb = await searchMusicBrainz(term, signal);
      return { results: mb, notice: `${(e as Error).message}. Showing MusicBrainz results instead.` };
    }
  }
  return { results: await searchMusicBrainz(term, signal) };
}

export interface LoadedAlbum {
  data: AlbumData;
  ref: AlbumRef;
  coverUrls: string[];
  coverSource: 'itunes' | 'coverart';
  notice?: string;
}

export async function loadAlbum(r: SearchResult, signal?: AbortSignal): Promise<LoadedAlbum> {
  if (r.source === 'itunes') {
    try {
      const a = await fetchItunesAlbum(r.id, signal);
      return { data: a.data, ref: { source: 'itunes', id: r.id, coverUrl: a.coverUrls[0] }, coverUrls: a.coverUrls, coverSource: 'itunes' };
    } catch (e) {
      if (signal?.aborted) throw e;
      // Fall back: find the same album on MusicBrainz
      const mb = await searchMusicBrainz(`${r.artist} - ${r.title}`, signal);
      if (!mb.length) throw e;
      const a: FetchedAlbum = await fetchMusicBrainzAlbum(mb[0].id, signal);
      return {
        data: a.data,
        ref: { source: 'musicbrainz', id: mb[0].id, coverUrl: a.coverUrls[0] },
        coverUrls: a.coverUrls,
        coverSource: 'coverart',
        notice: `${(e as Error).message}. Loaded the album from MusicBrainz instead.`,
      };
    }
  }
  const a = await fetchMusicBrainzAlbum(r.id, signal);
  return { data: a.data, ref: { source: 'musicbrainz', id: r.id, coverUrl: a.coverUrls[0] }, coverUrls: a.coverUrls, coverSource: 'coverart' };
}

export async function loadCover(l: LoadedAlbum, signal?: AbortSignal): Promise<Cover> {
  return fetchCover(l.coverUrls, l.coverSource, signal);
}

/** iTunes gives a copyright line, not a label: ask MusicBrainz for the real label. */
export async function enrichLabel(data: AlbumData, signal?: AbortSignal): Promise<string | null> {
  try {
    const r = await lookupLabel(data.artist, data.title, signal);
    return r?.label || null;
  } catch {
    return null;
  }
}
