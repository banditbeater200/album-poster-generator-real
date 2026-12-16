/** Title cleaning, duration formatting and other pure text helpers. */

const VERSION_WORDS =
  // Only words that describe a re-release, not words that describe a different recording
  // (so "(Live at Wembley)" and "(Club Mix)" are kept).
  'remaster(?:ed)?|deluxe|expanded|anniversary|edition|bonus|collector\'?s|legacy|reissue|mono|stereo|super deluxe';

const BRACKETED = new RegExp(String.raw`\s*[\(\[][^\)\]]*\b(?:${VERSION_WORDS})\b[^\)\]]*[\)\]]`, 'gi');
const DASHED = new RegExp(String.raw`\s+[-–—]\s+[^-–—]*\b(?:${VERSION_WORDS})\b[^-–—]*$`, 'i');
const FEAT = /\s*(?:[\(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s[^\)\]]*[\)\]]|\s[-–—]?\s*(?:feat\.?|ft\.?|featuring)\s.*$)/gi;

/** Strip "(Remastered 2011)", "[Deluxe Edition]", " - 2011 Remaster" etc. */
export function cleanTitle(title: string): string {
  let t = title.replace(BRACKETED, '');
  // repeated " - xxx Remaster" segments
  for (let i = 0; i < 3; i++) t = t.replace(DASHED, '');
  t = t.replace(/\s{2,}/g, ' ').trim();
  return t || title.trim();
}

/** Strip "(feat. X)", "[ft. X]", " feat. X" */
export function removeFeat(title: string): string {
  const t = title.replace(FEAT, '').replace(/\s{2,}/g, ' ').trim();
  return t || title.trim();
}

export function applyTitleOptions(title: string, opts: { clean: boolean; noFeat: boolean }): string {
  let t = title;
  if (opts.clean) t = cleanTitle(t);
  if (opts.noFeat) t = removeFeat(t);
  return t;
}

export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** "5:20" / "1:02:03" → ms; undefined if not a duration. */
export function parseDuration(text: string): number | undefined {
  const m = text.trim().match(/^(?:(\d+):)?(\d{1,3}):(\d{2})$/);
  if (!m) return undefined;
  return ((Number(m[1] ?? 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000;
}

/** Total runtime as "61 min" style text used in the footer. */
export function formatRuntime(ms: number): string {
  if (!ms) return '';
  return formatDuration(ms);
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** "2001-03-12…" → "12 March 2001", "2001-03" → "March 2001", "2001" → "2001" */
export function formatReleaseDate(iso: string | undefined): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
  if (!m) return iso;
  const [, y, mo, d] = m;
  if (mo && d) return `${Number(d)} ${MONTHS[Number(mo) - 1]} ${y}`;
  if (mo) return `${MONTHS[Number(mo) - 1]} ${y}`;
  return y;
}

/** Turn an iTunes copyright line ("℗ 2001 Daft Life Limited") into a label-ish name. */
export function labelFromCopyright(copyright: string | undefined): string {
  if (!copyright) return '';
  return copyright
    .replace(/[℗©]|\(p\)|\(c\)/gi, '')
    .replace(/^\s*\d{4}(?:\s*,\s*\d{4})*\s*/, '')
    .replace(/,?\s*(?:under exclusive licen[cs]e to|distributed by|marketed by).*$/i, '')
    .replace(/\.\s*all rights reserved\.?$/i, '')
    .trim();
}

/** Safe for file names on all systems */
export function safeFilePart(s: string): string {
  return s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled';
}

export function exportFileName(artist: string, album: string, sizeLabel: string, ext: string): string {
  return `${safeFilePart(artist)} - ${safeFilePart(album)} - ${sizeLabel}.${ext}`;
}
