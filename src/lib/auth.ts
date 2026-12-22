// Simple password gate helpers. The site is static, so this is a deterrent,
// not real security: only a PBKDF2 hash of the password ships in the bundle.
// No imports on purpose: scripts/hash-password.ts runs this file directly in Node.

export const UNLOCK_KEY = 'apg:unlock:v1';
export const DEFAULT_ITERATIONS = 310000;
const KEY_BYTES = 32;

export interface ParsedHash {
  iterations: number;
  saltHex: string;
  hashHex: string;
}

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function randomSaltHex(bytes = 16): string {
  return toHex(globalThis.crypto.getRandomValues(new Uint8Array(bytes)));
}

/** Parses `pbkdf2$<iterations>$<saltHex>$<hashHex>`; null when malformed. */
export function parseStored(stored: string): ParsedHash | null {
  if (typeof stored !== 'string') return null;
  const parts = stored.trim().split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return null;
  const [, iterStr, saltHex, hashHex] = parts;
  if (!/^[1-9]\d{0,8}$/.test(iterStr)) return null;
  const hexRe = /^(?:[0-9a-f]{2})+$/;
  if (!hexRe.test(saltHex) || !hexRe.test(hashHex)) return null;
  return { iterations: Number(iterStr), saltHex, hashHex };
}

/**
 * WebCrypto (crypto.subtle) only exists in secure contexts: https or localhost.
 * Opened over plain http on a LAN IP the password can't be checked at all.
 */
export function hasSubtleCrypto(): boolean {
  return !!globalThis.crypto?.subtle;
}

async function derive(password: string, saltHex: string, iterations: number, bytes: number): Promise<string> {
  const subtle = globalThis.crypto.subtle;
  const key = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations },
    key,
    bytes * 8,
  );
  return toHex(new Uint8Array(bits));
}

/** Returns the full `pbkdf2$<iterations>$<saltHex>$<hashHex>` string. */
export async function hashPassword(password: string, saltHex: string, iterations: number): Promise<string> {
  const hashHex = await derive(password, saltHex.toLowerCase(), iterations, KEY_BYTES);
  return `pbkdf2$${iterations}$${saltHex.toLowerCase()}$${hashHex}`;
}

function constantTimeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseStored(stored);
  if (!parsed) return false;
  try {
    const candidate = await derive(password, parsed.saltHex, parsed.iterations, parsed.hashHex.length / 2);
    return constantTimeEqual(candidate, parsed.hashHex);
  } catch {
    return false;
  }
}

/**
 * What the user probably meant to type. Phone keyboards often capitalise the first letter,
 * add a space after a word, or are left on caps lock (or off, for an all-capitals password):
 * each of those makes a right password look wrong. Returns the typed text first, then those fixes, without duplicates.
 */
export function passwordVariants(typed: string): string[] {
  const out: string[] = [];
  const add = (v: string) => {
    if (v && !out.includes(v)) out.push(v);
  };
  const swapCase = (v: string) => [...v].map((c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())).join('');
  const flipFirst = (v: string) => (v ? swapCase(v[0]) + v.slice(1) : v);
  add(typed);
  const trimmed = typed.trim();
  add(trimmed);
  add(flipFirst(trimmed));
  add(trimmed.toUpperCase());
  add(swapCase(trimmed));
  return out;
}

/** True when any likely variant of what was typed matches (see passwordVariants). */
export async function verifyTyped(typed: string, stored: string): Promise<boolean> {
  for (const v of passwordVariants(typed)) {
    if (await verifyPassword(v, stored)) return true;
  }
  return false;
}

type ReadableStorage = Pick<Storage, 'getItem'>;

function browserStorages(): Storage[] {
  const out: Storage[] = [];
  try {
    if (typeof localStorage !== 'undefined') out.push(localStorage);
  } catch {
    /* storage blocked */
  }
  try {
    if (typeof sessionStorage !== 'undefined') out.push(sessionStorage);
  } catch {
    /* storage blocked */
  }
  return out;
}

/** The marker is the stored hash itself, so a new password relocks every device. */
export function isUnlocked(stored: string, storages: ReadableStorage[] = browserStorages()): boolean {
  if (!stored) return true;
  for (const s of storages) {
    try {
      if (s.getItem(UNLOCK_KEY) === stored) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

export function rememberUnlock(stored: string, remember: boolean): void {
  try {
    if (remember) localStorage.setItem(UNLOCK_KEY, stored);
    else sessionStorage.setItem(UNLOCK_KEY, stored);
  } catch {
    /* storage blocked: unlock only lasts for this page view */
  }
}

export function lock(): void {
  for (const s of browserStorages()) {
    try {
      s.removeItem(UNLOCK_KEY);
    } catch {
      /* ignore */
    }
  }
}
