// Build-time helper: prints the PBKDF2 hash of $SITE_PASSWORD (never the password).
// Usage (CI): VITE_PASSWORD_HASH="$(node scripts/hash-password.ts)" npm run build
// Prints an empty line when SITE_PASSWORD is unset, which disables the gate.
//
// The salt is fixed per site (not random per build) so the hash only changes when the
// password changes. Devices that are unlocked stay unlocked across deploys; changing the
// password still locks every device.
import { createHash } from 'node:crypto';
import { DEFAULT_ITERATIONS, hashPassword } from '../src/lib/auth.ts';

const SITE_SALT = createHash('sha256').update('album-poster-generator-real:site-salt:v1').digest('hex').slice(0, 32);

const password = process.env.SITE_PASSWORD ?? '';

if (!password) {
  process.stdout.write('\n');
} else {
  const stored = await hashPassword(password, SITE_SALT, DEFAULT_ITERATIONS);
  process.stdout.write(stored + '\n');
}
