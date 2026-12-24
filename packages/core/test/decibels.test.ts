/** @file Verifies decibels behavior and contracts. */

import { describe, expect, it } from 'vitest';
import {
  decibelSpectrogram,
  magnitudeSpectrogram,
  powerSpectrogram,
  stft,
} from '../src/index.js';

const source = () =>
  stft(
    {
      channels: [new Float64Array([1, 0])],
      sampleRate: 8,
      precision: 'float64',
      frameCount: 2,
      sampleUnit: 'V',
      channelLabels: ['left'],
    },
    {
      fftSize: 2,
      windowLength: 2,
      hopSize: 2,
      window: 'rectangular',
      precision: 'float64',
    },
  );

describe('decibel spectrogram', () => {
  it('converts magnitude and power with explicit references and owns metadata', () => {
    const input = source();
    input.channels[0].real.set([10, 0]);
    const magnitude = magnitudeSpectrogram(input);
    const result = decibelSpectrogram(magnitude, { reference: 1, floorDb: -80 });
    expect([...result.channels[0]]).toEqual([20, -80]);
    expect([
      ...decibelSpectrogram(powerSpectrogram(input), { reference: 1, floorDb: -80 })
        .channels[0],
    ]).toEqual([20, -80]);
    expect(result.decibel).toEqual({
      sourceQuantity: 'magnitude',
      reference: 1,
      referenceUnit: 'V',
      floorDb: -80,
    });
    expect(result.shape).not.toBe(magnitude.shape);
    expect(result.axes.time).not.toBe(magnitude.axes.time);
    expect(result.configuration).not.toBe(magnitude.configuration);
    expect(result.channelLabels).not.toBe(magnitude.channelLabels);
    result.channels[0][0] = 0;
    expect(magnitude.channels[0][0]).toBe(10);
  });
  it('handles extreme ratios, floor and input validation', () => {
    const input = magnitudeSpectrogram(source());
    input.channels[0].set([Number.MAX_VALUE, Number.MIN_VALUE]);
    const result = decibelSpectrogram(input, {
      reference: Number.MIN_VALUE,
      floorDb: -100,
    });
    expect(Number.isFinite(result.channels[0][0])).toBe(true);
    expect(result.channels[0][1]).toBe(0);
    expect(() => decibelSpectrogram(input, { reference: 0, floorDb: -1 })).toThrow();
    expect(() => decibelSpectrogram(input, { reference: 1, floorDb: 1 })).toThrow();
    expect(() =>
      decibelSpectrogram(input, { reference: 1, floorDb: -1 }, { maxOutputBytes: 0 }),
    ).toThrow();
    input.channels[0][0] = -1;
    expect(() => decibelSpectrogram(input, { reference: 1, floorDb: -1 })).toThrow();
  });
});

describe('decibel validation and precision', () => {
  it('uses the appropriate factor for values above, equal to and below the reference', () => {
    const magnitude = magnitudeSpectrogram(source());
    const power = powerSpectrogram(source());
    for (const [value, expected] of [
      [4, 20 * Math.log10(2)],
      [2, 0],
      [1, -20 * Math.log10(2)],
    ] as const) {
      magnitude.channels[0][0] = value;
      power.channels[0][0] = value * value;
      const magnitudeDb = decibelSpectrogram(magnitude, { reference: 2, floorDb: -100 })
        .channels[0][0];
      const powerDb = decibelSpectrogram(power, { reference: 4, floorDb: -100 })
        .channels[0][0];
      expect(magnitudeDb).toBeCloseTo(expected, 12);
      expect(powerDb).toBeCloseTo(expected, 12);
    }
  });

  it('rounds a fractional floor only when storing Float32 values and rejects overflow', () => {
    const input = magnitudeSpectrogram(source());
    const single = {
      ...input,
      precision: 'float32' as const,
      channels: [new Float32Array([0, 0])],
    };
    const output = decibelSpectrogram(single, { reference: 1, floorDb: -12.345 });
    expect(output.channels[0][0]).toBe(Math.fround(-12.345));
    expect(() =>
      decibelSpectrogram(single, { reference: 1, floorDb: -Number.MAX_VALUE }),
    ).toThrow();
    expect(
      decibelSpectrogram(input, { reference: 1, floorDb: -Number.MAX_VALUE }).precision,
    ).toBe('float64');
  });

  it('accepts empty output with a zero budget and requires the exact budget otherwise', () => {
    const input = magnitudeSpectrogram(source());
    const empty = {
      ...input,
      shape: { ...input.shape, frameCount: 0 },
      channels: [new Float64Array(0)],
    };
    expect(
      decibelSpectrogram(empty, { reference: 1, floorDb: 0 }, { maxOutputBytes: 0 })
        .channels[0],
    ).toHaveLength(0);
    expect(
      decibelSpectrogram(input, { reference: 1, floorDb: -1 }, { maxOutputBytes: 16 })
        .channels[0],
    ).toHaveLength(2);
    expect(() =>
      decibelSpectrogram(input, { reference: 1, floorDb: -1 }, { maxOutputBytes: 15 }),
    ).toThrow();
    expect(() =>
      decibelSpectrogram(
        input,
        { reference: 1, floorDb: -1 },
        { maxOutputBytes: null as unknown as number },
      ),
    ).toThrow();
  });

  it('rejects invalid values, shapes, missing channels and mismatched precision', () => {
    const input = magnitudeSpectrogram(source());
    const options = { reference: 1, floorDb: -10 };
    for (const value of [-1, NaN, Infinity, -Infinity]) {
      input.channels[0][0] = value;
      expect(() => decibelSpectrogram(input, options)).toThrow();
    }

    expect(() =>
      decibelSpectrogram({ ...input, shape: { ...input.shape, binCount: 3 } }, options),
    ).toThrow();
    expect(() => decibelSpectrogram({ ...input, channels: [] }, options)).toThrow();
    expect(() =>
      // oxlint-disable-next-line unicorn/no-new-array -- Test a sparse input.
      decibelSpectrogram({ ...input, channels: new Array<Float64Array>(1) }, options),
    ).toThrow();
    expect(() =>
      decibelSpectrogram(
        { ...input, channels: [new Float32Array(2) as unknown as Float64Array] },
        options,
      ),
    ).toThrow();
    for (const reference of [NaN, Infinity, -1]) {
      expect(() => decibelSpectrogram(input, { reference, floorDb: -1 })).toThrow();
    }

    for (const floorDb of [NaN, Infinity, -Infinity]) {
      expect(() => decibelSpectrogram(input, { reference: 1, floorDb })).toThrow();
    }
  });
});
