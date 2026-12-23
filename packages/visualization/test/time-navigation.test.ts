/** Exercises time navigation behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import { createTimeNavigation } from '../src/index.js';

describe('time-only navigation', () => {
  it('uses the exact fractional bounds and preserves endpoints while navigating', () => {
    const bounds = { min: 0.2, max: 0.9 };
    const timeline = createTimeNavigation(bounds);
    bounds.max = 2;
    expect(timeline.bounds).toEqual({ min: 0.2, max: 0.9 });
    expect(() => timeline.validate({ min: 0.2, max: 0.9 })).not.toThrow();
    expect(timeline.zoom(timeline.bounds, { factor: 2, anchor: 1 }).max).toBe(0.9);
    expect(timeline.pan({ min: 0.3, max: 0.6 }, 10).max).toBe(0.9);
    expect(timeline.pan({ min: 0.3, max: 0.6 }, -10).min).toBe(0.2);
    expect(timeline.zoom({ min: 0.3, max: 0.6 }, { factor: 0.1 })).toEqual(
      timeline.bounds,
    );
  });

  it('rejects invalid domains, windows, and navigation parameters', () => {
    expect(() => createTimeNavigation({ min: 1, max: 1 })).toThrow();
    const timeline = createTimeNavigation({ min: 0.2, max: 0.9 });
    expect(() => timeline.validate({ min: 0.1, max: 0.9 })).toThrow();
    expect(() => timeline.zoom({ min: 0.2, max: 0.9 }, { factor: 0 })).toThrow();
    expect(() => timeline.pan({ min: 0.2, max: 0.9 }, Infinity)).toThrow();
  });
});
