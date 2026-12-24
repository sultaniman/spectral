/** @file Verifies waveform behavior and contracts. */

import { describe, expect, it } from 'vitest';
import { waveformEnvelope, type PcmSignal } from '../src/index.js';

const pcm: PcmSignal = {
  precision: 'float32',
  sampleRate: 10,
  sampleUnit: 'amplitude',
  frameCount: 7,
  channelLabels: ['left', 'right'],
  channels: [
    new Float32Array([2, 4, -3, 1, 8, 2, -9]),
    new Float32Array([-1, -2, -3, -4, -5, -6, -7]),
  ],
};

describe('waveformEnvelope', () => {
  it('partitions full signals without padding and preserves signed extrema', () => {
    const result = waveformEnvelope(pcm, { bucketCount: 3 });
    expect([...result.bucketEdges]).toEqual([0, 2, 4, 7]);
    expect([...result.channels[0].min]).toEqual([2, -3, -9]);
    expect([...result.channels[0].max]).toEqual([4, 1, 8]);
    expect([...result.channels[1].max]).toEqual([-1, -3, -5]);
    expect(result).toMatchObject({
      precision: 'float32',
      sampleRate: 10,
      sampleUnit: 'amplitude',
      sourceFrameCount: 7,
    });
    expect(result.channels[0].min).toBeInstanceOf(Float32Array);
    expect(result.channelLabels).not.toBe(pcm.channelLabels);
    result.channels[0].min[0] = 100;
    expect(pcm.channels[0][0]).toBe(2);
  });

  it('crops, caps bucket count, and supports float64', () => {
    const input: PcmSignal = {
      precision: 'float64',
      sampleRate: 1,
      sampleUnit: null,
      frameCount: 3,
      channels: [new Float64Array([1, -20, 3])],
    };
    const result = waveformEnvelope(input, {
      startFrame: 1,
      endFrame: 3,
      bucketCount: 10,
    });
    expect([...result.bucketEdges]).toEqual([1, 2, 3]);
    expect([...result.channels[0].min]).toEqual([-20, 3]);
    expect(result.channels[0].max).toBeInstanceOf(Float64Array);
  });

  it('returns a single edge for an empty selection', () => {
    const result = waveformEnvelope(pcm, { startFrame: 3, endFrame: 3, bucketCount: 1 });
    expect([...result.bucketEdges]).toEqual([3]);
    expect(result.bucketCount).toBe(0);
    expect(result.channels[0].min).toHaveLength(0);
    expect(() =>
      waveformEnvelope(
        pcm,
        { startFrame: 3, endFrame: 3, bucketCount: 1 },
        { maxOutputBytes: 7 },
      ),
    ).toThrow(RangeError);
  });

  it('validates options, PCM and the complete output budget', () => {
    for (const bucketCount of [0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => waveformEnvelope(pcm, { bucketCount })).toThrow(RangeError);
    }

    for (const range of [
      { startFrame: -1 },
      { startFrame: 4, endFrame: 3 },
      { endFrame: 8 },
      { startFrame: 0.5 },
    ]) {
      expect(() => waveformEnvelope(pcm, { bucketCount: 1, ...range })).toThrow(
        RangeError,
      );
    }
    expect(() => waveformEnvelope({ ...pcm, sampleRate: 0 }, { bucketCount: 1 })).toThrow(
      RangeError,
    );
    expect(() =>
      waveformEnvelope(pcm, { bucketCount: 1 }, { maxOutputBytes: 31 }),
    ).toThrow(RangeError);
    expect(() =>
      waveformEnvelope(pcm, { bucketCount: 1 }, { maxOutputBytes: 32 }),
    ).not.toThrow();
    expect(() =>
      waveformEnvelope(pcm, { bucketCount: 1 }, { maxOutputBytes: NaN }),
    ).toThrow(RangeError);
  });
});
