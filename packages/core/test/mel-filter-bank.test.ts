/** @file Verifies mel filter bank behavior and contracts. */

import { describe, expect, it } from 'vitest';
import { createMelFilterBank } from '../src/mel/filter-bank.js';

const options = {
  bandCount: 1,
  minFrequency: 0,
  maxFrequency: 1000,
  scale: 'slaney',
  normalization: 'none',
} as const;

describe('Mel filter bank', () => {
  it('forms triangles at the actual FFT bin frequencies', () => {
    const bank = createMelFilterBank(2000, 4, options);
    expect(bank.filterPointsHz[0]).toBe(0);
    expect(bank.filterPointsHz[2]).toBe(1000);
    expect(bank.centersHz[0]).toBeCloseTo(500);
    expect(bank.bands[0]!.weights[0]).toBe(0);
    expect(bank.bands[0]!.weights[1]).toBeCloseTo(1);
    expect(bank.bands[0]!.weights[2]).toBe(0);
  });

  it('applies Slaney area normalization', () => {
    const bank = createMelFilterBank(2000, 4, { ...options, normalization: 'slaney' });
    expect(bank.bands[0]!.weights[1]).toBeCloseTo(0.002);
  });

  it('uses HTK spacing', () => {
    const bank = createMelFilterBank(16000, 512, {
      ...options,
      maxFrequency: 8000,
      scale: 'htk',
    });
    expect(bank.centersHz[0]).toBeCloseTo(1767.7925, 3);
  });

  it('crosses the Slaney linear-to-log breakpoint', () => {
    const bank = createMelFilterBank(12800, 512, {
      ...options,
      maxFrequency: 6400,
      bandCount: 2,
    });
    expect(bank.filterPointsHz[1]).toBeCloseTo(933.3333333333);
    expect(bank.filterPointsHz[2]).toBeCloseTo(2444.33501, 5);
  });

  it('stores a bounded number of weights for a realistic bank', () => {
    const bank = createMelFilterBank(48000, 2048, {
      ...options,
      maxFrequency: 24000,
      bandCount: 128,
    });
    const totalWeights = bank.bands.reduce(
      (total, band) => total + band.weights.length,
      0,
    );
    expect(totalWeights).toBeLessThan(3 * 1025);
  });

  it('rejects a frequency step that underflows', () => {
    expect(() => createMelFilterBank(Number.MIN_VALUE, 4, options)).toThrow(
      'frequency step',
    );
  });

  it('supports bands between FFT bins', () => {
    const bank = createMelFilterBank(2000, 4, {
      ...options,
      minFrequency: 100,
      maxFrequency: 200,
    });
    expect(Array.from(bank.bands[0]!.weights).every((weight) => weight === 0)).toBe(true);
  });

  it('rejects invalid and degenerate inputs', () => {
    for (const changes of [
      { bandCount: 0 },
      { bandCount: 65537 },
      { minFrequency: 1000 },
      { maxFrequency: 1001 },
      { scale: 'bad' },
      { normalization: 'bad' },
    ]) {
      expect(() =>
        createMelFilterBank(2000, 4, { ...options, ...changes } as typeof options),
      ).toThrow();
    }
    expect(() => createMelFilterBank(0, 4, options)).toThrow();
    expect(() => createMelFilterBank(2000, 3, options)).toThrow();
    expect(() =>
      createMelFilterBank(2000, 4, {
        ...options,
        minFrequency: 999.9999999999999,
        maxFrequency: 1000,
        bandCount: 2,
      }),
    ).toThrow();
  });
});
