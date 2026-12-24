/** @file Verifies mfcc behavior and contracts. */

import { describe, expect, it } from 'vitest';
import {
  decibelSpectrogram,
  melSpectrogram,
  mfcc,
  powerSpectrogram,
  stft,
} from '../src/index.js';

function source(bandCount = 2) {
  const spectrum = powerSpectrogram(
    stft(
      {
        channels: [new Float64Array([1, 0, 0, 0])],
        sampleRate: 8,
        precision: 'float64',
        frameCount: 4,
        sampleUnit: 'V',
        channelLabels: ['left'],
      },
      {
        fftSize: 4,
        windowLength: 4,
        hopSize: 4,
        window: 'rectangular',
        precision: 'float64',
      },
    ),
  );
  return decibelSpectrogram(
    melSpectrogram(spectrum, {
      bandCount,
      minFrequency: 0,
      maxFrequency: 4,
      scale: 'htk',
      normalization: 'none',
    }),
    { reference: 1, floorDb: -80 },
  );
}

describe('mfcc', () => {
  it('computes orthonormal DCT and copies metadata', () => {
    const input = source();
    input.channels[0].set([2, 4]);
    const result = mfcc(input, { coefficientCount: 2 });
    expect(result.channels[0][0]).toBeCloseTo(6 / Math.sqrt(2));
    expect(result.channels[0][1]).toBeCloseTo(-2 / Math.sqrt(2));
    expect(result.axes.coefficient).toEqual({ start: 0, step: 1, unit: 'index' });
    expect(result.axes.time).not.toBe(input.axes.time);
    expect(result.configuration.mel).not.toBe(input.configuration.mel);
    expect(result.channels[0]).not.toBe(input.channels[0]);
    expect(mfcc(input, { coefficientCount: 1 }).channels[0][0]).toBe(
      result.channels[0][0],
    );
    input.channels[0].set([3, 3]);
    expect(mfcc(input, { coefficientCount: 2 }).channels[0][1]).toBeCloseTo(0);
  });
  it('validates input and budgets', () => {
    const input = source();
    expect(() => mfcc(input, { coefficientCount: 0 })).toThrow();
    expect(() => mfcc(input, { coefficientCount: 3 })).toThrow();
    expect(() => mfcc(input, { coefficientCount: 1 }, { maxOutputBytes: 0 })).toThrow();
    expect(() =>
      mfcc(input, { coefficientCount: 1 }, { maxOutputBytes: null as unknown as number }),
    ).toThrow();
    expect(() =>
      mfcc({ ...input, channels: [new Float64Array([NaN, 0])] }, { coefficientCount: 1 }),
    ).toThrow();
    const empty = {
      ...input,
      shape: { ...input.shape, frameCount: 0 },
      channels: [new Float64Array()],
    };
    expect(
      mfcc(empty, { coefficientCount: 1 }, { maxOutputBytes: 0 }).channels[0],
    ).toHaveLength(0);
  });
});

