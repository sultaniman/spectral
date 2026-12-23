/** Extracts waveform envelopes through bounded worker reductions. */

import {
  matchesPrecision,
  type AudioSource,
  type PcmSignal,
  type WaveformEnvelopeOptions,
  type WaveformEnvelopeResult,
} from '@spectral/core';
import type { WorkerPerformanceSample } from './client.js';
import { runReduction } from './reduction-client.js';

/** Configure cancellation, memory limits, progress, and worker creation for envelope extraction. */
export interface WaveformWorkerOptions {
  readonly signal?: AbortSignal;
  readonly maxInputBytes?: number;
  readonly maxReadFrames?: number;
  readonly maxOutputBytes?: number;
  readonly createWorker?: () => Worker;
  readonly onPerformance?: (sample: WorkerPerformanceSample) => void;
  readonly reportProgress?: (fraction: number) => void;
}

/** Extract exact waveform extrema from bounded PCM ranges while retaining caller-owned samples. */
export async function extractWaveformEnvelope(
  source: PcmSignal | AudioSource,
  options: WaveformEnvelopeOptions,
  execution: WaveformWorkerOptions = {},
): Promise<WaveformEnvelopeResult> {
  const snapshot = (
    'channels' in source
      ? {
          ...source,
          channels: [...source.channels],
          channelLabels: source.channelLabels?.slice(),
        }
      : {
          sampleRate: source.sampleRate,
          sampleUnit: source.sampleUnit,
          channelCount: source.channelCount,
          frameCount: source.frameCount,
          precision: source.precision,
          seekable: source.seekable,
          channelLabels: source.channelLabels?.slice(),
          read: source.read.bind(source),
        }
  ) as PcmSignal | AudioSource;
  const isPcm = 'channels' in snapshot;
  const channelCount = isPcm ? snapshot.channels.length : snapshot.channelCount;
  const sourceFrameCount = snapshot.frameCount;
  const startFrame = options.startFrame ?? 0;
  const endFrame = options.endFrame ?? sourceFrameCount;
  const integer = (n: unknown, min: number): n is number =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= min;
  if (
    !integer(sourceFrameCount, 0) ||
    !integer(startFrame, 0) ||
    !integer(endFrame, startFrame) ||
    endFrame > sourceFrameCount ||
    !integer(options.bucketCount, 1) ||
    !integer(channelCount, 1)
  )
    throw new RangeError('Invalid waveform range');
  if (!isPcm && !snapshot.seekable && startFrame !== 0)
    throw new RangeError('Nonzero start requires a seekable source');
  const maxInputBytes = execution.maxInputBytes ?? 64 * 1024 * 1024;
  const maxReadFrames = execution.maxReadFrames ?? 65536;
  const maxBytes = execution.maxOutputBytes ?? 128 * 1024 * 1024;
  if (!integer(maxInputBytes, 1) || !integer(maxReadFrames, 1) || !integer(maxBytes, 0))
    throw new RangeError('Invalid waveform limits');
  const framesPerRead = Math.min(
    maxReadFrames,
    Math.floor(
      maxInputBytes / (channelCount * (snapshot.precision === 'float32' ? 4 : 8)),
    ),
  );
  if (framesPerRead < 1) throw new RangeError('Input budget is too small');
  if (
    isPcm &&
    snapshot.channels.some(
      (channel) =>
        !matchesPrecision(channel, snapshot.precision) ||
        channel.length !== sourceFrameCount,
    )
  )
    throw new TypeError('Invalid PCM channels');
  const rangeEnd: number = endFrame;
  /** Yield validated bounded PCM blocks while honoring cancellation. */
  async function* blocks() {
    for (let start = startFrame; start < rangeEnd;) {
      execution.signal?.throwIfAborted();
      const count = Math.min(framesPerRead, rangeEnd - start);
      const chunk = isPcm
        ? {
            startFrame: start,
            frameCount: count,
            channels: snapshot.channels.map((channel) =>
              channel.subarray(start, start + count),
            ),
          }
        : await snapshot.read(start, count, execution.signal);
      execution.signal?.throwIfAborted();
      if (
        !chunk ||
        chunk.startFrame !== start ||
        chunk.frameCount !== count ||
        !Array.isArray(chunk.channels) ||
        chunk.channels.length !== channelCount ||
        chunk.channels.some(
          (channel) =>
            !matchesPrecision(channel, snapshot.precision) || channel.length !== count,
        )
      )
        throw new RangeError('Invalid audio chunk');
      const pcm = {
        sampleRate: snapshot.sampleRate,
        sampleUnit: snapshot.sampleUnit,
        channelLabels: snapshot.channelLabels,
        precision: snapshot.precision,
        frameCount: count,
        channels: chunk.channels,
      } as PcmSignal;
      yield { startFrame: start, frameCount: count, pcm };
      start += count;
    }
  }
  const result = await runReduction(
    {
      kind: 'waveform-envelope',
      sourceFrameCount,
      startFrame,
      endFrame,
      bucketCount: options.bucketCount,
      sampleRate: snapshot.sampleRate,
      sampleUnit: snapshot.sampleUnit,
      channelCount,
      precision: snapshot.precision,
      channelLabels: snapshot.channelLabels,
      maxBytes,
    },
    blocks(),
    {
      ...execution,
      onBlock(block) {
        execution.reportProgress?.(
          (block.startFrame + block.frameCount - startFrame) / (endFrame - startFrame),
        );
      },
    },
  );
  if (startFrame === endFrame) execution.reportProgress?.(1);
  return result;
}
