import { useEffect, useMemo, useRef, useState } from 'react';
import { CollectionView, CURRENT_STYLE } from './components/CollectionView';
import { DesignPanel, DpiBadge } from './components/DesignPanel';
import { EditPanel } from './components/EditPanel';
import { GuideView } from './components/GuideView';
import { ExportPanel } from './components/ExportPanel';
import { LockButton } from './components/PasswordGate';
import { PosterSvg } from './components/PosterSvg';
import { SearchBox } from './components/SearchBox';
import { SourcesPanel } from './components/SourcesPanel';
import { StylePanel } from './components/StylePanel';
import { ThemeToggle } from './components/ThemeToggle';
import { TypePicker } from './components/TypePicker';
import { ConnectAsk } from './components/ConnectDevice';
import { WallView } from './components/WallView';
import { MockupView } from './components/MockupView';
import { facesOf, getFontPair } from './config/fonts';
import { buildBackup, parseBackup } from './lib/backup';
import { type Cover, coverFromBytes, coverFromFile } from './lib/cover';
import { UpscalePanel } from './components/UpscalePanel';
import { deleteCover, getCover, putCover } from './lib/coverStore';
import { downloadBlob } from './lib/download';
import { fontRegistry, loadFaces } from './lib/fonts';
import { findMissingGlyphs } from './lib/glyphs';
import { enrichLabel, loadAlbum, loadCover } from './lib/loadAlbum';
import { type AlbumData, type AlbumRef, DEFAULT_DESIGN, type Design, EMPTY_ALBUM } from './lib/model';
import { buildLayout, fileNameFor, requiredFaces } from './lib/poster';
import { buildPosterImages, type ExtraImages, imageSignature, type PosterImages, stickerAspectOf } from './lib/posterImages';
import { bgSampleFor } from './lib/spotifyBackground';
import type { BgSample, Layout } from './lib/layout';
import { coverForProject, thumbFromCover } from './lib/projectCover';
import { pdfForProject } from './lib/projectPdf';
import { extrasForProject, posterCanvasForProject } from './lib/projectRaster';
import { newId, normalizeProject, projectName, PROJECTS_KEY, type Project, readProjects, upsertProject, writeProjects } from './lib/projects';
import { typePatch } from './config/sfTypes';
import { lookupMembers } from './lib/sources/musicbrainz';
import type { SearchResult } from './lib/sources/types';
import { fetchSpotifyCode, parseSpotifyAlbumId, type SpotifyCode } from './lib/spotify';
import { applyStyle, READY_STYLES, readStyles, STYLES_KEY, type StylePreset, styleFrom, writeStyles } from './lib/styles';
import { zipSequential } from './lib/zip';
import { deleteSticker, getSticker, prepareSticker, putSticker, type StoredSticker } from './lib/stickerStore';
import { textureImage } from './lib/textures';
import { markDeleted, readSync, runSync, SYNC_KEY, type CloudPoster, type SyncResult, type SyncState, writeSync, connect as connectSync } from './lib/sync';
import './wall.css';

type Tab = 'edit' | 'design' | 'export' | 'sources';
type View = 'poster' | 'collection' | 'wall' | 'mockups' | 'guide';

const OLD_KEY = 'apg:current:v1';
const CURRENT_KEY = 'apg:currentId:v1';

const DEMO_ALBUM: AlbumData = {
  ...EMPTY_ALBUM,
  title: 'Search for an album',
  artist: 'Your poster appears here',
  tracks: ['Type an artist and album above', 'Tap a result', 'Choose a poster type, font and size', 'Download the PDF'].map(
    (title) => ({ title }),
  ),
};

/** Spotify style text colours back on 'auto' (taken from the new cover) */
const AUTO_SF_COLORS = { sfTitleColor: 'auto', sfDetailColor: 'auto', sfTrackColor: 'auto', sfBarsColor: 'auto' } as const;

/** Colours picked from one cover don't suit the next: back to automatic (a white or black background stays). */
const freshColors = (d: Design): Design => ({
  ...d,
  ...AUTO_SF_COLORS,
  ...(['auto', 'white', 'black'].includes(d.sfBgColor) ? {} : { sfBgColor: 'auto', sfDarken: d.sfDarken || (d.sfBackground === 'gallery' ? 0 : DEFAULT_DESIGN.sfDarken) }),
});

/** A stored sticker plus an object URL for the preview (revoked when replaced) */
function stickerWithUrl(s: StoredSticker): NonNullable<ExtraImages['sticker']> {
  return { ...s, url: URL.createObjectURL(new Blob([s.bytes as BlobPart], { type: s.mime })) };
}

/** Saved posters, with a one-time move of the chunk-1 single autosave into the list. */
function initialProjects(): Project[] {
  const list = readProjects(localStorage);
  if (list.length) return list;
  try {
    const old = JSON.parse(localStorage.getItem(OLD_KEY) ?? 'null') as { album: AlbumData; design: Design; ref: AlbumRef | null } | null;
    if (old?.album?.title) {
      const p = normalizeProject({ id: newId(), album: old.album, design: old.design, ref: old.ref });
      writeProjects(localStorage, [p]);
      localStorage.setItem(CURRENT_KEY, p.id);
      return [p];
    }
  } catch {
    /* ignore */
  }
  return [];
}