describe('MFCC channels, metadata and numerical range', () => {
  it('keeps multiple channels and frames in frame-major order', () => {
    const base = source();
    const input = {
      ...base,
      shape: { ...base.shape, frameCount: 2 },
      channelLabels: ['left', 'right'],
      channels: [new Float64Array([2, 4, 3, 3]), new Float64Array([-2, 0, 1, -1])],
    };
    const result = mfcc(input, { coefficientCount: 2 });
    const root2 = Math.sqrt(2);
    const expected = [
      [6 / root2, -2 / root2, 6 / root2, 0],
      [-2 / root2, -2 / root2, 0, 2 / root2],
    ];
    result.channels.forEach((channel, channelIndex) => {
      channel.forEach((value, index) =>
        expect(value).toBeCloseTo(expected[channelIndex][index], 12),
      );
    });
    expect(result.shape).toEqual({ frameCount: 2, coefficientCount: 2 });
    expect(result.channelLabels).toEqual(input.channelLabels);
    expect(result.channelLabels).not.toBe(input.channelLabels);
    expect(result.valueUnit).toBeNull();
    expect(result.configuration.decibel).toEqual(input.decibel);
    expect(result.configuration.decibel).not.toBe(input.decibel);
    expect(result.configuration.stft).not.toBe(input.configuration.stft);
    expect(result.configuration.mfcc).toEqual({
      coefficientCount: 2,
      dctType: 2,
      normalization: 'ortho',
    });
    expect(result.axes).not.toHaveProperty('frequency');
  });

  it('changes only the zeroth coefficient under a uniform reference shift', () => {
    const input = source();
    input.channels[0].set([2, 4]);
    const shifted = { ...input, channels: [new Float64Array([7, 9])] };
    const original = mfcc(input, { coefficientCount: 2 }).channels[0];
    const changed = mfcc(shifted, { coefficientCount: 2 }).channels[0];
    expect(changed[0] - original[0]).toBeCloseTo(5 * Math.sqrt(2));
    expect(changed[1]).toBeCloseTo(original[1]);
    input.channels[0].fill(3);
    expect(mfcc(input, { coefficientCount: 2 }).channels[0][0]).toBeCloseTo(
      3 * Math.sqrt(2),
    );
  });

  it('rejects storage overflow while accepting a finite extreme term', () => {
    const input = source();
    const single = {
      ...input,
      precision: 'float32' as const,
      decibel: { ...input.decibel, floorDb: -3e38 },
      channels: [new Float32Array([-3e38, -3e38])],
    };
    expect(() => mfcc(single, { coefficientCount: 1 })).toThrow();
    const double = {
      ...input,
      decibel: { ...input.decibel, floorDb: -Number.MAX_VALUE },
    };
    double.channels[0].set([-Number.MAX_VALUE, 0]);
    expect(Number.isFinite(mfcc(double, { coefficientCount: 1 }).channels[0][0])).toBe(
      true,
    );
    double.channels[0].fill(-Number.MAX_VALUE);
    expect(() => mfcc(double, { coefficientCount: 1 })).toThrow();
  });

  it('recovers a single DCT basis component across 80 Mel bands', () => {
    const input = source(80);
    const bandCount = input.shape.binCount;
    const basisIndex = 12;
    const scale = Math.sqrt(2 / bandCount);
    for (let bandIndex = 0; bandIndex < bandCount; bandIndex++) {
      input.channels[0][bandIndex] =
        scale * Math.cos((Math.PI * basisIndex * (bandIndex + 0.5)) / bandCount);
    }

    const values = mfcc(input, { coefficientCount: 13 }).channels[0];
    for (const [index, value] of values.entries()) {
      expect(value).toBeCloseTo(index === basisIndex ? 1 : 0, 12);
    }
  });

  it('rejects malformed source metadata, channels and options', () => {
    const input = source();
    expect(() =>
      mfcc({ ...input, transform: 'stft' } as unknown as typeof input, {
        coefficientCount: 1,
      }),
    ).toThrow();
    expect(() =>
      mfcc(
        { ...input, shape: { ...input.shape, frameCount: -1 } },
        { coefficientCount: 1 },
      ),
    ).toThrow();
    expect(() =>
      mfcc(
        {
          ...input,
          axes: {
            ...input.axes,
            frequency: { ...input.axes.frequency, values: new Float64Array(1) },
          },
        },
        { coefficientCount: 1 },
      ),
    ).toThrow();
    expect(() =>
      mfcc(
        {
          ...input,
          configuration: {
            ...input.configuration,
            mel: { ...input.configuration.mel, bandCount: 3 },
          },
        },
        { coefficientCount: 1 },
      ),
    ).toThrow();
    expect(() =>
      mfcc({ ...input, channels: [new Float32Array(2)] } as unknown as typeof input, {
        coefficientCount: 1,
      }),
    ).toThrow();
    expect(() =>
      // oxlint-disable-next-line unicorn/no-new-array -- Test a sparse input.
      mfcc({ ...input, channels: new Array(1) }, { coefficientCount: 1 }),
    ).toThrow();
    expect(() => mfcc(input, { coefficientCount: 1.5 })).toThrow();
    expect(() => mfcc(input, { coefficientCount: 2 }, { maxOutputBytes: 15 })).toThrow();
    expect(
      mfcc(input, { coefficientCount: 2 }, { maxOutputBytes: 16 }).channels[0],
    ).toHaveLength(2);
  });
});
