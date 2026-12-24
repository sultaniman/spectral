/** Exercises frequency ticks behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import { frequencyToMel } from '@spectrals/core';
import {
  createFrequencyScale,
  createLinearScale,
  type FrequencyScale,
} from '../src/scales.js';
import { createFrequencyTicks } from '../src/frequency-ticks.js';

describe('frequency ticks', () => {
  it('uses nice linear Hz values including DC and engineering labels', () => {
    const scale = createFrequencyScale(
      { min: 0, max: 2000 },
      { start: 0, end: 200 },
      'linear',
    );
    const ticks = createFrequencyTicks(scale, 'linear');
    expect(ticks.map((tick) => tick.value)).toEqual([0, 500, 1000, 1500, 2000]);
    expect(ticks.map((tick) => tick.label)).toEqual([
      '0 Hz',
      '500 Hz',
      '1 kHz',
      '1.5 kHz',
      '2 kHz',
    ]);
  });

  it('prioritizes decades on coarse logarithmic views and subdivides narrow views', () => {
    const broad = createFrequencyScale(
      { min: 10, max: 10000 },
      { start: 0, end: 180 },
      'log',
    );
    expect(createFrequencyTicks(broad, 'log').map((tick) => tick.value)).toEqual([
      10, 100, 1000, 10000,
    ]);
    const narrow = createFrequencyScale(
      { min: 1000, max: 1500 },
      { start: 0, end: 400 },
      'log',
    );
    expect(createFrequencyTicks(narrow, 'log').length).toBeGreaterThan(2);
    expect(createFrequencyTicks(narrow, 'log').every((tick) => tick.value > 0)).toBe(
      true,
    );
  });

  it.each(['htk', 'slaney'] as const)(
    'uses %s Mel coordinates and the passed projection',
    (convention) => {
      const mode: FrequencyScale = { kind: 'mel', convention };
      const scale = createFrequencyScale(
        { min: 0, max: 8000 },
        { start: 300, end: 0 },
        mode,
      );
      const ticks = createFrequencyTicks(scale, mode);
      expect(ticks.length).toBeGreaterThan(2);
      for (const [index, tick] of ticks.entries()) {
        expect(tick.position).toBe(scale.toPosition(tick.value));
        if (index > 0)
          expect(
            Math.abs(tick.position - ticks[index - 1]!.position),
          ).toBeGreaterThanOrEqual(35.999999);
        expect(
          frequencyToMel(tick.value, convention) / (convention === 'htk' ? 500 : 10),
        ).toBeCloseTo(
          Math.round(
            frequencyToMel(tick.value, convention) / (convention === 'htk' ? 500 : 10),
          ),
          8,
        );
      }
    },
  );

  it('accepts a formatter and rejects invalid settings', () => {
    const scale = createLinearScale({ min: 0, max: 100 }, { start: 0, end: 100 });
    expect(
      createFrequencyTicks(scale, 'linear', { format: (value) => `f=${value}` })[0]!
        .label,
    ).toBe('f=0');
    expect(() => createFrequencyTicks(scale, 'log')).toThrow();
    expect(() => createFrequencyTicks(scale, 'linear', { minSpacing: 0 })).toThrow();
    expect(() => createFrequencyTicks(scale, 'bad' as FrequencyScale)).toThrow();
  });
});
