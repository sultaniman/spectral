/** Exercises viewport range behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import {
  createFrequencyScale,
  createLinearScale,
  type FrequencyScale,
} from '../src/scales.js';
import {
  assertRangeWithin,
  normalizedViewportRange,
  panRange,
  zoomRange,
} from '../src/viewport-range.js';

const unit = { start: 0, end: 1 };
const linear = createLinearScale({ min: 0, max: 100 }, unit);

describe('viewport range math', () => {
  it.each<FrequencyScale>([
    'linear',
    'log',
    { kind: 'mel', convention: 'htk' },
    { kind: 'mel', convention: 'slaney' },
  ])('zooms and pans in transformed space for %s', (kind) => {
    const scale = createFrequencyScale({ min: 100, max: 8000 }, unit, kind);
    const range = { min: scale.fromPosition(0.2), max: scale.fromPosition(0.8) };
    const zoomed = normalizedViewportRange(zoomRange(range, scale, 2, 0.25), scale);
    expect(zoomed.min).toBeCloseTo(0.275, 12);
    expect(zoomed.max).toBeCloseTo(0.575, 12);
    const panned = normalizedViewportRange(panRange(range, scale, 0.25), scale);
    expect(panned.min).toBeCloseTo(0.35, 12);
    expect(panned.max).toBeCloseTo(0.95, 12);
  });

  it('clamps both operations and preserves span at bounds', () => {
    const range = { min: 20, max: 60 };
    expect(panRange(range, linear, -Number.MAX_VALUE)).toEqual({ min: 0, max: 40 });
    const right = panRange(range, linear, Number.MAX_VALUE);
    expect(right.min).toBeCloseTo(60, 12);
    expect(right.max).toBe(100);
    expect(zoomRange(range, linear, 0.5, 1)).toEqual({ min: 0, max: 80 });
    expect(zoomRange(range, linear, 0.5, 0)).toEqual({ min: 20, max: 100 });
    expect(zoomRange(range, linear, Number.MIN_VALUE, 0.5)).toEqual({ min: 0, max: 100 });
  });

  it('preserves exact endpoints for no-ops, anchors, and boundaries', () => {
    const scale = createFrequencyScale({ min: 100, max: 8000 }, unit, 'log');
    const range = { min: 231, max: 1801 };
    expect(zoomRange(range, scale, 1, 0.5)).toEqual(range);
    expect(panRange(range, scale, 0)).toEqual(range);
    expect(zoomRange(range, scale, 2, 0).min).toBe(range.min);
    expect(zoomRange(range, scale, 2, 1).max).toBe(range.max);
    expect(panRange({ min: 100, max: 1801 }, scale, -1).min).toBe(100);
    expect(panRange({ min: 1, max: 100 }, linear, 1)).toEqual({ min: 1, max: 100 });
  });

  it('rejects invalid and unrepresentable ranges and parameters', () => {
    for (const range of [
      { min: 1, max: 1 },
      { min: -1, max: 10 },
      { min: NaN, max: 10 },
      { min: 1, max: Infinity },
    ]) {
      expect(() => normalizedViewportRange(range, linear)).toThrow(RangeError);
    }

    expect(() =>
      assertRangeWithin(
        { min: -Number.MAX_VALUE, max: Number.MAX_VALUE },
        { min: -Number.MAX_VALUE, max: Number.MAX_VALUE },
      ),
    ).toThrow(RangeError);
    expect(() =>
      normalizedViewportRange(
        { min: 1, max: 2 },
        createLinearScale({ min: 0, max: 100 }, { start: 1, end: 0 }),
      ),
    ).toThrow(RangeError);
    for (const factor of [0, -1, Infinity, NaN])
      expect(() => zoomRange({ min: 20, max: 60 }, linear, factor, 0.5)).toThrow(
        RangeError,
      );

    for (const anchor of [-1, 2, Infinity, NaN])
      expect(() => zoomRange({ min: 20, max: 60 }, linear, 2, anchor)).toThrow(
        RangeError,
      );

    for (const fraction of [Infinity, -Infinity, NaN])
      expect(() => panRange({ min: 20, max: 60 }, linear, fraction)).toThrow(RangeError);

    expect(() => zoomRange({ min: 20, max: 60 }, linear, Number.MAX_VALUE, 0.5)).toThrow(
      RangeError,
    );
    expect(() => zoomRange({ min: 1, max: 3 }, linear, Number.MAX_VALUE, 0)).toThrow(
      RangeError,
    );
    const wide = createLinearScale({ min: 0, max: Number.MAX_VALUE }, unit);
    expect(() =>
      normalizedViewportRange({ min: Number.MIN_VALUE, max: 2 * Number.MIN_VALUE }, wide),
    ).toThrow(RangeError);
  });
});
