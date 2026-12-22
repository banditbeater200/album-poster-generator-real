import { useState, type FormEvent, type ReactNode } from 'react';
import { hasSubtleCrypto, isUnlocked, lock, rememberUnlock, verifyTyped } from '../lib/auth';
import { receivedToken } from '../lib/deviceLink';
import '../gate.css';

const STORED_HASH = (import.meta.env.VITE_PASSWORD_HASH ?? '').trim();

export function PasswordGate({ children }: { children: ReactNode }) {
  const [unlocked, setUnlocked] = useState(() => !STORED_HASH || isUnlocked(STORED_HASH));
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);

  if (unlocked) return <>{children}</>;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (checking || !password.trim()) return;
    if (!hasSubtleCrypto()) {
      setError('This page must be opened over https.');
      return;
    }
    setChecking(true);
    setError(null);
    const ok = await verifyTyped(password, STORED_HASH);
    setChecking(false);
    if (ok) {
      rememberUnlock(STORED_HASH, remember);
      setPassword('');
      setUnlocked(true);
    } else {
      setError('Wrong password. Tap Show to check what you typed: capitals and numbers must match.');
    }
  }

  return (
    <main className="gate-screen">
      <form className="gate-card" onSubmit={onSubmit}>
        <h1 className="gate-title">Album Poster Generator</h1>
        {receivedToken() && <p className="gate-hint">Type the password to finish connecting this device.</p>}
        <label className="gate-label" htmlFor="gate-password">
          Password
        </label>
        <div className="gate-field">
          <input
            id="gate-password"
            className="gate-input"
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError(null);
            }}
            aria-invalid={!!error}
            aria-describedby={error ? 'gate-error' : undefined}
          />
          <button
            type="button"
            className="gate-show"
            aria-pressed={show}
            aria-label={show ? 'Hide password' : 'Show password'}
            onClick={() => setShow((v) => !v)}
          >
            {show ? 'Hide' : 'Show'}
          </button>
        </div>
        <label className="gate-remember">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>Remember this device</span>
        </label>
        {error && (
          <p id="gate-error" className="gate-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="gate-button" disabled={checking || !password.trim()}>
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
