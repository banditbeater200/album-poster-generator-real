import { describe, expect, it } from 'vitest';
import { artworkSizes, itunesSearchUrl } from '../src/lib/sources/itunes';
import { parseSpotifyAlbumId, parseSpotifySvg } from '../src/lib/spotify';
import { extractPalette } from '../src/lib/palette';
import { bestTextColor, contrastRatio } from '../src/lib/color';
import { getTemplate } from '../src/config/templates';

describe('spotify', () => {
  it('parses album links', () => {
    const id = '2noRn2Aes5aoNVsU6iWThc';
    expect(parseSpotifyAlbumId(`https://open.spotify.com/album/${id}?si=abc`)).toBe(id);
    expect(parseSpotifyAlbumId(`https://open.spotify.com/intl-de/album/${id}`)).toBe(id);
    expect(parseSpotifyAlbumId(`spotify:album:${id}`)).toBe(id);
    expect(parseSpotifyAlbumId(`https://open.spotify.com/track/${id}`)).toBeNull();
    expect(parseSpotifyAlbumId('nonsense')).toBeNull();
  });
  it('parses the scannables SVG (format checked against the live endpoint)', () => {
    const bars = Array.from({ length: 23 }, (_, i) =>
      `<rect x="${100 + i * 12.42}" y="44.50" width="6.71" height="11.00" rx="3.36" ry="3.36" fill="#ffffff"/>`).join('\n');
    const svg = `<svg width="640" height="160" viewBox="0 0 400 100" xmlns="http://www.w3.org/2000/svg">
<rect x="0" y="0" width="400" height="100" fill="#000000"/>
${bars}
<g transform="translate(20,20)"><path fill="#ffffff" d="M31.1 0.02C14.6 -0.6 0.6 12.2 0.02 28.8Z"/></g>
</svg>`;
    const code = parseSpotifySvg(svg)!;
    expect(code.viewW).toBe(400);
    expect(code.bars).toHaveLength(23);
    expect(code.logo).toMatchObject({ tx: 20, ty: 20 });
    expect(parseSpotifySvg('<html>error</html>')).toBeNull();
  });
});

describe('iTunes artwork', () => {
  it('search URL has no media=music (it makes Apple redirect iPhones to the Music app)', () => {
    expect(itunesSearchUrl('Daft Punk Discovery')).not.toContain('media=');
    expect(itunesSearchUrl('Daft Punk Discovery')).toContain('entity=album');
  });
  it('asks for the largest size first', () => {
    const u = 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/x/dj.jpg/100x100bb.jpg';
    expect(artworkSizes(u)[0]).toBe('https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/x/dj.jpg/10000x10000bb.jpg');
    expect(artworkSizes(u).at(-1)).toContain('/600x600bb.jpg');
  });
});

describe('colours', () => {
  it('palette finds the dominant colours, most common first', () => {
    const px: number[] = [];
    const push = (r: number, g: number, b: number, n: number) => { for (let i = 0; i < n; i++) px.push(r, g, b, 255); };
    push(200, 20, 20, 600);
    push(20, 20, 200, 300);
    push(240, 240, 240, 100);
    const pal = extractPalette(new Uint8Array(px), 5);
    expect(pal).toHaveLength(5);
    expect(pal[0]).toBe('#c81414');
    expect(pal).toContain('#1414c8');
  });
  it('colour-match picks readable text', () => {
    for (const c of ['#ffee00', '#101060', '#808080', '#ff0000', '#00ffcc', '#333333']) {
      const t = getTemplate('colour').colors([c]);
      expect(contrastRatio(t.background, t.text)).toBeGreaterThanOrEqual(4.5);
    }
    expect(bestTextColor('#ffffff')).toBe('#141414');
  });
});

import { pickBackgroundColour } from '../src/config/templates';
describe('colour-match background', () => {
  it('skips black/grey when a colourful swatch exists', () => {
    expect(pickBackgroundColour(['#050505', '#334866', '#999999'])).toBe('#334866');
    expect(pickBackgroundColour(['#c81414', '#111111'])).toBe('#c81414');
    expect(pickBackgroundColour(['#111111', '#777777'])).toBe('#111111');
  });
});
