/** @file Verifies stft behavior and contracts. */

import { describe, expect, it } from 'vitest';
import { stft, type PcmSignal, type StftOptions } from '../src/index.js';

const options: StftOptions = {
  fftSize: 4,
  windowLength: 4,
  hopSize: 4,
  window: 'rectangular',
  precision: 'float64',
};

function mono(samples: number[]): PcmSignal {
  return {
    channels: [new Float64Array(samples)],
    frameCount: samples.length,
    precision: 'float64',
    sampleRate: 8,
    sampleUnit: 'V',
    channelLabels: ['mono'],
  };
}

describe('stft', () => {
  it('returns raw coefficients, axes, and metadata for two impulse frames', () => {
    const input = mono([1, 0, 0, 0, 0, 1, 0, 0]);
    const result = stft(input, options);
    expect(result.shape).toEqual({ frameCount: 2, binCount: 3 });
    expect(result.axes).toEqual({
      time: { start: 0, step: 0.5, unit: 'seconds' },
      frequency: { start: 0, step: 2, unit: 'hertz' },
    });
    expect(result.channelLabels).toEqual(['mono']);
    expect(result.valueUnit).toBe('V');
    const { real, imaginary } = result.channels[0];
    [1, 1, 1, 1, 0, -1].forEach((value, index) =>
      expect(real[index]).toBeCloseTo(value, 14),
    );
    [0, 0, 0, 0, -1, 0].forEach((value, index) =>
      expect(imaginary[index]).toBeCloseTo(value, 14),
    );
    real[0] = 123;
    expect(Array.from(input.channels[0])).toEqual([1, 0, 0, 0, 0, 1, 0, 0]);
  });

  it('enforces the exact output budget for the requested storage precision', () => {
    const input = mono([1]);
    expect(() => stft(input, options, { maxOutputBytes: 47 })).toThrow(
      /48 bytes.*47 bytes/,
    );
    expect(stft(input, options, { maxOutputBytes: 48 }).channels[0].real).toBeInstanceOf(
      Float64Array,
    );
    expect(
      stft(input, { ...options, precision: 'float32' }, { maxOutputBytes: 24 })
        .channels[0].real,
    ).toBeInstanceOf(Float32Array);
    expect(stft(mono([]), options, { maxOutputBytes: 0 }).shape).toEqual({
      frameCount: 0,
      binCount: 3,
    });
    expect(() => stft(input, options, { maxOutputBytes: -1 })).toThrow(RangeError);
  });

  it('rejects invalid PCM and transform options', () => {
    const input = mono([1]);
    expect(() => stft(mono([NaN]), options)).toThrow(/samples must be finite/);
    expect(() => stft({ ...input, frameCount: 2 }, options)).toThrow(/channel lengths/);
    expect(() => stft({ ...input, channelLabels: [] }, options)).toThrow(/channelLabels/);
    expect(() => stft({ ...input, sampleRate: 0 }, options)).toThrow(/sampleRate/);
    expect(() => stft(input, { ...options, fftSize: 3 })).toThrow(/power of two/);
    expect(() => stft(input, { ...options, hopSize: 5 })).toThrow(/hopSize/);
    expect(() =>
      stft(input, { ...options, window: 'hann-periodic', windowLength: 1, hopSize: 1 }),
    ).toThrow(/at least two samples/);
  });

  it('rejects arithmetic overflow and Float32 storage overflow', () => {
    expect(() => stft(mono([Number.MAX_VALUE, Number.MAX_VALUE]), options)).toThrow(
      /not finite/,
    );
    const input = mono([1e40]);
    expect(stft(input, options).channels[0].real[0]).toBe(1e40);
    expect(() => stft(input, { ...options, precision: 'float32' })).toThrow(/not finite/);
  });
});
