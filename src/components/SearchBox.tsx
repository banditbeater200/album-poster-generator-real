import { useRef, useState } from 'react';
import { search, type SearchMode } from '../lib/loadAlbum';
import type { SearchResult } from '../lib/sources/types';
import { Switch } from './Switch';

/** Longer lists are cut here */
const MAX_SHOWN = 40;

interface Props {
  onPick: (r: SearchResult) => void;
  busy: boolean;
  /** keep the result list open after a pick (adding several albums), and mark picked ones */
  keepResults?: boolean;
}

export function SearchBox({ onPick, busy, keepResults }: Props) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [term, setTerm] = useState('');
  const [mode, setMode] = useState<SearchMode>('auto');
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  /** singles are left out until this is switched on */
  const [singles, setSingles] = useState(false);
  const ctrl = useRef<AbortController | null>(null);

  async function run(e?: React.FormEvent) {
    e?.preventDefault();
    const t = term.trim();
    if (!t) return;
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setLoading(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const out = await search(t, mode, c.signal);
      if (c.signal.aborted) return;
      setResults(out.results);
      setNotice(out.notice);
    } catch (err) {
      if (!c.signal.aborted) {
        setResults(null);
        setError(`Search failed: ${(err as Error).message}. Check “Sources” below to see which services respond.`);
      }
    } finally {
      if (ctrl.current === c) setLoading(false);
    }
  }

  const matching = results?.filter((r) => singles || !r.single) ?? [];
  const shown = matching.slice(0, MAX_SHOWN);
  const hidden = results && !singles ? results.length - matching.length : 0;

  return (
    <section className="card search">
      <form onSubmit={run} className="search-row">
        <input
          type="search"
          inputMode="search"
          enterKeyHint="search"
          placeholder="Artist and album, e.g. Daft Punk Discovery"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          aria-label="Search for an album"
        />
        <button type="submit" className="primary" disabled={loading || !term.trim()}>
          {loading ? '…' : 'Search'}
        </button>
      </form>
      <div className="seg small" role="group" aria-label="Source">
        <button
          type="button"
          className={mode === 'auto' ? 'on' : ''}
          aria-pressed={mode === 'auto'}
          onClick={() => setMode('auto')}
        >
          iTunes (+ MusicBrainz fallback)
        </button>
        <button
          type="button"
          className={mode === 'musicbrainz' ? 'on' : ''}
          aria-pressed={mode === 'musicbrainz'}
          onClick={() => setMode('musicbrainz')}
        >
          MusicBrainz only
        </button>
      </div>
      <Switch label="Show singles too" checked={singles} onChange={setSingles} />
      {notice && <p className="notice">{notice}</p>}
      {error && <p className="error">{error}</p>}
      {results && results.length === 0 && <p className="muted">No albums found. Try fewer words, or “Artist - Album”.</p>}
      {hidden > 0 && (
        <p className="muted small">
          {shown.length ? '' : 'Only singles found. '}
          {hidden} single{hidden === 1 ? '' : 's'} hidden. Turn on “Show singles too” to see {hidden === 1 ? 'it' : 'them'}.
        </p>
      )}
      {shown.length > 0 && (
        <ul className="results">
          {shown.map((r) => (
            <li key={`${r.source}:${r.id}`}>
              <button
                type="button"
                disabled={busy || picked.has(`${r.source}:${r.id}`)}
                onClick={() => {
                  onPick(r);
                  if (keepResults) setPicked((s) => new Set(s).add(`${r.source}:${r.id}`));
                  else setResults(null);
                }}
              >
                {r.thumbUrl ? (
                  <img src={r.thumbUrl} alt="" loading="lazy" width={48} height={48} onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                ) : (
                  <span className="thumb" />
                )}
                <span className="r-text">
                  <strong>{r.title}</strong>
                  <span>
                    {r.artist}
                    {r.year ? ` · ${r.year}` : ''}
                    {r.trackCount ? ` · ${r.trackCount} tracks` : ''}
                    {r.type ? ` · ${r.type}` : ''}
                  </span>
                </span>
                <span className="src-tag">{picked.has(`${r.source}:${r.id}`) ? '✓ Added' : r.source === 'itunes' ? 'iTunes' : 'MB'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
