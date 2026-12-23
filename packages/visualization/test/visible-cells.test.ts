/** Exercises visible cells behavior and boundary cases. */

import { describe, expect, it, vi } from 'vitest';
import {
  createLinearFrequencyAxis,
  createMelFrequencyAxis,
  createTimeAxis,
} from '../src/axes.js';
import { visibleCellRange } from '../src/visible-cells.js';

describe('visible cell ranges', () => {
  it('uses frame edges for fractional ranges and exact boundary ties', () => {
    const axis = createTimeAxis({ unit: 'seconds', start: -0.15, step: 0.1 }, 4);
    const boundary = axis.cellBounds(2).min;
    expect(visibleCellRange(axis, { min: -0.12, max: boundary })).toEqual({
      start: 0,
      endExclusive: 2,
    });
    expect(
      visibleCellRange(axis, { min: boundary, max: axis.cellBounds(3).min }),
    ).toEqual({
      start: 2,
      endExclusive: 3,
    });
    expect(
      visibleCellRange(axis, {
        min: boundary - Number.EPSILON,
        max: boundary + Number.EPSILON,
      }),
    ).toEqual({
      start: 1,
      endExclusive: 3,
    });
    expect(visibleCellRange(axis, { min: boundary, max: axis.extent!.max })).toEqual({
      start: 2,
      endExclusive: 4,
    });
  });

  it('clips ranges and excludes cells that only touch the viewport', () => {
    const axis = createTimeAxis({ unit: 'seconds', start: 5, step: 1 }, 3);
    expect(visibleCellRange(axis, { min: 0, max: 10 })).toEqual({
      start: 0,
      endExclusive: 3,
    });
    expect(visibleCellRange(axis, { min: 0, max: 5.5 })).toEqual({
      start: 0,
      endExclusive: 1,
    });
    expect(visibleCellRange(axis, { min: 7.5, max: 10 })).toEqual({
      start: 2,
      endExclusive: 3,
    });
    expect(visibleCellRange(axis, { min: 0, max: 5 })).toEqual({
      start: 0,
      endExclusive: 0,
    });
    expect(visibleCellRange(axis, { min: 8, max: 10 })).toEqual({
      start: 0,
      endExclusive: 0,
    });
  });

  it('includes the DC and Nyquist cells only when they overlap', () => {
    const axis = createLinearFrequencyAxis({ unit: 'hertz', start: 0, step: 100 }, 5);
    expect(visibleCellRange(axis, { min: 0, max: 50 })).toEqual({
      start: 0,
      endExclusive: 1,
    });
    expect(visibleCellRange(axis, { min: 50, max: 350 })).toEqual({
      start: 1,
      endExclusive: 4,
    });
    expect(visibleCellRange(axis, { min: 350, max: 400 })).toEqual({
      start: 4,
      endExclusive: 5,
    });
    expect(visibleCellRange(axis, { min: 400, max: 500 })).toEqual({
      start: 0,
      endExclusive: 0,
    });
  });

  it('uses nonuniform Mel cell boundaries and handles a single band', () => {
    const axis = createMelFrequencyAxis(
      new Float64Array([100, 200, 500]),
      new Float64Array([50, 100, 200, 500, 900]),
    );
    expect(visibleCellRange(axis, { min: 150, max: 350 })).toEqual({
      start: 1,
      endExclusive: 2,
    });
    expect(visibleCellRange(axis, { min: 149, max: 351 })).toEqual({
      start: 0,
      endExclusive: 3,
    });
    const single = createMelFrequencyAxis(
      new Float64Array([100]),
      new Float64Array([20, 100, 200]),
    );
    expect(visibleCellRange(single, { min: 199, max: 201 })).toEqual({
      start: 0,
      endExclusive: 1,
    });
  });

  it('returns an empty range for an empty axis and rejects invalid input ranges', () => {
    const axis = createTimeAxis({ unit: 'seconds', start: 0, step: 1 }, 0);
    expect(visibleCellRange(axis, { min: 0, max: 1 })).toEqual({
      start: 0,
      endExclusive: 0,
    });
    for (const range of [
      { min: 0, max: 0 },
      { min: 1, max: 0 },
      { min: NaN, max: 1 },
      { min: 0, max: Infinity },
      { min: -Infinity, max: 1 },
    ]) {
      expect(() => visibleCellRange(axis, range)).toThrow(RangeError);
    }
  });

  it('does not scan the visible cells', () => {
    const original = createTimeAxis({ unit: 'seconds', start: 0, step: 1 }, 1_000_000);
    const axis = {
      ...original,
      indexAt: vi.fn(original.indexAt),
      cellBounds: vi.fn(original.cellBounds),
    };
    expect(visibleCellRange(axis, { min: 0.5, max: 999_999.5 })).toEqual({
      start: 0,
      endExclusive: 1_000_000,
    });
    expect(axis.indexAt.mock.calls.length).toBeLessThanOrEqual(4);
    expect(axis.cellBounds.mock.calls.length).toBeLessThanOrEqual(4);
  });
});
