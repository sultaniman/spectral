/** Accumulates overview and waveform reductions from input blocks. */

import {
  createWaveformBucketEdges,
  validatePcm,
  type WaveformEnvelopeResult,
} from '@spectrals/core';
import { executeAnalysis } from './execute.js';
import type {
  ReductionBlock,
  ReductionResultFor,
  ReductionSpec,
} from './reduction-protocol.js';

/** Create an incremental accumulator for the requested reduction. */
export function createReductionKernel<S extends ReductionSpec>(
  spec: S,
): {
  push(block: ReductionBlock): void;
  finish(): ReductionResultFor<S>;
} {
  const integer = (value: number, min: number) =>
    Number.isSafeInteger(value) && value >= min;
  if (!integer(spec.channelCount, 1) || !integer(spec.maxBytes, 0))
    throw new RangeError('Invalid reduction limits');
  let next = spec.kind === 'waveform-envelope' ? spec.startFrame : 0;
  if (spec.kind === 'spectrogram-overview') {
    if (!integer(spec.totalFrames, 0) || !integer(spec.framesPerBucket, 1))
      throw new RangeError('Invalid overview dimensions');
    const bins =
      spec.plan.output === 'mel'
        ? spec.plan.mel.bandCount
        : spec.plan.stft.fftSize / 2 + 1;
    const Samples = spec.plan.stft.precision === 'float32' ? Float32Array : Float64Array;
    const length = Math.ceil(spec.totalFrames / spec.framesPerBucket) * bins;
    if (
      !integer(length, 0) ||
      length * spec.channelCount * Samples.BYTES_PER_ELEMENT > spec.maxBytes
    )
      throw new RangeError('Spectrogram overview exceeds its byte budget');
    const channels = Array.from({ length: spec.channelCount }, () =>
      new Samples(length).fill(-Infinity),
    );
    return {
      push(block) {
        if (
          block.startFrame !== next ||
          !integer(block.frameCount, 1) ||
          next + block.frameCount > spec.totalFrames
        )
          throw new RangeError('Invalid overview block');
        const result = executeAnalysis(block.pcm, spec.plan, undefined, block);
        if (
          result.shape.frameCount !== block.frameCount ||
          result.shape.binCount !== bins ||
          result.channels.length !== channels.length
        )
          throw new RangeError('Unexpected overview analysis tile');
        // Absolute frame coordinates keep the maxima continuous across analysis blocks.
        for (let channelIndex = 0; channelIndex < channels.length; channelIndex++) {
          const input = result.channels[channelIndex];
          const output = channels[channelIndex];
          if (input.length !== block.frameCount * bins)
            throw new RangeError('Invalid overview tile shape');
          for (let frame = 0; frame < block.frameCount; frame++) {
            const bucketOffset = Math.floor((next + frame) / spec.framesPerBucket) * bins;
            const inputOffset = frame * bins;
            for (let bin = 0; bin < bins; bin++) {
              output[bucketOffset + bin] = Math.max(
                output[bucketOffset + bin],
                input[inputOffset + bin],
              );
            }
          }
        }

        next += block.frameCount;
      },
      finish() {
        if (next !== spec.totalFrames)
          throw new RangeError('Incomplete spectrogram overview');
        return {
          framesPerBucket: spec.framesPerBucket,
          channels,
        } as unknown as ReductionResultFor<S>;
      },
    };
  }

  if (
    !integer(spec.sourceFrameCount, 0) ||
    !integer(spec.startFrame, 0) ||
    !integer(spec.endFrame, spec.startFrame) ||
    spec.endFrame > spec.sourceFrameCount ||
    !integer(spec.bucketCount, 1)
  )
    throw new RangeError('Invalid waveform dimensions');
  validatePcm({
    sampleRate: spec.sampleRate,
    sampleUnit: spec.sampleUnit,
    channelLabels: spec.channelLabels,
    precision: spec.precision,
    frameCount: 0,
    channels: Array.from({ length: spec.channelCount }, () =>
      spec.precision === 'float32' ? new Float32Array(0) : new Float64Array(0),
    ),
  } as import('@spectrals/core').PcmSignal);

  const count = Math.min(spec.bucketCount, spec.endFrame - spec.startFrame);
  const Samples = spec.precision === 'float32' ? Float32Array : Float64Array;
  const bytes =
    (count + 1) * 8 + count * spec.channelCount * 2 * Samples.BYTES_PER_ELEMENT;
  if (!integer(bytes, 0) || bytes > spec.maxBytes)
    throw new RangeError('Waveform output exceeds its byte budget');
  const edges = createWaveformBucketEdges(spec.startFrame, spec.endFrame, count);
  const channels = Array.from({ length: spec.channelCount }, () => ({
    min: new Samples(count),
    max: new Samples(count),
  }));
  let bucket = 0;
  return {
    push(block) {
      if (
        block.startFrame !== next ||
        !integer(block.frameCount, 1) ||
        next + block.frameCount > spec.endFrame ||
        block.pcm.frameCount !== block.frameCount ||
        block.pcm.channels.length !== spec.channelCount ||
        block.pcm.precision !== spec.precision ||
        block.pcm.sampleRate !== spec.sampleRate ||
        block.pcm.sampleUnit !== spec.sampleUnit
      )
        throw new RangeError('Invalid waveform block');
      validatePcm(block.pcm);
      let offset = 0;
      while (offset < block.frameCount) {
        const startsBucket = next + offset === edges[bucket];
        const end = Math.min(block.frameCount, edges[bucket + 1] - next);
        for (let channelIndex = 0; channelIndex < channels.length; channelIndex++) {
          const input = block.pcm.channels[channelIndex];
          const { min, max } = channels[channelIndex];
          // Initialize from the first actual sample; resume retained extrema for split buckets.
          let minimum = startsBucket ? input[offset] : min[bucket];
          let maximum = startsBucket ? input[offset] : max[bucket];
          for (
            let sampleIndex = startsBucket ? offset + 1 : offset;
            sampleIndex < end;
            sampleIndex++
          ) {
            minimum = Math.min(minimum, input[sampleIndex]);
            maximum = Math.max(maximum, input[sampleIndex]);
          }

          min[bucket] = minimum;
          max[bucket] = maximum;
        }

        offset = end;
        if (next + offset === edges[bucket + 1]) bucket++;
      }

      next += block.frameCount;
    },
    finish() {
      if (next !== spec.endFrame) throw new RangeError('Incomplete waveform');
      return {
        sampleRate: spec.sampleRate,
        sampleUnit: spec.sampleUnit,
        ...(spec.channelLabels === undefined
          ? {}
          : { channelLabels: spec.channelLabels.slice() }),
        sourceFrameCount: spec.sourceFrameCount,
        startFrame: spec.startFrame,
        endFrame: spec.endFrame,
        bucketCount: count,
        bucketEdges: edges,
        precision: spec.precision,
        channels,
      } as WaveformEnvelopeResult as ReductionResultFor<S>;
    },
  };
}
