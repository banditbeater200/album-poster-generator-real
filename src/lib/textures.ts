/**
 * Texture overlays (paper, film grain, grunge, dust & scratches), generated procedurally in the
 * browser: nothing is downloaded and the same id always gives the same pixels (seeded PRNG).
 *
 * Every texture is a SEAMLESSLY TILEABLE square image: all noise is periodic and every stroke that
 * crosses an edge is drawn again on the opposite side, so tiles can be repeated across a poster
 * with no visible seams. Renderers draw the tile with the texture's `blend` mode at
 * `textureOpacity(id, strength)`.
 *
 * The pure helpers (PRNG, tileable noise, opacity curve) have no DOM dependency and are unit-tested.
 */

export type TextureId = 'paper' | 'grain' | 'grunge' | 'dust';
export type TextureChoice = 'none' | TextureId;
export type TextureBlend = 'multiply' | 'screen' | 'overlay' | 'soft-light';

export interface TextureDef {
  id: TextureId;
  label: string;
  blend: TextureBlend;
  description: string;
  /** Suggested printed size of one tile, in mm (the tile repeats beyond that) */
  tileMm: number;
}

export const TEXTURES: TextureDef[] = [
  {
    id: 'paper',
    label: 'Paper',
    blend: 'multiply',
    description: 'Warm paper fibres with slight mottling, like an uncoated art print.',
    tileMm: 200,
  },
  {
    id: 'grain',
    label: 'Film grain',
    blend: 'overlay',
    description: 'Fine monochrome noise, like a photo printed from film.',
    tileMm: 90,
  },
  {
    id: 'grunge',
    label: 'Grunge',
    blend: 'screen',
    description: 'Scratches, cracks, blotches and worn patches, like a distressed old poster. Shows best on dark art.',
    tileMm: 300,
  },
  {
    id: 'dust',
    label: 'Dust & scratches',
    blend: 'screen',
    description: 'Sparse specks, hairs and fine lines, like a dusty film scan. Shows best on dark art.',
    tileMm: 250,
  },
];

/** Side of the generated square tile, in pixels */
export const TEXTURE_TILE_PX = 1024;

export function textureDef(id: string): TextureDef | undefined {
  return TEXTURES.find((t) => t.id === id);
}

/** Highest opacity each texture reaches at strength 100 (tuned so 100 is strong but not destructive) */
const MAX_OPACITY: Record<TextureId, number> = {
  paper: 0.85,
  grain: 0.55,
  grunge: 0.9,
  dust: 1,
};

/**
 * Strength slider (0–100) → layer opacity (0–1). Linear up to the texture's maximum;
 * 0, 'none', unknown ids and non-numbers give 0.
 */
export function textureOpacity(id: string, strength: number): number {
  const max = MAX_OPACITY[id as TextureId];
  if (!max || !Number.isFinite(strength)) return 0;
  const s = Math.min(100, Math.max(0, strength)) / 100;
  return Math.round(s * max * 1000) / 1000;
}

// ---------------------------------------------------------------------------------------------
// Pure helpers

/** mulberry32: small, fast, deterministic PRNG. Returns floats in [0, 1). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Periodic value noise in [0, 1], row-major w×h. `scale` is the number of noise cells across the
 * width (rounded; the height gets a whole number of cells too), so the field wraps around exactly:
 * the pixel after the right edge is the left edge, and likewise top/bottom.
 */
