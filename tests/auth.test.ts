import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { hashPassword, isUnlocked, parseStored, passwordVariants, UNLOCK_KEY, verifyPassword, verifyTyped } from '../src/lib/auth';

const SALT = '00112233445566778899aabbccddeeff';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'hash-password.ts');

function runScript(password: string | undefined): string {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.SITE_PASSWORD;
  if (password !== undefined) env.SITE_PASSWORD = password;
  return execFileSync(process.execPath, [SCRIPT], { cwd: ROOT, env, encoding: 'utf8' });
}

describe('auth hashing', () => {
  it('produces the pbkdf2$iterations$salt$hash format', async () => {
    const stored = await hashPassword('hunter2', SALT, 1000);
    expect(stored).toMatch(/^pbkdf2\$1000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    expect(stored.split('$')[2]).toBe(SALT);
    expect(parseStored(stored)).toEqual({ iterations: 1000, saltHex: SALT, hashHex: stored.split('$')[3] });
    // deterministic for the same salt
    expect(await hashPassword('hunter2', SALT, 1000)).toBe(stored);
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const stored = await hashPassword('correct horse', SALT, 1000);
    expect(await verifyPassword('correct horse', stored)).toBe(true);
    expect(await verifyPassword('correct hors', stored)).toBe(false);
    expect(await verifyPassword('', stored)).toBe(false);
  });

  it('returns false for malformed stored strings', async () => {
    const good = await hashPassword('x', SALT, 1000);
    const [, it, salt, hash] = good.split('$');
    for (const bad of [
      '',
      'nonsense',
      `sha1$${it}$${salt}$${hash}`,
      `pbkdf2$abc$${salt}$${hash}`,
      `pbkdf2$0$${salt}$${hash}`,
      `pbkdf2$${it}$zz$${hash}`,
      `pbkdf2$${it}$${salt}$abc`,
      `pbkdf2$${it}$${salt}`,
      `${good}$extra`,
    ]) {
      expect(parseStored(bad)).toBeNull();
      expect(await verifyPassword('x', bad)).toBe(false);
    }
  });

  it('treats the stored hash as the unlock marker', () => {
    const fake = (v: string | null) => ({ getItem: (k: string) => (k === UNLOCK_KEY ? v : null) });
    expect(isUnlocked('pbkdf2$1$aa$bb', [fake('pbkdf2$1$aa$bb')])).toBe(true);
    expect(isUnlocked('pbkdf2$1$aa$bb', [fake('pbkdf2$1$aa$cc')])).toBe(false);
    expect(isUnlocked('pbkdf2$1$aa$bb', [fake(null), fake('pbkdf2$1$aa$bb')])).toBe(true);
    expect(isUnlocked('pbkdf2$1$aa$bb', [])).toBe(false);
  });
});

describe('scripts/hash-password.ts', () => {
  it('prints a verifiable hash and never the password', async () => {
    const password = 'S3cret-Pa55word!';
    const out = runScript(password).trim();
    expect(out).not.toContain(password);
    expect(out).toMatch(/^pbkdf2\$310000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    expect(await verifyPassword(password, out)).toBe(true);
    expect(await verifyPassword('wrong', out)).toBe(false);
    // same hash on every build (so unlocked devices stay unlocked after a deploy)...
    expect(runScript(password).trim()).toBe(out);
    // ...but a new password gives a new hash (which locks every device)
    expect(runScript('another-password').trim()).not.toBe(out);
  });

  it('prints empty output when SITE_PASSWORD is unset or empty', () => {
    expect(runScript(undefined).trim()).toBe('');
    expect(runScript('').trim()).toBe('');
  });
});

describe('typing the password on a phone', () => {
  it('lists the typed text first, then trimmed, first letter flipped and caps lock', () => {
    expect(passwordVariants(' Secret9 ')).toEqual([' Secret9 ', 'Secret9', 'secret9', 'SECRET9', 'sECRET9']);
    expect(passwordVariants('abc')).toEqual(['abc', 'Abc', 'ABC']);
    expect(passwordVariants('')).toEqual([]);
  });

  it('forgives a capitalised first letter, a trailing space and caps lock', async () => {
    const stored = await hashPassword('myPass42', SALT, 1000);
    expect(await verifyTyped('myPass42', stored)).toBe(true);
    expect(await verifyTyped('MyPass42', stored)).toBe(true);
    expect(await verifyTyped('myPass42 ', stored)).toBe(true);
    expect(await verifyTyped('MYpASS42', stored)).toBe(true);
  });

  it('accepts an all-capitals password however the phone capitalised it', async () => {
    const stored = await hashPassword('MYPASS42', SALT, 1000);
    for (const typed of ['MYPASS42', 'mypass42', 'Mypass42', 'Mypass42 ', 'myPass42']) {
      expect(await verifyTyped(typed, stored)).toBe(true);
    }
    expect(await verifyTyped('Mypass43', stored)).toBe(false);
  });

  it('still rejects a different password', async () => {
    const stored = await hashPassword('myPass42', SALT, 1000);
    expect(await verifyTyped('myPass43', stored)).toBe(false);
    expect(await verifyTyped('mypass42', stored)).toBe(false);
    expect(await verifyTyped('   ', stored)).toBe(false);
  });
});
