import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { connectLink, qrPath, tokenFromHash } from '../src/lib/deviceLink';

const PAGE = 'https://example.github.io/some-album-poster-site/';
/** made-up keys as long as GitHub's short and long kinds */
const KEYS = [`ghp_${'aB3'.repeat(12)}`, `github_pat_${'Zz9_'.repeat(20)}xy`];

/** Draws the path's squares and reads them back the way a camera app would. */
function scan(text: string): string | undefined {
  const { size, d } = qrPath(text);
  const k = 4;
  const w = size * k;
  const px = new Uint8ClampedArray(w * w * 4).fill(255);
  for (const [, x, y] of d.matchAll(/M(\d+) (\d+)h1v1h-1z/g))
    for (let j = 0; j < k; j++)
      for (let i = 0; i < k; i++) px.fill(0, ((+y * k + j) * w + +x * k + i) * 4, ((+y * k + j) * w + +x * k + i) * 4 + 3);
  return jsQR(px, w, w)?.data;
}

describe('connect another device', () => {
  it('the scanned code is the link, and the link gives the key back', () => {
    for (const key of KEYS) {
      const link = connectLink(PAGE, key);
      expect(scan(link)).toBe(link);
      expect(tokenFromHash(new URL(link).hash)).toBe(key);
    }
  });
  it('the key is only after the #, which browsers never send to a server', () => {
    const u = new URL(connectLink(`${PAGE}?engine=x#old`, KEYS[0]));
    expect(u.origin + u.pathname + u.search).toBe(PAGE);
    expect(u.href).not.toContain(KEYS[0]);
  });
  it('ignores other and damaged links', () => {
    for (const h of ['', '#', '#guide', '#connect=', '#connect=%%%', '#connect=YQ', `#connect=${btoa('has spaces in it')}`]) expect(tokenFromHash(h)).toBeNull();
  });
});
