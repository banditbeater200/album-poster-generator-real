import { useEffect, useState } from 'react';
import { fetchSpotifyCode } from '../lib/spotify';
import { getSourceStatus, onSourceStatus, SOURCE_LABELS, type SourceId } from '../lib/sources/http';
import { pingItunes } from '../lib/sources/itunes';
import { pingCoverArt, pingMusicBrainz } from '../lib/sources/musicbrainz';

const SOURCES: SourceId[] = ['itunes', 'musicbrainz', 'coverart', 'spotify'];

const ROLE: Record<SourceId, string> = {
  itunes: 'search, tracklists, covers up to 4000 px',
  musicbrainz: 'second search source, labels, genres',
  coverart: 'covers for MusicBrainz albums',
  spotify: 'Spotify codes (unofficial, optional)',
};

export function SourcesPanel() {
  const [status, setStatus] = useState(getSourceStatus);
  const [testing, setTesting] = useState(false);
  useEffect(() => onSourceStatus(setStatus), []);

  async function testAll() {
    setTesting(true);
    await Promise.allSettled([
      pingItunes(),
      pingMusicBrainz(),
      pingCoverArt(),
      // Spotify code for Daft Punk — Discovery; fetchSpotifyCode never throws
      fetchSpotifyCode('2noRn2Aes5aoNVsU6iWThc'),
    ]);
    setTesting(false);
  }

  return (
    <div className="panel">
      <ul className="sources">
        {SOURCES.map((s) => {
          const st = status[s];
          return (
            <li key={s}>
              <span className={`dot ${st.state}`} aria-label={st.state} />
              <span className="src-name">
                <strong>{SOURCE_LABELS[s]}</strong>
                <small>{ROLE[s]}</small>
                {st.state === 'error' && <small className="error">{st.message}</small>}
              </span>
              <span className="src-ms">
                {st.state === 'ok' ? `OK${st.ms !== undefined ? ` · ${st.ms} ms` : ''}` : st.state === 'error' ? 'Failed' : 'Not tried'}
              </span>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={testAll} disabled={testing}>
        {testing ? 'Testing…' : 'Test all sources'}
      </button>
      <p className="muted small">
        Green means the service answered from your browser. If iTunes fails, search switches to MusicBrainz
        automatically. MusicBrainz allows one request per second, so it is a little slower.
      </p>
    </div>
  );
}