export function tileableNoise(w: number, h: number, seed: number, scale: number): Float32Array {
  const cx = Math.max(1, Math.round(scale));
  const cy = Math.max(1, Math.round((scale * h) / w));
  const rnd = prng(seed);
  const lattice = new Float32Array(cx * cy);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rnd();
  const out = new Float32Array(w * h);
  // precompute the x lookups once
  const x0s = new Int32Array(w);
  const x1s = new Int32Array(w);
  const fxs = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const gx = (x / w) * cx;
    const ix = Math.floor(gx);
    x0s[x] = ix % cx;
    x1s[x] = (ix + 1) % cx;
    fxs[x] = smooth(gx - ix);
  }
  for (let y = 0; y < h; y++) {
    const gy = (y / h) * cy;
    const iy = Math.floor(gy);
    const r0 = (iy % cy) * cx;
    const r1 = ((iy + 1) % cy) * cx;
    const fy = smooth(gy - iy);
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const fx = fxs[x];
      const a = lattice[r0 + x0s[x]];
      const b = lattice[r0 + x1s[x]];
      const c = lattice[r1 + x0s[x]];
      const d = lattice[r1 + x1s[x]];
      const top = a + (b - a) * fx;
      const bot = c + (d - c) * fx;
      out[row + x] = top + (bot - top) * fy;
    }
  }
  return out;
}

/** Several octaves of tileableNoise summed and normalised to [0, 1]; still seamless. */
export function tileableFbm(w: number, h: number, seed: number, scale: number, octaves: number): Float32Array {
  const out = new Float32Array(w * h);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = tileableNoise(w, h, seed + o * 7919, scale * 2 ** o);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/** Roughly normal random number (mean 0, sd ≈ 1) from three uniforms */
function gauss(rnd: () => number): number {
  return (rnd() + rnd() + rnd() - 1.5) * 2;
}

// ---------------------------------------------------------------------------------------------
// Canvas generation

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Pt = [number, number];

function makeCanvas(size: number): { canvas: OffscreenCanvas | HTMLCanvasElement; ctx: Ctx } {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d');
    if (ctx) return { canvas, ctx };
  }
  if (typeof document === 'undefined') throw new Error('Textures need a browser (no canvas available).');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not create a drawing canvas for the texture.');
  return { canvas, ctx };
}

async function encode(canvas: OffscreenCanvas | HTMLCanvasElement, mime: 'image/png' | 'image/jpeg'): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: mime, quality: 0.9 });
  return new Promise((resolve, reject) =>
    (canvas as HTMLCanvasElement).toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not encode the texture image.'))),
      mime,
      0.9,
    ),
  );
}

/**
 * Draw a polyline so it wraps around the tile: drawn again shifted by ±size wherever its
 * bounding box (grown by `pad`) sticks out past an edge.
 */
function strokeWrapped(ctx: Ctx, pts: Pt[], size: number, pad: number, curve = false) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  for (const dx of [-size, 0, size]) {
    if (maxX + dx + pad < 0 || minX + dx - pad > size) continue;
    for (const dy of [-size, 0, size]) {
      if (maxY + dy + pad < 0 || minY + dy - pad > size) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0][0] + dx, pts[0][1] + dy);
      if (curve && pts.length >= 3) {
        // smooth curve through the points (midpoint quadratic smoothing)
        for (let i = 1; i < pts.length - 1; i++) {
          const mx = (pts[i][0] + pts[i + 1][0]) / 2;
          const my = (pts[i][1] + pts[i + 1][1]) / 2;
          ctx.quadraticCurveTo(pts[i][0] + dx, pts[i][1] + dy, mx + dx, my + dy);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last[0] + dx, last[1] + dy);
      } else {
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] + dx, pts[i][1] + dy);
      }
      ctx.stroke();
    }
  }
}

