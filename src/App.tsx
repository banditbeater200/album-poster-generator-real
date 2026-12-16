import { useEffect, useMemo, useRef, useState } from 'react';
import { DesignPanel, DpiBadge } from './components/DesignPanel';
import { EditPanel } from './components/EditPanel';
import { ExportPanel } from './components/ExportPanel';
import { PosterSvg } from './components/PosterSvg';
import { SearchBox } from './components/SearchBox';
import { SourcesPanel } from './components/SourcesPanel';
import { ALL_FACES, facesOf, getFontPair } from './config/fonts';
import { type Cover, coverFromFile, fetchCover } from './lib/cover';
import { fontRegistry, loadFaces } from './lib/fonts';
import { enrichLabel, loadAlbum, loadCover } from './lib/loadAlbum';
import { type AlbumData, type AlbumRef, DEFAULT_DESIGN, type Design, EMPTY_ALBUM } from './lib/model';
import { buildLayout } from './lib/poster';
import type { SearchResult } from './lib/sources/types';
import { fetchSpotifyCode, parseSpotifyAlbumId, type SpotifyCode } from './lib/spotify';

type Tab = 'edit' | 'design' | 'export' | 'sources';

const LS_KEY = 'apg:current:v1';

interface Saved {
  album: AlbumData;
  design: Design;
  ref: AlbumRef | null;
}

function loadSaved(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(LS_KEY) ?? 'null') as Saved | null;
    if (!s) return null;
    return { album: { ...EMPTY_ALBUM, ...s.album }, design: { ...DEFAULT_DESIGN, ...s.design }, ref: s.ref ?? null };
  } catch {
    return null;
  }
}

const DEMO_ALBUM: AlbumData = {
  ...EMPTY_ALBUM,
  title: 'Search for an album',
  artist: 'Your poster appears here',
  tracks: ['Type an artist and album above', 'Tap a result', 'Adjust template, font and size', 'Download the PDF'].map(
    (title) => ({ title }),
  ),
};

