/** @file Verifies mel scale behavior and contracts. */

import { describe, expect, it } from 'vitest';
import { frequencyToMel, melToFrequency, type MelScale } from '../src/mel/scale.js';

describe('Mel conversions', () => {
  it.each<MelScale>(['htk', 'slaney'])('round trips %s frequencies', (scale) => {
    for (const frequency of [0, 1, 999, 1000, 8000, 24000]) {
      expect(melToFrequency(frequencyToMel(frequency, scale), scale)).toBeCloseTo(
        frequency,
        8,
      );
    }
  });

  it('uses the standard convention landmarks', () => {
    expect(frequencyToMel(1000, 'slaney')).toBe(15);
    expect(frequencyToMel(1000, 'htk')).toBeCloseTo(999.9855371396, 8);
    expect(melToFrequency(15, 'slaney')).toBe(1000);
  });

  it('rejects invalid and unrepresentable conversions', () => {
    for (const value of [-1, NaN, Infinity]) {
      expect(() => frequencyToMel(value, 'htk')).toThrow(RangeError);
      expect(() => melToFrequency(value, 'slaney')).toThrow(RangeError);
    }
    expect(() => frequencyToMel(1, 'other' as MelScale)).toThrow(RangeError);
    expect(() => melToFrequency(Number.MAX_VALUE, 'htk')).toThrow(RangeError);
    expect(() => frequencyToMel(Number.MIN_VALUE, 'htk')).toThrow(RangeError);
  });
});
