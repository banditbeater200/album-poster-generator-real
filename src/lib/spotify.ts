import { fetchWithTimeout } from './sources/http';

/** Geometry of a Spotify code, in the SVG's own 400 × 100 coordinate space. */
export interface SpotifyCode {
  viewW: number;
  viewH: number;
  bars: { x: number; y: number; w: number; h: number; r: number }[];
  logo?: { d: string; tx: number; ty: number };
}

/** Accepts open.spotify.com/album/ID (with or without /intl-xx/, ?si=…) and spotify:album:ID */
export function parseSpotifyAlbumId(input: string): string | null {
  const s = input.trim();
  const m =
    s.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?album\/([A-Za-z0-9]{22})/i) ??
    s.match(/^spotify:album:([A-Za-z0-9]{22})$/i);
  return m ? m[1] : null;
}

export function spotifyCodeUrl(albumId: string): string {
  // Unofficial endpoint. Colours here don't matter: we only read the geometry and recolour it.
  return `https://scannables.scdn.co/uri/plain/svg/000000/white/640/spotify:album:${albumId}`;
}

export function parseSpotifySvg(svg: string): SpotifyCode | null {
  const vb = svg.match(/viewBox="\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*"/);
  if (!vb) return null;
  const viewW = Number(vb[1]);
  const viewH = Number(vb[2]);
  const bars: SpotifyCode['bars'] = [];
  const attr = (tag: string, name: string) => {
    const m = tag.match(new RegExp(`\\s${name}="([-\\d.]+)"`));
    return m ? Number(m[1]) : 0;
  };
  for (const m of svg.matchAll(/<rect\b[^>]*>/g)) {
    const t = m[0];
    const r = { x: attr(t, 'x'), y: attr(t, 'y'), w: attr(t, 'width'), h: attr(t, 'height'), r: attr(t, 'rx') };
    // skip the full-size background rectangle
    if (r.w >= viewW * 0.9 && r.h >= viewH * 0.9) continue;
    bars.push(r);
  }
  let logo: SpotifyCode['logo'];
  const g = svg.match(/<g[^>]*transform="translate\(([-\d.]+)[ ,]+([-\d.]+)\)"[^>]*>\s*<path[^>]*\sd="([^"]+)"/);
  if (g) logo = { tx: Number(g[1]), ty: Number(g[2]), d: g[3] };
  if (bars.length < 10) return null;
  return { viewW, viewH, bars, logo };
}

const cache = new Map<string, SpotifyCode | null>();

/** Never throws: returns null when the code can't be fetched (the poster then hides it). */
export async function fetchSpotifyCode(albumId: string): Promise<SpotifyCode | null> {
  if (cache.has(albumId)) return cache.get(albumId)!;
  try {
    const res = await fetchWithTimeout(spotifyCodeUrl(albumId), { timeoutMs: 10000, source: 'spotify' });
    const code = parseSpotifySvg(await res.text());
    cache.set(albumId, code);
    return code;
  } catch {
    return null;
  }
}

/** SVG path for a rounded rectangle */
export function roundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (rr === 0) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
  return (
    `M${x + rr} ${y}H${x + w - rr}A${rr} ${rr} 0 0 1 ${x + w} ${y + rr}` +
    `V${y + h - rr}A${rr} ${rr} 0 0 1 ${x + w - rr} ${y + h}` +
    `H${x + rr}A${rr} ${rr} 0 0 1 ${x} ${y + h - rr}` +
    `V${y + rr}A${rr} ${rr} 0 0 1 ${x + rr} ${y}Z`
  );
}
