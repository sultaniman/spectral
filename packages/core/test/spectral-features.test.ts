/** @file Verifies spectral features behavior and contracts. */

import { describe, expect, it } from 'vitest';
import {
  magnitudeSpectrogram,
  powerSpectrogram,
  spectralBandwidth,
  spectralCentroid,
  spectralFlux,
  spectralRolloff,
  stft,
  stftBlock,
} from '../src/index.js';
import type { SpectrogramResult } from '../src/index.js';

function magnitude(channels: number[][], sampleRate = 8) {
  const frameCount = channels[0].length / 3;
  const result = magnitudeSpectrogram(
    stft(
      {
        channels: channels.map(() => new Float64Array(frameCount * 4)),
        sampleRate,
        precision: 'float64',
        frameCount: frameCount * 4,
        sampleUnit: 'V',
        channelLabels: channels.map((_, index) => `channel ${index}`),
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
  result.channels.forEach((channel, index) => channel.set(channels[index]));
  return result;
}

function power(channels: number[][]) {
  return { ...magnitude(channels), quantity: 'power' as const, valueUnit: '(V)^2' };
}

describe('spectral centroid and bandwidth', () => {
  it('finds a single occupied bin and handles silence', () => {
    const input = magnitude([
      [0, 5, 0, 0, 0, 0],
      [1, 0, 0, 0, 0, 5],
    ]);
    expect(spectralCentroid(input).channels.map((channel) => [...channel])).toEqual([
      [2, 0],
      [0, 4],
    ]);
    expect(spectralBandwidth(input).channels.map((channel) => [...channel])).toEqual([
      [0, 0],
      [0, 0],
    ]);
  });

  it('uses magnitude weights and the unrounded centroid when computing the second central moment', () => {
    const input = magnitude([[1, 0, 3]]);
    expect(spectralCentroid(input).channels[0][0]).toBe(3);
    expect(spectralBandwidth(input).channels[0][0]).toBeCloseTo(Math.sqrt(3), 12);
  });

  it('scales extreme finite magnitude weights to keep both frequency features finite', () => {
    const huge = Number.MAX_VALUE;
    const input = magnitude([[huge, 0, huge]]);
    expect(spectralCentroid(input).channels[0][0]).toBe(2);
    expect(spectralBandwidth(input).channels[0][0]).toBe(2);
  });

  it('retains a representable bandwidth when a normalized weight underflows', () => {
    const input = magnitude([[1e308, 1e-100, 0]]);
    const bandwidth = spectralBandwidth(input).channels[0][0];
    expect(bandwidth / 2e-204).toBeCloseTo(1, 12);
  });
});

describe('spectral rolloff', () => {
  it('selects the first bin whose cumulative power reaches the fraction, including ties', () => {
    const input = power([
      [1, 1, 2, 0, 0, 0],
      [0, 3, 0, 1, 0, 1],
    ]);
    expect(
      spectralRolloff(input, { fraction: 0.5 }).channels.map((channel) => [...channel]),
    ).toEqual([
      [2, 0],
      [2, 0],
    ]);
    expect(
      spectralRolloff(input, { fraction: 0.51 }).channels.map((channel) => [...channel]),
    ).toEqual([
      [4, 0],
      [2, 4],
    ]);
    expect(
      spectralRolloff(input, { fraction: 1 }).channels.map((channel) => [...channel]),
    ).toEqual([
      [4, 0],
      [2, 4],
    ]);
  });

  it('scales power weights and includes every nonzero bin at fraction one', () => {
    const input = power([
      [Number.MAX_VALUE, Number.MAX_VALUE, 0],
      [Number.MAX_VALUE, 0, Number.MIN_VALUE],
    ]);
    expect(
      spectralRolloff(input, { fraction: 0.75 }).channels.map((channel) => [...channel]),
    ).toEqual([[2], [0]]);
    expect(
      spectralRolloff(input, { fraction: 1 }).channels.map((channel) => [...channel]),
    ).toEqual([[2], [4]]);
  });

  it('retains the lower bin at an unequal-weight cumulative threshold', () => {
    const input = power([[1, 9, 0]]);
    expect(spectralRolloff(input, { fraction: 0.1 }).channels[0][0]).toBe(0);
    expect(spectralRolloff(input, { fraction: 0.10000000000000002 }).channels[0][0]).toBe(
      2,
    );
  });

  it.each([0, -0.5, 1.01, NaN, Infinity, -Infinity])(
    'rejects invalid fraction %s',
    (fraction) => {
      expect(() => spectralRolloff(power([[1, 2, 3]]), { fraction })).toThrow(RangeError);
    },
  );
});

describe('spectral flux', () => {
  it('computes L2 differences in either direction between adjacent frames per channel', () => {
    const input = magnitude([
      [3, 4, 0, 0, 0, 0, 3, 4, 0, 3, 4, 0],
      [1, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 0],
    ]);
    const result = spectralFlux(input);
    expect([...result.channels[0]]).toEqual([0, 5, 5, 0]);
    expect([...result.channels[1]]).toEqual([0, 0, Math.sqrt(5), 2]);
  });

  it('preserves finite extreme distances and rejects output overflow', () => {
    const huge = Number.MAX_VALUE;
    const input = magnitude([[0, 0, 0, huge, 0, 0]]);
    expect(spectralFlux(input).channels[0][1]).toBe(huge);
    input.channels[0].set([huge, huge, 0], 3);
    expect(() => spectralFlux(input)).toThrow(RangeError);
    const single = {
      ...input,
      precision: 'float32' as const,
      channels: [new Float32Array([0, 0, 0, 3e38, 3e38, 0])],
    };
    expect(() => spectralFlux(single)).toThrow(RangeError);
    single.channels[0].set([3e38, 0, 0], 3);
    expect(spectralFlux(single).channels[0][1]).toBe(Math.fround(3e38));
  });
});

describe('spectral frame feature contracts', () => {
  it('preserves time, shape, precision, units, labels and effective configuration with independent ownership', () => {
    const input = magnitude([[1, 2, 3, 3, 2, 1]]);
    const centroid = spectralCentroid(input);
    const bandwidth = spectralBandwidth(input);
    const rolloff = spectralRolloff(power([[1, 2, 3, 3, 2, 1]]), { fraction: 0.85 });
    const flux = spectralFlux(input);
    const single = {
      ...input,
      precision: 'float32' as const,
      channels: [new Float32Array(input.channels[0])],
    };
    expect(spectralCentroid(single).channels[0]).toBeInstanceOf(Float32Array);
    for (const result of [centroid, bandwidth, rolloff, flux]) {
      expect(result.shape).toEqual({ frameCount: 2 });
      expect(result.layout).toBe('frame-major');
      expect(result.precision).toBe('float64');
      expect(result.sampleRate).toBe(input.sampleRate);
      expect(result.axes).toEqual({ time: input.axes.time });
      expect(result.axes.time).not.toBe(input.axes.time);
      expect(result.channels[0]).toBeInstanceOf(Float64Array);
      expect(result.channels[0]).not.toBe(input.channels[0]);
      expect(result.configuration.stft).toEqual(input.configuration);
      expect(result.configuration.stft).not.toBe(input.configuration);
      expect(result.channelLabels).toEqual(input.channelLabels);
      expect(result.channelLabels).not.toBe(input.channelLabels);
    }

    expect(centroid).toMatchObject({
      transform: 'spectral-centroid',
      quantity: 'frequency',
      valueUnit: 'hertz',
      configuration: { feature: { weighting: 'magnitude' } },
    });
    expect(bandwidth).toMatchObject({
      transform: 'spectral-bandwidth',
      quantity: 'frequency',
      valueUnit: 'hertz',
      configuration: { feature: { weighting: 'magnitude', order: 2 } },
    });
    expect(rolloff).toMatchObject({
      transform: 'spectral-rolloff',
      quantity: 'frequency',
      valueUnit: 'hertz',
      configuration: { feature: { weighting: 'power', fraction: 0.85 } },
    });
    expect(flux).toMatchObject({
      transform: 'spectral-flux',
      quantity: 'spectral-flux',
      valueUnit: 'V',
      configuration: {
        feature: { weighting: 'magnitude', norm: 'l2', firstFrame: 'zero' },
      },
    });
  });

  it('follows real STFT frame count, including a zero-padded tail', () => {
    const result = stft(
      {
        channels: [new Float32Array([1, 2, 3, 4, 5])],
        sampleRate: 8,
        frameCount: 5,
        precision: 'float32',
        sampleUnit: null,
      },
      {
        fftSize: 4,
        windowLength: 4,
        hopSize: 2,
        window: 'rectangular',
        precision: 'float32',
      },
    );
    const magnitudes = magnitudeSpectrogram(result);
    const powers = powerSpectrogram(result);
    for (const feature of [
      spectralCentroid(magnitudes),
      spectralBandwidth(magnitudes),
      spectralFlux(magnitudes),
      spectralRolloff(powers, { fraction: 0.85 }),
    ]) {
      expect(feature.channels[0]).toBeInstanceOf(Float32Array);
      expect(feature.channels[0]).toHaveLength(3);
      expect(feature.channelLabels).toBeUndefined();
      expect(feature.axes.time).toEqual({ start: 0, step: 0.25, unit: 'seconds' });
    }
    expect(spectralFlux(magnitudes).valueUnit).toBeNull();
  });

  it('matches batch stateless features for an absolute STFT block and rejects block flux', () => {
    const samples = new Float64Array([1, 2, 3, 4, 2, 0, -1, 3, 5, -2, 1, 4]);
    const pcm = {
      channels: [samples],
      sampleRate: 8,
      frameCount: samples.length,
      precision: 'float64' as const,
      sampleUnit: null,
    };
    const options = {
      fftSize: 4,
      windowLength: 4,
      hopSize: 2,
      window: 'rectangular' as const,
      precision: 'float64' as const,
    };
    const startFrame = 2;
    const frameCount = 3;
    const batch = stft(pcm, options);
    const blockSamples = samples.slice(startFrame * options.hopSize);
    const block = stftBlock(
      {
        startFrame,
        frameCount,
        pcm: { ...pcm, channels: [blockSamples], frameCount: blockSamples.length },
      },
      options,
    );
    const batchMagnitude = magnitudeSpectrogram(batch);
    const blockMagnitude = magnitudeSpectrogram(block);
    const batchPower = powerSpectrogram(batch);
    const blockPower = powerSpectrogram(block);
    const results = [
      [spectralCentroid(batchMagnitude), spectralCentroid(blockMagnitude)],
      [spectralBandwidth(batchMagnitude), spectralBandwidth(blockMagnitude)],
      [
        spectralRolloff(batchPower, { fraction: 0.85 }),
        spectralRolloff(blockPower, { fraction: 0.85 }),
      ],
    ];

    for (const [full, tile] of results) {
      expect(tile.axes.time).toEqual(block.axes.time);
      expect(tile.channels[0]).toEqual(
        full.channels[0].slice(startFrame, startFrame + frameCount),
      );
    }

    expect(() => spectralFlux(blockMagnitude)).toThrow(/cross-tile previous-frame state/);
  });

  it('rejects invalid or unrepresentable absolute time coordinates', () => {
    const input = magnitude([[1, 2, 3, 4, 5, 6]]);

    for (const start of [-1, NaN, Infinity]) {
      const invalid = {
        ...input,
        axes: {
          ...input.axes,
          time: { ...input.axes.time, start },
        },
      };
      expect(() => spectralCentroid(invalid)).toThrow(RangeError);
      expect(() => spectralBandwidth(invalid)).toThrow(RangeError);
      expect(() =>
        spectralRolloff({ ...invalid, quantity: 'power' }, { fraction: 0.85 }),
      ).toThrow(RangeError);
    }

    const sampleRate = 8e-308;
    const overflow = {
      ...input,
      sampleRate,
      axes: {
        frequency: { ...input.axes.frequency, step: sampleRate / 4 },
        time: { ...input.axes.time, start: Number.MAX_VALUE, step: 4 / sampleRate },
      },
    };
    expect(() => spectralCentroid(overflow)).toThrow('Invalid STFT time axis');
  });

  it('rejects invalid quantities, coordinates, configuration, shapes and input storage', () => {
    const input = magnitude([[1, 2, 3]]);
    const corruptions = [
      { transform: 'mel-spectrogram' },
      { quantity: 'power' },
      { layout: 'bin-major' },
      { sampleRate: Infinity },
      { precision: 'float16' },
      { shape: { frameCount: 1, binCount: 2 } },
      { shape: { frameCount: -1, binCount: 3 } },
      { configuration: { ...input.configuration, fftSize: 3 } },
      { axes: { ...input.axes, frequency: { ...input.axes.frequency, start: 1 } } },
      { axes: { ...input.axes, frequency: { ...input.axes.frequency, step: 1 } } },
      { axes: { ...input.axes, time: { ...input.axes.time, step: 0 } } },
      { channels: [] },
      { channels: [new Float64Array(2)] },
      { channels: [new Float32Array(3)] },
      // oxlint-disable-next-line unicorn/no-new-array -- Test a missing channel slot.
      { channels: new Array(1) },
      { channels: [new Float64Array([1, -2, 3])] },
      { channels: [new Float64Array([1, NaN, 3])] },
      { channels: [new Float64Array([1, 2, Infinity])] },
    ];
    for (const corruption of corruptions) {
      const corrupted = {
        ...input,
        ...corruption,
      } as unknown as SpectrogramResult<'magnitude'>;
      expect(() => spectralCentroid(corrupted)).toThrow();
      expect(() => spectralBandwidth(corrupted)).toThrow();
      expect(() => spectralFlux(corrupted)).toThrow();
      if (corruption.quantity === undefined) {
        expect(() =>
          spectralRolloff({ ...corrupted, quantity: 'power' }, { fraction: 0.8 }),
        ).toThrow();
      }
    }

    expect(() =>
      spectralRolloff(input as unknown as SpectrogramResult<'power'>, { fraction: 0.85 }),
    ).toThrow();
  });

  it('budgets scalar outputs across channels and accepts empty input with a zero budget', () => {
    const input = magnitude([
      [1, 2, 3, 4, 5, 6],
      [1, 2, 3, 4, 5, 6],
    ]);
    const empty = magnitude([[], []]);
    for (const feature of [spectralCentroid, spectralBandwidth, spectralFlux]) {
      expect(() => feature(input, { maxOutputBytes: 31 })).toThrow(RangeError);
      expect(feature(input, { maxOutputBytes: 32 }).channels).toHaveLength(2);
      expect(
        feature(empty, { maxOutputBytes: 0 }).channels.map((channel) => [...channel]),
      ).toEqual([[], []]);
    }

    expect(() =>
      spectralRolloff(
        { ...input, quantity: 'power' },
        { fraction: 0.8 },
        { maxOutputBytes: 31 },
      ),
    ).toThrow(RangeError);
    expect(
      spectralRolloff(
        { ...input, quantity: 'power' },
        { fraction: 0.8 },
        { maxOutputBytes: 32 },
      ).channels,
    ).toHaveLength(2);
    expect(
      spectralRolloff(
        { ...empty, quantity: 'power' },
        { fraction: 0.8 },
        { maxOutputBytes: 0 },
      ).channels.map((channel) => [...channel]),
    ).toEqual([[], []]);
  });
});
