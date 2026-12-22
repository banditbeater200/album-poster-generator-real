import { FONT_PAIRS } from '../config/fonts';
import { CUSTOM_LIMITS_CM, CUSTOM_SIZE_ID, SIZE_PRESETS } from '../config/sizes';
import type { Cover } from '../lib/cover';
import { dpiLevel, effectiveDpi } from '../lib/dpi';
import type { Layout } from '../lib/layout';
import { DEFAULT_DESIGN, type Design } from '../lib/model';
import { NEUTRAL_PALETTE } from '../lib/poster';
import { Switch } from './Switch';
import { NumberField } from './NumberField';
import { StickerPanel } from './StickerPanel';
import { TexturePanel } from './TexturePanel';
import '../extras.css';
import '../spotify-style.css';

interface Props {
  design: Design;
  onDesign: (d: Partial<Design>) => void;
  cover: Cover | null;
  layout: Layout;
  showGuides: boolean;
  onGuides: (v: boolean) => void;
  /** object URL of the open poster's sticker image, null when none uploaded */
  stickerUrl: string | null;
  stickerError?: string | null;
  onStickerUpload: (f: File) => void;
  onStickerRemove: () => void;
}

export function DpiBadge({ cover, layout }: { cover: Cover | null; layout: Layout }) {
  if (!cover) return <div className="dpi none">No cover yet</div>;
  const dpi = effectiveDpi(cover.squarePx, layout.cover.w);
  const level = dpiLevel(dpi);
  const cm = (layout.cover.w / 10).toFixed(1);
  return (
    <div className={`dpi ${level}`} role="status">
      <strong>{Math.round(dpi)} DPI</strong>
      <span>
        Cover: {cover.squarePx} px printed at {cm} cm wide.{' '}
        {level === 'good' && 'Sharp.'}
        {level === 'ok' && 'Acceptable from a normal viewing distance.'}
        {level === 'bad' && 'Warning: the cover will print blurry at this size. Upload a larger image or pick a smaller size.'}
      </span>
    </div>
  );
}

const SF_COLOR_ROWS: [keyof Design & ('sfTitleColor' | 'sfDetailColor' | 'sfTrackColor' | 'sfBarsColor'), string, 'title' | 'detail' | 'track' | 'bars'][] = [
  ['sfTitleColor', 'Title', 'title'],
  ['sfDetailColor', 'Date & time', 'detail'],
  ['sfTrackColor', 'Tracklist', 'track'],
  ['sfBarsColor', 'Spotify bars', 'bars'],
];

const CORNERS: [Design['advisoryCorner'], string][] = [
  ['tl', 'Top left'],
  ['tr', 'Top right'],
  ['bl', 'Bottom left'],
  ['br', 'Bottom right'],
];

/** One text-colour row: Auto, White, Black, the 5 cover colours, or a custom colour. */
function ColorRow({ label, value, palette, onChange, hardToRead }: { label: string; value: string; palette: string[]; onChange: (v: string) => void; hardToRead?: boolean }) {
  const custom = /^#[0-9a-f]{6}$/i.test(value) ? value : null;
  const isAuto = !custom && !/^p[0-4]$/.test(value) && value !== 'white' && value !== 'black';
  return (
    <div className="sf-color-row" role="group" aria-label={`${label} colour`}>
      <span className="sf-color-label">{label}</span>
      <div className="sf-chips">
        <button type="button" className={`sf-auto ${isAuto ? 'on' : ''}`} aria-pressed={isAuto} onClick={() => onChange('auto')}>
          Auto
        </button>
        {(
          [
            ['white', '#FFFFFF', 'White'],
            ['black', '#000000', 'Black'],
          ] as const
        ).map(([id, c, name]) => (
          <button
            key={id}
            type="button"
            className={`sf-chip ${value === id ? 'on' : ''}`}
            style={{ background: c }}
            aria-pressed={value === id}
            aria-label={name}
            title={name}
            onClick={() => onChange(id)}
          />
        ))}
        {palette.slice(0, 5).map((c, i) => (
          <button
            key={i}
            type="button"
            className={`sf-chip ${value === `p${i}` ? 'on' : ''}`}
            style={{ background: c }}
            aria-pressed={value === `p${i}`}
            aria-label={`Cover colour ${i + 1} (${c})`}
            title={c}
            onClick={() => onChange(`p${i}`)}
          />
        ))}
        <label className={`sf-custom ${custom ? 'on' : ''}`} title="Custom colour">
          <input type="color" value={custom ?? '#ffffff'} aria-label={`Custom ${label.toLowerCase()} colour`} onChange={(e) => onChange(e.target.value)} />
        </label>
      </div>
      {hardToRead && <small className="sf-hard">Hard to read — using Auto</small>}
    </div>
  );
}

