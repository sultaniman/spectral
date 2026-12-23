/** @file Time-aligned waveform extrema and bucket boundaries. */

import { DEFAULT_MAX_OUTPUT_BYTES } from './buffers.js';
import { validatePcm, type PcmSamples, type PcmSignal } from './pcm.js';
import type { StftExecutionOptions } from './stft/types.js';

/** Sample-frame range and bucket count for waveform reduction. */
export interface WaveformEnvelopeOptions {
  readonly bucketCount: number;
  readonly startFrame?: number;
  readonly endFrame?: number;
}

interface EnvelopeData<T extends PcmSamples> {
  readonly sampleRate: number;
  readonly sampleUnit: string | null;
  readonly channelLabels?: readonly string[];
  readonly sourceFrameCount: number;
  readonly startFrame: number;
  readonly endFrame: number;
  readonly bucketCount: number;
  readonly bucketEdges: Float64Array;
  readonly channels: readonly { readonly min: T; readonly max: T }[];
}

/** Per-channel minima and maxima with sample-frame bucket edges. */
export type WaveformEnvelopeResult =
  | (EnvelopeData<Float32Array> & { readonly precision: 'float32' })
  | (EnvelopeData<Float64Array> & { readonly precision: 'float64' });

/** Divide a half-open sample-frame range into integer bucket boundaries. */
export function createWaveformBucketEdges(
  startFrame: number,
  endFrame: number,
  bucketCount: number,
): Float64Array {
  if (
    !Number.isSafeInteger(startFrame) ||
    startFrame < 0 ||
    !Number.isSafeInteger(endFrame) ||
    endFrame < startFrame ||
    !Number.isSafeInteger(bucketCount) ||
    bucketCount < 0 ||
    bucketCount > endFrame - startFrame ||
    (bucketCount === 0 && endFrame !== startFrame)
  ) {
    throw new RangeError('Invalid waveform bucket dimensions');
  }

  const frameCount = endFrame - startFrame;
  const edges = new Float64Array(bucketCount + 1);
  edges[0] = startFrame;

  if (bucketCount === 0) return edges;

  const wholeFrames = Math.floor(frameCount / bucketCount);
  const extraFrames = frameCount % bucketCount;
  let remainder = 0;
  let edge = startFrame;

  // Carry fractional bucket widths without multiplying frame indices or rounding an edge.
  for (let i = 1; i <= bucketCount; i++) {
    edge += wholeFrames;
    remainder += extraFrames;

    if (remainder >= bucketCount) {
      edge++;
      remainder -= bucketCount;
    }

    edges[i] = edge;
  }

  return edges;
}

/**
 * Compute signed sample extrema for each channel over a half-open range of absolute sample frames.
 * For N selected frames and B = min(bucketCount, N), edge i is startFrame + floor(i * N / B).
 * No samples are padded; an empty selection has no buckets and one edge at startFrame.
 * Input buffers are borrowed for this call; output arrays and channel labels are owned by the caller.
 */
export function waveformEnvelope(
  pcm: PcmSignal,
  options: WaveformEnvelopeOptions,
  execution?: StftExecutionOptions,
): WaveformEnvelopeResult {
  const { bucketCount: requestedCount } = options;

  if (!Number.isSafeInteger(requestedCount) || requestedCount < 1) {
    throw new RangeError('bucketCount must be a positive safe integer');
  }

  validatePcm(pcm);

  const startFrame = options.startFrame ?? 0;
  const endFrame = options.endFrame ?? pcm.frameCount;

  if (
    !Number.isSafeInteger(startFrame) ||
    !Number.isSafeInteger(endFrame) ||
    startFrame < 0 ||
    endFrame < startFrame ||
    endFrame > pcm.frameCount
  ) {
    throw new RangeError('frame range must be a valid half-open interval within PCM');
  }

  const maxOutputBytes = execution?.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;

  if (!Number.isSafeInteger(maxOutputBytes) || maxOutputBytes < 0) {
    throw new RangeError('maxOutputBytes must be a nonnegative safe integer');
  }

  const frameCount = endFrame - startFrame;
  const bucketCount = Math.min(requestedCount, frameCount);
  const bytesPerSample =
    pcm.precision === 'float32'
      ? Float32Array.BYTES_PER_ELEMENT
      : Float64Array.BYTES_PER_ELEMENT;
  const edgeBytes = (bucketCount + 1) * Float64Array.BYTES_PER_ELEMENT;
  const extremaBytes = bucketCount * pcm.channels.length * 2 * bytesPerSample;
  const requiredBytes = edgeBytes + extremaBytes;

  if (!Number.isSafeInteger(requiredBytes) || requiredBytes > maxOutputBytes) {
    throw new RangeError(
      `Waveform output requires ${requiredBytes} bytes (budget: ${maxOutputBytes} bytes)`,
    );
  }

  const bucketEdges = createWaveformBucketEdges(startFrame, endFrame, bucketCount);

  /** Allocate per-channel extrema and reduce each bucket over its sample frames. */
  function calculate<T extends PcmSamples>(
    allocate: (length: number) => T,
  ): { min: T; max: T }[] {
    return pcm.channels.map((samples) => {
      const min = allocate(bucketCount);
      const max = allocate(bucketCount);

      for (let i = 0; i < bucketCount; i++) {
        let minimum = samples[bucketEdges[i]];
        let maximum = minimum;

        for (let frame = bucketEdges[i] + 1; frame < bucketEdges[i + 1]; frame++) {
          minimum = Math.min(minimum, samples[frame]);
          maximum = Math.max(maximum, samples[frame]);
        }

        min[i] = minimum;
        max[i] = maximum;
      }

      return { min, max };
    });
  }

  const metadata = {
    sampleRate: pcm.sampleRate,
    sampleUnit: pcm.sampleUnit,
    ...(pcm.channelLabels === undefined ? {} : { channelLabels: [...pcm.channelLabels] }),
    sourceFrameCount: pcm.frameCount,
    startFrame,
    endFrame,
    bucketCount,
    bucketEdges,
  };

  if (pcm.precision === 'float32') {
    return {
      ...metadata,
      precision: pcm.precision,
      channels: calculate((length) => new Float32Array(length)),
    };
  }

  return {
    ...metadata,
    precision: pcm.precision,
    channels: calculate((length) => new Float64Array(length)),
  };
}
