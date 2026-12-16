import { useRef } from 'react';
import { Switch } from './Switch';
import '../extras.css';

interface Props {
  on: boolean;
  /** Sticker centre, % of the trim width (0 = left edge) */
  x: number;
  /** Sticker centre, % of the trim height (0 = top edge) */
  y: number;
  /** Sticker width, % of the trim width */
  size: number;
  stickerUrl: string | null;
  onChange(p: { stickerOn?: boolean; stickerX?: number; stickerY?: number; stickerSize?: number }): void;
  onUpload(file: File): void;
  onRemove(): void;
  error?: string | null;
}

const clamp = (v: number, lo: number, hi: number, fallback: number) =>
  Math.round(Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : fallback)));

export function StickerPanel({ on, x, y, size, stickerUrl, onChange, onUpload, onRemove, error }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cx = clamp(x, 0, 100, 15);
  const cy = clamp(y, 0, 100, 85);
  const sz = clamp(size, 5, 60, 18);
  // keep quick positions inside the poster: centre sits half the sticker width (plus a margin) from the edge
  const inset = Math.min(50, Math.round(sz / 2 + 5));
  const presets: { label: string; x: number; y: number }[] = [
    { label: 'Top left', x: inset, y: inset },
    { label: 'Top right', x: 100 - inset, y: inset },
    { label: 'Centre', x: 50, y: 50 },
    { label: 'Bottom left', x: inset, y: 100 - inset },
    { label: 'Bottom right', x: 100 - inset, y: 100 - inset },
  ];

  return (
    <section className="extras">
      <h3>Sticker / logo</h3>
      <Switch
        label="Sticker / logo"
        hint="Places your own image, such as an artist logo, anywhere on the poster."
        checked={on}
        onChange={(v) => onChange({ stickerOn: v })}
      />
      {on && (
        <>
          <div className="stk-upload">
            {stickerUrl && (
              <span className="stk-thumb">
                <img src={stickerUrl} alt="Current sticker" />
              </span>
            )}
            <div className="stk-upload-text">
              <button type="button" className="primary" onClick={() => fileRef.current?.click()}>
                {stickerUrl ? 'Replace PNG' : 'Upload PNG'}
              </button>
              <small className="muted">A PNG with a transparent background looks best, e.g. an artist logo.</small>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/webp,image/jpeg"
              hidden
              aria-label="Choose a sticker image"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUpload(f);
                e.target.value = '';
              }}
            />
          </div>
          {error && (
            <p className="error small" role="alert">
              {error}
            </p>
          )}
          {stickerUrl && (
            <>
              <label className="field extras-range">
                <span>
                  Left ↔ right <output>{cx}</output>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={cx}
                  aria-valuetext={`${cx} percent from the left`}
                  onChange={(e) => onChange({ stickerX: Number(e.target.value) })}
                />
              </label>
              <label className="field extras-range">
                <span>
                  Top ↕ bottom <output>{cy}</output>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={cy}
                  aria-valuetext={`${cy} percent from the top`}
                  onChange={(e) => onChange({ stickerY: Number(e.target.value) })}
                />
              </label>
              <label className="field extras-range">
                <span>
                  Size <output>{sz}% of width</output>
                </span>
                <input
                  type="range"
                  min={5}
                  max={60}
                  value={sz}
                  aria-valuetext={`${sz} percent of the poster width`}
                  onChange={(e) => onChange({ stickerSize: Number(e.target.value) })}
                />
              </label>
              <div className="stk-presets" role="group" aria-label="Quick position">
                {presets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className={cx === p.x && cy === p.y ? 'on' : ''}
                    aria-pressed={cx === p.x && cy === p.y}
                    onClick={() => onChange({ stickerX: p.x, stickerY: p.y })}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <button type="button" className="danger stk-remove" onClick={onRemove}>
                Remove sticker
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
