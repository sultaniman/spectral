/** @file Verifies spectrogram behavior and contracts. */

import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { magnitudeSpectrogram, powerSpectrogram, stft } from '../src/index.js';

const source = () =>
  stft(
    {
      channels: [new Float32Array([1, 0])],
      sampleRate: 8,
      precision: 'float32',
      frameCount: 2,
      sampleUnit: 'V',
      channelLabels: ['left'],
    },
    {
      fftSize: 2,
      windowLength: 2,
      hopSize: 2,
      window: 'rectangular',
      precision: 'float32',
    },
  );

describe('spectrogram conversions', () => {
  it('converts signed complex coefficients and owns its output and metadata', () => {
    const input = source();
    input.channels[0].real.set([-3, 0]);
    input.channels[0].imaginary.set([4, 0]);
    const magnitude = magnitudeSpectrogram(input);
    const power = powerSpectrogram(input);
    expect([...magnitude.channels[0]]).toEqual([5, 0]);
    expect([...power.channels[0]]).toEqual([25, 0]);
    expect(magnitude.valueUnit).toBe('V');
    expect(power.valueUnit).toBe('(V)^2');
    expect(magnitude.channels[0]).toBeInstanceOf(Float32Array);
    expect(magnitude.shape).not.toBe(input.shape);
    expect(magnitude.axes.time).not.toBe(input.axes.time);
    expect(magnitude.configuration).not.toBe(input.configuration);
    expect(magnitude.channelLabels).not.toBe(input.channelLabels);
    magnitude.channels[0][0] = 9;
    expect(input.channels[0].real[0]).toBe(-3);
    expect(power.channels[0][0]).toBe(25);
  });
  it('rejects invalid dimensions, overflow, and insufficient budgets', () => {
    const input = source();
    expect(() => magnitudeSpectrogram(input, { maxOutputBytes: 7 })).toThrow(RangeError);
    expect(() =>
      magnitudeSpectrogram({ ...input, shape: { ...input.shape, binCount: 3 } }),
    ).toThrow();
    input.channels[0].real[0] = 3e38;
    expect(() => powerSpectrogram(input)).toThrow(RangeError);
    input.channels[0].imaginary[0] = 3e38;
    expect(() => magnitudeSpectrogram(input)).toThrow(RangeError);
  });
});

describe('spectrogram validation and precision', () => {
  it('retains Float64 precision and computes magnitude and power', () => {
    const input = source();
    const double = {
      ...input,
      precision: 'float64' as const,
      channels: [
        { real: new Float64Array([-3, 0]), imaginary: new Float64Array([4, 0]) },
      ],
    };
    const magnitude = magnitudeSpectrogram(double);
    const power = powerSpectrogram(double);
    expect(magnitude.channels[0]).toBeInstanceOf(Float64Array);
    expect([...magnitude.channels[0]]).toEqual([5, 0]);
    expect([...power.channels[0]]).toEqual([25, 0]);
    for (const result of [magnitude, power]) {
      expect(result.shape).not.toBe(double.shape);
      expect(result.axes).not.toBe(double.axes);
      expect(result.axes.frequency).not.toBe(double.axes.frequency);
      expect(result.configuration).not.toBe(double.configuration);
      expect(result.channelLabels).not.toBe(double.channelLabels);
    }
  });

  it('allows the exact budget and zero budget for an empty signal', () => {
    const input = source();
    expect(magnitudeSpectrogram(input, { maxOutputBytes: 8 }).channels[0].length).toBe(2);
    const empty = {
      ...input,
      shape: { ...input.shape, frameCount: 0 },
      channels: [{ real: new Float32Array(0), imaginary: new Float32Array(0) }],
    };
    expect(powerSpectrogram(empty, { maxOutputBytes: 0 }).channels[0].length).toBe(0);
    expect(() => powerSpectrogram(empty, { maxOutputBytes: -1 })).toThrow(RangeError);
  });

  it('preserves unknown units and handles large finite Float64 magnitudes', () => {
    const input = {
      ...source(),
      precision: 'float64' as const,
      valueUnit: null,
      channels: [
        { real: new Float64Array([1e308, 0]), imaginary: new Float64Array([1e308, 0]) },
      ],
    };
    const magnitude = magnitudeSpectrogram(input);
    expect(magnitude.valueUnit).toBeNull();
    expect(magnitude.channels[0][0] / 1e308).toBeCloseTo(Math.SQRT2);
    expect(() => powerSpectrogram(input)).toThrow(RangeError);
    input.channels[0].real[0] = 3;
    input.channels[0].imaginary[0] = 4;
    expect(powerSpectrogram(input).valueUnit).toBeNull();
  });

  it('rejects empty or sparse channels and nonfinite coefficients', () => {
    const input = source();
    expect(() => magnitudeSpectrogram({ ...input, channels: [] })).toThrow(TypeError);
    // oxlint-disable-next-line unicorn/no-new-array -- Test a sparse input.
    expect(() => magnitudeSpectrogram({ ...input, channels: new Array(1) })).toThrow(
      TypeError,
    );
    input.channels[0].imaginary[0] = Infinity;
    expect(() => magnitudeSpectrogram(input)).toThrow(RangeError);
    expect(() => powerSpectrogram(input)).toThrow(RangeError);
    input.channels[0].imaginary[0] = NaN;
    expect(() => magnitudeSpectrogram(input)).toThrow(RangeError);
  });
});

it('accepts typed coefficient arrays from another realm', () => {
  const input = source();
  const real: Float32Array = runInNewContext('new Float32Array([-3, 0])');
  const imaginary: Float32Array = runInNewContext('new Float32Array([4, 0])');
  expect([
    ...magnitudeSpectrogram({ ...input, channels: [{ real, imaginary }] }).channels[0],
  ]).toEqual([5, 0]);
});
