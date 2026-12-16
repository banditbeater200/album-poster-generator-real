/**
 * Room mockups: photos with empty frames that a saved poster is placed into.
 *
 * Each frame is the inside of its white mat as four corners (top-left, top-right, bottom-right,
 * bottom-left) in 0..1 of the photo's width and height. The poster is bent into that shape with
 * a perspective transform, then multiplied by the mat's own light and shadow so window light,
 * leaf shadows and the frame's inner shadow fall across the poster just as in the photo.
 *
 * Pure functions only (no DOM): the drawing works on plain RGBA arrays so it can be tested.
 */

export type Pt = [number, number];
export type Quad = [Pt, Pt, Pt, Pt];

export interface Mockup {
  id: string;
  name: string;
  /** file in public/mockups (the 360 px thumbnail has the same name in public/mockups/thumbs) */
  file: string;
  frames: Quad[];
}

export const MOCKUP_SIZE = 1800;

export const MOCKUPS: Mockup[] = [
  { id: 'b33', name: 'Record cabinet', file: 'b33.jpg', frames: [[[0.345, 0.0439], [0.6511, 0.0444], [0.6511, 0.4644], [0.3461, 0.4639]]] },
  { id: 'b84', name: 'Vinyl corner', file: 'b84.jpg', frames: [[[0.2794, 0.1178], [0.5989, 0.135], [0.6161, 0.5694], [0.2967, 0.5772]]] },
  { id: 'b94', name: 'Turntable table', file: 'b94.jpg', frames: [[[0.305, 0.1789], [0.7033, 0.1778], [0.7083, 0.76], [0.2989, 0.7561]]] },
  { id: 'b70', name: 'Wooden dresser', file: 'b70.jpg', frames: [[[0.3683, 0.1444], [0.6589, 0.1333], [0.6506, 0.5411], [0.3539, 0.5367]]] },
  { id: 'b55', name: 'Marble fireplace', file: 'b55.jpg', frames: [[[0.3178, 0.1133], [0.705, 0.0772], [0.7056, 0.6461], [0.3189, 0.6467]]] },
  { id: 'b1', name: 'Arched alcove', file: 'b1.jpg', frames: [[[0.2911, 0.2117], [0.71, 0.2122], [0.7094, 0.8094], [0.2889, 0.8094]]] },
  { id: 'b9', name: 'Bright living room', file: 'b9.jpg', frames: [[[0.2394, 0.2039], [0.6389, 0.22], [0.6594, 0.7856], [0.2511, 0.8]]] },
  { id: 'b16', name: 'Leaning by the window', file: 'b16.jpg', frames: [[[0.2656, 0.1617], [0.6989, 0.1872], [0.7367, 0.8067], [0.2889, 0.8361]]] },
  { id: 'b19', name: 'Floating shelf', file: 'b19.jpg', frames: [[[0.2889, 0.1567], [0.7067, 0.1567], [0.7083, 0.7589], [0.2839, 0.7594]]] },
  { id: 'b22', name: 'Green sofa', file: 'b22.jpg', frames: [[[0.3022, 0.1922], [0.7361, 0.1833], [0.695, 0.8594], [0.2478, 0.8128]]] },
  {
    id: 'b68',
    name: 'Sofa pair (2 posters)',
    file: 'b68.jpg',
    frames: [
      [[0.2356, 0.07], [0.5272, 0.0706], [0.5278, 0.4911], [0.2367, 0.4922]],
      [[0.5833, 0.0689], [0.8711, 0.0689], [0.8722, 0.4911], [0.5833, 0.4911]],
    ],
  },
  {
    id: 'b78',
    name: 'Bedroom pair (2 posters)',
    file: 'b78.jpg',
    frames: [
      [[0.2311, 0.0878], [0.5511, 0.0872], [0.5506, 0.5461], [0.2311, 0.5461]],
      [[0.6017, 0.0889], [0.9239, 0.0878], [0.9244, 0.5461], [0.6039, 0.5461]],
    ],
  },
  {
    id: 'b61',
    name: 'Shelf trio (3 posters)',
    file: 'b61.jpg',
    frames: [
      [[0.08, 0.3256], [0.32, 0.3256], [0.32, 0.6728], [0.0778, 0.6722]],
      [[0.3811, 0.3261], [0.6211, 0.3261], [0.6206, 0.6717], [0.3783, 0.6733]],
      [[0.6789, 0.3261], [0.9222, 0.3267], [0.9239, 0.6733], [0.6794, 0.6733]],
    ],
  },
  {
    id: 'b63',
    name: 'Living room trio (3 posters)',
    file: 'b63.jpg',
    frames: [
      [[0.1989, 0.1822], [0.3906, 0.2061], [0.3906, 0.4939], [0.1989, 0.4928]],
      [[0.4272, 0.2122], [0.5872, 0.235], [0.5883, 0.4939], [0.4272, 0.4939]],
      [[0.6183, 0.2389], [0.7561, 0.2572], [0.7556, 0.4928], [0.6183, 0.4933]],
    ],
  },
  {
    id: 'b17',
    name: 'Kitchen grid (4 posters)',
    file: 'b17.jpg',
    frames: [
      [[0.2756, 0.1356], [0.4706, 0.1356], [0.4711, 0.4128], [0.2756, 0.4111]],
      [[0.5133, 0.1367], [0.7089, 0.1367], [0.7072, 0.4128], [0.5133, 0.4111]],
      [[0.275, 0.4517], [0.4711, 0.4511], [0.4711, 0.7278], [0.2756, 0.7278]],
      [[0.5139, 0.4517], [0.7089, 0.4533], [0.7083, 0.7267], [0.5133, 0.7278]],
    ],
  },
];

