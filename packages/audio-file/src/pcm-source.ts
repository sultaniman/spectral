import { validatePcm } from '@spectral/core';
import type { AudioChunk, AudioSource, PcmSamples, PcmSignal } from '@spectral/core';

function createReader<T extends PcmSamples>(
  channels: readonly T[],
  totalFrames: number,
  Samples: new (values: ArrayLike<number>) => T,
): (startFrame: number, frameCount: number, signal?: AbortSignal) => Promise<AudioChunk<T>> {
  return async (startFrame, frameCount, signal) => {
    if (signal?.aborted) throw new DOMException('The operation was aborted', 'AbortError');

    if (
      !Number.isSafeInteger(startFrame) ||
      startFrame < 0 ||
      !Number.isSafeInteger(frameCount) ||
      frameCount <= 0 ||
      startFrame > Number.MAX_SAFE_INTEGER - frameCount
    ) {
      throw new RangeError('Invalid PCM read range');
    }

    // Clip reads at EOF and return empty channels when the requested start is beyond it.
    const endFrame = Math.min(startFrame + frameCount, totalFrames);
    return {
      startFrame,
      frameCount: Math.max(0, endFrame - startFrame),
      // subarray is a borrowed view. Constructing a typed array copies the requested samples.
      channels: channels.map((channel) => new Samples(channel.subarray(startFrame, endFrame))),
    };
  };
}

/**
 * Wrap in-memory PCM in a seekable source. Keep the borrowed signal stable
 * for the source's lifetime. Each read returns fresh channel buffers.
 */
export function createPcmSource<T extends PcmSignal>(signal: T): Extract<AudioSource, { precision: T['precision'] }>;
export function createPcmSource(signal: PcmSignal): AudioSource {
  validatePcm(signal);

  const { sampleRate, sampleUnit, channelLabels, channels, frameCount, precision } = signal;
  const format = {
    sampleRate,
    sampleUnit,
    channelLabels,
    channelCount: channels.length,
    frameCount,
  };

  if (precision === 'float32') {
    return { ...format, precision, seekable: true, read: createReader(channels, frameCount, Float32Array) };
  }

  return { ...format, precision, seekable: true, read: createReader(channels, frameCount, Float64Array) };
}
