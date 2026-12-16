import { useState, type FormEvent, type ReactNode } from 'react';
import { hasSubtleCrypto, isUnlocked, lock, rememberUnlock, verifyPassword } from '../lib/auth';
import '../gate.css';

const STORED_HASH = (import.meta.env.VITE_PASSWORD_HASH ?? '').trim();

export function PasswordGate({ children }: { children: ReactNode }) {
  const [unlocked, setUnlocked] = useState(() => !STORED_HASH || isUnlocked(STORED_HASH));
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (unlocked) return <>{children}</>;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (checking || !password) return;
    if (!hasSubtleCrypto()) {
      setError('This page must be opened over https.');
      return;
    }
    setChecking(true);
    setError(null);
    const ok = await verifyPassword(password, STORED_HASH);
    setChecking(false);
    if (ok) {
      rememberUnlock(STORED_HASH, remember);
      setPassword('');
      setUnlocked(true);
    } else {
      setError('Wrong password');
    }
  }

  return (
    <main className="gate-screen">
      <form className="gate-card" onSubmit={onSubmit}>
        <h1 className="gate-title">Album Poster Generator</h1>
        <label className="gate-label" htmlFor="gate-password">
          Password
        </label>
        <input
          id="gate-password"
          className="gate-input"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setError(null);
          }}
          aria-invalid={!!error}
          aria-describedby={error ? 'gate-error' : undefined}
        />
        <label className="gate-remember">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>Remember this device</span>
        </label>
        {error && (
          <p id="gate-error" className="gate-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="gate-button" disabled={checking || !password}>
          {checking ? 'Checking…' : 'Unlock'}
        </button>
      </form>
    </main>
  );
}

/** Small "Lock" text button; renders nothing when no password is configured. */
export function LockButton({ className }: { className?: string }) {
  if (!STORED_HASH) return null;
  return (
    <button
      type="button"
      className={className ? `gate-lock ${className}` : 'gate-lock'}
      onClick={() => {
        lock();
        window.location.reload();
      }}
    >
      Lock
    </button>
  );
}