export default function App() {
  const [projects, setProjects] = useState<Project[]>(initialProjects);
  const [currentId, setCurrentId] = useState<string | null>(() => {
    const id = localStorage.getItem(CURRENT_KEY);
    return id && projects.some((p) => p.id === id) ? id : null;
  });
  const start = projects.find((p) => p.id === currentId);
  const [album, setAlbum] = useState<AlbumData>(start?.album ?? DEMO_ALBUM);
  const [design, setDesign] = useState<Design>(start?.design ?? projects.at(-1)?.design ?? DEFAULT_DESIGN);
  const [ref, setRef] = useState<AlbumRef | null>(start?.ref ?? null);
  const [cover, setCover] = useState<Cover | null>(null);
  const [styles, setStyles] = useState<StylePreset[]>(() => readStyles(localStorage));
  const [status, setStatus] = useState<Record<string, string | undefined>>({});
  const [view, setView] = useState<View>('poster');
  const [spotify, setSpotify] = useState<SpotifyCode | null>(null);
  const [spotifyState, setSpotifyState] = useState<'none' | 'invalid' | 'loading' | 'ok' | 'failed'>('none');
  const [fontsReady, setFontsReady] = useState(0);
  const [fontError, setFontError] = useState<string>();
  const [tab, setTab] = useState<Tab>('design');
  const [showGuides, setShowGuides] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'notice' | 'error' | 'warn'; text: string } | null>(null);
  const [zipBusy, setZipBusy] = useState<string | null>(null);
  const [wallCovers, setWallCovers] = useState<Record<string, Cover | null>>({});
  /** Spotify style posters on the Wall: their cover colours and generated background images */
  const [wallSf, setWallSf] = useState<Record<string, { sample: BgSample | null; images: PosterImages }>>({});
  /** colours sampled from the cover for the poster background (null without a cover) */
  const [bgSample, setBgSample] = useState<BgSample | null>(null);
  /** generated images the open poster draws (Spotify background, texture, sticker) */
  const [posterImages, setPosterImages] = useState<PosterImages | null>(null);
  /** Texture tile for the open poster's design.textureId (null when off) */
  const [texture, setTexture] = useState<ExtraImages['texture']>(null);
  /** The open poster's sticker image (from IndexedDB), with an object URL for the preview */
  const [sticker, setSticker] = useState<ExtraImages['sticker']>(null);
  const [stickerError, setStickerError] = useState<string | null>(null);
  /** bumped whenever the open poster's sticker is replaced; late loads with an old number are dropped */
  const stickerGen = useRef(0);
  const extraImages = useMemo<ExtraImages | null>(() => (texture || sticker ? { texture, sticker } : null), [texture, sticker]);
  const loadCtrl = useRef<AbortController | null>(null);
  const zipCtrl = useRef<AbortController | null>(null);
  const addQueue = useRef<Promise<void>>(Promise.resolve());
  const previewRef = useRef<HTMLDivElement>(null);
  const currentIdRef = useRef(currentId);
  currentIdRef.current = currentId;
  /** bumped whenever the open poster's cover is replaced; late loads with an old number are dropped */
  const coverGen = useRef(0);
  /** posters deleted while their album was still loading in the background */
  const deletedIds = useRef(new Set<string>());
  const [wallTick, setWallTick] = useState(0);
  /** GitHub sync settings on this device (null when not connected) */
  const [sync, setSync] = useState<SyncState | null>(() => readSync(localStorage));
  const [syncBusy, setSyncBusy] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<{ kind: 'notice' | 'error' | 'warn'; text: string } | null>(null);
  const syncRunning = useRef(false);
  /** each poster's version (updatedAt) at the last sync since the site was opened */
  const syncedAt = useRef(new Map<string, number>());
  const lastTry = useRef({ at: 0, failed: false });
  const statusRef = useRef(status);
  statusRef.current = status;
  const syncRef = useRef(sync);
  syncRef.current = sync;
  const projectsRef = useRef(projects);
  projectsRef.current = projects;

  // Fonts: only what the open poster needs (the font list and the Wall load theirs when shown)
  const pair = getFontPair(design.fontPairId);
  const faces = requiredFaces(design);
  const facesKey = faces.join(',');
  useEffect(() => {
    let alive = true;
    loadFaces(fontRegistry, facesKey.split(','))
      .then(() => {
        if (!alive) return;
        setFontError(undefined);
        setFontsReady((n) => n + 1);
      })
      .catch((e) => alive && setFontError(String(e.message ?? e)));
    return () => {
      alive = false;
    };
  }, [facesKey]);

  // The open poster's cover after a reload: IndexedDB first (keeps uploaded covers), else its URL
  useEffect(() => {
    if (start && !cover) {
      const gen = coverGen.current;
      coverForProject(start).then((c) => {
        if (c && coverGen.current === gen && currentIdRef.current === start.id) setCover(c);
        else if (c) URL.revokeObjectURL(c.url);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Free the previous cover image's memory whenever it is replaced
  useEffect(() => () => void (cover && URL.revokeObjectURL(cover.url)), [cover]);

  // Texture tile (generated once per texture, then cached by textures.ts)
  const textureId = design.textureId;
  useEffect(() => {
    let alive = true;
    if (!textureId || textureId === 'none') {
      setTexture(null);
      return;
    }
    textureImage(textureId).then(
      (t) => alive && setTexture({ bytes: t.bytes, mime: t.mime, url: t.url, tilePx: t.tilePx }),
      () => alive && setTexture(null),
    );
    return () => {
      alive = false;
    };
  }, [textureId]);

  // The open poster's sticker: load it whenever another poster is opened
  useEffect(() => {
    const gen = ++stickerGen.current;
    setSticker(null);
    setStickerError(null);
    if (!currentId) return;
    getSticker(currentId).then((s) => {
      if (s && stickerGen.current === gen && currentIdRef.current === currentId) setSticker(stickerWithUrl(s));
    });
  }, [currentId]);

  // Free the previous sticker image's memory whenever it is replaced
  useEffect(() => () => void (sticker?.url && URL.revokeObjectURL(sticker.url)), [sticker]);

  // Another tab of this site changed the saved posters or styles: take them over
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key === PROJECTS_KEY) setProjects(readProjects(localStorage));
      if (e.key === STYLES_KEY) setStyles(readStyles(localStorage));
      if (e.key === SYNC_KEY) setSync(readSync(localStorage));
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);

  // Keep the open poster in the saved list
  useEffect(() => {
    if (!currentId || album === DEMO_ALBUM) return;
    setProjects((list) => {
      const old = list.find((p) => p.id === currentId);
      if (old && old.album === album && old.design === design && old.ref === ref) return list;
      return upsertProject(list, { id: currentId, album, design, ref, thumb: old?.thumb, updatedAt: Date.now() });
    });
  }, [currentId, album, design, ref]);

  // Persist (debounced)
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        writeProjects(localStorage, projects);
        writeStyles(localStorage, styles);
        if (currentId) localStorage.setItem(CURRENT_KEY, currentId);
        else localStorage.removeItem(CURRENT_KEY);
      } catch {
        setNotice({ kind: 'warn', text: 'This browser’s storage is full, so changes may not be saved. Save a backup file in My posters.' });
      }
    }, 400);
    return () => clearTimeout(t);
  }, [projects, styles, currentId]);

  // Sync settings are small: save them straight away
  useEffect(() => {
    try {
      writeSync(localStorage, sync);
    } catch {
      /* storage full: the warning above covers it */
    }
  }, [sync]);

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

  // Spotify style: sample the cover's colours for this page shape
  const sampleKey = `${design.sizeId}|${design.customWidthCm}|${design.customHeightCm}`;
  useEffect(() => {
    let alive = true;
    if (!cover) {
      setBgSample(null);
      return;
    }
    bgSampleFor(design, cover).then((s) => alive && setBgSample(s));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sampleKey, cover]);

  const stickerAspect = stickerAspectOf(extraImages);
  const freshLayout = useMemo(() => {
    if (!facesKey.split(',').every((f) => fontRegistry.has(f))) return null;
    return buildLayout(fontRegistry, album, design, cover?.palette, spotify, { bgSample, stickerAspect });
    // fontsReady re-runs this once the fonts have arrived
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [album, design, cover, spotify, facesKey, fontsReady, bgSample, stickerAspect]);

  // While a newly picked font is still loading, the poster stays as it was
  const lastLayout = useRef<{ id: string | null; layout: Layout } | null>(null);
  useEffect(() => {
    if (freshLayout) lastLayout.current = { id: currentId, layout: freshLayout };
  }, [freshLayout, currentId]);
  const layout = freshLayout ?? (lastLayout.current?.id === currentId ? lastLayout.current.layout : null);

  // Generated images (blurred background, fades, texture, sticker) for the preview
  const imgSig = layout ? imageSignature(layout) : '';
  useEffect(() => {
    let alive = true;
    if (!layout || !imgSig) {
      setPosterImages(null);
      return;
    }
    buildPosterImages(layout, cover, extraImages).then((m) => alive && setPosterImages(m));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imgSig, cover, extraImages]);

  const missingGlyphs = useMemo(() => (layout ? findMissingGlyphs(layout, fontRegistry) : []), [layout]);

  const patchProject = (id: string, f: (p: Project) => Project) =>
    setProjects((list) => list.map((p) => (p.id === id ? f(p) : p)));

  /** Store a cover for a project and refresh its list thumbnail */
  async function saveCover(id: string, c: Cover, uploaded: boolean) {
    await putCover(id, { bytes: c.bytes, mime: c.mime, uploaded });
    const thumb = await thumbFromCover(c);
    // a new cover is a change worth syncing
    patchProject(id, (p) => ({ ...p, ...(thumb ? { thumb } : {}), updatedAt: Date.now() }));
    // the Wall keeps its own copies: drop the old one so it reloads
    setWallCovers((w) => {
      if (!(id in w)) return w;
      const { [id]: old, ...rest } = w;
      if (old) URL.revokeObjectURL(old.url);
      return rest;
    });
    setWallTick((t) => t + 1);
  }

  /** Poster screen: every album picked becomes a new saved poster in the current style. */
  async function pick(r: SearchResult) {
    loadCtrl.current?.abort();
    const c = new AbortController();
    loadCtrl.current = c;
    setBusy(`Loading ${r.title}…`);
    setNotice(null);
    try {
      const loaded = await loadAlbum(r, c.signal);
      if (c.signal.aborted) return;
      const id = newId();
      const gen = ++coverGen.current;
      setCurrentId(id);
      setAlbum(loaded.data);
      // a new album gets its own cover colours: palette-position picks from the last cover don't carry over
      setDesign(freshColors);
      setRef(loaded.ref);
      setCover(null);
      if (loaded.notice) setNotice({ kind: 'notice', text: loaded.notice });
      previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setBusy('Loading cover…');
      try {
        const cv = await loadCover(loaded, c.signal);
        if (c.signal.aborted) return;
        if (coverGen.current !== gen) {
          // the user uploaded their own cover (or opened another poster) meanwhile: keep theirs
          URL.revokeObjectURL(cv.url);
        } else {
          setCover(cv);
          setRef({ ...loaded.ref, coverUrl: loaded.coverUrls.find((u) => u) });
          void saveCover(id, cv, false);
        }
      } catch (e) {
        if (!c.signal.aborted)
          setNotice({ kind: 'warn', text: `No cover image could be loaded (${(e as Error).message}). Upload your own in Edit.` });
      }
      setBusy(null);
      // Better label from MusicBrainz (iTunes only has the copyright line). Only if not edited meanwhile.
      if (loaded.ref.source === 'itunes') {
        const autoLabel = loaded.data.label;
        enrichLabel(loaded.data, c.signal).then((label) => {
          if (label && !c.signal.aborted && currentIdRef.current === id)
            setAlbum((a) => (a.label === autoLabel ? { ...a, label } : a));
        });
      }
    } catch (e) {
      if (!c.signal.aborted) setNotice({ kind: 'error', text: `Could not load the album: ${(e as Error).message}` });
      setBusy(null);
    }
  }

  // Gallery prints the band members: look them up once per poster (an emptied field stays empty)
  const fontBeforeGallery = useRef<string | null>(null);
  const membersTried = useRef<string | null>(null);
  useEffect(() => {
    const id = currentId;
    const artist = album.artist.trim();
    if (design.sfBackground !== 'gallery' || !id || !artist || busy || album.credits !== undefined) return;
    const key = `${id}|${artist}`;
    if (membersTried.current === key) return;
    membersTried.current = key;
    const year = Number(/\b(19|20)\d\d\b/.exec(album.releaseDate)?.[0]) || undefined;
    lookupMembers(artist, year).then(
      (names) => {
        if (currentIdRef.current === id)
          setAlbum((a) => (a.credits === undefined && a.artist.trim() === artist ? { ...a, credits: names.join('\n') } : a));
      },
      () => undefined, // offline or busy: tried again the next time the poster is opened
    );
  }, [design.sfBackground, currentId, album.artist, album.releaseDate, album.credits, busy]);

  /** AI upscale finished: swap in the sharper cover (same colours) and store it for exports */
  async function upscaled(r: { bytes: Uint8Array; mime: string }) {
    const id = currentId;
    const before = cover;
    if (!id || !before) return;
    const gen = ++coverGen.current;
    try {
      const cv = await coverFromBytes(r.bytes, r.mime, before.origin);
      if (coverGen.current !== gen || currentIdRef.current !== id) {
        URL.revokeObjectURL(cv.url);
        return;
      }
      const sharp = { ...cv, palette: before.palette };
      setCover(sharp);
      await saveCover(id, sharp, true);
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    }
  }

  async function upload(f: File) {
    setBusy('Reading image…');
    try {
      const cv = await coverFromFile(f);
      let id = currentId;
      if (!id) {
        id = newId();
        setCurrentId(id);
        if (album === DEMO_ALBUM) setAlbum({ ...EMPTY_ALBUM, title: 'Untitled' });
      }
      coverGen.current++;
      setCover(cv);
      setRef((r) => (r ? { ...r, coverUrl: undefined } : { source: 'manual', id }));
      void saveCover(id, cv, true);
      setNotice({ kind: 'notice', text: `Using your image (${cv.width} × ${cv.height} px).` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  /** Design tab: the user's sticker / logo image for the open poster */
  async function uploadSticker(f: File) {
    setStickerError(null);
    let id = currentIdRef.current;
    if (!id) {
      id = newId();
      currentIdRef.current = id;
      setCurrentId(id);
      if (album === DEMO_ALBUM) setAlbum({ ...EMPTY_ALBUM, title: 'Untitled' });
    }
    try {
      const s = await prepareSticker(f);
      if (currentIdRef.current !== id) return;
      let saveError: string | null = null;
      try {
        await putSticker(id, s);
      } catch (e) {
        saveError = (e as Error).message;
      }
      if (currentIdRef.current !== id) return;
      stickerGen.current++;
      setSticker(stickerWithUrl(s));
      setDesign((d) => ({ ...d, stickerOn: true }));
      patchProject(id, (p) => ({ ...p, updatedAt: Date.now() }));
      setStickerError(saveError);
    } catch (e) {
      setStickerError((e as Error).message);
    }
  }

  function removeSticker() {
    const id = currentIdRef.current;
    stickerGen.current++;
    setSticker(null);
    setStickerError(null);
    setDesign((d) => ({ ...d, stickerOn: false }));
    if (id) {
      void deleteSticker(id);
      patchProject(id, (p) => ({ ...p, updatedAt: Date.now() }));
    }
  }

  /** Edit tab changes. Typing into an empty poster makes it a saved poster too. */
  function editAlbum(a: AlbumData) {
    if (!currentIdRef.current) {
      const id = newId();
      currentIdRef.current = id;
      setCurrentId(id);
    }
    setAlbum(a);
  }

  function openProject(id: string) {
    const p = projects.find((x) => x.id === id);
    if (!p) return;
    loadCtrl.current?.abort();
    setCurrentId(id);
    setAlbum(p.album);
    setDesign(p.design);
    setRef(p.ref);
    setCover(null);
    setNotice(null);
    setBusy(null);
    setView('poster');
    const gen = ++coverGen.current;
    coverForProject(p).then((c) => {
      if (coverGen.current === gen) setCover(c);
      else if (c) URL.revokeObjectURL(c.url);
    });
  }

  /** stay: keep the current screen (a poster deleted by a sync shouldn't move you away) */
  function newPoster(stay = false) {
    loadCtrl.current?.abort();
    setDesign(freshColors);
    coverGen.current++;
    setCurrentId(null);
    setAlbum(DEMO_ALBUM);
    setRef(null);
    setCover(null);
    setNotice(null);
    setBusy(null);
    if (!stay) setView('poster');
  }

  /** Delete posters by hand: with sync on they are deleted on the other devices too */
  function deleteProjects(ids: string[]) {
    setSync((s) => (s ? markDeleted(s, ids) : s));
    removeProjects(ids);
  }

  function removeProjects(ids: string[], stay = false) {
    setProjects((list) => list.filter((p) => !ids.includes(p.id)));
    ids.forEach((id) => {
      deletedIds.current.add(id);
      void deleteCover(id);
      void deleteSticker(id);
    });
    setStatus((st) => Object.fromEntries(Object.entries(st).filter(([k]) => !ids.includes(k))));
    if (currentIdRef.current && ids.includes(currentIdRef.current)) newPoster(stay);
  }

  function styleById(styleId: string): Partial<Design> | null {
    if (styleId === CURRENT_STYLE) return design;
    return styles.find((s) => s.id === styleId) ?? READY_STYLES.find((s) => s.id === styleId) ?? null;
  }

  function applyStyleTo(ids: string[], styleId: string) {
    const s = styleById(styleId);
    if (!s) return;
    setProjects((list) => list.map((p) => (ids.includes(p.id) ? { ...p, design: applyStyle(p.design, s), updatedAt: Date.now() } : p)));
    if (currentId && ids.includes(currentId)) setDesign((d) => applyStyle(d, s));
  }

  /** My posters: queue an album; albums load one after another (MusicBrainz allows 1 request/second). */
  function addAlbum(r: SearchResult, styleId: string) {
    const id = newId();
    const s = styleById(styleId) ?? design;
    const p: Project = {
      id,
      album: { ...EMPTY_ALBUM, title: r.title, artist: r.artist },
      design: applyStyle(DEFAULT_DESIGN, s),
      ref: null,
      thumb: undefined,
      updatedAt: Date.now(),
    };
    setProjects((list) => [...list, p]);
    setStatus((st) => ({ ...st, [id]: 'Loading…' }));
    addQueue.current = addQueue.current.then(async () => {
      const gone = () => deletedIds.current.has(id);
      if (gone()) return;
      try {
        const loaded = await loadAlbum(r);
        if (gone()) return;
        patchProject(id, (x) => ({ ...x, album: loaded.data, ref: loaded.ref }));
        try {
          const cv = await loadCover(loaded);
          URL.revokeObjectURL(cv.url); // only the bytes are kept
          if (gone()) return;
          patchProject(id, (x) => ({ ...x, ref: { ...loaded.ref, coverUrl: loaded.coverUrls.find((u) => u) } }));
          await saveCover(id, cv, false);
          if (gone()) void deleteCover(id);
        } catch {
          setStatus((st) => ({ ...st, [id]: 'No cover found. Open it to upload one.' }));
        }
        if (loaded.ref.source === 'itunes') {
          const label = await enrichLabel(loaded.data);
          if (label) patchProject(id, (x) => (x.album.label === loaded.data.label ? { ...x, album: { ...x.album, label } } : x));
        }
        setStatus((st) => (st[id] === 'Loading…' ? { ...st, [id]: undefined } : st));
      } catch (e) {
        setStatus((st) => ({ ...st, [id]: `Could not load: ${(e as Error).message}` }));
      }
    });
  }

  async function exportZip(ids: string[]) {
    const list = ids.map((id) => projects.find((p) => p.id === id)).filter((p): p is Project => !!p);
    if (!list.length) return;
    const c = new AbortController();
    zipCtrl.current = c;
    setZipBusy(`Making PDF 1 of ${list.length}…`);
    const noCover: string[] = [];
    try {
      const bytes = await zipSequential(
        list.map((p) => ({
          name: fileNameFor(p.album, p.design, 'pdf'),
          make: async () => {
            const r = await pdfForProject(p, c.signal, await extrasForProject(p));
            if (!r.hasCover) noCover.push(projectName(p));
            return r.blob;
          },
        })),
        (done, total) => setZipBusy(done < total ? `Making PDF ${done + 1} of ${total}…` : 'Packing ZIP…'),
        c.signal,
      );
      const day = new Date().toISOString().slice(0, 10);
      downloadBlob(new Blob([bytes as BlobPart], { type: 'application/zip' }), `Album posters ${day} (${list.length}).zip`);
      if (noCover.length)
        alert(
          `Done, but ${noCover.length === 1 ? 'this poster has' : 'these posters have'} no cover image (a grey square instead):\n\n${noCover.join(
            '\n',
          )}\n\nOpen ${noCover.length === 1 ? 'it' : 'them'} and upload a cover in Edit, then download again.`,
        );
    } catch (e) {
      if (!c.signal.aborted) alert(`ZIP failed: ${(e as Error).message}`);
    } finally {
      setZipBusy(null);
    }
  }

  /** The cloud copy of a poster: covers are included only when they can't be downloaded again */
  async function cloudPoster(p: Project): Promise<CloudPoster> {
    const c = await getCover(p.id);
    const cover = c && (c.uploaded || !p.ref?.coverUrl) ? c : undefined;
    if (cover && cover.bytes.length > 25 * 1024 * 1024) throw new Error('Its cover image is over 25 MB, too big to sync.');
    const st = await getSticker(p.id);
    return { project: p, ...(cover ? { cover } : {}), ...(st ? { sticker: st } : {}) };
  }

  /** Puts posters from the other devices into this one */
  async function applySync(r: SyncResult, before: Project[]) {
    const was = new Map(before.map((p) => [p.id, p.updatedAt]));
    const taken: Project[] = [];
    for (const cp of r.pulled) {
      const id = cp.project.id;
      const now = projectsRef.current.find((p) => p.id === id);
      // edited here while the sync was running: keep this device's version
      if (now && now.updatedAt !== was.get(id)) continue;
      if (cp.cover) await putCover(id, cp.cover);
      else await deleteCover(id);
      if (cp.sticker) await putSticker(id, cp.sticker).catch(() => undefined);
      else await deleteSticker(id);
      taken.push(cp.project);
    }
    if (taken.length) {
      setProjects((list) => taken.reduce(upsertProject, list));
      setWallCovers((w) => {
        const next = { ...w };
        for (const p of taken) {
          const old = next[p.id];
          if (old) URL.revokeObjectURL(old.url);
          delete next[p.id];
        }
        return next;
      });
      setWallTick((t) => t + 1);
      const open = taken.find((p) => p.id === currentIdRef.current);
      if (open) {
        setAlbum(open.album);
        setDesign(open.design);
        setRef(open.ref);
        const gen = ++coverGen.current;
        coverForProject(open).then((c) => {
          if (coverGen.current === gen && currentIdRef.current === open.id) setCover(c);
          else if (c) URL.revokeObjectURL(c.url);
        });
        const sgen = ++stickerGen.current;
        getSticker(open.id).then((st) => {
          if (stickerGen.current === sgen && currentIdRef.current === open.id) setSticker(st ? stickerWithUrl(st) : null);
        });
      }
    }
    if (r.deleteLocal.length) removeProjects(r.deleteLocal, true);
    return taken.length;
  }

  /** Posters ready to sync (not the ones still loading their album) */
  const syncable = () => projectsRef.current.filter((p) => statusRef.current[p.id] !== 'Loading…');

  /** Anything here the other devices don't have yet? */
  const hasUnsynced = () =>
    !!syncRef.current &&
    (Object.keys(syncRef.current.pending).length > 0 || syncable().some((p) => syncedAt.current.get(p.id) !== p.updatedAt));

  /** Send and take posters. quiet: started on its own, so only problems are shown. */
  async function syncNow(quiet = false, start?: SyncState) {
    const s = start ?? syncRef.current;
    if (!s || syncRunning.current) return;
    syncRunning.current = true;
    lastTry.current = { at: Date.now(), failed: true };
    setSyncBusy('Checking GitHub…');
    if (!quiet) setSyncMsg(null);
    try {
      const before = syncable();
      const r = await runSync(s, before, { fetch: (...a) => fetch(...a), loadPoster: cloudPoster, progress: setSyncBusy });
      const got = await applySync(r, before);
      syncedAt.current = new Map([...before, ...r.pulled.map((c) => c.project)].map((p) => [p.id, p.updatedAt]));
      lastTry.current.failed = false;
      // keep anything deleted while the sync was running
      setSync((cur) => {
        if (!cur) return null;
        const on = { ...r.state.on };
        const pending = { ...r.state.pending };
        for (const [id, v] of Object.entries(cur.pending)) {
          if (s.pending[id]?.at !== v.at) {
            pending[id] = v;
            delete on[id];
          }
        }
        return { ...r.state, on, pending };
      });
      const parts: string[] = [];
      if (r.sent) parts.push(`sent ${r.sent}`);
      if (got) parts.push(`got ${got}`);
      if (r.deleteLocal.length) parts.push(`deleted ${r.deleteLocal.length} (deleted on another device)`);
      if (r.failed.length) {
        setSyncMsg({
          kind: 'warn',
          text: `Synced, except for: ${r.failed.map((x) => `${x.name} (${x.reason})`).join('; ')}. It will be tried again next time.`,
        });
      } else if (!quiet || parts.length) {
        setSyncMsg({ kind: 'notice', text: parts.length ? `Synced: ${parts.join(', ')}.` : 'Synced. Everything is up to date.' });
      }
    } catch (e) {
      setSyncMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      syncRunning.current = false;
      setSyncBusy(null);
    }
  }

  async function connectGitHub(token: string) {
    setSyncBusy('Connecting…');
    // a sync with the previous account may still be finishing
    while (syncRunning.current) await new Promise((r) => setTimeout(r, 200));
    setSyncBusy('Connecting…');
    setSyncMsg(null);
    try {
      const s = await connectSync((...a) => fetch(...a), token);
      setSync(s);
      setSyncBusy(null);
      await syncNow(false, s);
    } catch (e) {
      setSyncMsg({ kind: 'error', text: (e as Error).message });
      setSyncBusy(null);
    }
  }

  async function exportBackup() {
    const covers = new Map<string, { bytes: Uint8Array; mime: string; uploaded: boolean }>();
    for (const p of projects) {
      const c = await getCover(p.id);
      if (c) covers.set(p.id, c);
    }
    const stickers = new Map<string, StoredSticker>();
    for (const p of projects) {
      const s = await getSticker(p.id);
      if (s) stickers.set(p.id, s);
    }
    const json = buildBackup(projects, covers, styles, stickers);
    downloadBlob(new Blob([json], { type: 'application/json' }), `Album posters backup ${new Date().toISOString().slice(0, 10)}.json`);
  }

  async function importBackup(f: File) {
    try {
      const b = parseBackup(await f.text());
      for (const [id, c] of b.covers) await putCover(id, { ...c, uploaded: true });
      let stickerFailed = false;
      for (const [id, s] of b.stickers) {
        await putSticker(id, s).catch(() => (stickerFailed = true));
        if (id === currentIdRef.current) {
          stickerGen.current++;
          setSticker(stickerWithUrl(s));
        }
      }
      if (stickerFailed) setNotice({ kind: 'warn', text: 'Some stickers couldn’t be saved on this device (storage full or private mode).' });
      setProjects((list) => b.projects.reduce(upsertProject, list));
      const imported = b.styles.filter(
        (s): s is StylePreset => !!s && typeof (s as StylePreset).id === 'string' && typeof (s as StylePreset).name === 'string',
      );
      setStyles((list) => [...list.filter((s) => !imported.some((x) => x.id === s.id)), ...imported]);
      alert(`Loaded ${b.projects.length} poster${b.projects.length === 1 ? '' : 's'}${imported.length ? ` and ${imported.length} style(s)` : ''}.`);
    } catch (e) {
      alert((e as Error).message);
    }
  }

  // Sync on its own: when the site is opened, and again when you come back to it
  useEffect(() => {
    void syncNow(true);
    const on = () => {
      if (document.visibilityState === 'hidden') {
        // leaving with changes the other devices don't have yet: try to send them
        if (hasUnsynced()) void syncNow(true);
      } else if (Date.now() - lastTry.current.at > 60_000) void syncNow(true);
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ...and shortly after a change (after a failed try, wait longer)
  const syncIdle = !!sync && !syncBusy;
  useEffect(() => {
    if (!syncIdle || !hasUnsynced()) return;
    const t = setTimeout(() => void syncNow(true), lastTry.current.failed ? 300_000 : 8_000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, status, syncIdle]);

  // Wall: load the fonts its posters use (again when a style changes them)
  const wallFaces = view === 'wall' ? Array.from(new Set(projects.flatMap((p) => requiredFaces(p.design)))).sort().join(',') : '';
  useEffect(() => {
    if (!wallFaces) return;
    let alive = true;
    // one by one, so a font that fails doesn't hold back the other posters
    for (const f of wallFaces.split(',')) loadFaces(fontRegistry, [f]).then(() => alive && setFontsReady((n) => n + 1), () => undefined);
    return () => {
      alive = false;
    };
  }, [wallFaces]);

  // Wall: load covers of all saved posters, one at a time
  useEffect(() => {
    if (view !== 'wall') return;
    let alive = true;
    (async () => {
      for (const p of projects) {
        if (!alive) return;
        if (p.id in wallCovers) continue;
        const c = await coverForProject(p);
        if (alive) setWallCovers((w) => ({ ...w, [p.id]: c }));
        else if (c) URL.revokeObjectURL(c.url);
        if (alive && c) {
          const sample = await bgSampleFor(p.design, c);
          await loadFaces(fontRegistry, requiredFaces(p.design)).catch(() => undefined);
          const l = buildLayout(fontRegistry, p.album, p.design, c.palette, null, { bgSample: sample });
          const images = await buildPosterImages(l, c, null);
          if (alive) setWallSf((w) => ({ ...w, [p.id]: { sample, images } }));
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, projects.length, wallTick]);

  // Leaving the Wall frees its cover copies
  useEffect(() => {
    if (view === 'wall') return;
    setWallCovers((w) => {
      if (!Object.keys(w).length) return w;
      Object.values(w).forEach((c) => c && URL.revokeObjectURL(c.url));
      return {};
    });
    setWallSf({});
  }, [view]);

  function renderWallPoster(p: Project, boxW: number, boxH: number) {
    if (!requiredFaces(p.design).every((f) => fontRegistry.has(f))) return null;
    const c = wallCovers[p.id] ?? null;
    const sf = wallSf[p.id];
    const l = buildLayout(fontRegistry, p.album, p.design, c?.palette, null, { bgSample: sf?.sample ?? null });
    // PosterSvg draws the page with bleed; scale so the trim area fills the box and crop the bleed
    const s = boxW / l.trim.w;
    return (
      <div style={{ width: boxW, height: boxH, overflow: 'hidden', position: 'relative' }}>
        <div style={{ position: 'absolute', left: -l.bleed * s, top: -l.bleed * s, width: l.pageW * s, height: l.pageH * s }}>
          <PosterSvg layout={l} coverUrl={c?.url} showGuides={false} className="wall-svg" images={sf?.images} />
        </div>
      </div>
    );
  }

  const patchDesign = (d: Partial<Design>) => setDesign((x) => ({ ...x, ...d }));
  const isDemo = album === DEMO_ALBUM;
  const wallCoverUrls = useMemo(
    () => Object.fromEntries(Object.entries(wallCovers).map(([k, v]) => [k, v?.url])),
    [wallCovers],
  );

  return (
    <div className="app" id="top">
      <header className="topbar">
        <h1>Album Poster Generator</h1>
        <div className="top-actions">
          <ThemeToggle />
          <LockButton />
        </div>
      </header>
      <nav className="views seg" aria-label="Screens">
        {(
          [
            ['poster', 'Poster'],
            ['collection', 'My posters'],
            ['wall', 'Wall'],
            ['mockups', 'Mockups'],
            ['guide', 'Guide'],
          ] as [View, string][]
        ).map(([v, label]) => (
          <button key={v} type="button" className={view === v ? 'on' : ''} aria-current={view === v} onClick={() => setView(v)}>
            {label}
          </button>
        ))}
      </nav>

      <ConnectAsk
        login={sync?.login ?? null}
        currentToken={sync?.token ?? null}
        onConnect={(token) => {
          setView('collection'); // where the progress and result are shown
          void connectGitHub(token);
        }}
      />

      {view === 'guide' && <GuideView />}

      {view === 'collection' && (
        <CollectionView
          projects={projects}
          status={status}
          currentId={currentId}
          styles={styles}
          zipBusy={zipBusy}
          onOpen={openProject}
          onNew={() => newPoster()}
          onDelete={deleteProjects}
          onApplyStyle={applyStyleTo}
          onAddAlbum={addAlbum}
          onExportZip={exportZip}
          onCancelZip={() => zipCtrl.current?.abort()}
          onExportBackup={exportBackup}
          onImportBackup={importBackup}
          sync={sync ? { login: sync.login, lastSync: sync.lastSync, token: sync.token } : null}
          syncBusy={syncBusy}
          syncMsg={syncMsg}
          onConnect={connectGitHub}
          onSyncNow={() => void syncNow()}
          onDisconnect={() => {
            setSync(null);
            setSyncMsg({ kind: 'notice', text: 'Disconnected. Your posters are still here.' });
          }}
        />
      )}

      {view === 'wall' && (
        <section className="card">
          <WallView projects={projects} covers={wallCoverUrls} renderPoster={renderWallPoster} kv={localStorage} />
        </section>
      )}

      {view === 'mockups' && <MockupView projects={projects} currentId={currentId} makePoster={posterCanvasForProject} />}

      {view === 'poster' && (
        <main className="layout">
          <div className="col-left">
            <SearchBox onPick={pick} busy={!!busy && busy.startsWith('Loading ')} />
            <section className="card preview-card" ref={previewRef}>
              {busy && <div className="busy">{busy}</div>}
              {notice && <p className={notice.kind}>{notice.text}</p>}
              {fontError && <p className="error">Fonts failed to load: {fontError}. Check your internet and reload the page.</p>}
              <div className="preview-wrap">
                {layout ? (
                  <PosterSvg className="poster" layout={layout} coverUrl={cover?.url} showGuides={showGuides} images={posterImages} maxVh={78} />
                ) : (
                  <div className="poster placeholder">Loading fonts…</div>
                )}
              </div>
              {layout && !isDemo && (
                <div className="preview-meta">
                  <DpiBadge cover={cover} layout={layout} />
                  {layout.trackFit.truncated > 0 && (
                    <p className="warn small">
                      {layout.trackFit.truncated} long track title{layout.trackFit.truncated > 1 ? 's were' : ' was'} shortened with
                      “…”. Edit them in Edit → Tracks, or turn on Clean titles.
                    </p>
                  )}
                  {missingGlyphs.length > 0 && (
                    <p className="warn small">
                      This font can’t print these characters: {missingGlyphs.slice(0, 12).join(' ')}
                      {missingGlyphs.length > 12 ? ' …' : ''}. They show here but would be empty boxes in the PDF. Change or
                      remove them in Edit.
                    </p>
                  )}
                  <p className="muted small">Saved automatically in My posters.</p>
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
                  album={isDemo ? EMPTY_ALBUM : album}
                  design={design}
                  onAlbum={editAlbum}
                  onDesign={patchDesign}
                  onUpload={upload}
                  spotifyState={spotifyState}
                />
              )}
              {tab === 'design' && layout && (
                <>
                  <TypePicker design={design} cover={cover} bgSample={bgSample} onPick={(id) => {
                      if (id === 'gallery' && design.sfBackground !== 'gallery') fontBeforeGallery.current = design.fontPairId;
                      patchDesign(typePatch(design, id, fontBeforeGallery.current));
                    }} />
                  <StylePanel
                    styles={styles}
                    onSave={(name) => setStyles((l) => [...l, styleFrom(design, name, newId())])}
                    onApply={(id) => {
                      const s = styleById(id);
                      if (s) setDesign((d) => applyStyle(d, s));
                    }}
                    onDelete={(id) => setStyles((l) => l.filter((s) => s.id !== id))}
                  />
                  {!isDemo && (
                    <UpscalePanel cover={cover} printedCoverMm={layout.cover.w} onUpscaled={(r) => void upscaled(r)} />
                  )}
                  <DesignPanel
                    design={design}
                    onDesign={patchDesign}
                    cover={cover}
                    layout={layout}
                    showGuides={showGuides}
                    onGuides={setShowGuides}
                    stickerUrl={sticker?.url ?? null}
                    stickerError={stickerError}
                    onStickerUpload={(f) => void uploadSticker(f)}
                    onStickerRemove={removeSticker}
                  />
                </>
              )}
              {tab === 'export' &&
                (isDemo ? (
                  <p className="muted">Search for an album first.</p>
                ) : !freshLayout ? (
                  <p className="muted">Loading fonts…</p>
                ) : (
                  <ExportPanel layout={freshLayout} album={album} design={design} cover={cover} extraImages={extraImages} />
                ))}
              {tab === 'sources' && <SourcesPanel />}
            </section>
          </div>
        </main>
      )}
      <footer className="foot muted small">
        Personal use. Album data from iTunes and MusicBrainz, covers from Apple and the Cover Art Archive. Fonts: SIL Open Font
        License.
      </footer>
    </div>
  );
}
