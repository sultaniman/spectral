/** @file Verifies mel spectrogram behavior and contracts. */

import { describe, expect, it } from 'vitest';
import {
  decibelSpectrogram,
  melSpectrogram,
  powerSpectrogram,
  stft,
} from '../src/index.js';

const options = {
  bandCount: 2,
  minFrequency: 0,
  maxFrequency: 4,
  scale: 'slaney',
  normalization: 'none',
} as const;

function source() {
  const input = stft(
    {
      channels: [new Float32Array([1, 0, 0, 0]), new Float32Array([2, 0, 0, 0])],
      sampleRate: 8,
      precision: 'float32',
      frameCount: 4,
      sampleUnit: 'V',
      channelLabels: ['L', 'R'],
    },
    {
      fftSize: 4,
      windowLength: 4,
      hopSize: 4,
      window: 'rectangular',
      precision: 'float32',
    },
  );
  return powerSpectrogram(input);
}

describe('Mel spectrogram', () => {
  it('projects each channel with the triangular weights and owns metadata', () => {
    const input = source();
    input.channels[0].set([1, 2, 3]);
    input.channels[1].set([4, 5, 6]);
    const result = melSpectrogram(input, options);

    // Both triangles have a weight of 0.5 at the only interior FFT bin (2 Hz).
    expect([...result.channels[0]]).toEqual([1, 1]);
    expect([...result.channels[1]]).toEqual([2.5, 2.5]);
    expect(result.valueUnit).toBe('(V)^2');
    expect(result.axes.frequency.values[0]).toBeCloseTo(4 / 3, 12);
    expect(result.axes.frequency.values[1]).toBeCloseTo(8 / 3, 12);
    expect(result.filterPointsHz[0]).toBe(0);
    expect(result.filterPointsHz[3]).toBe(4);
    expect(result.axes.time).not.toBe(input.axes.time);
    expect(result.configuration.stft).not.toBe(input.configuration);
    expect(result.channelLabels).not.toBe(input.channelLabels);
    expect(result.configuration.mel).not.toBe(options);
    result.channels[0][0] = 100;
    expect(input.channels[0][1]).toBe(2);
    expect(result.channels[1][0]).toBe(2.5);
    expect(melSpectrogram(input, { ...options, normalization: 'slaney' }).valueUnit).toBe(
      '((V)^2)/Hz',
    );
  });
  it('checks budgets, shape, inputs and options', () => {
    const input = source();
    expect(
      melSpectrogram(input, options, { maxOutputBytes: 16 }).channels[0],
    ).toHaveLength(2);
    expect(() => melSpectrogram(input, options, { maxOutputBytes: 15 })).toThrow();
    expect(() =>
      melSpectrogram(input, options, { maxOutputBytes: null as unknown as number }),
    ).toThrow();
    expect(() =>
      melSpectrogram(
        { ...input, configuration: { ...input.configuration, fftSize: 6 } },
        options,
      ),
    ).toThrow();
    expect(() =>
      melSpectrogram(
        {
          ...input,
          axes: { ...input.axes, frequency: { ...input.axes.frequency, step: 0 } },
        },
        options,
      ),
    ).toThrow();
    expect(() => melSpectrogram(input, { ...options, bandCount: 0 })).toThrow();
    expect(() => melSpectrogram(input, { ...options, maxFrequency: 9 })).toThrow();
    input.channels[0][2] = -1;
    expect(() => melSpectrogram(input, options)).toThrow();
    const empty = {
      ...input,
      shape: { ...input.shape, frameCount: 0 },
      channels: [new Float32Array(0), new Float32Array(0)],
    };
    expect(
      melSpectrogram(empty, options, { maxOutputBytes: 0 }).channels[0],
    ).toHaveLength(0);
  });
  it('supports double precision and rejects overflow', () => {
    const input = source();
    const double = {
      ...input,
      precision: 'float64' as const,
      channels: [new Float64Array([1, 2, 3]), new Float64Array([4, 5, 6])],
    };
    expect(melSpectrogram(double, options).channels[0]).toBeInstanceOf(Float64Array);
    const overflow = {
      ...double,
      shape: { frameCount: 1, binCount: 5 },
      configuration: { ...double.configuration, fftSize: 8 },
      axes: { ...double.axes, frequency: { ...double.axes.frequency, step: 1 } },
      channels: [new Float64Array(5).fill(Number.MAX_VALUE), new Float64Array(5)],
    };
    expect(() => melSpectrogram(overflow, { ...options, bandCount: 1 })).toThrow(
      RangeError,
    );

    input.channels[0].set([0, 3e38, 0]);
    expect(() =>
      melSpectrogram(input, {
        ...options,
        bandCount: 1,
        minFrequency: 1.99,
        maxFrequency: 2.01,
        normalization: 'slaney',
      }),
    ).toThrow(RangeError);
  });
  it('composes decibels and clones Mel metadata', () => {
    const mel = melSpectrogram(source(), { ...options, normalization: 'slaney' });
    const db = decibelSpectrogram(mel, { reference: 1, floorDb: -80 });
    expect(db.transform).toBe('mel-spectrogram');
    expect(db.channels[0][0]).toBeCloseTo(10 * Math.log10(mel.channels[0][0]), 5);
    expect(db.decibel.referenceUnit).toBe('((V)^2)/Hz');
    expect(db.axes.frequency.values).not.toBe(mel.axes.frequency.values);
    expect(db.filterPointsHz).not.toBe(mel.filterPointsHz);
    expect(db.configuration.mel).not.toBe(mel.configuration.mel);
    expect(db.configuration.stft).not.toBe(mel.configuration.stft);
    db.axes.frequency.values[0] = 0;
    expect(mel.axes.frequency.values[0]).toBeGreaterThan(0);
    expect(() =>
      decibelSpectrogram({ ...mel, quantity: 'magnitude' } as unknown as typeof mel, {
        reference: 1,
        floorDb: -80,
      }),
    ).toThrow();
    expect(() =>
      decibelSpectrogram(
        { ...mel, filterPointsHz: new Float64Array(1) },
        { reference: 1, floorDb: -80 },
      ),
    ).toThrow(RangeError);
  });
});
