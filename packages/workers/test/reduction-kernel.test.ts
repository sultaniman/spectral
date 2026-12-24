/** Tests for workers reduction kernel behavior. */

import { describe, expect, it } from 'vitest';
import { waveformEnvelope, type PcmSignal } from '@spectrals/core';
import { executeAnalysis } from '../src/execute.js';
import { createReductionKernel } from '../src/reduction-kernel.js';

describe('waveform reduction', () => {
  it.each(['float32', 'float64'] as const)(
    'matches reference across split buckets in %s',
    (precision) => {
      const Samples = precision === 'float32' ? Float32Array : Float64Array;
      const pcm = {
        sampleRate: 44100,
        sampleUnit: null,
        precision,
        frameCount: 9,
        channels: [
          new Samples([2, -0, 0, -4, 7, 1, -3, 5, 6]),
          new Samples([3, 1, -2, 4, -5, 8, 2, 0, -0]),
        ],
      } as PcmSignal;
      const kernel = createReductionKernel({
        kind: 'waveform-envelope',
        sourceFrameCount: 9,
        startFrame: 1,
        endFrame: 8,
        bucketCount: 3,
        sampleRate: 44100,
        sampleUnit: null,
        channelCount: 2,
        precision,
        maxBytes: 1000,
      });
      for (const [start, end] of [
        [1, 3],
        [3, 6],
        [6, 8],
      ]) {
        kernel.push({
          startFrame: start,
          frameCount: end - start,
          pcm: {
            ...pcm,
            frameCount: end - start,
            channels: pcm.channels.map((channel) => channel.slice(start, end)),
          } as PcmSignal,
        });
      }

      expect(kernel.finish()).toEqual(
        waveformEnvelope(pcm, { startFrame: 1, endFrame: 8, bucketCount: 3 }),
      );
    },
  );
  it('handles empty selections', () => {
    const kernel = createReductionKernel({
      kind: 'waveform-envelope',
      sourceFrameCount: 2,
      startFrame: 1,
      endFrame: 1,
      bucketCount: 4,
      sampleRate: 1,
      sampleUnit: null,
      channelCount: 1,
      precision: 'float32',
      maxBytes: 8,
    });
    expect([...kernel.finish().bucketEdges]).toEqual([1]);
  });
});

describe('overview reduction', () => {
  it('pools negative decibels across block boundaries and channels', () => {
    const plan = {
      output: 'magnitude',
      stft: {
        fftSize: 4,
        windowLength: 4,
        hopSize: 4,
        window: 'rectangular',
        precision: 'float32',
      },
      decibels: { reference: 1, floorDb: -80 },
    } as const;
    const kernel = createReductionKernel({
      kind: 'spectrogram-overview',
      plan,
      totalFrames: 2,
      framesPerBucket: 2,
      channelCount: 2,
      maxBytes: 100,
    });
    const outputs = [];
    for (let frame = 0; frame < 2; frame++) {
      const pcm: PcmSignal = {
        sampleRate: 8,
        sampleUnit: null,
        frameCount: 4,
        precision: 'float32',
        channels: [
          new Float32Array(4).fill(frame ? 0.02 : 0.01),
          new Float32Array(4).fill(frame ? 0.04 : 0.03),
        ],
      };
      outputs.push(
        executeAnalysis(pcm, plan, undefined, { startFrame: frame, frameCount: 1 }),
      );
      kernel.push({ startFrame: frame, frameCount: 1, pcm });
    }

    const result = kernel.finish();
    for (let c = 0; c < 2; c++)
      for (let b = 0; b < 3; b++)
        expect(result.channels[c][b]).toBe(
          Math.max(outputs[0].channels[c][b], outputs[1].channels[c][b]),
        );

    expect(result.channels[0][0]).toBeLessThan(0);
  });
});