export default function App() {
  const saved = useMemo(loadSaved, []);
  const [album, setAlbum] = useState<AlbumData>(saved?.album ?? DEMO_ALBUM);
  const [design, setDesign] = useState<Design>(saved?.design ?? DEFAULT_DESIGN);
  const [ref, setRef] = useState<AlbumRef | null>(saved?.ref ?? null);
  const [cover, setCover] = useState<Cover | null>(null);
  const [spotify, setSpotify] = useState<SpotifyCode | null>(null);
  const [spotifyState, setSpotifyState] = useState<'none' | 'invalid' | 'loading' | 'ok' | 'failed'>('none');
  const [fontsReady, setFontsReady] = useState(0);
  const [fontError, setFontError] = useState<string>();
  const [tab, setTab] = useState<Tab>('design');
  const [showGuides, setShowGuides] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'notice' | 'error' | 'warn'; text: string } | null>(null);
  const loadCtrl = useRef<AbortController | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  // Fonts: load the selected pair (needed for measuring), then the rest in the background
  const pair = getFontPair(design.fontPairId);
  useEffect(() => {
    let alive = true;
    loadFaces(fontRegistry, facesOf(pair))
      .then(() => alive && setFontsReady((n) => n + 1))
      .catch((e) => alive && setFontError(String(e.message ?? e)));
    return () => {
      alive = false;
    };
  }, [pair]);
  useEffect(() => {
    const t = setTimeout(() => {
      // so the font picker previews render in their own typefaces
      loadFaces(fontRegistry, ALL_FACES).then(() => setFontsReady((n) => n + 1), () => undefined);
    }, 1500);
    return () => clearTimeout(t);
  }, []);

  // Refetch the cover of a saved album after a reload
  useEffect(() => {
    if (saved?.ref?.coverUrl && !cover) {
      fetchCover([saved.ref.coverUrl], saved.ref.source === 'itunes' ? 'itunes' : 'coverart')
        .then(setCover)
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Autosave
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (album !== DEMO_ALBUM) localStorage.setItem(LS_KEY, JSON.stringify({ album, design, ref } satisfies Saved));
      } catch {
        /* storage full or disabled: not fatal */
      }
    }, 400);
    return () => clearTimeout(t);
  }, [album, design, ref]);

  // Spotify code
  useEffect(() => {
    const url = album.spotifyUrl.trim();
    if (!url) {
      setSpotify(null);
      setSpotifyState('none');
      return;
    }
    const id = parseSpotifyAlbumId(url);
    if (!id) {
      setSpotify(null);
      setSpotifyState('invalid');
      return;
    }
    let alive = true;
    setSpotifyState('loading');
    fetchSpotifyCode(id).then((code) => {
      if (!alive) return;
      setSpotify(code);
      setSpotifyState(code ? 'ok' : 'failed');
    });
    return () => {
      alive = false;
    };
  }, [album.spotifyUrl]);

  const layout = useMemo(() => {
    if (!facesOf(pair).every((f) => fontRegistry.has(f))) return null;
    return buildLayout(fontRegistry, album, design, cover?.palette, spotify);
    // fontsReady re-runs this once the fonts have arrived
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [album, design, cover, spotify, pair, fontsReady]);

  async function pick(r: SearchResult) {
    loadCtrl.current?.abort();
    const c = new AbortController();
    loadCtrl.current = c;
    setBusy(`Loading ${r.title}…`);
    setNotice(null);
    try {
      const loaded = await loadAlbum(r, c.signal);
      if (c.signal.aborted) return;
      setAlbum(loaded.data);
      setRef(loaded.ref);
      setCover(null);
      if (loaded.notice) setNotice({ kind: 'notice', text: loaded.notice });
      previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setBusy('Loading cover…');
      try {
        const cv = await loadCover(loaded, c.signal);
        if (c.signal.aborted) return;
        setCover(cv);
        setRef({ ...loaded.ref, coverUrl: loaded.coverUrls.find((u) => u) });
      } catch (e) {
        if (!c.signal.aborted)
          setNotice({ kind: 'warn', text: `No cover image could be loaded (${(e as Error).message}). Upload your own in Edit.` });
      }
      setBusy(null);
      // Better label from MusicBrainz (iTunes only has the copyright line). Only if not edited meanwhile.
      if (loaded.ref.source === 'itunes') {
        const autoLabel = loaded.data.label;
        enrichLabel(loaded.data, c.signal).then((label) => {
          if (label && !c.signal.aborted) setAlbum((a) => (a.label === autoLabel ? { ...a, label } : a));
        });
      }
    } catch (e) {
      if (!c.signal.aborted) setNotice({ kind: 'error', text: `Could not load the album: ${(e as Error).message}` });
      setBusy(null);
    }
  }

  async function upload(f: File) {
    setBusy('Reading image…');
    try {
      const cv = await coverFromFile(f);
      setCover(cv);
      setRef((r) => (r ? { ...r, coverUrl: undefined } : r));
      setNotice({ kind: 'notice', text: `Using your image (${cv.width} × ${cv.height} px).` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  const patchDesign = (d: Partial<Design>) => setDesign((x) => ({ ...x, ...d }));
  const isDemo = album === DEMO_ALBUM;

  return (
    <div className="app">
      <header className="topbar">
        <h1>Album Poster Generator</h1>
      </header>
      <main className="layout">
        <div className="col-left">
          <SearchBox onPick={pick} busy={!!busy && busy.startsWith('Loading ')} />
          <section className="card preview-card" ref={previewRef}>
            {busy && <div className="busy">{busy}</div>}
            {notice && <p className={notice.kind}>{notice.text}</p>}
            {fontError && <p className="error">Fonts failed to load: {fontError}. Reload the page.</p>}
            <div className="preview-wrap">
              {layout ? (
                <PosterSvg className="poster" layout={layout} coverUrl={cover?.url} showGuides={showGuides} />
              ) : (
                <div className="poster placeholder">Loading fonts…</div>
              )}
            </div>
            {layout && !isDemo && (
              <div className="preview-meta">
                <DpiBadge cover={cover} layout={layout} />
                {layout.trackFit.truncated > 0 && (
                  <p className="warn small">
                    {layout.trackFit.truncated} long track title{layout.trackFit.truncated > 1 ? 's were' : ' was'} shortened with “…”.
                    Edit them in Edit → Tracks, or turn on Clean titles.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
        <div className="col-right">
          <nav className="tabs" role="tablist">
            {(['design', 'edit', 'export', 'sources'] as Tab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                {{ design: 'Design', edit: 'Edit', export: 'Export', sources: 'Sources' }[t]}
              </button>
            ))}
          </nav>
          <section className="card">
            {tab === 'edit' && (
              <EditPanel
                album={album}
                design={design}
                onAlbum={setAlbum}
                onDesign={patchDesign}
                onUpload={upload}
                spotifyState={spotifyState}
              />
            )}
            {tab === 'design' && layout && (
              <DesignPanel
                design={design}
                onDesign={patchDesign}
                cover={cover}
                layout={layout}
                showGuides={showGuides}
                onGuides={setShowGuides}
              />
            )}
            {tab === 'export' && layout && (
              isDemo ? <p className="muted">Search for an album first.</p> : <ExportPanel layout={layout} album={album} design={design} cover={cover} />
            )}
            {tab === 'sources' && <SourcesPanel />}
          </section>
        </div>
      </main>
      <footer className="foot muted small">
        Personal use. Album data from iTunes and MusicBrainz, covers from Apple and the Cover Art Archive. Fonts: SIL Open Font
        License.
      </footer>
    </div>
  );
}
