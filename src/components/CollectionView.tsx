import { useRef, useState } from 'react';
import { resolveSize } from '../config/sizes';
import { getTemplate } from '../config/templates';
import { type Project, projectName } from '../lib/projects';
import type { SearchResult } from '../lib/sources/types';
import type { StylePreset } from '../lib/styles';
import { SearchBox } from './SearchBox';

interface Props {
  projects: Project[];
  /** per-project progress or error text, e.g. "Loading…" */
  status: Record<string, string | undefined>;
  currentId: string | null;
  styles: StylePreset[];
  zipBusy: string | null;
  onOpen: (id: string) => void;
  onNew: () => void;
  onDelete: (ids: string[]) => void;
  onApplyStyle: (ids: string[], styleId: string) => void;
  onAddAlbum: (r: SearchResult, styleId: string) => void;
  onExportZip: (ids: string[]) => void;
  onCancelZip: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

/** "Same as the poster that's open" when adding albums */
export const CURRENT_STYLE = '__current__';

export function CollectionView(props: Props) {
  const { projects, status, currentId, styles, zipBusy } = props;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [newStyle, setNewStyle] = useState(CURRENT_STYLE);
  const [applyId, setApplyId] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const ids = projects.map((p) => p.id).filter((id) => selected.has(id));
  const allOn = projects.length > 0 && ids.length === projects.length;
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const loading = projects.some((p) => status[p.id] === 'Loading…');

  return (
    <div className="collection">
      <section className="card">
        <h3>Add albums</h3>
        <p className="muted small">Tap as many results as you like. Each one becomes a saved poster below.</p>
        <label className="field">
          <span>Style for new posters</span>
          <select value={newStyle} onChange={(e) => setNewStyle(e.target.value)}>
            <option value={CURRENT_STYLE}>Same as the poster that’s open</option>
            {styles.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      </section>
      <SearchBox onPick={(r) => props.onAddAlbum(r, newStyle)} busy={false} keepResults />

      <section className="card">
        <div className="coll-head">
          <h3>Your posters ({projects.length})</h3>
          <button type="button" onClick={props.onNew}>
            + New poster
          </button>
        </div>
        {projects.length === 0 && <p className="muted">No saved posters yet. Search for an album above, or on the Poster screen.</p>}
        {projects.length > 0 && (
          <label className="check">
            <input
              type="checkbox"
              checked={allOn}
              onChange={() => setSelected(allOn ? new Set() : new Set(projects.map((p) => p.id)))}
            />
            Select all
          </label>
        )}
        <ul className="coll-list">
          {projects.map((p) => {
            const size = resolveSize(p.design.sizeId, p.design.customWidthCm, p.design.customHeightCm);
            const st = status[p.id];
            return (
              <li key={p.id} className={p.id === currentId ? 'current' : ''}>
                <input
                  type="checkbox"
                  aria-label={`Select ${projectName(p)}`}
                  checked={selected.has(p.id)}
                  onChange={() => toggle(p.id)}
                />
                {p.thumb ? <img src={p.thumb} alt="" width={48} height={48} /> : <span className="thumb" />}
                <span className="r-text">
                  <strong>{projectName(p)}</strong>
                  <span>
                    {size.label} · {getTemplate(p.design.templateId).label}
                    {p.id === currentId ? ' · open now' : ''}
                  </span>
                  {st && <span className={st === 'Loading…' ? 'notice' : 'error'}>{st}</span>}
                </span>
                <button type="button" onClick={() => props.onOpen(p.id)} disabled={st === 'Loading…'}>
                  Open
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {projects.length > 0 && (
        <section className="card">
          <h3>With the selected posters ({ids.length})</h3>
          <button
            type="button"
            className="primary big"
            disabled={!ids.length || !!zipBusy || loading}
            onClick={() => props.onExportZip(ids)}
          >
            {zipBusy ?? `Download ${ids.length || ''} PDF${ids.length === 1 ? '' : 's'} as ZIP`}
          </button>
          {zipBusy && (
            <button type="button" onClick={props.onCancelZip}>
              Cancel
            </button>
          )}
          <p className="muted small">
            PDFs are made one at a time to keep memory low on phones. {loading && 'Wait until every album has loaded.'}
          </p>

          <div className="apply-row">
            <select value={applyId} onChange={(e) => setApplyId(e.target.value)} aria-label="Style to apply">
              <option value="">Choose a style…</option>
              {styles.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button type="button" disabled={!ids.length || !applyId} onClick={() => props.onApplyStyle(ids, applyId)}>
              Apply style
            </button>
          </div>
          {!styles.length && <p className="muted small">Save a style first: open a poster, then Design → Series style.</p>}

          <button
            type="button"
            className="danger"
            disabled={!ids.length}
            onClick={() => {
              if (confirm(`Delete ${ids.length} poster${ids.length === 1 ? '' : 's'}? This can’t be undone.`)) {
                props.onDelete(ids);
                setSelected(new Set());
              }
            }}
          >
            Delete selected
          </button>
        </section>
      )}

      <section className="card">
        <h3>Backup</h3>
        <p className="muted small">
          Save all posters and styles to one file, to keep a copy or move them to another phone or computer. Your own uploaded
          covers are included; others are downloaded again when you load the file.
        </p>
        <div className="row">
          <button type="button" onClick={props.onExportBackup} disabled={!projects.length}>
            Save backup file
          </button>
          <button type="button" onClick={() => fileRef.current?.click()}>
            Load backup file
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) props.onImportBackup(f);
            e.target.value = '';
          }}
        />
      </section>
    </div>
  );
}
