import type { Layout } from '../lib/layout';
import { roundedRectPath } from '../lib/spotify';

interface Props {
  layout: Layout;
  coverUrl?: string;
  showGuides: boolean;
  className?: string;
}

/** Live preview: draws the layout's primitives as SVG in millimetre units. */
export function PosterSvg({ layout, coverUrl, showGuides, className }: Props) {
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
      style={{ fontKerning: 'none' }}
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
            return coverUrl ? (
              <image key={i} href={coverUrl} x={p.x} y={p.y} width={p.w} height={p.h} preserveAspectRatio="xMidYMid slice" />
            ) : (
              <g key={i}>
                <rect x={p.x} y={p.y} width={p.w} height={p.h} fill={p.fill} opacity={0.35} />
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
