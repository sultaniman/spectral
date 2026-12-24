/** Constructs time and frequency cell axes from analysis metadata. */

import { matchesPrecision, type UniformAxis } from '@spectrals/core';
import type { NumericRange } from './ranges.js';

/** Axis coordinates, cell boundaries, and coordinate-to-index lookup in the stated unit. */
export interface AxisModel<Unit extends 'seconds' | 'hertz'> {
  readonly unit: Unit;
  readonly count: number;
  readonly extent: NumericRange | null;
  coordinateAt(index: number): number;
  cellBounds(index: number): NumericRange;
  indexAt(coordinate: number): number | undefined;
}

/** Require a safe integer cell count and the caller-specific minimum. */
function validateCount(count: number, minimum: number): void {
  if (!Number.isSafeInteger(count) || count < minimum) {
    throw new RangeError('Invalid axis count');
  }
}

/** Reject cell indices outside the axis storage bounds. */
function validateIndex(index: number, count: number): void {
  if (!Number.isSafeInteger(index) || index < 0 || index >= count) {
    throw new RangeError('Axis index out of range');
  }
}

/** Compute a cell boundary halfway between neighboring coordinates. */
function midpoint(left: number, right: number): number {
  return left + (right - left) / 2;
}

/** Build a cell axis whose lookup uses the same boundaries as projection. */
function makeAxis<Unit extends 'seconds' | 'hertz'>(
  unit: Unit,
  count: number,
  extent: NumericRange | null,
  coordinate: (index: number) => number,
  edge: (index: number) => number,
  inclusiveEnd: boolean,
): AxisModel<Unit> {
  return {
    unit,
    count,
    extent,
    coordinateAt(index) {
      validateIndex(index, count);
      return coordinate(index);
    },
    cellBounds(index) {
      validateIndex(index, count);
      return { min: edge(index), max: edge(index + 1) };
    },
    indexAt(value) {
      if (
        extent === null ||
        !Number.isFinite(value) ||
        value < extent.min ||
        value > extent.max ||
        (!inclusiveEnd && value === extent.max)
      ) {
        return undefined;
      }

      // Search the exact same edges used by cellBounds; a tie belongs to the later cell.
      let low = 0;
      let high = count;
      while (low < high) {
        const middle = low + Math.floor((high - low) / 2);
        if (edge(middle + 1) <= value) {
          low = middle + 1;
        } else {
          high = middle;
        }
      }

      return Math.min(low, count - 1);
    },
  };
}

/** Check the requested unit, finite origin, and positive finite step. */
function validateUniform<Unit extends 'seconds' | 'hertz'>(
  axis: UniformAxis<Unit>,
  unit: Unit,
): void {
  if (
    axis.unit !== unit ||
    !Number.isFinite(axis.start) ||
    !Number.isFinite(axis.step) ||
    axis.step <= 0
  ) {
    throw new RangeError('Invalid uniform axis');
  }
}

/** Uniform metadata is copied at construction. Time cells are half-open. */
export function createTimeAxis(
  axis: UniformAxis<'seconds'>,
  frameCount: number,
): AxisModel<'seconds'> {
  validateUniform(axis, 'seconds');
  validateCount(frameCount, 0);
  const { start, step } = axis;
  const edge = (index: number) => start + index * step;

  if (frameCount === 0) {
    return makeAxis('seconds', 0, null, edge, edge, false);
  }

  const end = edge(frameCount);
  if (
    !Number.isFinite(end) ||
    edge(1) <= start ||
    edge(frameCount - 1) >= end ||
    // Conservatively reject spacings too small to guarantee distinct rounded edges.
    (frameCount > 1 && step < Number.EPSILON * Math.max(Math.abs(start), Math.abs(end)))
  ) {
    throw new RangeError('Degenerate time axis');
  }

  return makeAxis('seconds', frameCount, { min: start, max: end }, edge, edge, false);
}

/** Uniform metadata is copied at construction. The final frequency endpoint is included. */
export function createLinearFrequencyAxis(
  axis: UniformAxis<'hertz'>,
  binCount: number,
): AxisModel<'hertz'> {
  validateUniform(axis, 'hertz');
  validateCount(binCount, 2);
  const { start, step } = axis;
  const coordinate = (index: number) => start + index * step;
  const end = coordinate(binCount - 1);
  const edge = (index: number) => {
    if (index === 0) return start;
    if (index === binCount) return end;
    return midpoint(coordinate(index - 1), coordinate(index));
  };

  if (
    start < 0 ||
    !Number.isFinite(end) ||
    edge(1) <= start ||
    edge(binCount - 1) >= end ||
    (binCount > 2 && step < 2 * Number.EPSILON * end)
  ) {
    throw new RangeError('Degenerate frequency axis');
  }

  return makeAxis('hertz', binCount, { min: start, max: end }, coordinate, edge, true);
}

/**
 * Borrows both arrays; callers must keep them alive and unchanged for the lifetime of the axis.
 * Interior cell boundaries are arithmetic midpoints in hertz, not filter edges.
 */
export function createMelFrequencyAxis(
  centersHz: Float64Array,
  filterPointsHz: Float64Array,
): AxisModel<'hertz'> {
  if (
    !matchesPrecision(centersHz, 'float64') ||
    !matchesPrecision(filterPointsHz, 'float64')
  ) {
    throw new TypeError('Mel coordinates must be Float64Array instances');
  }

  const count = centersHz.length;
  validateCount(count, 1);

  if (filterPointsHz.length !== count + 2) {
    throw new RangeError('Invalid Mel filter point count');
  }

  for (let index = 0; index < filterPointsHz.length; index++) {
    const point = filterPointsHz[index];
    if (
      !Number.isFinite(point) ||
      point < 0 ||
      (index > 0 && point <= filterPointsHz[index - 1])
    ) {
      throw new RangeError('Invalid Mel filter points');
    }

    if (index > 0 && index <= count && centersHz[index - 1] !== point) {
      throw new RangeError('Mel centers must match interior filter points');
    }
  }

  const min = filterPointsHz[0];
  const max = filterPointsHz[count + 1];
  const coordinate = (index: number) => centersHz[index];
  const edge = (index: number) => {
    if (index === 0) return min;
    if (index === count) return max;
    return midpoint(centersHz[index - 1], centersHz[index]);
  };

  for (let index = 1; index < count; index++) {
    const boundary = edge(index);
    if (boundary <= centersHz[index - 1] || boundary >= centersHz[index]) {
      throw new RangeError('Degenerate Mel cell boundary');
    }
  }

  return makeAxis('hertz', count, { min, max }, coordinate, edge, true);
}
