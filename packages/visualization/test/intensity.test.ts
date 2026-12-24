/** Exercises intensity behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import { decibelSpectrogram, magnitudeSpectrogram, stft } from '@spectrals/core';
import {
  createDecibelRange,
  createIntensityMapper,
  type IntensityMappingOptions,
} from '../src/intensity.js';

describe('intensity mapping', () => {
  it('maps and clamps signed stored values before subtracting', () => {
    const mapper = createIntensityMapper({ mode: 'stored', range: { min: -80, max: 0 } });
    expect(mapper.toIntensity(-Number.MAX_VALUE)).toBe(0);
    expect(mapper.toIntensity(-80)).toBe(0);
    expect(mapper.toIntensity(-40)).toBe(0.5);
    expect(mapper.toIntensity(0)).toBe(1);
    expect(mapper.toIntensity(Number.MAX_VALUE)).toBe(1);
    for (const value of [NaN, Infinity, -Infinity])
      expect(() => mapper.toIntensity(value)).toThrow(RangeError);
  });

  it('converts raw magnitude and power with their own squared references', () => {
    const range = { min: -80, max: 0 };
    const magnitude = createIntensityMapper({
      mode: 'decibels',
      sourceQuantity: 'magnitude',
      reference: 2,
      range,
    });
    const power = createIntensityMapper({
      mode: 'decibels',
      sourceQuantity: 'power',
      reference: 4,
      range,
    });
    for (const value of [0, 0.0002, 0.02, 0.2, 2, 20]) {
      expect(magnitude.toIntensity(value)).toBeCloseTo(
        power.toIntensity(value * value),
        12,
      );
    }

    expect(magnitude.toIntensity(0)).toBe(0);
    expect(magnitude.toIntensity(2)).toBe(1);
    for (const value of [-1, NaN, Infinity, -Infinity])
      expect(() => magnitude.toIntensity(value)).toThrow(RangeError);
  });

  it('supports positive dB windows and extreme ratios', () => {
    const positive = createIntensityMapper({
      mode: 'decibels',
      sourceQuantity: 'magnitude',
      reference: 1,
      range: { min: 10, max: 30 },
    });
    expect(positive.toIntensity(0)).toBe(0);
    expect(positive.toIntensity(1)).toBe(0);
    expect(positive.toIntensity(10)).toBeCloseTo(0.5, 12);
    expect(positive.toIntensity(100)).toBe(1);

    const extreme = createIntensityMapper({
      mode: 'decibels',
      sourceQuantity: 'power',
      reference: Number.MIN_VALUE,
      range: { min: 0, max: 7000 },
    });
    expect(extreme.toIntensity(Number.MAX_VALUE)).toBeGreaterThan(0.8);
    expect(Number.isFinite(extreme.toIntensity(Number.MAX_VALUE))).toBe(true);
  });

  it('agrees with core float64 dB conversion when mapping stored dB', () => {
    const range = { min: -100, max: 20 };
    const stored = createIntensityMapper({ mode: 'stored', range });
    const raw = createIntensityMapper({
      mode: 'decibels',
      sourceQuantity: 'magnitude',
      reference: 3,
      range,
    });
    const coefficients = stft(
      {
        frameCount: 4,
        sampleRate: 8,
        sampleUnit: 'V',
        precision: 'float64',
        channels: [new Float64Array([1, 0, 0, 0])],
      },
      {
        fftSize: 4,
        windowLength: 4,
        hopSize: 4,
        window: 'rectangular',
        precision: 'float64',
      },
    );
    const source = magnitudeSpectrogram(coefficients);
    const decibels = decibelSpectrogram(source, { reference: 3, floorDb: -100 });
    for (const [index, value] of source.channels[0].entries()) {
      expect(stored.toIntensity(decibels.channels[0][index])).toBe(
        raw.toIntensity(value),
      );
    }
  });

  it('snapshots input options and range', () => {
    const range = { min: -80, max: 0 };
    const options = {
      mode: 'decibels' as const,
      sourceQuantity: 'magnitude' as const,
      reference: 1,
      range,
    };
    const mapper = createIntensityMapper(options);
    range.min = -20;
    range.max = 20;
    options.reference = 10;
    expect(mapper.options).toEqual({
      mode: 'decibels',
      sourceQuantity: 'magnitude',
      reference: 1,
      range: { min: -80, max: 0 },
    });
    expect(mapper.toIntensity(0.1)).toBeCloseTo(0.75, 12);
  });

  it('rejects malformed configuration and unrepresentable ranges', () => {
    const invalid = (value: unknown) =>
      createIntensityMapper(value as IntensityMappingOptions);
    for (const value of [null, {}, { mode: 'bad' }])
      expect(() => invalid(value)).toThrow(TypeError);

    expect(() =>
      invalid({
        mode: 'decibels',
        sourceQuantity: 'bad',
        reference: 1,
        range: { min: -1, max: 0 },
      }),
    ).toThrow(TypeError);
    for (const range of [
      null,
      {},
      { min: NaN, max: 1 },
      { min: 0, max: Infinity },
      { min: 1, max: 1 },
      { min: 2, max: 1 },
      { min: -Number.MAX_VALUE, max: Number.MAX_VALUE },
    ]) {
      expect(() => invalid({ mode: 'stored', range })).toThrow(RangeError);
    }

    for (const reference of [0, -1, NaN, Infinity]) {
      expect(() =>
        invalid({
          mode: 'decibels',
          sourceQuantity: 'power',
          reference,
          range: { min: -80, max: 0 },
        }),
      ).toThrow(RangeError);
    }
  });
});

describe('decibel display ranges', () => {
  it('constructs explicit positive and fractional windows', () => {
    expect(createDecibelRange(12.5, 40.25)).toEqual({ min: -27.75, max: 12.5 });
    expect(createDecibelRange(20, 10)).toEqual({ min: 10, max: 20 });
  });

  it('rejects invalid widths and unrepresentable endpoints or spans', () => {
    for (const [max, width] of [
      [NaN, 1],
      [Infinity, 1],
      [0, 0],
      [0, -1],
      [0, Infinity],
      [1e300, 1],
      [-Number.MAX_VALUE, Number.MAX_VALUE],
    ]) {
      expect(() => createDecibelRange(max, width)).toThrow(RangeError);
    }
  });
});
