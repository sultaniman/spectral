/** @file Verifies rms behavior and contracts. */

import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  rmsEnergy,
  type PcmSignal,
  type RmsEnergyResult,
  type RmsOptions,
} from '../src/index.js';

const options = {
  windowLength: 4,
  hopSize: 4,
  precision: 'float64',
} as const satisfies RmsOptions;

function mono(samples: number[]): Extract<PcmSignal, { precision: 'float64' }> {
  return {
    channels: [new Float64Array(samples)],
    frameCount: samples.length,
    precision: 'float64',
    sampleRate: 8,
    sampleUnit: 'V',
    channelLabels: ['mono'],
  };
}

describe('rmsEnergy', () => {
  it('computes root mean square amplitude for signed samples', () => {
    const result = rmsEnergy(mono([3, -4]), { ...options, windowLength: 2, hopSize: 2 });
    expect(result.channels[0][0]).toBeCloseTo(Math.sqrt(25 / 2), 14);
  });

  it('returns independent results for each overlapping frame and channel', () => {
    const input = {
      ...mono([2, -2, 0, 0, 4]),
      channels: [new Float64Array([2, -2, 0, 0, 4]), new Float64Array([0, 0, 2, -2, 0])],
      channelLabels: ['left', 'right'],
    };
    const result = rmsEnergy(input, { ...options, hopSize: 2 });
    expect(result.shape).toEqual({ frameCount: 3 });
    expect(result.axes).toEqual({ time: { start: 0, step: 0.25, unit: 'seconds' } });
    expect(Array.from(result.channels[0])).toEqual([Math.SQRT2, 2, 2]);
    expect(Array.from(result.channels[1])).toEqual([Math.SQRT2, Math.SQRT2, 0]);
  });

  it('uses the entire window length as the denominator for padded frames', () => {
    const result = rmsEnergy(mono([3, 4, 12]), {
      ...options,
      windowLength: 3,
      hopSize: 2,
    });
    expect(result.channels[0][0]).toBeCloseTo(Math.sqrt(169 / 3), 14);
    expect(result.channels[0][1]).toBeCloseTo(Math.sqrt(144 / 3), 14);
    expect(rmsEnergy(mono([6]), { ...options, windowLength: 9 }).channels[0][0]).toBe(2);
  });

  it('accepts empty signals and returns zero for silence', () => {
    const silence = rmsEnergy(mono([0, -0, 0, 0, 0]), options);
    expect(Array.from(silence.channels[0])).toEqual([0, 0]);

    const empty = rmsEnergy(mono([]), options, { maxOutputBytes: 0 });
    expect(empty.shape).toEqual({ frameCount: 0 });
    expect(empty.axes.time).toEqual({ start: 0, step: 0.5, unit: 'seconds' });
    expect(empty.channels).toEqual([new Float64Array()]);
  });

  it('records conventions and copies source metadata and settings', () => {
    const labels = ['mono'];
    const input = { ...mono([3, 4]), channelLabels: labels };
    const settings = { ...options, windowLength: 2, hopSize: 2 };
    const result = rmsEnergy(input, settings);
    expect(result).toMatchObject({
      transform: 'rms-energy',
      quantity: 'rms-amplitude',
      layout: 'frame-major',
      sampleRate: 8,
      valueUnit: 'V',
      channelLabels: ['mono'],
      configuration: {
        windowLength: 2,
        hopSize: 2,
        window: 'rectangular',
        frameAnchor: 'left',
        tail: 'zero-pad',
      },
    });
    expect(result.channelLabels).not.toBe(labels);
    expect(result.configuration).not.toBe(settings);
    expect(result.channels[0]).not.toBe(input.channels[0]);
    labels[0] = 'updated';
    result.channels[0][0] = 123;
    expect(result.channelLabels).toEqual(['mono']);
    expect(Array.from(input.channels[0])).toEqual([3, 4]);
    expect(rmsEnergy({ ...input, sampleUnit: null }, settings).valueUnit).toBeNull();
  });

  it('stores results in the requested precision independently of input precision', () => {
    const double = rmsEnergy(mono([3, 4]), options);
    expectTypeOf(double).toEqualTypeOf<
      Extract<RmsEnergyResult, { precision: 'float64' }>
    >();
    expect(double.channels[0]).toBeInstanceOf(Float64Array);

    const single = rmsEnergy(mono([3, 4]), { ...options, precision: 'float32' });
    expectTypeOf(single).toEqualTypeOf<
      Extract<RmsEnergyResult, { precision: 'float32' }>
    >();
    expect(single.channels[0]).toBeInstanceOf(Float32Array);
    expect(single.channels[0][0]).toBe(Math.fround(double.channels[0][0]));

    const input = {
      ...mono([3, 4]),
      precision: 'float32' as const,
      channels: [new Float32Array([3, 4])],
    };
    expect(rmsEnergy(input, options).channels[0][0]).toBe(double.channels[0][0]);
  });

  it('avoids intermediate overflow and underflow in Float64', () => {
    const pair = { ...options, windowLength: 2, hopSize: 2 };
    expect(
      rmsEnergy(mono([Number.MAX_VALUE, -Number.MAX_VALUE]), pair).channels[0][0],
    ).toBe(Number.MAX_VALUE);
    expect(
      rmsEnergy(mono([Number.MAX_VALUE]), pair).channels[0][0] / Number.MAX_VALUE,
    ).toBeCloseTo(Math.SQRT1_2, 15);
    expect(
      rmsEnergy(mono([Number.MIN_VALUE, -Number.MIN_VALUE]), pair).channels[0][0],
    ).toBe(Number.MIN_VALUE);
    expect(rmsEnergy(mono([Number.MIN_VALUE]), pair).channels[0][0]).toBe(
      Number.MIN_VALUE,
    );
    expect(rmsEnergy(mono([1e-200, -1e-200]), pair).channels[0][0]).toBe(1e-200);
  });

  it('rejects Float32 storage overflow', () => {
    const input = mono([1e40, 1e40, 1e40, 1e40]);
    expect(rmsEnergy(input, options).channels[0][0]).toBe(1e40);
    expect(() => rmsEnergy(input, { ...options, precision: 'float32' })).toThrow(
      /not finite/,
    );
  });

  it('validates PCM data and metadata', () => {
    const input = mono([1]);
    expect(() => rmsEnergy(mono([NaN]), options)).toThrow(/samples must be finite/);
    expect(() => rmsEnergy(mono([Infinity]), options)).toThrow(/samples must be finite/);
    expect(() => rmsEnergy({ ...input, frameCount: 2 }, options)).toThrow(
      /channel lengths/,
    );
    expect(() => rmsEnergy({ ...input, channels: [] }, options)).toThrow(/channel/);
    expect(() => rmsEnergy({ ...input, channelLabels: [] }, options)).toThrow(
      /channelLabels/,
    );
    expect(() => rmsEnergy({ ...input, sampleRate: 0 }, options)).toThrow(/sampleRate/);
    expect(() =>
      rmsEnergy(
        { ...input, channels: [new Float32Array(1)] } as unknown as PcmSignal,
        options,
      ),
    ).toThrow(/precision/);
  });

  it('validates window, hop size, and precision', () => {
    const input = mono([1]);
    for (const windowLength of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => rmsEnergy(input, { ...options, windowLength })).toThrow(
        /windowLength/,
      );
    }

    for (const hopSize of [0, -1, 1.5, NaN, Infinity, 5]) {
      expect(() => rmsEnergy(input, { ...options, hopSize })).toThrow(/hopSize/);
    }

    expect(() =>
      rmsEnergy(input, { ...options, precision: 'unknown' } as unknown as RmsOptions),
    ).toThrow(/precision/);
    expect(
      rmsEnergy(input, { ...options, windowLength: Number.MAX_SAFE_INTEGER })
        .channels[0][0],
    ).toBe(Math.sqrt(1 / Number.MAX_SAFE_INTEGER));
  });

  it('rejects unrepresentable time coordinates', () => {
    const input = mono([1, 1, 1]);
    const settings = { ...options, windowLength: 1, hopSize: 1 };
    expect(() => rmsEnergy({ ...input, sampleRate: Number.MIN_VALUE }, settings)).toThrow(
      /axis coordinates/,
    );
    expect(() => rmsEnergy({ ...input, sampleRate: 1e-308 }, settings)).toThrow(
      /axis coordinates/,
    );
  });

  it('checks output budget across all frames and channels', () => {
    const input = {
      ...mono([1, 1]),
      channels: [new Float64Array(2), new Float64Array(2)],
      channelLabels: ['a', 'b'],
    };
    const settings = { ...options, windowLength: 1, hopSize: 1 };
    expect(() => rmsEnergy(input, settings, { maxOutputBytes: 31 })).toThrow(
      /32 bytes.*31 bytes/,
    );
    expect(rmsEnergy(input, settings, { maxOutputBytes: 32 }).channels).toHaveLength(2);
    expect(
      rmsEnergy(input, { ...settings, precision: 'float32' }, { maxOutputBytes: 16 })
        .channels[0],
    ).toBeInstanceOf(Float32Array);
    expect(() => rmsEnergy(input, settings, { maxOutputBytes: -1 })).toThrow(
      /maxOutputBytes/,
    );
    expect(() =>
      rmsEnergy(input, settings, { maxOutputBytes: null as unknown as number }),
    ).toThrow(/maxOutputBytes/);
  });
});
