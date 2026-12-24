/** Exercises waveform behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import type { WaveformEnvelopeResult } from '@spectrals/core';
import { createWaveformBars, waveformFrameRange } from '../src/index.js';
import { readWaveformSample } from '../src/waveform.js';

const envelope: WaveformEnvelopeResult = {
  precision: 'float64',
  sampleRate: 2,
  sampleUnit: null,
  sourceFrameCount: 4,
  startFrame: 0,
  endFrame: 4,
  bucketCount: 2,
  bucketEdges: new Float64Array([0, 2, 4]),
  channels: [
    { min: new Float64Array([0.25, -0.75]), max: new Float64Array([0.5, -0.25]) },
  ],
};
const options = {
  timeSeconds: { min: 0, max: 2 },
  width: 200,
  height: 100,
  channelIndex: 0,
  amplitudeLimit: 1,
};

describe('waveform sample readout', () => {
  it('reads signed original values at exact sample edges and within cropped views', () => {
    const left = new Float64Array(100);
    const right = new Float64Array(100);
    left[15] = 0.123456789012345;
    right[15] = -0.75;
    const pcm = {
      precision: 'float64' as const,
      sampleRate: 44_100,
      frameCount: 100,
      sampleUnit: 'Pa',
      channels: [left, right],
    };

    expect(readWaveformSample(pcm, 0, 15 / 44_100)).toEqual({
      channelIndex: 0,
      frameIndex: 15,
      timeSeconds: 15 / 44_100,
      value: left[15],
      sampleUnit: 'Pa',
    });
    expect(readWaveformSample(pcm, 1, 15.5 / 44_100)?.value).toBe(-0.75);
    expect(readWaveformSample(pcm, 0, 14.5 / 44_100)?.frameIndex).toBe(14);
    expect(readWaveformSample(pcm, 0, -0.1)).toBeUndefined();
    expect(readWaveformSample(pcm, 0, 100 / 44_100)).toBeUndefined();
    expect(readWaveformSample(pcm, 0, Infinity)).toBeUndefined();
    expect(() => readWaveformSample(pcm, 2, 0)).toThrow();
  });

  it('handles empty float32 input and validates the selected sample', () => {
    const pcm = {
      precision: 'float32' as const,
      sampleRate: 2,
      frameCount: 0,
      sampleUnit: null,
      channels: [new Float32Array()],
    };
    expect(readWaveformSample(pcm, 0, 0)).toBeUndefined();
    const invalid = { ...pcm, frameCount: 1, channels: [new Float32Array([NaN])] };
    expect(() => readWaveformSample(invalid, 0, 0)).toThrow();
  });
});

describe('waveform geometry', () => {
  it('maps intersecting sample cells and clamps padded views', () => {
    expect(
      waveformFrameRange({ frameCount: 4, sampleRate: 2 }, { min: 0.1, max: 1.1 }),
    ).toEqual({
      startFrame: 0,
      endFrame: 3,
    });
    expect(
      waveformFrameRange({ frameCount: 4, sampleRate: 2 }, { min: -2, max: 3 }),
    ).toEqual({
      startFrame: 0,
      endFrame: 4,
    });
    expect(
      waveformFrameRange({ frameCount: 4, sampleRate: 2 }, { min: 3, max: 4 }),
    ).toEqual({
      startFrame: 4,
      endFrame: 4,
    });
    expect(() =>
      waveformFrameRange({ frameCount: 4, sampleRate: 0 }, options.timeSeconds),
    ).toThrow();
  });

  it('uses the same exact sample boundaries as the rendered geometry', () => {
    const source = { frameCount: 100, sampleRate: 44_100 };
    expect(
      waveformFrameRange(source, {
        min: 15 / source.sampleRate,
        max: 45 / source.sampleRate,
      }),
    ).toEqual({
      startFrame: 15,
      endFrame: 45,
    });
  });

  it('clips time before applying gaps and preserves padded alignment', () => {
    const bars = createWaveformBars(envelope, {
      ...options,
      timeSeconds: { min: 0.5, max: 2.5 },
      gapRatio: 0,
    });
    expect(bars.map(({ x, width }) => ({ x, width }))).toEqual([
      { x: 0, width: 50 },
      { x: 50, width: 100 },
    ]);
    expect(
      createWaveformBars(envelope, { ...options, timeSeconds: { min: 3, max: 4 } }),
    ).toEqual([]);
  });

  it('renders symmetric peaks or signed positive and negative extrema', () => {
    expect(
      createWaveformBars(envelope, options).map(({ y, height }) => ({ y, height })),
    ).toEqual([
      { y: 25, height: 50 },
      { y: 12.5, height: 75 },
    ]);
    expect(
      createWaveformBars(envelope, { ...options, mode: 'signed' }).map(
        ({ y, height }) => ({ y, height }),
      ),
    ).toEqual([
      { y: 25, height: 12.5 },
      { y: 62.5, height: 25 },
    ]);
  });

  it('clamps extreme samples and centers silence with bounded radius', () => {
    const data = {
      ...envelope,
      channels: [
        {
          min: new Float64Array([0, -Number.MAX_VALUE]),
          max: new Float64Array([0, Number.MAX_VALUE]),
        },
      ],
    };
    const bars = createWaveformBars(data, {
      ...options,
      amplitudeLimit: Number.MIN_VALUE,
      minBarHeight: 4,
      borderRadius: 100,
    });
    expect(bars.map(({ y, height, radius }) => ({ y, height, radius }))).toEqual([
      { y: 48, height: 4, radius: 2 },
      { y: 0, height: 100, radius: 30 },
    ]);
  });

  it('handles empty dimensions and validates options and channels', () => {
    expect(createWaveformBars(envelope, { ...options, width: 0 })).toEqual([]);
    expect(() =>
      createWaveformBars(envelope, { ...options, width: 0, channelIndex: 3 }),
    ).toThrow();
    expect(() => createWaveformBars(envelope, { ...options, gapRatio: 1 })).toThrow();
    expect(() =>
      createWaveformBars(envelope, { ...options, timeSeconds: { min: 1, max: 1 } }),
    ).toThrow();
    expect(() =>
      createWaveformBars(envelope, { ...options, amplitudeLimit: 0 }),
    ).toThrow();
  });
});
