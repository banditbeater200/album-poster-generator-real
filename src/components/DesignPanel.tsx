import { FONT_PAIRS } from '../config/fonts';
import { getLayout, LAYOUTS } from '../config/layouts';
import { CUSTOM_LIMITS_CM, CUSTOM_SIZE_ID, SIZE_PRESETS } from '../config/sizes';
import { TEMPLATES } from '../config/templates';
import type { Cover } from '../lib/cover';
import { dpiLevel, effectiveDpi } from '../lib/dpi';
import type { Layout } from '../lib/layout';
import type { Design } from '../lib/model';
import { NEUTRAL_PALETTE } from '../lib/poster';
import { LayoutThumb } from './LayoutThumb';
import { NumberField } from './NumberField';
import '../layouts.css';

interface Props {
  design: Design;
  onDesign: (d: Partial<Design>) => void;
  cover: Cover | null;
  layout: Layout;
  showGuides: boolean;
  onGuides: (v: boolean) => void;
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

export function DesignPanel({ design, onDesign, cover, layout, showGuides, onGuides }: Props) {
  const palette = cover?.palette ?? NEUTRAL_PALETTE;
  const current = getLayout(design.layoutId);
  return (
    <div className="panel">
      <h3>Layout</h3>
      <div className="layout-tiles" role="group" aria-label="Poster layout">
        {LAYOUTS.map((l) => (
          <button
            key={l.id}
            type="button"
            className={`layout-tile ${current.id === l.id ? 'on' : ''}`}
            aria-pressed={current.id === l.id}
            onClick={() => onDesign({ layoutId: l.id })}
          >
            <LayoutThumb id={l.id} />
            {l.label}
          </button>
        ))}
      </div>
      <p className="layout-desc">{current.description}</p>

      <h3>Template</h3>
      <div className="tiles">
        {TEMPLATES.map((t) => {
          const c = t.colors(palette);
          return (
            <button
              key={t.id}
              type="button"
              className={`tile ${design.templateId === t.id ? 'on' : ''}`}
              aria-pressed={design.templateId === t.id}
              onClick={() => onDesign({ templateId: t.id })}
            >
              <span className="tile-swatch" style={{ background: c.background, color: c.text }}>
                Aa
              </span>
              {t.label}
            </button>
          );
        })}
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
    </div>
  );
}
