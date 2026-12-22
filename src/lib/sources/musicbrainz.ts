import type { AlbumData } from '../model';
import { formatReleaseDate } from '../text';
import { fetchJson, SourceError, sleep } from './http';
import type { FetchedAlbum } from './itunes';
import type { SearchResult } from './types';

const BASE = 'https://musicbrainz.org/ws/2';
const CAA = 'https://coverartarchive.org';

/**
 * MusicBrainz allows 1 request per second per client. Every call goes through this queue,
 * which spaces requests 1.1 s apart, and retries "busy" (503) answers a couple of times.
 */
let chain: Promise<unknown> = Promise.resolve();
let last = 0;
function mbFetch<T>(path: string, signal?: AbortSignal): Promise<T> {
  const run = async () => {
    for (let attempt = 0; ; attempt++) {
      const wait = last + 1100 - Date.now();
      if (wait > 0) await sleep(wait);
      // Cancelled while waiting for the slot: skip the request and leave the slot for the next one
      if (signal?.aborted) throw new SourceError('Cancelled', 'musicbrainz');
      last = Date.now();
      try {
        return await fetchJson<T>(`${BASE}/${path}${path.includes('?') ? '&' : '?'}fmt=json`, {
          source: 'musicbrainz',
          signal,
          timeoutMs: 12000,
        });
      } catch (e) {
        const busy = e instanceof SourceError && (e.httpStatus === 503 || e.httpStatus === 429);
        if (!busy || attempt >= 3 || signal?.aborted) throw e;
        await sleep(1500 * (attempt + 1));
      }
    }
  };
  const p = chain.then(run, run);
  chain = p.catch(() => undefined);
  return p;
}

interface MbArtistCredit {
  name: string;
  joinphrase?: string;
}
interface MbReleaseGroup {
  id: string;
  title: string;
  score?: number;
  'primary-type'?: string;
  'secondary-types'?: string[];
  'first-release-date'?: string;
  'artist-credit'?: MbArtistCredit[];
  genres?: { name: string; count: number }[];
}
interface MbRelease {
  id: string;
  title: string;
  status?: string;
  date?: string;
  country?: string;
  'artist-credit'?: MbArtistCredit[];
  'label-info'?: { label?: { name: string } }[];
  'cover-art-archive'?: { front: boolean };
  media: { position: number; tracks?: { position: number; title: string; length?: number | null }[] }[];
}

const credit = (ac?: MbArtistCredit[]) => (ac ?? []).map((a) => a.name + (a.joinphrase ?? '')).join('').trim();

