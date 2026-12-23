/** @file Planar PCM data contracts and validation. */

/** Supported planar PCM channel buffer types. */
export type PcmSamples = Float32Array | Float64Array;
/** Storage precision for PCM and numerical result buffers. */
export type Precision = 'float32' | 'float64';

interface PcmFormat {
  readonly sampleRate: number;
  readonly channelLabels?: readonly string[];
  /** Caller-provided amplitude unit, or null when unspecified. */
  readonly sampleUnit: string | null;
}

interface PcmSignalData<T extends PcmSamples> extends PcmFormat {
  readonly channels: readonly T[];
  readonly frameCount: number;
}

/** Decoded PCM with one typed array per channel, each containing `frameCount` samples. */
export type PcmSignal =
  | (PcmSignalData<Float32Array> & { readonly precision: 'float32' })
  | (PcmSignalData<Float64Array> & { readonly precision: 'float64' });

/** PCM buffers owned by the caller after a successful source read. */
export interface AudioChunk<T extends PcmSamples> {
  readonly startFrame: number;
  readonly frameCount: number;
  readonly channels: readonly T[];
}

interface AudioSourceData<T extends PcmSamples> extends PcmFormat {
  readonly channelCount: number;
  readonly frameCount: number | null;
  readonly seekable: boolean;
  /**
   * Read all channels over a half-open range of absolute sample frames. A short read signals EOF.
   * Aborting an active sequential read requires opening a new source before reading again.
   */
  read(
    startFrame: number,
    frameCount: number,
    signal?: AbortSignal,
  ): Promise<AudioChunk<T>>;
}

/** Range-read contract for PCM providers. A null frame count represents unknown length. */
export type AudioSource =
  | (AudioSourceData<Float32Array> & { readonly precision: 'float32' })
  | (AudioSourceData<Float64Array> & { readonly precision: 'float64' });

/** Validate range-readable source metadata without reading sample buffers. */
export function validateAudioSource(source: AudioSource): void {
  if (
    !source ||
    typeof source !== 'object' ||
    typeof source.read !== 'function' ||
    typeof source.seekable !== 'boolean'
  ) {
    throw new TypeError('Expected an audio source');
  }

  if (
    !Number.isFinite(source.sampleRate) ||
    source.sampleRate <= 0 ||
    !Number.isSafeInteger(source.channelCount) ||
    source.channelCount < 1 ||
    (source.frameCount !== null &&
      (!Number.isSafeInteger(source.frameCount) || source.frameCount < 0))
  ) {
    throw new RangeError('Invalid audio source dimensions');
  }

  if (
    (source.precision !== 'float32' && source.precision !== 'float64') ||
    (source.sampleUnit !== null && typeof source.sampleUnit !== 'string')
  ) {
    throw new TypeError('Invalid audio source format');
  }

  if (
    source.channelLabels !== undefined &&
    (!Array.isArray(source.channelLabels) ||
      source.channelLabels.length !== source.channelCount ||
      Array.from(source.channelLabels).some((label) => typeof label !== 'string'))
  ) {
    throw new TypeError('Invalid audio source channel labels');
  }
}

/** Snapshot source metadata and retain the provider as the receiver for reads. */
export function snapshotAudioSource(source: AudioSource): AudioSource {
  if (!source || typeof source !== 'object') {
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
    read,
  } = source;
  const snapshot = {
    sampleRate,
    sampleUnit,
    channelCount,
    frameCount,
    channelLabels,
    precision,
    seekable,
    read,
  } as AudioSource;
  validateAudioSource(snapshot);

  return {
    ...snapshot,
    channelLabels: channelLabels?.slice(),
    read: read.bind(source),
  } as AudioSource;
}

/** Check a read's range and channel count without examining its samples. */
export function hasAudioChunkShape(
  chunk: AudioChunk<PcmSamples> | null | undefined,
  startFrame: number,
  maxFrameCount: number,
  channelCount: number,
): chunk is AudioChunk<PcmSamples> {
  return (
    !!chunk &&
    chunk.startFrame === startFrame &&
    Number.isSafeInteger(chunk.frameCount) &&
    chunk.frameCount >= 0 &&
    chunk.frameCount <= maxFrameCount &&
    Array.isArray(chunk.channels) &&
    chunk.channels.length === channelCount
  );
}

/** Check planar buffer types and lengths without scanning sample values. */
export function hasAudioChunkChannels(
  chunk: AudioChunk<PcmSamples>,
  precision: Precision,
): boolean {
  for (const channel of chunk.channels) {
    if (!matchesPrecision(channel, precision) || channel.length !== chunk.frameCount)
      return false;
  }

  return true;
}

const typedArrayTag = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag,
)?.get;

/** Identify Float32 and Float64 value buffers, including those from another browser realm. */
export function matchesPrecision(
  channel: unknown,
  precision: Precision,
): channel is PcmSamples {
  // The intrinsic getter reads the view's element kind across realms and ignores custom display tags.
  if (!ArrayBuffer.isView(channel) || typedArrayTag === undefined) return false;

  if (precision !== 'float32' && precision !== 'float64') return false;

  return (
    typedArrayTag.call(channel) ===
    (precision === 'float32' ? 'Float32Array' : 'Float64Array')
  );
}

/** Check PCM format, channel layout, and sample values without copying PCM. */
export function validatePcm(input: PcmSignal): void {
  const { sampleRate, frameCount, channels, precision, channelLabels, sampleUnit } =
    input;

  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError('sampleRate must be a positive finite number');
  }

  if (!Number.isSafeInteger(frameCount) || frameCount < 0) {
    throw new RangeError('PCM frameCount must be a nonnegative safe integer');
  }

  if (!Array.isArray(channels) || channels.length === 0) {
    throw new TypeError('PCM must contain at least one channel');
  }

  if (precision !== 'float32' && precision !== 'float64') {
    throw new TypeError('PCM precision must be float32 or float64');
  }

  if (sampleUnit !== null && typeof sampleUnit !== 'string') {
    throw new TypeError('sampleUnit must be a string or null');
  }

  if (channelLabels !== undefined) {
    if (!Array.isArray(channelLabels) || channelLabels.length !== channels.length) {
      throw new RangeError('channelLabels must match the channel count');
    }

    for (const label of channelLabels) {
      if (typeof label !== 'string')
        throw new TypeError('Channel labels must be strings');
    }
  }

  for (const channel of channels) {
    if (!matchesPrecision(channel, precision)) {
      throw new TypeError('PCM channel arrays must match the declared precision');
    }

    // A frame contains one sample from each channel, so planar buffers share the same length.
    if (channel.length !== frameCount) {
      throw new RangeError('PCM channel lengths must match frameCount');
    }

    for (let i = 0; i < channel.length; i++) {
      if (!Number.isFinite(channel[i]))
        throw new RangeError('PCM samples must be finite');
    }
  }
}