function dotWrapped(ctx: Ctx, x: number, y: number, r: number, size: number) {
  for (const dx of [-size, 0, size]) {
    if (x + dx + r < 0 || x + dx - r > size) continue;
    for (const dy of [-size, 0, size]) {
      if (y + dy + r < 0 || y + dy - r > size) continue;
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** A wandering path: `steps` segments of length `step`, heading drifting by up to ±`wobble` rad */
function walk(rnd: () => number, x: number, y: number, angle: number, steps: number, step: number, wobble: number): Pt[] {
  const pts: Pt[] = [[x, y]];
  for (let i = 0; i < steps; i++) {
    angle += (rnd() - 0.5) * 2 * wobble;
    x += Math.cos(angle) * step;
    y += Math.sin(angle) * step;
    pts.push([x, y]);
  }
  return pts;
}

function drawPaper(ctx: Ctx, S: number) {
  const rnd = prng(0x9a9e7);
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const mottle = tileableFbm(S, S, 101, 4, 5);
  const fine = tileableNoise(S, S, 202, 256);
  for (let i = 0, p = 0; i < mottle.length; i++, p += 4) {
    const shade = 1 - 0.09 * mottle[i] - 0.025 * fine[i] + (rnd() - 0.5) * 0.018;
    d[p] = 252 * shade;
    d[p + 1] = 247 * shade;
    d[p + 2] = 236 * shade;
    d[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.lineCap = 'round';
  // fibres: short curly strands, mostly darker, some lighter
  for (let i = 0; i < 2600; i++) {
    const light = rnd() < 0.3;
    const a = light ? 0.25 + rnd() * 0.25 : 0.05 + rnd() * 0.12;
    ctx.strokeStyle = light ? `rgba(255,255,250,${a})` : `rgba(110,88,60,${a})`;
    ctx.lineWidth = 0.5 + rnd() * 0.9;
    const pts = walk(rnd, rnd() * S, rnd() * S, rnd() * Math.PI * 2, 3 + Math.floor(rnd() * 5), 3 + rnd() * 7, 0.5);
    strokeWrapped(ctx, pts, S, 2, true);
  }
}

function drawGrain(ctx: Ctx, S: number) {
  const rnd = prng(0x6a41);
  const clump = tileableNoise(S, S, 303, S / 2); // 2 px cells: slightly clumped grain
  const img = ctx.createImageData(S, S);
  const d = img.data;
  for (let i = 0, p = 0; i < clump.length; i++, p += 4) {
    const v = 128 + gauss(rnd) * 30 + (clump[i] - 0.5) * 60;
    d[p] = d[p + 1] = d[p + 2] = v;
    d[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

function drawGrunge(ctx: Ctx, S: number) {
  const rnd = prng(0x96a6e);
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const blotch = tileableFbm(S, S, 404, 5, 5);
  const fleck = tileableFbm(S, S, 505, 96, 2);
  for (let i = 0, p = 0; i < blotch.length; i++, p += 4) {
    // soft worn blotches
    const b = Math.max(0, (blotch[i] - 0.56) / 0.44);
    let v = b * b * 150;
    // ink-loss flecks, clustered inside the worn areas
    const f = fleck[i] - 0.76 + b * 0.3;
    if (f > 0) v += Math.min(1, f * 9) * 210;
    d[p] = d[p + 1] = d[p + 2] = Math.min(255, v);
    d[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // cracks: jagged branching paths
  for (let i = 0; i < 36; i++) {
    const branch = (x: number, y: number, ang: number, steps: number, width: number, depth: number) => {
      ctx.strokeStyle = `rgba(255,255,255,${0.45 + rnd() * 0.45})`;
      ctx.lineWidth = width;
      const pts = walk(rnd, x, y, ang, steps, 4 + rnd() * 5, 0.55);
      strokeWrapped(ctx, pts, S, 3);
      if (depth < 2) {
        const forks = 1 + Math.floor(rnd() * 3);
        for (let k = 0; k < forks; k++) {
          const at = pts[1 + Math.floor(rnd() * (pts.length - 1))];
          branch(at[0], at[1], ang + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd()), Math.max(3, Math.floor(steps * 0.5)), width * 0.7, depth + 1);
        }
      }
    };
    branch(rnd() * S, rnd() * S, rnd() * Math.PI * 2, 12 + Math.floor(rnd() * 20), 0.8 + rnd() * 1.2, 0);
  }
  // scratches: long, nearly straight, thin
  for (let i = 0; i < 70; i++) {
    ctx.strokeStyle = `rgba(255,255,255,${0.2 + rnd() * 0.6})`;
    ctx.lineWidth = 0.4 + rnd() * 1.1;
    const len = 60 + rnd() * 540;
    const steps = 6;
    const pts = walk(rnd, rnd() * S, rnd() * S, rnd() * Math.PI * 2, steps, len / steps, 0.04);
    strokeWrapped(ctx, pts, S, 2, true);
  }
}

function drawDust(ctx: Ctx, S: number) {
  const rnd = prng(0xd057);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, S, S);
  ctx.lineCap = 'round';
  // specks
  for (let i = 0; i < 650; i++) {
    const big = rnd() < 0.06;
    const r = big ? 1.8 + rnd() * 2.6 : 0.4 + rnd() * 1.3;
    ctx.fillStyle = `rgba(255,255,255,${big ? 0.35 + rnd() * 0.4 : 0.4 + rnd() * 0.6})`;
    dotWrapped(ctx, rnd() * S, rnd() * S, r, S);
  }
  // irregular clumps (several overlapping dots)
  for (let i = 0; i < 25; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    ctx.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.35})`;
    for (let k = 0; k < 5; k++) dotWrapped(ctx, x + gauss(rnd) * 2.5, y + gauss(rnd) * 2.5, 0.6 + rnd() * 1.6, S);
  }
  // hairs: thin curly strands
  for (let i = 0; i < 14; i++) {
    ctx.strokeStyle = `rgba(255,255,255,${0.35 + rnd() * 0.45})`;
    ctx.lineWidth = 0.6 + rnd() * 0.8;
    const pts = walk(rnd, rnd() * S, rnd() * S, rnd() * Math.PI * 2, 10 + Math.floor(rnd() * 14), 5 + rnd() * 6, 0.35);
    strokeWrapped(ctx, pts, S, 2, true);
  }
  // fine lines: long, faint, mostly vertical (film-scan scratches)
  for (let i = 0; i < 12; i++) {
    ctx.strokeStyle = `rgba(255,255,255,${0.12 + rnd() * 0.3})`;
    ctx.lineWidth = 0.4 + rnd() * 0.6;
    const len = 150 + rnd() * 650;
    const ang = Math.PI / 2 + (rnd() - 0.5) * 0.15;
    const pts = walk(rnd, rnd() * S, rnd() * S, ang, 8, len / 8, 0.01);
    strokeWrapped(ctx, pts, S, 2, true);
  }
}

const DRAW: Record<TextureId, (ctx: Ctx, size: number) => void> = {
  paper: drawPaper,
  grain: drawGrain,
  grunge: drawGrunge,
  dust: drawDust,
};

/** Paper and grain are busy all over (JPEG is far smaller); grunge and dust are mostly black (PNG stays crisp and small). */
const MIME: Record<TextureId, 'image/png' | 'image/jpeg'> = {
  paper: 'image/jpeg',
  grain: 'image/jpeg',
  grunge: 'image/png',
  dust: 'image/png',
};

export interface TextureImage {
  bytes: Uint8Array;
  mime: 'image/png' | 'image/jpeg';
  /** Object URL of the tile, for <img>/<image>; lives as long as the page (cached) */
  url: string;
  /** Pixel size of the square tile */
  tilePx: number;
  blend: TextureBlend;
}

const cache = new Map<string, Promise<TextureImage>>();

/** Generate (once per id, then cached) the seamless tile for a texture. */
export function textureImage(id: string): Promise<TextureImage> {
  let p = cache.get(id);
  if (!p) {
    p = generate(id);
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
}

async function generate(id: string): Promise<TextureImage> {
  const def = textureDef(id);
  if (!def) throw new Error(`Unknown texture "${id}".`);
  const S = TEXTURE_TILE_PX;
  const { canvas, ctx } = makeCanvas(S);
  DRAW[def.id](ctx, S);
  const mime = MIME[def.id];
  const blob = await encode(canvas, mime);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes, mime, url: URL.createObjectURL(blob), tilePx: S, blend: def.blend };
}
