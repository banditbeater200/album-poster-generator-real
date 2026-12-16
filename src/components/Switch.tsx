import { useId } from 'react';
import '../extras.css';

interface Props {
  checked: boolean;
  onChange(checked: boolean): void;
  /** Visible text next to the switch; also its accessible name */
  label: string;
  /** Optional hint shown under the label */
  hint?: string;
  disabled?: boolean;
}

/** An on/off switch (role="switch"). Tap anywhere on the row to toggle. */
export function Switch({ checked, onChange, label, hint, disabled }: Props) {
  const hintId = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={hint ? hintId : undefined}
      disabled={disabled}
      className={`switch-row${checked ? ' on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-text">
        <span className="switch-label">{label}</span>
        {hint && <small id={hintId}>{hint}</small>}
      </span>
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
    </button>
  );
}
