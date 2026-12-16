import { useEffect, useRef, useState } from 'react';
import { readTheme, saveTheme, THEME_CHOICES, type ThemeChoice, watchSystemTheme } from '../lib/theme';

const LABELS: Record<ThemeChoice, string> = { auto: '◐ Auto', light: '☀ Light', dark: '☾ Dark' };

/** One button that cycles Auto → Light → Dark. */
export function ThemeToggle() {
  const [choice, setChoice] = useState<ThemeChoice>(readTheme);
  const ref = useRef(choice);
  ref.current = choice;
  useEffect(() => watchSystemTheme(() => ref.current), []);

  const next = THEME_CHOICES[(THEME_CHOICES.indexOf(choice) + 1) % THEME_CHOICES.length];
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={`Colour theme: ${choice}. Tap for ${next}.`}
      title="Light or dark screen (the poster itself doesn't change)"
      onClick={() => {
        saveTheme(next);
        setChoice(next);
      }}
    >
      {LABELS[choice]}
    </button>
  );
}
