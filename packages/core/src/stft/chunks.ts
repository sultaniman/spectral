/** @file Bounded source reads and incremental STFT analysis. */

import { checkOutputSize } from '../buffers.js';
import {
  matchesPrecision,
  type AudioSource,
  type PcmSamples,
  type PcmSignal,
} from '../pcm.js';
import { stftBlock, validateStftOptions } from './stft.js';
import type { StftBlock, StftChunk, StftExecutionOptions, StftOptions } from './types.js';

const defaultFramesPerChunk = 256;
const defaultMaxReadFrames = 65536;
const defaultMaxInputBytes = 64 * 1024 * 1024;

/** Source-read and output limits for incremental STFT analysis. */
export interface ChunkedStftOptions extends StftExecutionOptions {
  /** Maximum analysis frames per result tile. Default: 256. */
  readonly framesPerChunk?: number;
  /** Maximum sample frames per provider read. Default: 65,536. */
  readonly maxReadFrames?: number;
  /** Limit on the PCM value buffers in an individual block. Default: 64 MiB. */
  readonly maxInputBytes?: number;
  readonly signal?: AbortSignal;
  /** Inclusive global STFT frame index. Nonzero starts require a seekable source. */
  readonly startFrame?: number;
  /** Exclusive global STFT frame index. When omitted, compute through EOF. */
  readonly endFrame?: number;
}

/** Require a safe integer at or above the given lower bound. */
function integer(value: number, name: string, minimum: number): void {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError(`${name} must be a safe integer >= ${minimum}`);
  }
}

/** Snapshot metadata, including providers whose properties are class getters. */
function sourceSnapshot(source: AudioSource): AudioSource {
  if (
    !source ||
    typeof source.read !== 'function' ||
    typeof source.seekable !== 'boolean'
  ) {
    throw new TypeError('Expected an audio source');
  }

  const {
    sampleRate,
    sampleUnit,
    channelCount,
    frameCount,
    channelLabels,
    precision,
    seekable,
  } = source;
  integer(channelCount, 'channelCount', 1);
  if (frameCount !== null) {
    integer(frameCount, 'source frameCount', 0);
  }

  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError('sampleRate must be a positive finite number');
  }

  if (
    (precision !== 'float32' && precision !== 'float64') ||
    (sampleUnit !== null && typeof sampleUnit !== 'string')
  ) {
    throw new TypeError('Invalid audio source format');
  }

  if (
    channelLabels !== undefined &&
    (!Array.isArray(channelLabels) ||
      channelLabels.length !== channelCount ||
      Array.from(channelLabels).some((label) => typeof label !== 'string'))
  ) {
    throw new TypeError('Invalid audio source channel labels');
  }

  return {
    sampleRate,
    sampleUnit,
    channelCount,
    frameCount,
    channelLabels: channelLabels?.slice(),
    precision,
    seekable,
    read: source.read.bind(source),
  } as AudioSource;
}

