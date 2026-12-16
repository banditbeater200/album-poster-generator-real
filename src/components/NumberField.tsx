import { useEffect, useRef, useState } from 'react';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** called with a valid, in-range number while typing, and once more on leaving the box */
  onChange: (n: number) => void;
  hint?: string;
}

/** Parses "3", "3.5" and "3,5" (comma decimals on many phones). Empty or junk → null. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!t || !/^-?\d*\.?\d*$/.test(t) || t === '.' || t === '-') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/**
 * A number box you can empty and retype freely. While you type, only valid numbers inside
 * min–max reach the poster; nothing is forced into the box. When you leave the box, an empty
 * or invalid entry goes back to the last good value and an out-of-range one is clamped.
 */
export function NumberField({ label, value, min, max, step = 1, onChange, hint }: Props) {
  const [text, setText] = useState(fmt(value));
  const focused = useRef(false);

  // Follow outside changes (a style applied, another poster opened) unless the user is typing
  useEffect(() => {
    if (!focused.current) setText(fmt(value));
  }, [value]);

  const n = parseNumber(text);
  const invalid = text.trim() !== '' && (n === null || n < min || n > max);

  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        aria-invalid={invalid}
        onFocus={(e) => {
          focused.current = true;
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setText(e.target.value);
          const v = parseNumber(e.target.value);
          if (v !== null && v >= min && v <= max) onChange(v);
        }}
        onBlur={() => {
          focused.current = false;
          const v = parseNumber(text);
          const next = v === null ? value : Math.min(max, Math.max(min, v));
          setText(fmt(next));
          if (next !== value) onChange(next);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const base = parseNumber(text) ?? value;
            const next = Math.min(max, Math.max(min, base + (e.key === 'ArrowUp' ? step : -step)));
            setText(fmt(next));
            onChange(next);
          }
        }}
      />
      <small className={invalid ? 'warn' : 'muted'}>
        {invalid ? `Use a number from ${fmt(min)} to ${fmt(max)}.` : hint}
      </small>
    </label>
  );
}
