import type { AlbumData } from '../model';
import { formatReleaseDate, labelFromCopyright } from '../text';
import { fetchJson } from './http';
import type { SearchResult } from './types';

interface ItunesCollection {
  wrapperType: 'collection';
  collectionId: number;
  collectionName: string;
  artistName: string;
  artworkUrl100?: string;
  releaseDate?: string;
  trackCount?: number;
  primaryGenreName?: string;
  copyright?: string;
}
interface ItunesTrack {
  wrapperType: 'track';
  kind?: string;
  trackName: string;
  trackNumber: number;
  discNumber: number;
  trackTimeMillis?: number;
}
type ItunesResult = ItunesCollection | ItunesTrack;

const BASE = 'https://itunes.apple.com';

/**
 * Artwork URLs look like …/100x100bb.jpg. Asking for a bigger size returns the largest the
 * store has (tested: 10000x10000 returns 4000×4000 for Daft Punk — Discovery; it never upscales).
 */
export function artworkSizes(url100: string): string[] {
  const swap = (size: number) => url100.replace(/\/\d+x\d+bb\.(jpg|png|webp)$/, `/${size}x${size}bb.jpg`);
  if (swap(1) === url100) return [url100];
  return [swap(10000), swap(3000), swap(1200), swap(600)];
}

function toResult(c: ItunesCollection): SearchResult {
  return {
    source: 'itunes',
    id: String(c.collectionId),
    title: c.collectionName,
    artist: c.artistName,
    year: c.releaseDate?.slice(0, 4),
    trackCount: c.trackCount,
    thumbUrl: c.artworkUrl100,
    single: / - Single$/i.test(c.collectionName) || c.trackCount === 1,
  };
}

// NB: no "media=music". With it, Apple answers iPhone browsers with a redirect to the
// Music app (musics://…), which the browser blocks. entity=album already limits to albums (Apple counts singles as
// albums too, and often returns mostly singles: hence the high limit, see SearchBox).
export const itunesSearchUrl = (term: string) => `${BASE}/search?term=${encodeURIComponent(term)}&entity=album&limit=100`;

export async function searchItunes(term: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const url = itunesSearchUrl(term);
  const data = await fetchJson<{ results: ItunesResult[] }>(url, { source: 'itunes', signal, timeoutMs: 10000 });
  return data.results.filter((r): r is ItunesCollection => r.wrapperType === 'collection').map(toResult);
}

export interface FetchedAlbum {
  data: AlbumData;
  coverUrls: string[];
}

export async function fetchItunesAlbum(id: string, signal?: AbortSignal): Promise<FetchedAlbum> {
  const url = `${BASE}/lookup?id=${encodeURIComponent(id)}&entity=song&limit=200`;
  const data = await fetchJson<{ results: ItunesResult[] }>(url, { source: 'itunes', signal, timeoutMs: 12000 });
  const col = data.results.find((r): r is ItunesCollection => r.wrapperType === 'collection');
  if (!col) throw new Error('iTunes did not return this album');
  const songs = data.results
    .filter((r): r is ItunesTrack => r.wrapperType === 'track')
    .sort((a, b) => a.discNumber - b.discNumber || a.trackNumber - b.trackNumber);
  const multiDisc = new Set(songs.map((t) => t.discNumber)).size > 1;
  const tracks = songs.map((t) => ({
    title: t.trackName,
    durationMs: t.trackTimeMillis,
    ...(multiDisc && t.discNumber ? { disc: t.discNumber } : {}),
  }));
  return {
    data: {
      title: col.collectionName,
      artist: col.artistName,
      tracks,
      // the date part only: the time part is a US timezone offset
      releaseDate: formatReleaseDate(col.releaseDate?.slice(0, 10)),
      runtime: '',
      label: labelFromCopyright(col.copyright),
      genre: col.primaryGenreName ?? '',
      spotifyUrl: '',
    },
    coverUrls: col.artworkUrl100 ? artworkSizes(col.artworkUrl100) : [],
  };
}

export async function pingItunes(): Promise<void> {
  await fetchJson(`${BASE}/search?term=discovery&entity=album&limit=1`, {
    source: 'itunes',
    timeoutMs: 8000,
  });
}
