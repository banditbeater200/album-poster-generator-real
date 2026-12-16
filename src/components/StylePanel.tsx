import { useState } from 'react';
import { getFontPair } from '../config/fonts';
import { resolveSize } from '../config/sizes';
import { getTemplate } from '../config/templates';
import type { StylePreset } from '../lib/styles';
import { StyleOptions } from './StyleOptions';

interface Props {
  styles: StylePreset[];
  onSave: (name: string) => void;
  onApply: (id: string) => void;
  onDelete: (id: string) => void;
}

export function describeStyle(s: StylePreset): string {
  return `${getTemplate(s.templateId).label} · ${getFontPair(s.fontPairId).label.split(' — ')[0]} · ${
    resolveSize(s.sizeId, s.customWidthCm, s.customHeightCm).label
  }`;
}

/** Use a ready-made or saved style on the open poster, save the current look, and delete saved ones. */
export function StylePanel({ styles, onSave, onApply, onDelete }: Props) {
  const [name, setName] = useState('');
  const [pick, setPick] = useState('');
  return (
    <div className="panel style-panel">
      <h3>Styles</h3>
      <p className="muted small">Pick a ready-made look, or save this one to give a whole wall of posters the same style.</p>
      <div className="apply-row">
        <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Style to use">
          <option value="">Choose a style…</option>
          <StyleOptions styles={styles} />
        </select>
        <button type="button" disabled={!pick} onClick={() => onApply(pick)}>
          Use
        </button>
      </div>
      <form
        className="search-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) {
            onSave(name.trim());
            setName('');
          }
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Save this look as… e.g. Living room" aria-label="Style name" />
        <button type="submit" disabled={!name.trim()}>
          Save
        </button>
      </form>
      {styles.length > 0 && (
        <ul className="style-list">
          {styles.map((s) => (
            <li key={s.id}>
              <span className="r-text">
                <strong>{s.name}</strong>
                <span>{describeStyle(s)}</span>
              </span>
              <button type="button" onClick={() => onApply(s.id)}>
                Use
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Delete style ${s.name}`}
                onClick={() => confirm(`Delete the style “${s.name}”?`) && onDelete(s.id)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
