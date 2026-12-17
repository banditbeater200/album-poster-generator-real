import { useEffect, useMemo, useRef, useState } from 'react';
import { downloadBlob } from '../lib/download';
import { type Fit, MOCKUP_SIZE, MOCKUPS, type Mockup, placePoster, type Pixels, toPixels } from '../lib/mockups';
import { type Project, projectName } from '../lib/projects';
import '../mockups.css';

export interface MockupViewProps {
  /** saved posters */
  projects: Project[];
  /** the poster open in the editor (shown first) */
  currentId: string | null;
  /** draws a saved poster as a picture whose longer side is longPx */
  makePoster: (p: Project, longPx: number) => Promise<HTMLCanvasElement>;
}

type Filter = 'all' | 'one' | 'many';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'one', label: 'One poster' },
  { id: 'many', label: 'Several' },
];

const KEY = 'apg:mockups:v1';
interface Saved {
  id: string;
  /** mockup id → poster id per frame */
  picks: Record<string, string[]>;
  fit?: Fit;
}

const FITS: { id: Fit; label: string }[] = [
  { id: 'whole', label: 'Whole poster' },
  { id: 'fill', label: 'Fill frame' },
];

function readSaved(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    if (s && typeof s.id === 'string' && s.picks && typeof s.picks === 'object') return s;
  } catch {
    /* ignore */
  }
  return { id: MOCKUPS[0].id, picks: {} };
}

const base = import.meta.env.BASE_URL;
const photoUrl = (m: Mockup) => `${base}mockups/${m.file}`;
const thumbUrl = (m: Mockup) => `${base}mockups/thumbs/${m.file}`;

async function loadPixels(url: string): Promise<Pixels> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = MOCKUP_SIZE;
  c.height = MOCKUP_SIZE;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(img, 0, 0, MOCKUP_SIZE, MOCKUP_SIZE);
  const d = ctx.getImageData(0, 0, MOCKUP_SIZE, MOCKUP_SIZE);
  c.width = c.height = 1;
  return d;
}

function canvasPixels(c: HTMLCanvasElement): Pixels {
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas');
  return ctx.getImageData(0, 0, c.width, c.height);
}

/** keep this many drawn posters in memory, so switching rooms is quick */
const CACHE = 6;

