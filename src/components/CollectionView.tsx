import { useRef, useState } from 'react';
import { resolveSize } from '../config/sizes';
import { getTemplate } from '../config/templates';
import { type Project, projectName } from '../lib/projects';
import type { SearchResult } from '../lib/sources/types';
import type { StylePreset } from '../lib/styles';
import { TOKEN_URL } from '../lib/sync';
import { SearchBox } from './SearchBox';
import { StyleOptions } from './StyleOptions';

/** What My posters needs to know about GitHub sync (null when not connected) */
export interface SyncInfo {
  login: string;
  lastSync: number | null;
  on: Record<string, number>;
}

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
  sync: SyncInfo | null;
  /** progress text while connecting or syncing */
  syncBusy: string | null;
  syncMsg: { kind: 'notice' | 'error' | 'warn'; text: string } | null;
  onConnect: (token: string) => void;
  onSyncNow: () => void;
  onDisconnect: () => void;
  onSetSync: (ids: string[], on: boolean) => void;
}

/** "Same as the poster that's open" when adding albums */
export const CURRENT_STYLE = '__current__';

function ago(t: number | null): string {
  if (!t) return 'not yet';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  return new Date(t).toLocaleDateString();
}

export function CollectionView(props: Props) {
  const { projects, status, currentId, styles, zipBusy, sync, syncBusy, syncMsg } = props;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [newStyle, setNewStyle] = useState(CURRENT_STYLE);
  const [applyId, setApplyId] = useState('');
  const [token, setToken] = useState('');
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
  const isSynced = (id: string) => !!sync && id in sync.on;
  const syncedCount = projects.filter((p) => isSynced(p.id)).length;

  return (
    <div className="collection">
      <section className="card">
        <h3>Add albums</h3>
        <p className="muted small">Tap as many results as you like. Each one becomes a saved poster below.</p>
        <label className="field">
          <span>Style for new posters</span>
          <select value={newStyle} onChange={(e) => setNewStyle(e.target.value)}>
            <option value={CURRENT_STYLE}>Same as the poster that’s open</option>
            <StyleOptions styles={styles} />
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
            const synced = isSynced(p.id);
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
                  {sync && (
                    <button
                      type="button"
                      className={`sync-pill${synced ? ' on' : ''}`}
                      aria-pressed={synced}
                      aria-label={`Sync ${projectName(p)} with GitHub`}
                      title={synced ? 'Synced with your other computers. Tap to keep it only here.' : 'Only on this computer. Tap to sync it.'}
                      disabled={!!syncBusy}
                      onClick={() => props.onSetSync([p.id], !synced)}
                    >
                      {synced ? '✓ Synced' : '☁ Sync this'}
                    </button>
                  )}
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
              <StyleOptions styles={styles} />
            </select>
            <button type="button" disabled={!ids.length || !applyId} onClick={() => props.onApplyStyle(ids, applyId)}>
              Apply style
            </button>
          </div>
          <p className="muted small">
            Ready-made styles change only the look, never the paper size. To save your own, open a poster and go to Design →
            Styles.
          </p>

          {sync && (
            <div className="row sync-row">
              <button type="button" disabled={!ids.length || !!syncBusy} onClick={() => props.onSetSync(ids, true)}>
                ☁ Sync selected
              </button>
              <button type="button" disabled={!ids.length || !!syncBusy} onClick={() => props.onSetSync(ids, false)}>
                Keep selected only here
              </button>
            </div>
          )}

          <button
            type="button"
            className="danger"
            disabled={!ids.length}
            onClick={() => {
              const syncedSel = ids.filter(isSynced).length;
              const also = syncedSel ? `\n\n${syncedSel} of them ${syncedSel === 1 ? 'is' : 'are'} synced, so ${syncedSel === 1 ? 'it' : 'they'} will be deleted on your other computers too.` : '';
              if (confirm(`Delete ${ids.length} poster${ids.length === 1 ? '' : 's'}? This can’t be undone.${also}`)) {
                props.onDelete(ids);
                setSelected(new Set());
              }
            }}
          >
            Delete selected
          </button>
        </section>
      )}

      <section className="card sync-card">
        <h3>Sync between computers</h3>
        {!sync ? (
          <>
            <p className="muted small">
              Choose which posters to keep on your GitHub account, so they show up on your other computers too. All other posters stay
              only on this computer. It’s free.
            </p>
            <ol className="sync-steps small">
              <li>
                <a href={TOKEN_URL} target="_blank" rel="noopener noreferrer">
                  Open GitHub’s “new key” page
                </a>{' '}
                (sign in to GitHub if it asks).
              </li>
              <li>
                Under <b>Expiration</b>, choose <b>No expiration</b>. Leave only the <b>gist</b> box ticked.
              </li>
              <li>
                Tap <b>Generate token</b> at the bottom, then copy the key. It starts with <code>ghp_</code>.
              </li>
              <li>Paste it below and tap Connect. Do this once on each computer.</li>
            </ol>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                props.onConnect(token);
              }}
            >
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste your key (ghp_…)"
                aria-label="GitHub key"
                autoComplete="off"
                spellCheck={false}
                disabled={!!syncBusy}
              />
              <button type="submit" className="primary" disabled={!token.trim() || !!syncBusy}>
                {syncBusy ?? 'Connect'}
              </button>
            </form>
            <p className="muted small">
              The key is kept only in this browser. It can only read and save gists (small private storage files) on your GitHub
              account, not your website or its code.
            </p>
          </>
        ) : (
          <>
            <p>
              Connected to GitHub as <b>{sync.login}</b>. {syncedCount} of {projects.length} poster{projects.length === 1 ? '' : 's'} synced.
              <br />
              <span className="muted small">Last synced: {ago(sync.lastSync)}</span>
            </p>
            <div className="row">
              <button type="button" className="primary" disabled={!!syncBusy} onClick={props.onSyncNow}>
                {syncBusy ?? 'Sync now'}
              </button>
              <button
                type="button"
                disabled={!!syncBusy}
                onClick={() => {
                  if (confirm('Disconnect from GitHub on this computer?\n\nAll your posters stay here, and the synced copies stay on GitHub. You can connect again any time.'))
                    props.onDisconnect();
                }}
              >
                Disconnect
              </button>
            </div>
            <p className="muted small">
              Tap <b>☁ Sync this</b> under a poster to sync it (tap <b>✓ Synced</b> to stop), or select several and use <b>☁ Sync selected</b>. Syncing also
              happens each time you open My posters. If a poster was changed on two computers, the latest change wins. Switching sync
              off keeps the poster on every computer but stops updating it. Deleting a synced poster deletes it everywhere.
            </p>
          </>
        )}
        {syncMsg && <p className={syncMsg.kind}>{syncMsg.text}</p>}
      </section>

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
