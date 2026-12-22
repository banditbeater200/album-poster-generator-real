import { useId } from 'react';
import type { Layout } from '../lib/layout';
import type { PosterImages } from '../lib/posterImages';
import { roundedRectPath } from '../lib/spotify';

interface Props {
  layout: Layout;
  coverUrl?: string;
  showGuides: boolean;
  className?: string;
  /** generated images (Spotify background, texture, sticker), see src/lib/posterImages.ts */
  images?: PosterImages | null;
  /**
   * Size the element to the poster's own shape (no letterboxing) within `maxVh` of the viewport
   * height, so full-bleed artwork never shows the element's background at the sides.
   */
  maxVh?: number;
}

/** Gradient stops for the same soft fade as rampImage() in src/lib/spotifyBackground.ts. */
const SMOOTHSTEP = Array.from({ length: 13 }, (_, i) => i / 12).map((t) => [t, t * t * (3 - 2 * t)] as const);

/** Live preview: draws the layout's primitives as SVG in millimetre units. */
export function PosterSvg({ layout, coverUrl, showGuides, className, images, maxVh }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const { pageW, pageH, trim, safe } = layout;
  // Without guides, show the poster as it will look after trimming
  const vb = showGuides ? `0 0 ${pageW} ${pageH}` : `${trim.x} ${trim.y} ${trim.w} ${trim.h}`;
  const hair = Math.max(pageW, pageH) / 700;
  return (
    <svg
      className={className}
      viewBox={vb}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Poster preview"
      style={{
        fontKerning: 'none',
        ...(maxVh
          ? (() => {
              const r = showGuides ? pageW / pageH : trim.w / trim.h;
              return { aspectRatio: `${r}`, width: `min(100%, ${(maxVh * r).toFixed(3)}vh)`, height: 'auto' };
            })()
          : {}),
      }}
    >
      {layout.items.map((p, i) => {
        switch (p.type) {
          case 'rect':
            return <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} fill={p.fill} opacity={p.opacity} />;
          case 'circle':
            return (
              <circle
                key={i}
                cx={p.x + p.w / 2}
                cy={p.y + p.h / 2}
                r={p.w / 2}
                fill={p.fill ?? 'none'}
                stroke={p.stroke}
                strokeWidth={p.stroke ? p.width : undefined}
              />
            );
          case 'line':
            return <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={p.stroke} strokeWidth={p.width} />;
          case 'text':
            return (
              <text key={i} x={p.x} y={p.y} fontFamily={`"${p.face}"`} fontSize={p.size} fill={p.fill} xmlSpace="preserve">
                {p.text}
              </text>
            );
          case 'cover':
            return coverUrl && p.radius ? (
              <g key={i}>
                <clipPath id={`cover-${uid}`}>
                  <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={p.radius} />
                </clipPath>
                <image href={coverUrl} x={p.x} y={p.y} width={p.w} height={p.h} preserveAspectRatio="xMidYMid slice" clipPath={`url(#cover-${uid})`} />
              </g>
            ) : coverUrl ? (
              <image key={i} href={coverUrl} x={p.x} y={p.y} width={p.w} height={p.h} preserveAspectRatio="xMidYMid slice" />
            ) : (
              <g key={i}>
                <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={p.radius} fill={p.fill} opacity={0.35} />
                <text
                  x={p.x + p.w / 2}
                  y={p.y + p.h / 2}
                  fontSize={p.w / 18}
                  textAnchor="middle"
                  fill="#000"
                  opacity={0.45}
                  fontFamily="system-ui, sans-serif"
                >
                  No cover yet
                </text>
              </g>
            );
          case 'bgimage': {
            const img = images?.get(p.key);
            // Fades are drawn directly (also while a 'Full image' extension is still being made):
            // waiting for a picture would show the cover's hard edge for a moment on every change.
            const fade = /^(ramp|sf-ext)-([vh]):(?:#[0-9a-fA-F]{6}:)?([\d.]+)$/.exec(p.key);
            if (fade && (fade[1] === 'ramp' || !img)) {
              const id = `fade-${uid}-${i}`;
              return (
                <g key={i}>
                  <defs>
                    <linearGradient id={id} x1="0" y1="0" x2={fade[2] === 'h' ? 1 : 0} y2={fade[2] === 'v' ? 1 : 0}>
                      {SMOOTHSTEP.map(([t, a]) => (
                        <stop key={t} offset={t * Number(fade[3])} stopColor={p.fill} stopOpacity={a} />
                      ))}
                    </linearGradient>
                  </defs>
                  <rect x={p.x} y={p.y} width={p.w} height={p.h} fill={`url(#${id})`} opacity={p.opacity} />
                </g>
              );
            }
            if (!img && p.key.startsWith('shadow')) return null;
            return img ? (
              <image key={i} href={img.url} x={p.x} y={p.y} width={p.w} height={p.h} preserveAspectRatio="none" opacity={p.opacity} />
            ) : (
              <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} fill={p.fill} opacity={p.opacity} />
            );
          }
          case 'path':
            return <path key={i} transform={`translate(${p.x} ${p.y})`} d={p.d} fill={p.fill} />;
          case 'sticker': {
            const img = images?.get('sticker');
            return img ? <image key={i} href={img.url} x={p.x} y={p.y} width={p.w} height={p.h} preserveAspectRatio="none" /> : null;
          }
          case 'texture': {
            const img = images?.get('texture');
            if (!img) return null;
            const id = `tex-${uid}-${i}`;
            return (
              <g key={i}>
                <defs>
                  <pattern id={id} patternUnits="userSpaceOnUse" x={p.x} y={p.y} width={p.tileMm} height={p.tileMm}>
                    <image href={img.url} width={p.tileMm} height={p.tileMm} preserveAspectRatio="none" />
                  </pattern>
                </defs>
                <rect x={p.x} y={p.y} width={p.w} height={p.h} fill={`url(#${id})`} opacity={p.opacity} style={{ mixBlendMode: p.blend }} />
              </g>
            );
          }
          case 'spotify': {
            const s = p.w / p.code.viewW;
            return (
              <g key={i} transform={`translate(${p.x} ${p.y}) scale(${s})`} fill={p.fill}>
                {p.code.bars.map((b, j) => (
                  <path key={j} d={roundedRectPath(b.x, b.y, b.w, b.h, b.r)} />
                ))}
                {p.code.logo && <path transform={`translate(${p.code.logo.tx} ${p.code.logo.ty})`} d={p.code.logo.d} />}
              </g>
            );
          }
        }
      })}
      {showGuides && (
        <g pointerEvents="none">
          {/* bleed: everything outside the trim gets cut off */}
          <path
            d={`M0 0H${pageW}V${pageH}H0Z M${trim.x} ${trim.y}V${trim.y + trim.h}H${trim.x + trim.w}V${trim.y}Z`}
            fill="rgba(255,0,80,0.28)"
            fillRule="evenodd"
          />
          <rect x={trim.x} y={trim.y} width={trim.w} height={trim.h} fill="none" stroke="#ff0050" strokeWidth={hair} />
          <rect
            x={safe.x}
            y={safe.y}
            width={safe.w}
            height={safe.h}
            fill="none"
            stroke="#00a2ff"
            strokeWidth={hair}
            strokeDasharray={`${hair * 6} ${hair * 4}`}
          />
        </g>
      )}
    </svg>
  );
}