export function MockupView({ projects, currentId, makePoster }: MockupViewProps) {
  const [saved, setSaved] = useState<Saved>(readSaved);
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  /** drawn posters: the picture and the longer side it was drawn at */
  const posters = useRef(new Map<string, { px: Pixels; long: number }>());
  const gen = useRef(0);

  const mockup = MOCKUPS.find((m) => m.id === saved.id) ?? MOCKUPS[0];
  /** open poster first, then the most recently changed */
  const ordered = useMemo(() => {
    const rest = projects.filter((p) => p.id !== currentId).sort((a, b) => b.updatedAt - a.updatedAt);
    const cur = projects.find((p) => p.id === currentId);
    return cur ? [cur, ...rest] : rest;
  }, [projects, currentId]);
  const byId = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const picks = mockup.frames.map((_, i) => {
    const chosen = saved.picks[mockup.id]?.[i];
    return chosen && byId.has(chosen) ? chosen : ordered.length ? ordered[i % ordered.length].id : '';
  });
  const fit: Fit = saved.fit === 'fill' ? 'fill' : 'whole';
  const pickKey = picks.map((id) => `${id}:${byId.get(id)?.updatedAt ?? 0}`).join('|');

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(saved));
    } catch {
      /* not remembered, still works */
    }
  }, [saved]);

  useEffect(() => {
    if (!ordered.length) return;
    const my = ++gen.current;
    setBusy(true);
    setError(null);
    (async () => {
      const mock = await loadPixels(photoUrl(mockup));
      const out = new ImageData(new Uint8ClampedArray(mock.data), mock.width, mock.height);
      for (let i = 0; i < mockup.frames.length; i++) {
        const p = byId.get(picks[i]);
        if (!p) continue;
        const q = toPixels(mockup.frames[i], mock.width, mock.height);
        const key = `${p.id}:${p.updatedAt}`;
        const side = Math.max(...q.map((a) => a[1])) - Math.min(...q.map((a) => a[1]));
        const long = Math.min(1600, Math.ceil(side * 1.25));
        let hit = posters.current.get(key);
        // a copy drawn for a smaller frame would look soft in a bigger one: draw it again, larger
        if (!hit || hit.long < long) {
          const c = await makePoster(p, long);
          hit = { px: canvasPixels(c), long };
          c.width = c.height = 1;
          posters.current.delete(key);
          posters.current.set(key, hit);
          while (posters.current.size > CACHE) posters.current.delete(posters.current.keys().next().value as string);
        }
        const px = hit.px;
        if (my !== gen.current) return;
        placePoster(out, mock, px, q, fit);
      }
      if (my !== gen.current) return;
      const c = canvasRef.current;
      if (!c) return;
      c.width = out.width;
      c.height = out.height;
      c.getContext('2d')?.putImageData(out, 0, 0);
      setReady(true);
    })()
      .catch((e) => my === gen.current && setError(`Couldn’t make the picture: ${(e as Error).message}`))
      .finally(() => my === gen.current && setBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mockup.id, pickKey, ordered.length, fit]);

  const choose = (frame: number, id: string) =>
    setSaved((s) => {
      const list = [...picks];
      list[frame] = id;
      return { ...s, picks: { ...s.picks, [mockup.id]: list } };
    });

  async function download() {
    const c = canvasRef.current;
    if (!c) return;
    const blob: Blob | null = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92));
    if (!blob) return alert('This browser could not save the picture.');
    const who = picks.map((id) => byId.get(id)).filter((p): p is Project => !!p);
    const name = who.length === 1 ? projectName(who[0]) : `${who.length} posters`;
    downloadBlob(blob, `Mockup ${mockup.name.replace(/ \(.*\)$/, '')} - ${name}.jpg`.replace(/[\\/:*?"<>|]/g, ''));
  }

  if (!projects.length) {
    return (
      <section className="card">
        <h2>Mockups</h2>
        <p className="muted">Save a poster first, then you can see it framed in a room here.</p>
      </section>
    );
  }

  const shown = MOCKUPS.filter((m) => filter === 'all' || (filter === 'one' ? m.frames.length === 1 : m.frames.length > 1));

  return (
    <section className="card mockup-card">
      <h2>Mockups</h2>
      <p className="muted small">See your posters framed in a real room. Pick a room, choose a poster for each frame, then download the picture.</p>

      <div className="mockup-stage" ref={stageRef}>
        <canvas ref={canvasRef} className="mockup-canvas" aria-label={`${mockup.name} with your poster`} />
        {!ready && <div className="mockup-wait">Loading…</div>}
        {busy && ready && <div className="mockup-busy">Framing…</div>}
      </div>
      {error && <p className="error">{error}</p>}

      <div className="mockup-frames">
        {mockup.frames.map((_, i) => (
          <label key={i} className="mockup-field">
            <span>{mockup.frames.length === 1 ? 'Poster' : `Frame ${i + 1}`}</span>
            <select value={picks[i]} onChange={(e) => choose(i, e.target.value)}>
              {ordered.map((p) => (
                <option key={p.id} value={p.id}>
                  {projectName(p)}
                  {p.id === currentId ? ' (open now)' : ''}
                </option>
              ))}
            </select>
          </label>
        ))}
        <div className="mockup-field">
          <span>When the frame’s shape differs</span>
          <div className="seg mockup-fit">
            {FITS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={fit === f.id ? 'on' : ''}
                aria-pressed={fit === f.id}
                onClick={() => setSaved((s) => ({ ...s, fit: f.id }))}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <button type="button" className="primary" disabled={busy || !ready} onClick={download}>
          Download picture (JPG)
        </button>
      </div>

      <h3>Rooms</h3>
      <div className="seg mockup-filter">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className={filter === f.id ? 'on' : ''} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      <div className="mockup-grid">
        {shown.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`mockup-pick${m.id === mockup.id ? ' on' : ''}`}
            aria-pressed={m.id === mockup.id}
            onClick={() => {
              setSaved((s) => ({ ...s, id: m.id }));
              const r = stageRef.current?.getBoundingClientRect();
              // on a phone the picture is far above the list: bring it back into view
              if (r && r.bottom < 80) stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          >
            <img src={thumbUrl(m)} alt="" loading="lazy" width={180} height={180} />
            <span>{m.name}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