/** 3×3 matrix, row-major */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

/** Perspective transform taking the unit square (0,0) (1,0) (1,1) (0,1) to the quad's corners. */
export function squareToQuad(q: Quad): Mat3 {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;
  let g = 0;
  let h = 0;
  if (Math.abs(sx) > 1e-12 || Math.abs(sy) > 1e-12) {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
  }
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

export function invert3(m: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const k = 1 / det;
  return [
    A * k,
    -(b * i - c * h) * k,
    (b * f - c * e) * k,
    B * k,
    (a * i - c * g) * k,
    -(a * f - c * d) * k,
    C * k,
    -(a * h - b * g) * k,
    (a * e - b * d) * k,
  ];
}

export function apply3(m: Mat3, x: number, y: number): Pt {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
}

/** The quad in pixels of a W × H image */
export function toPixels(q: Quad, w: number, h: number): Quad {
  return q.map(([x, y]) => [x * w, y * h]) as Quad;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * The quad pushed outwards by `px` on every side (corners moved away from the centre). The
 * marked corners are the inside of the white mat; growing a few pixels tucks the poster under
 * the frame's lip so no light line is left between them, and the lip's shadow falls on it.
 */
export function growQuad(q: Quad, px: number): Quad {
  const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4;
  const cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
  return q.map(([x, y]) => {
    const d = Math.hypot(x - cx, y - cy) || 1;
    const k = (px * Math.SQRT2) / d;
    return [x + (x - cx) * k, y + (y - cy) * k];
  }) as Quad;
}

/** Rough width ÷ height of the frame opening (average of opposite sides; quad in pixels). */
export function quadAspect(q: Quad): number {
  const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
  const h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
  return w / h;
}

/** Centred crop of a W × H picture to `aspect` (width ÷ height): { x, y, w, h } in pixels. */
export function cropToAspect(w: number, h: number, aspect: number): { x: number; y: number; w: number; h: number } {
  if (w / h > aspect) {
    const cw = h * aspect;
    return { x: (w - cw) / 2, y: 0, w: cw, h };
  }
  const ch = w / aspect;
  return { x: 0, y: (h - ch) / 2, w, h: ch };
}

/** Plain RGBA pixels, like ImageData */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

function insideConvex(q: Quad, x: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = q[i];
    const [bx, by] = q[(i + 1) % 4];
    const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (c !== 0) {
      const s = c > 0 ? 1 : -1;
      if (sign && s !== sign) return false;
      sign = s;
    }
  }
  return true;
}

/**
 * The colour of the mat's brightest, unshadowed part: the average of the brightest 3 % of its
 * pixels. Dividing by this turns the photo into a light map (1 = full light, less = shadow).
 */
export function matWhite(mock: Pixels, q: Quad): [number, number, number] {
  const xs = q.map((p) => p[0]);
  const ys = q.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)));
  const x1 = Math.min(mock.width - 1, Math.ceil(Math.max(...xs)));
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const y1 = Math.min(mock.height - 1, Math.ceil(Math.max(...ys)));
  const hist = new Uint32Array(766);
  const d = mock.data;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      if (!insideConvex(q, x + 0.5, y + 0.5)) continue;
      const i = (y * mock.width + x) * 4;
      hist[d[i] + d[i + 1] + d[i + 2]]++;
    }
  let total = 0;
  for (const n of hist) total += n;
  if (!total) return [255, 255, 255];
  // the luminance above which the brightest 3 % sit
  let need = Math.max(1, Math.round(total * 0.03));
  let cut = 765;
  for (; cut > 0; cut--) {
    need -= hist[cut];
    if (need <= 0) break;
  }
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = (y * mock.width + x) * 4;
      if (d[i] + d[i + 1] + d[i + 2] < cut || !insideConvex(q, x + 0.5, y + 0.5)) continue;
      r += d[i];
      g += d[i + 1];
      b += d[i + 2];
      n++;
    }
  return [Math.max(1, r / n), Math.max(1, g / n), Math.max(1, b / n)];
}

