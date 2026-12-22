import qrcode from 'qrcode-generator';

/**
 * Connecting another device: a link to this site with the GitHub key in the part after "#", shown
 * as a QR code. Browsers never send that part to a server, and the QR code is drawn right here, so
 * the key only goes from one device to the other.
 */

const PREFIX = '#connect=';

const encode = (text: string) => btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = (text: string) => atob(text.replace(/-/g, '+').replace(/_/g, '/'));

/** pageUrl: this site's address; its own ?query and #hash are left out. */
export function connectLink(pageUrl: string, token: string): string {
  const u = new URL(pageUrl);
  return `${u.origin}${u.pathname}${PREFIX}${encode(token)}`;
}

/** The key in a connect link's hash, or null when it isn't one (or is damaged). */
export function tokenFromHash(hash: string): string | null {
  if (!hash.startsWith(PREFIX)) return null;
  try {
    const token = decode(hash.slice(PREFIX.length));
    return /^[\x21-\x7e]{8,300}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

/** A QR code as an SVG path of 1×1 squares, with the white border scanners need. */
export function qrPath(text: string): { size: number; d: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  return { size: n + 2 * quiet, d };
}

// ---------- the key this page was opened with ----------

let received: string | null = null;
const listeners = new Set<() => void>();

/** Take the key out of the address bar (and history) straight away; it is kept in memory only. */
function readAddress(): void {
  if (!location.hash.startsWith(PREFIX)) return;
  received = tokenFromHash(location.hash);
  history.replaceState(history.state, '', location.pathname + location.search);
  listeners.forEach((f) => f());
}

/** Call once at start-up, before anything is drawn. Also handles a link opened while the site is already open. */
export function watchConnectLinks(): void {
  readAddress();
  window.addEventListener('hashchange', readAddress);
}

export const receivedToken = (): string | null => received;

export function clearReceivedToken(): void {
  received = null;
  listeners.forEach((f) => f());
}

export function onReceivedToken(f: () => void): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}
