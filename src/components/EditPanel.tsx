import { useEffect, useState } from 'react';
import type { AlbumData, Design, Track } from '../lib/model';
import { totalRuntime } from '../lib/poster';
import { formatDuration, parseDuration } from '../lib/text';

interface Props {
  album: AlbumData;
  design: Design;
  onAlbum: (a: AlbumData) => void;
  onDesign: (d: Partial<Design>) => void;
  onUpload: (f: File) => void;
  spotifyState: 'none' | 'invalid' | 'loading' | 'ok' | 'failed';
}

function tracksToText(tracks: Track[]): string {
  return tracks.map((t) => (t.durationMs ? `${t.title}  ${formatDuration(t.durationMs)}` : t.title)).join('\n');
}

function textToTracks(text: string): Track[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^(.*?)\s+((?:\d+:)?\d{1,3}:\d{2})$/);
      if (m) return { title: m[1].trim(), durationMs: parseDuration(m[2]) };
      return { title: line };
    });
}

export function EditPanel({ album, design, onAlbum, onDesign, onUpload, spotifyState }: Props) {
  const set = (patch: Partial<AlbumData>) => onAlbum({ ...album, ...patch });
  // Keep the textarea's own text while typing; sync when the album changes from outside
  const [trackText, setTrackText] = useState(() => tracksToText(album.tracks));
  useEffect(() => {
    const plain = album.tracks.map(({ title, durationMs }) => (durationMs ? { title, durationMs } : { title }));
    if (JSON.stringify(textToTracks(trackText)) !== JSON.stringify(plain)) setTrackText(tracksToText(album.tracks));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [album.tracks]);

  return (
    <div className="panel">
      <label className="field">
        <span>Album title</span>
        <input value={album.title} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label className="field">
        <span>Artist</span>
        <input value={album.artist} onChange={(e) => set({ artist: e.target.value })} />
      </label>

      <div className="toggles">
        <label className="check">
          <input type="checkbox" checked={design.cleanTitles} onChange={(e) => onDesign({ cleanTitles: e.target.checked })} />
          Clean titles <small>removes “(Remastered 2011)”, “- Deluxe Edition”…</small>
        </label>
        <label className="check">
          <input type="checkbox" checked={design.removeFeat} onChange={(e) => onDesign({ removeFeat: e.target.checked })} />
          Remove “(feat. …)”
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={design.showDurations}
            onChange={(e) => onDesign({ showDurations: e.target.checked })}
          />
          Show track lengths
        </label>
      </div>

      <label className="field">
        <span>
          Tracks <small>one per line, optional length at the end (“One More Time 5:20”)</small>
        </span>
        <textarea
          rows={Math.min(16, Math.max(6, album.tracks.length + 1))}
          value={trackText}
          onChange={(e) => {
            setTrackText(e.target.value);
            // disc numbers aren't editable as text: keep each line's disc by position
            set({
              tracks: textToTracks(e.target.value).map((t, i) =>
                album.tracks[i]?.disc ? { ...t, disc: album.tracks[i].disc } : t,
              ),
            });
          }}
        />
      </label>

      <div className="grid2">
        <label className="field">
          <span>Release date</span>
          <input value={album.releaseDate} onChange={(e) => set({ releaseDate: e.target.value })} />
        </label>
        <label className="field">
          <span>Length</span>
          <input
            value={album.runtime}
            placeholder={totalRuntime({ ...album, runtime: '' }) || 'auto'}
            onChange={(e) => set({ runtime: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Label</span>
          <input value={album.label} onChange={(e) => set({ label: e.target.value })} />
        </label>
        <label className="field">
          <span>Genre</span>
          <input value={album.genre} onChange={(e) => set({ genre: e.target.value })} />
        </label>
      </div>
      <p className="muted small">Empty fields are left off the poster.</p>

      <label className="field">
        <span>
          Band members <small>one per line, printed by the Gallery type</small>
        </span>
        <textarea rows={4} value={album.credits ?? ''} onChange={(e) => set({ credits: e.target.value })} />
      </label>

      <label className="field">
        <span>
          Spotify album link <small>optional, adds a scannable Spotify code</small>
        </span>
        <input
          type="url"
          inputMode="url"
          placeholder="https://open.spotify.com/album/…"
          value={album.spotifyUrl}
          onChange={(e) => set({ spotifyUrl: e.target.value })}
        />
        {spotifyState === 'invalid' && <small className="error">That isn’t a Spotify album link.</small>}
        {spotifyState === 'loading' && <small className="muted">Fetching code…</small>}
        {spotifyState === 'ok' && <small className="ok">Spotify code added.</small>}
        {spotifyState === 'failed' && (
          <small className="warn">Spotify didn’t return a code right now, so it’s hidden. The rest of the poster is fine.</small>
        )}
      </label>

      <label className="field">
        <span>
          Your own cover image <small>JPG or PNG, square, as large as you have</small>
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUpload(f);
            e.target.value = '';
          }}
        />
      </label>
    </div>
  );
}
