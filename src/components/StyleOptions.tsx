import { READY_STYLES, type StylePreset } from '../lib/styles';

/** The <option>s for a style dropdown: the poster types first, then the ones you saved. */
export function StyleOptions({ styles }: { styles: StylePreset[] }) {
  return (
    <>
      <optgroup label="Poster types">
        {READY_STYLES.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </optgroup>
      <optgroup label={styles.length ? 'Your saved styles' : 'Your saved styles (none yet)'}>
        {styles.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </optgroup>
    </>
  );
}
