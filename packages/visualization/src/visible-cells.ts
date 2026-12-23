/** Finds axis cells intersecting a physical coordinate range. */

import type { AxisModel } from './axes.js';
import type { NumericRange } from './ranges.js';

/** Half-open index interval, with an exclusive end. */
export interface IndexRange {
  readonly start: number;
  readonly endExclusive: number;
}

/** Returns the cells with positive-width intersection with the requested coordinate range. */
export function visibleCellRange(
  axis: AxisModel<'seconds' | 'hertz'>,
  range: NumericRange,
): IndexRange {
  if (
    !Number.isFinite(range.min) ||
    !Number.isFinite(range.max) ||
    range.min >= range.max
  ) {
    throw new RangeError('Invalid coordinate range');
  }

  const { extent } = axis;
  if (extent === null || range.max <= extent.min || range.min >= extent.max) {
    return { start: 0, endExclusive: 0 };
  }

  const min = Math.max(range.min, extent.min);
  const max = Math.min(range.max, extent.max);
  const start = axis.indexAt(min);
  if (start === undefined) throw new RangeError('Axis does not cover the visible range');

  if (max === extent.max) {
    return { start, endExclusive: axis.count };
  }

  const upperIndex = axis.indexAt(max);
  if (upperIndex === undefined)
    throw new RangeError('Axis does not cover the visible range');

  const endExclusive =
    axis.cellBounds(upperIndex).min === max ? upperIndex : upperIndex + 1;
  return { start, endExclusive };
}
