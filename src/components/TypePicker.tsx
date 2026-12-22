import { SF_TYPES, getSfType, type SfType } from '../config/sfTypes';
import type { Cover } from '../lib/cover';
import type { BgSample } from '../lib/layout';
import { sfBackdrop } from '../lib/layouts/spotify';
import type { Design } from '../lib/model';
import { NEUTRAL_PALETTE } from '../lib/poster';
import '../types.css';

interface Props {
  design: Design;
  cover: Cover | null;
  bgSample: BgSample | null;
  onPick: (id: SfType['id']) => void;
}

/** Switches between the Spotify style types. Each tile is a tiny sketch made from the album's own cover. */
export function TypePicker({ design, cover, bgSample, onPick }: Props) {
  const current = getSfType(design.sfBackground);
  const palette = cover?.palette.length ? cover.palette : NEUTRAL_PALETTE;
  const image = cover ? `url("${cover.url}")` : `linear-gradient(135deg, ${palette[1]}, ${palette[2]})`;
  const fillOf = (background: SfType['id']) =>
    sfBackdrop({ background, darken: design.sfDarken, sample: bgSample, bgColor: design.sfBgColor }, palette, 5, 7).fill;
  return (
    <div className="panel type-panel">
      <h3>Poster type</h3>
      <div className="type-tiles" role="group" aria-label="Poster type">
        {SF_TYPES.map((t) => {
          const on = t.id === current.id;
          const fill = fillOf(t.id);
          return (
            <button key={t.id} type="button" className={`type-tile${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onPick(t.id)}>
              <span className={`type-thumb ${t.id}`} style={{ background: fill }} aria-hidden="true">
                <span className="tt-back" style={{ backgroundImage: image }} />
                <span className="tt-cover" style={{ backgroundImage: image }} />
                <span className="tt-shade" style={t.id === 'fade' ? { backgroundImage: `linear-gradient(transparent, ${fill})` } : undefined} />
                <span className="tt-text">
                  <i />
                  <i />
                </span>
              </span>
              {t.label}
            </button>
          );
        })}
      </div>
      <p className="type-desc">{current.description}</p>
    </div>
  );
}
