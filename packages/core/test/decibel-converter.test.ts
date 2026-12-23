/** @file Verifies decibel converter behavior and contracts. */

import { describe, expect, it } from 'vitest';
import {
  createDecibelConverter,
  type DecibelSourceQuantity,
} from '../src/dsp/decibel.js';
import {
  decibelSpectrogram,
  magnitudeSpectrogram,
  powerSpectrogram,
  stft,
} from '../src/index.js';

describe('scalar decibel converter', () => {
  it('handles zero, the reference, the floor, and extreme finite ratios', () => {
    const convert = createDecibelConverter('magnitude', {
      reference: Number.MIN_VALUE,
      floorDb: -100,
    });
    expect(convert(0)).toBe(-100);
    expect(convert(Number.MIN_VALUE)).toBe(0);
    expect(convert(Number.MAX_VALUE)).toBe(
      20 * (Math.log10(Number.MAX_VALUE) - Math.log10(Number.MIN_VALUE)),
    );

    const inverse = createDecibelConverter('power', {
      reference: Number.MAX_VALUE,
      floorDb: -100,
    });
    expect(inverse(Number.MIN_VALUE)).toBe(-100);
    expect(inverse(Number.MAX_VALUE)).toBe(0);
  });

  it('uses the correct factors for magnitude and squared power with non-unit references', () => {
    const magnitude = createDecibelConverter('magnitude', {
      reference: 2,
      floorDb: -100,
    });
    const power = createDecibelConverter('power', { reference: 4, floorDb: -100 });

    for (const value of [0.25, 1, 2, 4, 10]) {
      expect(magnitude(value)).toBeCloseTo(power(value * value), 12);
      expect(magnitude(value)).toBeCloseTo(20 * Math.log10(value / 2), 12);
    }
  });

  it('rejects invalid quantities, options, and values', () => {
    expect(() =>
      createDecibelConverter('invalid' as DecibelSourceQuantity, {
        reference: 1,
        floorDb: -1,
      }),
    ).toThrow(TypeError);

    for (const reference of [0, -1, NaN, Infinity, -Infinity]) {
      expect(() => createDecibelConverter('power', { reference, floorDb: -1 })).toThrow(
        RangeError,
      );
    }

    for (const floorDb of [1, NaN, Infinity, -Infinity]) {
      expect(() => createDecibelConverter('power', { reference: 1, floorDb })).toThrow(
        RangeError,
      );
    }

    const convert = createDecibelConverter('power', { reference: 1, floorDb: 0 });
    for (const value of [-1, NaN, Infinity, -Infinity]) {
      expect(() => convert(value)).toThrow(RangeError);
    }
  });

  it('matches Float64 spectrogram conversion exactly', () => {
    const input = stft(
      {
        channels: [new Float64Array([1, 0])],
        sampleRate: 8,
        precision: 'float64',
        frameCount: 2,
        sampleUnit: null,
      },
      {
        fftSize: 2,
        windowLength: 2,
        hopSize: 2,
        window: 'rectangular',
        precision: 'float64',
      },
    );
    const options = { reference: 2, floorDb: -100 };

    for (const source of [magnitudeSpectrogram(input), powerSpectrogram(input)]) {
      source.channels[0].set([Number.MIN_VALUE, Number.MAX_VALUE]);
      const actual = decibelSpectrogram(source, options).channels[0];
      const convert = createDecibelConverter(source.quantity, options);
      expect([...actual]).toEqual([...source.channels[0]].map(convert));
    }
  });
});
