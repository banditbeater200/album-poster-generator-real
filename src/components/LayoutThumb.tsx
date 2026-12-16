import type { ReactNode } from 'react';

/**
 * Tiny schematic of each layout (not a render): a 50×70 portrait sheet with simple shapes.
 * Colours come from currentColor so the tile follows the light/dark UI theme.
 */
const C = 0.6; // cover
const T = 0.85; // title
const L = 0.3; // text lines

const cover = (x: number, y: number, w: number, h = w) => <rect x={x} y={y} width={w} height={h} opacity={C} />;
const title = (x: number, y: number, w: number, h = 2.6) => <rect x={x} y={y} width={w} height={h} opacity={T} />;
const lines = (x: number, y: number, w: number, n: number, gap = 2.2) => (
  <g opacity={L}>
    {Array.from({ length: n }, (_, i) => (
      <rect key={i} x={x} y={y + i * gap} width={w} height={0.9} />
    ))}
  </g>
);
const swatches = (x: number, y: number, w: number, h = 1.4) => {
  const g = 0.6;
  const s = (w - 4 * g) / 5;
  return (
    <g opacity={0.7}>
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={x + i * (s + g)} y={y} width={s} height={h} opacity={0.4 + i * 0.12} />
      ))}
    </g>
  );
};
const footer = (x: number, y: number, w: number) => lines(x, y, w, 1);

const SHAPES: Record<string, ReactNode> = {
  classic: (
    <>
      {cover(8, 6, 34)}
      {title(8, 43, 20)}
      {swatches(8, 48, 34)}
      {lines(8, 52, 34, 4)}
      {footer(8, 64, 34)}
    </>
  ),
  spotify: (
    <>
      <rect x={0} y={0} width={50} height={70} opacity={0.22} />
      {cover(3, 3, 44)}
      {lines(4, 51, 18, 7, 2)}
      <rect x={27} y={51} width={19} height={2.2} opacity={T} />
      <rect x={33} y={54.4} width={13} height={2.2} opacity={T} />
      <rect x={38} y={58} width={8} height={0.9} opacity={L} />
      <circle cx={27.6} cy={62} r={1.1} opacity={0.8} />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
        <rect key={i} x={29.6 + i * 1.5} y={62 - (0.5 + ((i * 7) % 5) * 0.2)} width={0.8} height={1 + ((i * 7) % 5) * 0.4} opacity={0.8} />
      ))}
      <g opacity={0.8}>
        {[0, 1, 2, 3, 4].map((i) => (
          <rect key={i} x={26.5 + i * 3.9} y={64.5} width={3.9} height={3.3} opacity={0.4 + i * 0.13} />
        ))}
      </g>
    </>
  ),
  edge: (
    <>
      {cover(0, 0, 50, 32)}
      {swatches(0, 32, 50, 1.6)}
      {title(6, 37, 22)}
      {lines(6, 43, 38, 7)}
      {footer(6, 64, 38)}
    </>
  ),
  backdrop: (
    <>
      {cover(0, 0, 50, 70)}
      <rect x={0} y={34} width={50} height={36} fill="var(--card)" opacity={0.9} />
      {title(6, 39, 22)}
      {swatches(6, 44, 38)}
      {lines(6, 48, 38, 6)}
      {footer(6, 64, 38)}
    </>
  ),
  bigtype: (
    <>
      {title(6, 5, 38, 6)}
      {title(6, 13, 24, 6)}
      {cover(6, 23, 18)}
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={26} y={23 + i * 3.7} width={3} height={3} opacity={0.4 + i * 0.1} />
      ))}
      {lines(6, 45, 38, 7)}
      {footer(6, 64, 38)}
    </>
  ),
  vinyl: (
    <>
      <circle cx={30} cy={17} r={12} opacity={0.9} />
      <circle cx={30} cy={17} r={4} fill="var(--card)" opacity={0.6} />
      {cover(6, 5, 24)}
      {title(6, 35, 20)}
      {swatches(6, 40, 38)}
      {lines(6, 44, 38, 8)}
      {footer(6, 64, 38)}
    </>
  ),
  centered: (
    <>
      {cover(13, 6, 24)}
      {title(15, 34, 20)}
      {[0, 1, 2, 3, 4].map((i) => (
        <circle key={i} cx={20 + i * 2.5} cy={40} r={0.9} opacity={0.4 + i * 0.12} />
      ))}
      {lines(12, 44, 26, 7)}
      {footer(10, 64, 30)}
    </>
  ),
  gallery: (
    <>
      <rect x={8} y={6} width={34} height={34} fill="none" stroke="currentColor" strokeWidth={0.4} opacity={0.6} />
      {cover(12, 10, 26)}
      {lines(22, 46, 20, 8, 1.8)}
      {title(8, 56, 11, 1.8)}
      {lines(8, 59, 11, 4, 1.6)}
    </>
  ),
  tracklist: (
    <>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <g key={i}>
          <rect x={6} y={6 + i * 3.4} width={3} height={1.6} opacity={0.5} />
          <rect x={11} y={6 + i * 3.4} width={22 + ((i * 7) % 10)} height={1.6} opacity={0.75} />
        </g>
      ))}
      <rect x={6} y={36} width={38} height={0.3} opacity={0.4} />
      {title(6, 40, 16)}
      {swatches(6, 45, 16)}
      {cover(26, 46, 18)}
      {footer(6, 63, 16)}
    </>
  ),
  stripe: (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={0} y={i * 14} width={3.5} height={14} opacity={0.35 + i * 0.13} />
      ))}
      {cover(10, 6, 26)}
      {title(10, 36, 20)}
      {lines(10, 42, 34, 8)}
      {footer(10, 64, 34)}
    </>
  ),
};

export function LayoutThumb({ id }: { id: string }) {
  return (
    <svg className="layout-thumb" viewBox="0 0 50 70" aria-hidden="true" fill="currentColor">
      {SHAPES[id] ?? SHAPES.classic}
    </svg>
  );
}
