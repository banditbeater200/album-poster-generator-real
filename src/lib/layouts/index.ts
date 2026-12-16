import { getLayout } from '../../config/layouts';
import type { Metrics } from '../fonts';
import { finishLayout, type Layout, type LayoutInput, layoutPoster } from '../layout';
import { frame } from './common';
import { DESIGNS } from './designs';

/** Lay the poster out with the design named by `input.layoutId` (classic when unknown). */
export function layoutWith(m: Metrics, input: LayoutInput): Layout {
  const id = getLayout(input.layoutId ?? 'classic').id;
  const design = DESIGNS[id];
  if (!design) return layoutPoster(m, input);
  const f = frame(input);
  return finishLayout(input, f.safe, design(m, input, f));
}