const SF_COVER_POS = [
  ['auto', 'Normal'],
  ['top', 'Top'],
  ['middle', 'Middle'],
  ['low', 'Low'],
] as const;

/** Arrange + Text back to how they start */
const SF_LAYOUT_RESET: Partial<Design> = {
  sfTitleFont: 'same',
  sfTitleSize: 100,
  sfTrackSize: 100,
  sfDetailSize: 100,
  sfUpperTitle: false,
  sfUpperTracks: false,
  sfAlign: 'right',
  sfCoverSize: 100,
  sfCoverPos: 'auto',
  sfSwap: false,
  sfHead: DEFAULT_DESIGN.sfHead,
  sfCorners: 'square',
  sfShadow: false,
};

const SF_CORNERS = [
  ['square', 'Square'],
  ['soft', 'Soft'],
  ['round', 'Round'],
] as const;

function SfRange({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="extras-range sf-range">
      <span>
        {label} <output>{value} %</output>
      </span>
      <input type="range" min={min} max={max} step={5} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function DesignPanel({
  design,
  onDesign,
  cover,
  layout,
  showGuides,
  onGuides,
  stickerUrl,
  stickerError,
  onStickerUpload,
  onStickerRemove,
}: Props) {
  const palette = cover?.palette ?? NEUTRAL_PALETTE;
  /** these types show the cover as a square; the others run it edge to edge */
  const square = design.sfBackground === 'blur' || design.sfBackground === 'solid' || design.sfBackground === 'gallery';
  /** Gallery has a fixed arrangement: the controls that move parts around do nothing there */
  const gallery = design.sfBackground === 'gallery';
  const normalDarken = gallery ? 0 : 25;
  return (
    <div className="panel">
        <div className="sf-box">
          <h3>Adjust</h3>
          {design.sfBackground === 'full' ? (
            <p className="muted small sf-hint">Pick another poster type to choose a background colour. Full image always uses the cover itself.</p>
          ) : (
            <ColorRow
              label="Background"
              value={design.sfBgColor}
              palette={palette}
              onChange={(v) => {
                // a picked colour starts out undarkened, so it looks like the one that was tapped
                const was = design.sfBgColor === 'auto';
                const darken = v !== 'auto' && was && design.sfDarken === normalDarken ? 0 : v === 'auto' && !was && design.sfDarken === 0 ? normalDarken : design.sfDarken;
                onDesign({ sfBgColor: v, sfDarken: darken });
              }}
            />
          )}
          <label className="extras-range sf-range">
            <span>
              Darken background <output>{design.sfDarken} %</output>
            </span>
            <input type="range" min={0} max={70} step={1} value={design.sfDarken} onChange={(e) => onDesign({ sfDarken: Number(e.target.value) })} />
          </label>

          <span className="sf-sub">Arrange</span>
          {!gallery && (<>
          <SfRange label="Cover size" value={design.sfCoverSize} min={50} max={100} onChange={(v) => onDesign({ sfCoverSize: v })} />
          {design.sfCoverSize < 100 && (
            <div className="seg sf-seg-tight" role="group" aria-label="Cover position">
              {SF_COVER_POS.map(([id, label]) => (
                <button key={id} type="button" className={design.sfCoverPos === id ? 'on' : ''} aria-pressed={design.sfCoverPos === id} onClick={() => onDesign({ sfCoverPos: id })}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {(design.sfBackground === 'full' || design.sfBackground === 'fade') && design.sfCoverSize < 100 && (
            <p className="muted small sf-hint">Cover size works with Blurred cover and Solid colour. Full image and Fade always fill the top.</p>
          )}
          </>)}
          {square && (
            <>
              <div className="seg sf-seg-tight" role="group" aria-label="Cover corners">
                {SF_CORNERS.map(([id, label]) => (
                  <button key={id} type="button" className={design.sfCorners === id ? 'on' : ''} aria-pressed={design.sfCorners === id} onClick={() => onDesign({ sfCorners: id })}>
                    {label}
                  </button>
                ))}
              </div>
              <Switch label="Shadow behind the cover" checked={design.sfShadow} onChange={(v) => onDesign({ sfShadow: v })} />
            </>
          )}
          {!gallery && <Switch label="Tracklist on the right" checked={design.sfSwap} onChange={(v) => onDesign({ sfSwap: v })} />}

          <span className="sf-sub">Text</span>
          {!gallery && <div className="seg sf-seg-tight" role="group" aria-label="Title and artist">
            {(
              [
                ['title', 'Big album title'],
                ['equal', 'Same size'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" className={design.sfHead === id ? 'on' : ''} aria-pressed={design.sfHead === id} onClick={() => onDesign({ sfHead: id })}>
                {label}
              </button>
            ))}
          </div>}
          <label className="field sf-field">
            <span>Title & artist font</span>
            <select value={design.sfTitleFont} onChange={(e) => onDesign({ sfTitleFont: e.target.value })}>
              <option value="same">Same as Fonts below</option>
              {FONT_PAIRS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label.split(' — ')[0].split(' + ')[0]}
                </option>
              ))}
            </select>
          </label>
          <SfRange label="Title & artist size" value={design.sfTitleSize} min={70} max={150} onChange={(v) => onDesign({ sfTitleSize: v })} />
          <SfRange label="Tracklist size" value={design.sfTrackSize} min={70} max={130} onChange={(v) => onDesign({ sfTrackSize: v })} />
          <SfRange label="Date & time size" value={design.sfDetailSize} min={70} max={150} onChange={(v) => onDesign({ sfDetailSize: v })} />
          {!gallery && (<>
          <Switch label="Title & artist in CAPITALS" checked={design.sfUpperTitle} onChange={(v) => onDesign({ sfUpperTitle: v })} />
          <Switch label="Tracklist in CAPITALS" checked={design.sfUpperTracks} onChange={(v) => onDesign({ sfUpperTracks: v })} />
          <div className="seg sf-seg-tight" role="group" aria-label="Title alignment">
            {(
              [
                ['right', 'Align right'],
                ['left', 'Align left'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" className={design.sfAlign === id ? 'on' : ''} aria-pressed={design.sfAlign === id} onClick={() => onDesign({ sfAlign: id })}>
                {label}
              </button>
            ))}
          </div>
          </>)}
          <button type="button" className="sf-reset" onClick={() => onDesign(SF_LAYOUT_RESET)}>
            Reset arrange & text
          </button>

          <span className="sf-sub">Show</span>
          <Switch label="Tracklist" checked={design.sfShowTracks} onChange={(v) => onDesign({ sfShowTracks: v })} />
          <Switch label="Artist" checked={design.sfShowArtist} onChange={(v) => onDesign({ sfShowArtist: v })} />
          <Switch label="Release date" checked={design.sfShowDate} onChange={(v) => onDesign({ sfShowDate: v })} />
          <Switch label="Running time" checked={design.sfShowRuntime} onChange={(v) => onDesign({ sfShowRuntime: v })} />
          {!gallery && <Switch label="Spotify logo & bars" checked={design.sfShowSpotify} onChange={(v) => onDesign({ sfShowSpotify: v })} />}
          {!gallery && design.sfShowSpotify && (
            <>
              <div className="seg sf-seg-tight" role="group" aria-label="Spotify">
                {(
                  [
                    ['bars', 'Bars'],
                    ['code', 'Scannable code'],
                  ] as const
                ).map(([id, label]) => (
                  <button key={id} type="button" className={design.sfSpotify === id ? 'on' : ''} aria-pressed={design.sfSpotify === id} onClick={() => onDesign({ sfSpotify: id })}>
                    {label}
                  </button>
                ))}
              </div>
              <p className="muted small sf-hint">Scannable code needs a Spotify link in Edit.</p>
            </>
          )}
          <Switch label="Colour blocks" checked={design.sfShowSwatches} onChange={(v) => onDesign({ sfShowSwatches: v })} />

          <span className="sf-sub">Text colours</span>
          {SF_COLOR_ROWS.map(([key, label, note]) => (
            <ColorRow
              key={key}
              label={gallery && key === 'sfBarsColor' ? 'Lines' : label}
              value={design[key]}
              palette={palette}
              onChange={(v) => onDesign({ [key]: v })}
              hardToRead={!!layout.notes?.sfFallback?.includes(note)}
            />
          ))}
        </div>

      <h3>Fonts</h3>
      <div className="fonts">
        {FONT_PAIRS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`font-opt ${design.fontPairId === f.id ? 'on' : ''}`}
            aria-pressed={design.fontPairId === f.id}
            onClick={() => onDesign({ fontPairId: f.id })}
          >
            <span style={{ fontFamily: `"${f.title}", system-ui` }} className="font-title">
              Discovery
            </span>
            <span style={{ fontFamily: `"${f.body}", system-ui` }} className="font-body">
              {f.label}
            </span>
          </button>
        ))}
      </div>

      <h3>Size</h3>
      <select value={design.sizeId} onChange={(e) => onDesign({ sizeId: e.target.value })} aria-label="Poster size">
        {SIZE_PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
        <option value={CUSTOM_SIZE_ID}>Custom size…</option>
      </select>
      {design.sizeId === CUSTOM_SIZE_ID && (
        <div className="grid2">
          <NumberField
            label="Width (cm)"
            value={design.customWidthCm}
            min={CUSTOM_LIMITS_CM.min}
            max={CUSTOM_LIMITS_CM.max}
            step={0.5}
            onChange={(n) => onDesign({ customWidthCm: n })}
          />
          <NumberField
            label="Height (cm)"
            value={design.customHeightCm}
            min={CUSTOM_LIMITS_CM.min}
            max={CUSTOM_LIMITS_CM.max}
            step={0.5}
            onChange={(n) => onDesign({ customHeightCm: n })}
          />
        </div>
      )}
      <DpiBadge cover={cover} layout={layout} />

      <h3>Print margins</h3>
      <div className="grid2">
        <NumberField
          label="Bleed per side (mm)"
          value={design.bleedMm}
          min={0}
          max={20}
          step={0.5}
          hint="Usually 3"
          onChange={(n) => onDesign({ bleedMm: n })}
        />
        <NumberField
          label="Safe margin (mm)"
          value={design.safeMm}
          min={0}
          max={50}
          step={1}
          hint="Usually 10"
          onChange={(n) => onDesign({ safeMm: n })}
        />
      </div>
      <label className="check">
        <input type="checkbox" checked={showGuides} onChange={(e) => onGuides(e.target.checked)} />
        Show trim, bleed and safe-area guides <small>(preview only, never exported)</small>
      </label>
      {showGuides && (
        <p className="legend small">
          <span className="lg bleed" /> bleed (cut off) <span className="lg trim" /> trim edge <span className="lg safe" /> safe
          area
        </p>
      )}

      <h3>Extras</h3>
      <div className="extras">
        <Switch
          label="Parental Advisory badge"
          hint="Moves to another corner, or smaller, if it would cover text."
          checked={design.advisory}
          onChange={(v) => onDesign({ advisory: v })}
        />
        {design.advisory && (
          <div className="seg sf-seg-tight" role="group" aria-label="Badge corner">
            {CORNERS.map(([id, label]) => (
              <button key={id} type="button" className={design.advisoryCorner === id ? 'on' : ''} aria-pressed={design.advisoryCorner === id} onClick={() => onDesign({ advisoryCorner: id })}>
                {label}
              </button>
            ))}
          </div>
        )}
        <TexturePanel textureId={design.textureId} strength={design.textureStrength} onChange={onDesign} />
        <StickerPanel
          on={design.stickerOn}
          x={design.stickerX}
          y={design.stickerY}
          size={design.stickerSize}
          stickerUrl={stickerUrl}
          onChange={onDesign}
          onUpload={onStickerUpload}
          onRemove={onStickerRemove}
          error={stickerError}
        />
      </div>
    </div>
  );
}
