/** Exercises scales behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import type { MelScale } from '@spectrals/core';
import { createMelFilterBank } from '../../core/src/mel/filter-bank.js';
import {
  createFrequencyScale,
  createLinearScale,
  type FrequencyScale,
} from '../src/scales.js';

const domain = { min: 100, max: 8000 };
const range = { start: 500, end: 0 };

describe('coordinate scales', () => {
  it('maps linear coordinates and extrapolates with a descending range', () => {
    const scale = createLinearScale({ min: -2, max: 2 }, range);
    expect(scale.toPosition(-2)).toBe(500);
    expect(scale.toPosition(2)).toBe(0);
    expect(scale.fromPosition(500)).toBe(-2);
    expect(scale.fromPosition(0)).toBe(2);
    expect(scale.toPosition(4)).toBe(-250);
    expect(scale.fromPosition(-250)).toBe(4);
  });

  it.each<FrequencyScale>([
    'linear',
    'log',
    { kind: 'mel', convention: 'htk' },
    { kind: 'mel', convention: 'slaney' },
  ])('round trips frequency coordinates for %s', (kind) => {
    const scale = createFrequencyScale(domain, range, kind);
    expect(scale.toPosition(100)).toBe(500);
    expect(scale.toPosition(8000)).toBe(0);
    expect(scale.fromPosition(500)).toBe(100);
    expect(scale.fromPosition(0)).toBe(8000);
    for (const hz of [50, 440, 1000, 12000]) {
      expect(scale.fromPosition(scale.toPosition(hz))).toBeCloseTo(hz, 7);
    }
  });

  it.each<MelScale>(['htk', 'slaney'])(
    'agrees with %s filter bank centers',
    (convention) => {
      const bank = createMelFilterBank(16000, 512, {
        bandCount: 4,
        minFrequency: 0,
        maxFrequency: 8000,
        scale: convention,
        normalization: 'none',
      });
      const scale = createFrequencyScale(
        { min: 0, max: 8000 },
        { start: 0, end: 1 },
        { kind: 'mel', convention },
      );
      for (const [index, center] of bank.centersHz.entries()) {
        expect(scale.toPosition(center)).toBeCloseTo((index + 1) / 5, 12);
      }
    },
  );

  it('rejects invalid inputs, degenerate spans, and unrepresentable results', () => {
    expect(() =>
      createLinearScale({ min: -Number.MAX_VALUE, max: Number.MAX_VALUE }, range),
    ).toThrow(RangeError);
    expect(() => createLinearScale(domain, { start: 0, end: 0 })).toThrow(RangeError);
    expect(() => createFrequencyScale({ min: 0, max: 1 }, range, 'log')).toThrow(
      RangeError,
    );
    expect(() =>
      createFrequencyScale({ min: 1e300, max: 1e300 + 1e285 }, range, 'log'),
    ).toThrow(RangeError);
    expect(() =>
      createFrequencyScale(domain, range, {
        kind: 'mel',
        convention: 'bad',
      } as unknown as FrequencyScale),
    ).toThrow(RangeError);
    const linear = createFrequencyScale(domain, range, 'linear');
    expect(() => linear.toPosition(-1)).toThrow(RangeError);
    expect(() => linear.fromPosition(1000)).toThrow(RangeError);
    expect(() => linear.toPosition(Infinity)).toThrow(RangeError);
    const log = createFrequencyScale(domain, range, 'log');
    expect(() => log.toPosition(0)).toThrow(RangeError);
    expect(() => log.fromPosition(Number.MAX_VALUE)).toThrow(RangeError);
  });

  it('copies caller range metadata', () => {
    const inputDomain = { min: 1, max: 2 };
    const inputRange = { start: 0, end: 10 };
    const scale = createLinearScale(inputDomain, inputRange);
    inputDomain.min = 0;
    inputRange.start = 2;
    expect(scale.domain.min).toBe(1);
    expect(scale.range.start).toBe(0);
    expect(scale.toPosition(1)).toBe(0);
  });
});
