/** App colour theme (not the poster's). 'auto' follows the phone/computer setting. */
export type ThemeChoice = 'auto' | 'light' | 'dark';

export const THEME_KEY = 'apg:theme:v1';
export const THEME_CHOICES: ThemeChoice[] = ['auto', 'light', 'dark'];

export function readTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): 'light' | 'dark' {
  return choice === 'auto' ? (systemDark ? 'dark' : 'light') : choice;
}

const systemDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

/** Sets data-theme on <html> and the browser bar colour. index.html runs the same logic before React loads. */
export function applyTheme(choice: ThemeChoice): void {
  const t = resolveTheme(choice, systemDark());
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#121212' : '#f3f2ef');
}

export function saveTheme(choice: ThemeChoice): void {
  try {
    if (choice === 'auto') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* not fatal */
  }
  applyTheme(choice);
}

/** Re-apply when the system setting changes while on 'auto'. Returns an unsubscribe function. */
export function watchSystemTheme(getChoice: () => ThemeChoice): () => void {
  if (typeof matchMedia !== 'function') return () => undefined;
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const on = () => getChoice() === 'auto' && applyTheme('auto');
  mq.addEventListener('change', on);
  return () => mq.removeEventListener('change', on);
}
