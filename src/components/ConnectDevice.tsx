import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { clearReceivedToken, connectLink, onReceivedToken, qrPath, receivedToken } from '../lib/deviceLink';
import { keyOwner } from '../lib/sync';

/** The code is hidden again after this long, in case the screen is left open */
const HIDE_AFTER = 3 * 60_000;

/** On a connected device: shows the QR code (and a link) that connects another one. */
export function ConnectAnother({ token }: { token: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);
  const link = useMemo(() => connectLink(window.location.href, token), [token]);
  const qr = useMemo(() => (open ? qrPath(link) : null), [open, link]);
  useEffect(() => {
    if (!open) return;
    setCopied(null);
    const t = setTimeout(() => setOpen(false), HIDE_AFTER);
    return () => clearTimeout(t);
  }, [open]);

  if (!qr)
    return (
      <button type="button" className="connect-open" onClick={() => setOpen(true)}>
        Connect another device
      </button>
    );
  return (
    <div className="connect-box">
      <p>
        <b>Phone or tablet:</b> scan this with its camera, then open the link it shows.
      </p>
      <svg className="connect-qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR code that connects another device" shapeRendering="crispEdges">
        <rect width={qr.size} height={qr.size} fill="#fff" />
        <path d={qr.d} fill="#000" />
      </svg>
      <p>
        <b>Another computer:</b> copy the link and open it there.
      </p>
      <div className="row">
        <button
          type="button"
          onClick={() =>
            Promise.resolve()
              .then(() => navigator.clipboard.writeText(link))
              .then(
                () => setCopied('ok'),
                () => setCopied('failed'),
              )
          }
        >
          {copied === 'ok' ? '✓ Copied' : 'Copy link'}
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          Hide
        </button>
      </div>
      {copied === 'failed' && <p className="error">Couldn’t copy the link in this browser. Scan the code instead.</p>}
      <p className="muted small">
        Keep both to yourself: they contain your GitHub key, so anyone who has them could open and change your synced posters.
      </p>
    </div>
  );
}

interface AskProps {
  /** the account this device is already connected to */
  login: string | null;
  currentToken: string | null;
  onConnect: (token: string) => void;
}

/** On the new device: opened through a connect link, so ask before connecting. */
export function ConnectAsk({ login, currentToken, onConnect }: AskProps) {
  const token = useSyncExternalStore(onReceivedToken, receivedToken);
  const [owner, setOwner] = useState<{ token: string; login?: string; error?: string } | null>(null);
  useEffect(() => {
    if (!token || token === currentToken) return;
    let alive = true;
    keyOwner((...a) => fetch(...a), token).then(
      (name) => alive && setOwner({ token, login: name }),
      (e) => alive && setOwner({ token, error: (e as Error).message }),
    );
    return () => {
      alive = false;
    };
  }, [token, currentToken]);

  if (!token) return null;
  const close = (
    <button type="button" onClick={clearReceivedToken}>
      {token === currentToken || owner?.error ? 'Close' : 'Not now'}
    </button>
  );
  const info = owner?.token === token ? owner : null;
  return (
    <section className="card connect-ask" role="dialog" aria-label="Connect this device">
      <h3>Connect this device</h3>
      {token === currentToken ? (
        <p>This device is already connected.</p>
      ) : info?.error ? (
        <p className="error">{info.error}</p>
      ) : !info ? (
        <p>Checking the code…</p>
      ) : (
        <>
          <p>
            All posters on this device will sync with the GitHub account <b>{info.login}</b>.
            {login && login !== info.login ? ` It replaces ${login}, which this device uses now.` : ''}
          </p>
          <p className="muted small">Only connect if that is your account and you got this code from your own device.</p>
        </>
      )}
      <div className="row">
        {info?.login && token !== currentToken && (
          <button
            type="button"
            className="primary"
            onClick={() => {
              clearReceivedToken();
              onConnect(token);
            }}
          >
            Connect
          </button>
        )}
        {close}
      </div>
    </section>
  );
}
