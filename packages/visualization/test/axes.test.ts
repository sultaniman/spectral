/** Exercises axes behavior and boundary cases. */

import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  createLinearFrequencyAxis,
  createMelFrequencyAxis,
  createTimeAxis,
} from '../src/axes.js';

describe('time axes', () => {
  it('uses the supplied origin, half-open cells, and excludes the end', () => {
    const metadata = { unit: 'seconds' as const, start: -0.15, step: 0.1 };
    const axis = createTimeAxis(metadata, 4);
    metadata.start = 100;
    expect(axis.extent).toEqual({ min: -0.15, max: -0.15 + 4 * 0.1 });
    expect(axis.coordinateAt(0)).toBe(-0.15);
    expect(axis.indexAt(axis.extent!.max)).toBeUndefined();
    for (let index = 0; index < axis.count; index++) {
      const bounds = axis.cellBounds(index);
      expect(axis.indexAt(bounds.min)).toBe(index);
      if (index < axis.count - 1) expect(axis.indexAt(bounds.max)).toBe(index + 1);
    }
  });

  it('handles empty and singleton axes and rejects invalid indices', () => {
    const empty = createTimeAxis({ unit: 'seconds', start: 5, step: 1 }, 0);
    expect(empty.extent).toBeNull();
    expect(empty.indexAt(5)).toBeUndefined();
    expect(() => empty.cellBounds(0)).toThrow(RangeError);
    const singleton = createTimeAxis({ unit: 'seconds', start: 5, step: 1 }, 1);
    expect(singleton.cellBounds(0)).toEqual({ min: 5, max: 6 });
    expect(singleton.indexAt(5.5)).toBe(0);
    expect(() => singleton.coordinateAt(0.5)).toThrow(RangeError);
    expect(() => singleton.coordinateAt(-1)).toThrow(RangeError);
  });

  it('rejects invalid counts, axes, and unrepresentable extents', () => {
    expect(() => createTimeAxis({ unit: 'seconds', start: 0, step: 0 }, 1)).toThrow(
      RangeError,
    );
    expect(() => createTimeAxis({ unit: 'seconds', start: 0, step: 1 }, 1.5)).toThrow(
      RangeError,
    );
    expect(() => createTimeAxis({ unit: 'seconds', start: 1e20, step: 1 }, 1)).toThrow(
      RangeError,
    );
    expect(() =>
      createTimeAxis(
        { unit: 'seconds', start: Number.MAX_VALUE, step: Number.MAX_VALUE },
        1,
      ),
    ).toThrow(RangeError);
  });
});

describe('frequency axes', () => {
  it('uses midpoint cells and includes the highest center', () => {
    const axis = createLinearFrequencyAxis({ unit: 'hertz', start: 0, step: 0.1 }, 5);
    expect(axis.extent).toEqual({ min: 0, max: 0.4 });
    expect(axis.cellBounds(0)).toEqual({ min: 0, max: 0.05 });
    expect(axis.indexAt(0.4)).toBe(4);
    expect(axis.indexAt(NaN)).toBeUndefined();
    expect(axis.indexAt(Infinity)).toBeUndefined();
    expect(axis.indexAt(-1)).toBeUndefined();
    for (let index = 0; index < axis.count; index++) {
      expect(axis.indexAt(axis.coordinateAt(index))).toBe(index);
      expect(axis.indexAt(axis.cellBounds(index).min)).toBe(index);
      if (index < axis.count - 1)
        expect(axis.indexAt(axis.cellBounds(index).max)).toBe(index + 1);
    }
  });

  it('rejects invalid or degenerate uniform frequency metadata', () => {
    expect(() =>
      createLinearFrequencyAxis({ unit: 'hertz', start: -1, step: 1 }, 2),
    ).toThrow(RangeError);
    expect(() =>
      createLinearFrequencyAxis({ unit: 'hertz', start: 0, step: 1 }, 1),
    ).toThrow(RangeError);
    expect(() =>
      createLinearFrequencyAxis({ unit: 'hertz', start: 1e20, step: 1 }, 2),
    ).toThrow(RangeError);
  });

  it('maps nonuniform Mel centers using midpoint cells and outer filter points', () => {
    const centers = new Float64Array([100, 200, 500]);
    const points = new Float64Array([50, 100, 200, 500, 900]);
    const axis = createMelFrequencyAxis(centers, points);
    expect(axis.extent).toEqual({ min: 50, max: 900 });
    expect(axis.cellBounds(0)).toEqual({ min: 50, max: 150 });
    expect(axis.cellBounds(1)).toEqual({ min: 150, max: 350 });
    expect(axis.cellBounds(2)).toEqual({ min: 350, max: 900 });
    expect(axis.indexAt(150)).toBe(1);
    expect(axis.indexAt(350)).toBe(2);
    expect(axis.indexAt(900)).toBe(2);
    expect(axis.indexAt(900.01)).toBeUndefined();
    expect(axis.coordinateAt(2)).toBe(500);
  });

  it('supports singleton and cross-realm typed arrays', () => {
    const centers = runInNewContext('new Float64Array([100])') as Float64Array;
    const points = runInNewContext('new Float64Array([20, 100, 200])') as Float64Array;
    const axis = createMelFrequencyAxis(centers, points);
    expect(axis.cellBounds(0)).toEqual({ min: 20, max: 200 });
    expect(axis.indexAt(200)).toBe(0);
  });

  it('rejects malformed, mismatched, or unrepresentable Mel metadata', () => {
    expect(() =>
      createMelFrequencyAxis(new Float64Array([]), new Float64Array([0, 1])),
    ).toThrow(RangeError);
    expect(() =>
      createMelFrequencyAxis(new Float64Array([1]), new Float64Array([0, 2, 3])),
    ).toThrow(RangeError);
    expect(() =>
      createMelFrequencyAxis(new Float64Array([1]), new Float64Array([0, 1, 1])),
    ).toThrow(RangeError);
    expect(() =>
      createMelFrequencyAxis(
        new Float64Array([1, 1 + Number.EPSILON]),
        new Float64Array([0, 1, 1 + Number.EPSILON, 2]),
      ),
    ).toThrow(RangeError);
    expect(() =>
      createMelFrequencyAxis(
        new Float32Array([1]) as unknown as Float64Array,
        new Float64Array([0, 1, 2]),
      ),
    ).toThrow(TypeError);
  });
});