/** Read bounded, caller-owned PCM blocks with the right-hand window halo. */
export async function* readStftBlocks(
  source: AudioSource,
  options: StftOptions,
  execution: ChunkedStftOptions = {},
): AsyncGenerator<StftBlock, void, unknown> {
  options = { ...options };
  const {
    framesPerChunk = defaultFramesPerChunk,
    maxReadFrames = defaultMaxReadFrames,
    maxInputBytes = defaultMaxInputBytes,
    maxOutputBytes,
    signal,
    startFrame = 0,
    endFrame = Number.MAX_SAFE_INTEGER,
  } = execution;
  signal?.throwIfAborted();
  source = sourceSnapshot(source);
  validateStftOptions(options);
  integer(framesPerChunk, 'framesPerChunk', 1);
  integer(maxReadFrames, 'maxReadFrames', 1);
  integer(maxInputBytes, 'maxInputBytes', 1);
  integer(startFrame, 'startFrame', 0);
  integer(endFrame, 'endFrame', 0);

  if (endFrame < startFrame) {
    throw new RangeError('endFrame must not precede startFrame');
  }

  if (startFrame !== 0 && !source.seekable) {
    throw new RangeError('nonzero startFrame requires a seekable source');
  }

  const { hopSize, windowLength, fftSize, precision } = options;
  let offset = startFrame * hopSize;
  integer(offset, 'sample offset', 0);
  const availableFrames =
    source.frameCount === null
      ? framesPerChunk
      : Math.max(0, Math.ceil((source.frameCount - offset) / hopSize));
  const tileFrames = Math.min(framesPerChunk, endFrame - startFrame, availableFrames);
  checkOutputSize(
    tileFrames,
    fftSize / 2 + 1,
    source.channelCount,
    precision,
    { maxOutputBytes },
    2,
  );

  if (tileFrames === 0) {
    return;
  }

  const capacity = Math.min(
    windowLength + (tileFrames - 1) * hopSize,
    source.frameCount === null ? Number.MAX_SAFE_INTEGER : source.frameCount - offset,
  );
  integer(capacity, 'input block length', 1);
  const Samples = source.precision === 'float32' ? Float32Array : Float64Array;
  const blockBytes = capacity * source.channelCount * Samples.BYTES_PER_ELEMENT;
  if (!Number.isSafeInteger(blockBytes) || blockBytes > maxInputBytes) {
    throw new RangeError('input block exceeds maxInputBytes');
  }

  let frame = startFrame;
  const buffered: PcmSamples[] = Array.from(
    { length: source.channelCount },
    () => new Samples(capacity),
  );
  let bufferedLength = 0;
  let eof = false;

  while (frame < endFrame) {
    signal?.throwIfAborted();
    const count = Math.min(tileFrames, endFrame - frame);
    // Include the complete window of the last requested frame, even at the range boundary.
    const needed = Math.min(windowLength + (count - 1) * hopSize, capacity);

    while (bufferedLength < needed && !eof) {
      signal?.throwIfAborted();
      const readStart = offset + bufferedLength;
      integer(readStart, 'sample offset', 0);
      let requested = Math.min(maxReadFrames, needed - bufferedLength);

      if (source.frameCount !== null) {
        requested = Math.min(requested, source.frameCount - readStart);
      }

      integer(readStart + requested, 'read end', 0);
      const chunk = await source.read(readStart, requested, signal);
      signal?.throwIfAborted();

      if (
        !chunk ||
        chunk.startFrame !== readStart ||
        !Number.isSafeInteger(chunk.frameCount) ||
        chunk.frameCount < 0 ||
        chunk.frameCount > requested ||
        !Array.isArray(chunk.channels) ||
        chunk.channels.length !== source.channelCount
      ) {
        throw new RangeError('Invalid audio chunk');
      }

      if (source.frameCount !== null && chunk.frameCount !== requested) {
        throw new RangeError('Audio source ended before declared frameCount');
      }

      for (let index = 0; index < buffered.length; index++) {
        const channel = chunk.channels[index];
        if (
          !matchesPrecision(channel, source.precision) ||
          channel.length !== chunk.frameCount
        ) {
          throw new TypeError('Invalid audio chunk channels');
        }

        for (const sample of channel) {
          if (!Number.isFinite(sample)) {
            throw new RangeError('PCM samples must be finite');
          }
        }

        buffered[index].set(channel, bufferedLength);
      }

      bufferedLength += chunk.frameCount;
      eof =
        chunk.frameCount < requested ||
        (source.frameCount !== null &&
          readStart + chunk.frameCount === source.frameCount);
    }

    // At EOF there may be several partial windows, including windows starting in retained overlap.
    const actualCount = Math.min(count, Math.ceil(bufferedLength / hopSize));
    if (actualCount === 0) {
      break;
    }

    const pcm = {
      sampleRate: source.sampleRate,
      sampleUnit: source.sampleUnit,
      channelLabels: source.channelLabels?.slice(),
      precision: source.precision,
      frameCount: bufferedLength,
      channels: buffered.map((channel) => channel.slice(0, bufferedLength)),
    } as PcmSignal;
    signal?.throwIfAborted();
    yield { startFrame: frame, frameCount: actualCount, pcm };

    const advance = actualCount * hopSize;
    frame += actualCount;
    integer(frame, 'STFT frame offset', 0);
    if (frame >= endFrame || (eof && advance >= bufferedLength)) {
      break;
    }

    offset += advance;
    integer(offset, 'sample offset', 0);
    const consumed = Math.min(advance, bufferedLength);

    // Preserve the tail in-place, ready to receive only the next unread samples.
    for (const channel of buffered) {
      channel.copyWithin(0, consumed, bufferedLength);
    }

    bufferedLength -= consumed;
  }
}

/** Compute one bounded STFT tile at a time, yielding to the event loop between tiles. */
export async function* stftChunks(
  source: AudioSource,
  options: StftOptions,
  execution: ChunkedStftOptions = {},
): AsyncGenerator<StftChunk, void, unknown> {
  const settings = { ...options };
  const limits = { ...execution };

  for await (const block of readStftBlocks(source, settings, limits)) {
    limits.signal?.throwIfAborted();
    const result = stftBlock(block, settings, limits);
    limits.signal?.throwIfAborted();
    yield { startFrame: block.startFrame, result };

    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    limits.signal?.throwIfAborted();
  }
}
