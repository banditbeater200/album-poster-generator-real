import { FONT_PAIRS } from '../config/fonts';
import { CUSTOM_LIMITS_CM, CUSTOM_SIZE_ID, SIZE_PRESETS } from '../config/sizes';
import { TEMPLATES } from '../config/templates';
import type { Cover } from '../lib/cover';
import { dpiLevel, effectiveDpi } from '../lib/dpi';
import type { Layout } from '../lib/layout';
import type { Design } from '../lib/model';
import { NEUTRAL_PALETTE } from '../lib/poster';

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
  const num = (v: string, fallback: number) => {
    const n = parseFloat(v.replace(',', '.'));
    return Number.isFinite(n) ? n : fallback;
  };
  return (
    <div className="panel">
      <h3>Template</h3>
      <div className="tiles">
        {TEMPLATES.map((t) => {
          const c = t.colors(palette);
          return (
            <button
              key={t.id}
              type="button"
              className={`tile ${design.templateId === t.id ? 'on' : ''}`}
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
          <label className="field">
            <span>Width (cm)</span>
            <input
              type="number"
              inputMode="decimal"
              min={CUSTOM_LIMITS_CM.min}
              max={CUSTOM_LIMITS_CM.max}
              step="0.1"
              value={design.customWidthCm}
              onChange={(e) => onDesign({ customWidthCm: num(e.target.value, design.customWidthCm) })}
            />
          </label>
          <label className="field">
            <span>Height (cm)</span>
            <input
              type="number"
              inputMode="decimal"
              min={CUSTOM_LIMITS_CM.min}
              max={CUSTOM_LIMITS_CM.max}
              step="0.1"
              value={design.customHeightCm}
              onChange={(e) => onDesign({ customHeightCm: num(e.target.value, design.customHeightCm) })}
            />
          </label>
        </div>
      )}
      <DpiBadge cover={cover} layout={layout} />

      <h3>Print margins</h3>
      <div className="grid2">
        <label className="field">
          <span>Bleed per side (mm)</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={20}
            step="0.5"
            value={design.bleedMm}
            onChange={(e) => onDesign({ bleedMm: Math.min(20, Math.max(0, num(e.target.value, 3))) })}
          />
        </label>
        <label className="field">
          <span>Safe margin (mm)</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={50}
            step="1"
            value={design.safeMm}
            onChange={(e) => onDesign({ safeMm: Math.min(50, Math.max(0, num(e.target.value, 10))) })}
          />
        </label>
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
