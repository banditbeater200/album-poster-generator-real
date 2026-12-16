import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { TEXTURES, textureImage } from '../lib/textures';
import { Switch } from './Switch';
import '../extras.css';

interface Props {
  /** 'none' | 'paper' | 'grain' | 'grunge' | 'dust' */
  textureId: string;
  /** 0–100 */
  strength: number;
  onChange(p: { textureId?: string; textureStrength?: number }): void;
}

/**
 * Swatches are generated one at a time with a pause between, so switching textures on doesn't
 * build four 1024 px tiles in one go and freeze the page. Tiles are cached, so the one chosen for
 * the poster is reused.
 */
let swatchQueue: Promise<unknown> = Promise.resolve();
function queuedTexture(id: string): Promise<string> {
  const next = swatchQueue
    .catch(() => undefined)
    .then(() => new Promise((r) => setTimeout(r, 30)))
    .then(() => textureImage(id))
    .then((t) => t.url);
  swatchQueue = next.catch(() => undefined);
  return next;
}

/** Live swatch of one texture (generated on first view, then cached) */
function Swatch({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    queuedTexture(id).then(
      (u) => live && setUrl(u),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [id]);
  const blend = TEXTURES.find((t) => t.id === id)?.blend;
  return (
    <span className={`tex-swatch tex-${id} blend-${blend}`} aria-hidden="true">
      {url && <span className="tex-img" style={{ backgroundImage: `url(${url})`, mixBlendMode: blend }} />}
    </span>
  );
}

export function TexturePanel({ textureId, strength, onChange }: Props) {
  const on = textureId !== 'none' && TEXTURES.some((t) => t.id === textureId);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = Math.max(0, TEXTURES.findIndex((t) => t.id === textureId));
  // Radio group keys: arrows move and choose, Home/End jump (one tab stop for the whole group)
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = TEXTURES.length;
    const step: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    let i: number;
    if (e.key in step) i = (current + step[e.key] + n) % n;
    else if (e.key === 'Home') i = 0;
    else if (e.key === 'End') i = n - 1;
    else return;
    e.preventDefault();
    onChange({ textureId: TEXTURES[i].id });
    tileRefs.current[i]?.focus();
  };
  const value = Math.round(Math.min(100, Math.max(0, Number.isFinite(strength) ? strength : 40)));
  return (
    <section className="extras">
      <h3>Texture</h3>
      <Switch
        label="Texture"
        hint="Lays paper, film grain, grunge or dust over the whole poster."
        checked={on}
        onChange={(v) => onChange({ textureId: v ? 'grain' : 'none' })}
      />
      {on && (
        <>
          <div className="tex-tiles" role="radiogroup" aria-label="Texture type" onKeyDown={onKey}>
            {TEXTURES.map((t, i) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={textureId === t.id}
                tabIndex={i === current ? 0 : -1}
                ref={(el) => {
                  tileRefs.current[i] = el;
                }}
                className={`tile tex-tile${textureId === t.id ? ' on' : ''}`}
                title={t.description}
                onClick={() => onChange({ textureId: t.id })}
              >
                <Swatch id={t.id} />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
          <p className="muted small tex-desc">{TEXTURES.find((t) => t.id === textureId)?.description}</p>
          <label className="field extras-range">
            <span>
              Strength <output>{value}</output>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={value}
              aria-valuetext={`${value} percent`}
              onChange={(e) => onChange({ textureStrength: Number(e.target.value) })}
            />
          </label>
        </>
      )}
    </section>
  );
}
