/** Exercises ticks behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import { createLinearScale } from '../src/scales.js';
import {
  createAmplitudeTicks,
  createTimeTicks,
  getTickSpacing,
  niceTickValues,
} from '../src/ticks.js';

describe('linear axis ticks', () => {
  it('places zero-anchored time ticks with spacing on descending ranges', () => {
    const scale = createLinearScale({ min: -2, max: 3 }, { start: 500, end: 0 });
    const ticks = createTimeTicks(scale);
    expect(ticks.map((tick) => tick.value)).toEqual([-2, -1, 0, 1, 2, 3]);
    expect(ticks.find((tick) => tick.value === 0)?.label).toBe('0 s');
    for (let i = 1; i < ticks.length; i++)
      expect(
        Math.abs(ticks[i]!.position - ticks[i - 1]!.position),
      ).toBeGreaterThanOrEqual(80);
  });

  it('handles fractional cropped domains and custom formatting', () => {
    const ticks = createAmplitudeTicks(
      createLinearScale({ min: 0.12, max: 0.38 }, { start: 0, end: 260 }),
      {
        minSpacing: 60,
        format: () => 'same',
      },
    );
    expect(ticks.map((tick) => tick.value)).toEqual([0.2, 0.3]);
    expect(ticks.every((tick) => tick.label === 'same')).toBe(true);
  });

  it('keeps decimal ticks exactly on aligned viewport boundaries', () => {
    const scale = createLinearScale({ min: 0.07, max: 0.13 }, { start: 0, end: 600 });
    expect(createTimeTicks(scale).map((tick) => tick.value)).toEqual([
      0.07, 0.08, 0.09, 0.1, 0.11, 0.12, 0.13,
    ]);
  });

  it('bounds output for very long ranges and handles tiny domains', () => {
    const ticks = createTimeTicks(
      createLinearScale({ min: 0, max: 10 }, { start: 0, end: 1e12 }),
      {
        minSpacing: 0.001,
      },
    );
    expect(ticks.length).toBeLessThanOrEqual(1000);
    const tiny = createAmplitudeTicks(
      createLinearScale({ min: 1e-300, max: 2e-300 }, { start: 0, end: 200 }),
    );
    expect(tiny.length).toBeGreaterThan(0);
    expect(new Set(tiny.map((tick) => tick.label)).size).toBe(tiny.length);
  });

  it('falls back inside a domain without grid points', () => {
    expect(niceTickValues({ min: 0.21, max: 0.29 }, 1)).toEqual([0.25]);
  });

  it('rejects invalid options and scale metadata', () => {
    const scale = createLinearScale({ min: 0, max: 1 }, { start: 0, end: 100 });
    expect(() => createTimeTicks(scale, { minSpacing: 0 })).toThrow(RangeError);
    expect(() => createTimeTicks(scale, { minSpacing: Infinity })).toThrow(RangeError);
    expect(() =>
      getTickSpacing({ ...scale, domain: { min: 1, max: 1 } }, undefined, 80),
    ).toThrow(RangeError);
    expect(() =>
      getTickSpacing({ ...scale, range: { start: 0, end: 0 } }, undefined, 80),
    ).toThrow(RangeError);
  });
});