/**
 * How a poster goes into a frame of a different shape:
 *  - 'whole': all of the poster shows, centred, with the white mat around it on two sides
 *  - 'fill':  the poster fills the frame and is trimmed at two edges
 * Shapes within 3 % of each other are simply stretched to fit (invisible at that size).
 */
export type Fit = 'whole' | 'fill';

/** Where the poster sits in the frame's 0..1 square, and whether it is cropped. */
export function fitPlan(
  posterAspect: number,
  frameAspect: number,
  fit: Fit,
): { u0: number; v0: number; uw: number; vh: number; crop: boolean } {
  const ratio = posterAspect / frameAspect;
  if (Math.abs(ratio - 1) <= 0.03) return { u0: 0, v0: 0, uw: 1, vh: 1, crop: false };
  if (fit === 'fill') return { u0: 0, v0: 0, uw: 1, vh: 1, crop: true };
  // poster narrower than the frame: full height, less width; wider: full width, less height
  if (ratio < 1) return { u0: (1 - ratio) / 2, v0: 0, uw: ratio, vh: 1, crop: false };
  const vh = 1 / ratio;
  return { u0: 0, v0: (1 - vh) / 2, uw: 1, vh, crop: false };
}

/** 2×2 samples per pixel: smooth edges along the frame */
const SUB: Pt[] = [
  [0.25, 0.25],
  [0.75, 0.25],
  [0.25, 0.75],
  [0.75, 0.75],
];

/**
 * Put `poster` into frame `q` (pixels of `out`), lit like the photo underneath.
 * `out` starts as a copy of the mockup photo and is changed in place; `mock` is the untouched
 * photo (it may be the same array if only one frame is drawn). The poster is centre-cropped to
 * the frame's shape first, so it fills the frame without being squashed.
 */
export function placePoster(out: Pixels, mock: Pixels, poster: Pixels, marked: Quad, fit: Fit = 'whole'): void {
  const q = growQuad(marked, out.width * 0.0022);
  const plan = fitPlan(poster.width / poster.height, quadAspect(q), fit);
  const crop = plan.crop
    ? cropToAspect(poster.width, poster.height, quadAspect(q))
    : { x: 0, y: 0, w: poster.width, h: poster.height };
  const { u0, v0, uw, vh } = plan;
  const inv = invert3(squareToQuad(q));
  const white = matWhite(mock, marked);
  const xs = q.map((p) => p[0]);
  const ys = q.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)));
  const x1 = Math.min(out.width - 1, Math.ceil(Math.max(...xs)));
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const y1 = Math.min(out.height - 1, Math.ceil(Math.max(...ys)));
  const pd = poster.data;
  const pw = poster.width;
  const ph = poster.height;
  const sample = (u: number, v: number, rgb: number[]) => {
    // bilinear, inside the crop
    const fx = Math.min(pw - 1, Math.max(0, crop.x + u * crop.w - 0.5));
    const fy = Math.min(ph - 1, Math.max(0, crop.y + v * crop.h - 0.5));
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const ax = fx - ix;
    const ay = fy - iy;
    const ix1 = Math.min(pw - 1, ix + 1);
    const iy1 = Math.min(ph - 1, iy + 1);
    const i00 = (iy * pw + ix) * 4;
    const i10 = (iy * pw + ix1) * 4;
    const i01 = (iy1 * pw + ix) * 4;
    const i11 = (iy1 * pw + ix1) * 4;
    for (let k = 0; k < 3; k++) {
      const top = pd[i00 + k] + (pd[i10 + k] - pd[i00 + k]) * ax;
      const bot = pd[i01 + k] + (pd[i11 + k] - pd[i01 + k]) * ax;
      rgb[k] += top + (bot - top) * ay;
    }
  };
  const acc = [0, 0, 0];
  const od = out.data;
  const md = mock.data;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      acc[0] = acc[1] = acc[2] = 0;
      let hits = 0;
      for (const [sx, sy] of SUB) {
        const [fu, fv] = apply3(inv, x + sx, y + sy);
        const u = (fu - u0) / uw;
        const v = (fv - v0) / vh;
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        sample(u, v, acc);
        hits++;
      }
      if (!hits) continue;
      const i = (y * out.width + x) * 4;
      const cover = hits / 4;
      for (let k = 0; k < 3; k++) {
        const light = Math.min(1, md[i + k] / white[k]);
        const c = (acc[k] / hits) * light;
        od[i + k] = od[i + k] + (c - od[i + k]) * cover;
      }
    }
  }
}