function norm(s: string) {
  return s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function luceneEscape(s: string) {
  return s.replace(/([+\-!(){}[\]^"~*?:\\/]|&&|\|\|)/g, '\\$1');
}

export async function searchMusicBrainz(term: string, signal?: AbortSignal): Promise<SearchResult[]> {
  // "Artist - Album" gets a precise query; anything else is a free-text search
  const parts = term.split(/\s+[-–—]\s+/);
  const query =
    parts.length === 2
      ? `releasegroup:"${luceneEscape(parts[1])}" AND artist:"${luceneEscape(parts[0])}"`
      : luceneEscape(term);
  const data = await mbFetch<{ 'release-groups': MbReleaseGroup[] }>(
    `release-group/?query=${encodeURIComponent(query)}&limit=50`,
    signal,
  );
  const t = norm(term);
  return data['release-groups']
    .map((rg) => {
      const artist = credit(rg['artist-credit']);
      // Re-rank: the real album beats fan uploads whose *title* contains the whole search
      let score = rg.score ?? 0;
      if (artist && t.includes(norm(artist))) score += 40;
      if (t.includes(norm(rg.title))) score += 20;
      if (rg['primary-type'] === 'Album') score += 10;
      if (rg['secondary-types']?.length) score -= 15;
      return { rg, artist, score };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ rg, artist }) => ({
      source: 'musicbrainz' as const,
      id: rg.id,
      title: rg.title,
      artist,
      year: rg['first-release-date']?.slice(0, 4),
      type: [rg['primary-type'], ...(rg['secondary-types'] ?? [])].filter(Boolean).join(' · '),
      single: rg['primary-type'] === 'Single',
      thumbUrl: `${CAA}/release-group/${rg.id}/front-250`,
    }));
}

/** Pick the most "canonical" release: official, has cover art, earliest, fewest bonus tracks. */
function pickRelease(releases: MbRelease[]): MbRelease | undefined {
  const count = (r: MbRelease) => r.media.reduce((s, m) => s + (m.tracks?.length ?? 0), 0);
  return [...releases].sort((a, b) => {
    const k = (r: MbRelease) => [
      r.status === 'Official' ? 0 : 1,
      r['cover-art-archive']?.front ? 0 : 1,
      r.date ? r.date.padEnd(10, '9') : '9999',
    ];
    const ka = k(a);
    const kb = k(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
    return count(a) - count(b);
  })[0];
}

export async function fetchMusicBrainzAlbum(releaseGroupId: string, signal?: AbortSignal): Promise<FetchedAlbum> {
  const rg = await mbFetch<MbReleaseGroup>(`release-group/${releaseGroupId}?inc=genres+artist-credits`, signal);
  const rel = await mbFetch<{ releases: MbRelease[] }>(
    `release?release-group=${releaseGroupId}&inc=recordings+labels+media+artist-credits&limit=50`,
    signal,
  );
  const release = pickRelease(rel.releases);
  const media = (release?.media ?? []).filter((m) => m.tracks?.length).sort((a, b) => a.position - b.position);
  const multiDisc = media.length > 1;
  const tracks = media.flatMap((m) =>
    (m.tracks ?? []).map((t) => ({
      title: t.title,
      durationMs: t.length ?? undefined,
      ...(multiDisc ? { disc: m.position } : {}),
    })),
  );
  const labels = (release?.['label-info'] ?? []).map((l) => l.label?.name).filter((x): x is string => !!x);
  const genre = [...(rg.genres ?? [])].sort((a, b) => b.count - a.count)[0]?.name ?? '';
  const data: AlbumData = {
    title: rg.title,
    artist: credit(rg['artist-credit']) || credit(release?.['artist-credit']),
    tracks,
    releaseDate: formatReleaseDate(rg['first-release-date'] || release?.date),
    runtime: '',
    label: Array.from(new Set(labels)).join(' / '),
    genre: genre ? genre.replace(/\b\w/g, (c) => c.toUpperCase()) : '',
    spotifyUrl: '',
  };
  // The release group's cover is the one the community picked as best (often the largest scan)
  const coverUrls = [`${CAA}/release-group/${releaseGroupId}/front`];
  if (release?.['cover-art-archive']?.front) coverUrls.push(`${CAA}/release/${release.id}/front`);
  coverUrls.push(`${CAA}/release-group/${releaseGroupId}/front-1200`);
  return { data, coverUrls };
}

/** Look up the label (and genre) of an album found elsewhere, e.g. on iTunes. */
export async function lookupLabel(
  artist: string,
  title: string,
  signal?: AbortSignal,
): Promise<{ label: string; genre: string } | null> {
  const q = `releasegroup:"${luceneEscape(title)}" AND artist:"${luceneEscape(artist)}" AND primarytype:album`;
  const res = await mbFetch<{ 'release-groups': MbReleaseGroup[] }>(
    `release-group/?query=${encodeURIComponent(q)}&limit=3`,
    signal,
  );
  const rg = res['release-groups'].find((r) => (r.score ?? 0) >= 90 && norm(r.title) === norm(title));
  if (!rg) return null;
  const rel = await mbFetch<{ releases: MbRelease[] }>(
    `release?release-group=${rg.id}&inc=labels&status=official&limit=25`,
    signal,
  );
  const counts = new Map<string, number>();
  for (const r of rel.releases)
    for (const l of r['label-info'] ?? []) if (l.label?.name) counts.set(l.label.name, (counts.get(l.label.name) ?? 0) + 1);
  const label = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  return { label, genre: '' };
}

interface MbRelation {
  type: string;
  direction: string;
  begin?: string | null;
  end?: string | null;
  ended?: boolean;
  artist?: { name: string };
}

/** Who was in the band in the given year (everyone still in it when there is no year), alphabetical. */
export function membersIn(relations: MbRelation[], year?: number): string[] {
  const names = relations
    .filter((r) => {
      if (r.type !== 'member of band' || r.direction !== 'backward' || !r.artist?.name) return false;
      if (!year) return !r.ended;
      const begin = Number(r.begin?.slice(0, 4)) || 0;
      const end = Number(r.end?.slice(0, 4)) || (r.ended ? 0 : 9999);
      return begin <= year && year <= end;
    })
    .map((r) => r.artist!.name);
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

/** Band members at the time of the release; empty for solo artists and unknown bands. */
export async function lookupMembers(artist: string, year?: number, signal?: AbortSignal): Promise<string[]> {
  const found = await mbFetch<{ artists: { id: string; name: string; type?: string; score?: number }[] }>(
    `artist/?query=${encodeURIComponent(`artist:"${luceneEscape(artist)}"`)}&limit=5`,
    signal,
  );
  const a = found.artists.find((x) => (x.score ?? 0) >= 90 && norm(x.name) === norm(artist));
  if (!a || a.type !== 'Group') return [];
  const full = await mbFetch<{ relations?: MbRelation[] }>(`artist/${a.id}?inc=artist-rels`, signal);
  return membersIn(full.relations ?? [], year);
}

export async function pingMusicBrainz(): Promise<void> {
  await mbFetch(`release-group/?query=discovery&limit=1`);
}

export async function pingCoverArt(): Promise<void> {
  // Daft Punk — Discovery: the index is a small JSON file
  await fetchJson(`${CAA}/release-group/48117b90-a16e-34ca-a514-19c702df1158`, { source: 'coverart', timeoutMs: 10000 });
}
