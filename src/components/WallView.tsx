import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { resolveSize } from '../config/sizes';
import { type KeyValue, type Project, projectName } from '../lib/projects';
import { layoutWall, move, readWall, syncOrder, type WallSettings, writeWall } from '../lib/wall';

export interface WallViewProps {
  /** saved posters */
  projects: Project[];
  /** project id → object URL of its cover (may be missing) */
  covers: Record<string, string | undefined>;
  /**
   * Renders one poster into a box of boxW × boxH px, which is exactly the poster's TRIM size
   * at wall scale. The box has overflow hidden; the caller is responsible for cropping the
   * bleed (e.g. by setting the SVG viewBox to the trim rect). Return null to fall back to the
   * cover image (or a plain rectangle with the title).
   */
  renderPoster: (p: Project, boxW: number, boxH: number) => ReactNode;
  /** where wall settings are persisted (localStorage in the app) */
  kv: KeyValue;
}

const ALIGN_LABELS: { id: WallSettings['align']; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'center', label: 'Centre' },
  { id: 'bottom', label: 'Bottom' },
];

/** label space under each poster on the wall, px */
const LABEL_PX = 22;

function metres(mm: number): string {
  return `${(mm / 1000).toFixed(2)} m`;
}

export function WallView({ projects, covers, renderPoster, kv }: WallViewProps) {
  const [settings, setSettings] = useState<WallSettings>(() => readWall(kv));
  const [widthText, setWidthText] = useState(() => String(settings.wallWidthCm));
  const [gapText, setGapText] = useState(() => String(settings.gapCm));
  const wallRef = useRef<HTMLDivElement>(null);
  const [containerPx, setContainerPx] = useState(0);

  const ids = useMemo(() => projects.map((p) => p.id), [projects]);
  const order = useMemo(() => syncOrder(settings.order, ids), [settings.order, ids]);
  const byId = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const ordered = useMemo(() => order.map((id) => byId.get(id)!).filter(Boolean), [order, byId]);

  useEffect(() => {
    try {
      writeWall(kv, { ...settings, order });
    } catch {
      /* storage full or blocked: the wall still works, it just isn't remembered */
    }
  }, [kv, settings, order]);

  useLayoutEffect(() => {
    const el = wallRef.current;
    if (!el) return;
    const measure = () => setContainerPx(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ordered.length > 0]);

  const sizes = useMemo(
    () =>
      ordered.map((p) => ({
        p,
        size: resolveSize(p.design.sizeId, p.design.customWidthCm, p.design.customHeightCm),
      })),
    [ordered],
  );
  const layout = useMemo(
    () =>
      layoutWall(
        sizes.map(({ p, size }) => ({ id: p.id, widthMm: size.widthMm, heightMm: size.heightMm })),
        settings,
        containerPx,
      ),
    [sizes, settings, containerPx],
  );

  const update = (patch: Partial<WallSettings>) => setSettings((s) => ({ ...s, ...patch, order }));

  const commitNumber = (text: string, key: 'wallWidthCm' | 'gapCm', min: number, max: number) => {
    const n = Number(text.replace(',', '.'));
    if (text.trim() !== '' && Number.isFinite(n) && n >= min && n <= max) update({ [key]: n });
  };

  if (projects.length === 0) {
    return (
      <div className="card wall-card">
        <p className="muted wall-empty">Save some posters first, then they show up here.</p>
      </div>
    );
  }

  return (
    <div className="card wall-card">
      <div
        ref={wallRef}
        className="wall-surface"
        style={{ height: containerPx ? layout.heightPx + LABEL_PX : undefined }}
      >
        {containerPx > 0 &&
          layout.items.map((it, i) => {
            const { p, size } = sizes[i];
            const rendered = renderPoster(p, it.w, it.h);
            const cover = covers[p.id];
            return (
              <div key={it.id} className="wall-item" style={{ left: it.x, top: it.y, width: it.w }}>
                <div className="wall-poster" style={{ width: it.w, height: it.h }}>
                  {rendered ??
                    (cover ? (
                      <img src={cover} alt={projectName(p)} />
                    ) : (
                      <div className="wall-plain">{projectName(p)}</div>
                    ))}
                </div>
                <div className="wall-label">{size.label}</div>
              </div>
            );
          })}
        <div className="wall-floor" />
      </div>

      <p className="wall-summary small">
        Wall {metres(settings.wallWidthCm * 10)} wide · row {metres(layout.totalWidthMm)}
      </p>
      {!layout.fits && (
        <p className="warn">
          The posters don't fit on a {metres(settings.wallWidthCm * 10)} wall. Shown shrunk so the whole row is
          visible.
        </p>
      )}

      <h3>Order</h3>
      <ul className="wall-list">
        {sizes.map(({ p, size }, i) => (
          <li key={p.id}>
            <button
              type="button"
              className="wall-move"
              aria-label={`Move ${projectName(p)} left`}
              disabled={i === 0}
              onClick={() => update({ order: move(order, p.id, -1) })}
            >
              ◀
            </button>
            <div className="wall-list-text">
              <strong>{projectName(p)}</strong>
              <span>{size.label}</span>
            </div>
            <button
              type="button"
              className="wall-move"
              aria-label={`Move ${projectName(p)} right`}
              disabled={i === sizes.length - 1}
              onClick={() => update({ order: move(order, p.id, 1) })}
            >
              ▶
            </button>
          </li>
        ))}
      </ul>

      <h3>Wall</h3>
      <div className="wall-controls">
        <label className="wall-field">
          <span>Wall width (cm)</span>
          <input
            type="number"
            inputMode="decimal"
            min={10}
            max={5000}
            value={widthText}
            onChange={(e) => {
              setWidthText(e.target.value);
              commitNumber(e.target.value, 'wallWidthCm', 10, 5000);
            }}
            onBlur={() => setWidthText(String(settings.wallWidthCm))}
          />
        </label>
        <label className="wall-field">
          <span>Gap (cm)</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={500}
            value={gapText}
            onChange={(e) => {
              setGapText(e.target.value);
              commitNumber(e.target.value, 'gapCm', 0, 500);
            }}
            onBlur={() => setGapText(String(settings.gapCm))}
          />
        </label>
      </div>
      <div className="wall-field">
        <span>Alignment</span>
        <div className="seg wall-seg">
          {ALIGN_LABELS.map((a) => (
            <button
              key={a.id}
              type="button"
              className={settings.align === a.id ? 'on' : ''}
              aria-pressed={settings.align === a.id}
              onClick={() => update({ align: a.id })}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
