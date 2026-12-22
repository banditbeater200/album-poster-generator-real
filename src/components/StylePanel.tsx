import { useState } from 'react';
import { getFontPair } from '../config/fonts';
import { getSfType } from '../config/sfTypes';
import { resolveSize } from '../config/sizes';
import type { StylePreset } from '../lib/styles';

interface Props {
  styles: StylePreset[];
  onSave: (name: string) => void;
  onApply: (id: string) => void;
  onDelete: (id: string) => void;
}

export function describeStyle(s: StylePreset): string {
  return `${getSfType(s.sfBackground).label} · ${getFontPair(s.fontPairId).label.split(' — ')[0]} · ${
    resolveSize(s.sizeId, s.customWidthCm, s.customHeightCm).label
  }`;
}

/** Save the current look under a name, use a saved one on the open poster, and delete saved ones. */
export function StylePanel({ styles, onSave, onApply, onDelete }: Props) {
  const [name, setName] = useState('');
  return (
    <div className="panel style-panel">
      <h3>Saved styles</h3>
      <p className="muted small">Save this look under a name to give a whole wall of posters the same style.</p>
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
