/** @file Frame-wise centroid, bandwidth, rolloff, and flux features. */

import {
  hasSafeFrameShape,
  hasValidFftCoordinates,
  validateNonnegativeSpectrogramChannel,
} from '../results/validation.js';
import type { PcmSamples } from '../pcm.js';
import type { SpectrogramResult } from '../stft/spectrogram.js';
import type { StftExecutionOptions } from '../stft/types.js';
import {
  calculateFrameSeries,
  frameFeatureMetadata,
  type FrameFeatureMetadata,
  type FrameFeatureResult,
} from './frame-series.js';

/** Cumulative power fraction used to select the rolloff bin. */
export interface SpectralRolloffOptions {
  readonly fraction: number;
}

type SpectralMetadata<Transform, Quantity, Unit, Feature> = FrameFeatureMetadata & {
  readonly transform: Transform;
  readonly quantity: Quantity;
  readonly valueUnit: Unit;
  readonly configuration: {
    readonly stft: SpectrogramResult['configuration'];
    readonly feature: Feature;
  };
};

/** Magnitude-weighted mean frequency per frame. */
export type SpectralCentroidResult = FrameFeatureResult<
  SpectralMetadata<
    'spectral-centroid',
    'frequency',
    'hertz',
    { readonly weighting: 'magnitude' }
  >
>;

/** Magnitude-weighted frequency spread per frame. */
export type SpectralBandwidthResult = FrameFeatureResult<
  SpectralMetadata<
    'spectral-bandwidth',
    'frequency',
    'hertz',
    { readonly weighting: 'magnitude'; readonly order: 2 }
  >
>;

/** Frequency at the requested cumulative power fraction per frame. */
export type SpectralRolloffResult = FrameFeatureResult<
  SpectralMetadata<
    'spectral-rolloff',
    'frequency',
    'hertz',
    { readonly weighting: 'power'; readonly fraction: number }
  >
>;

/** Magnitude change between adjacent frames. */
export type SpectralFluxResult = FrameFeatureResult<
  SpectralMetadata<
    'spectral-flux',
    'spectral-flux',
    string | null,
    { readonly weighting: 'magnitude'; readonly norm: 'l2'; readonly firstFrame: 'zero' }
  >
>;

/** Validate the input shape, coordinates, and values required by this transform. */
function validateSource(
  result: SpectrogramResult,
  quantity: SpectrogramResult['quantity'],
): void {
  if (
    !result ||
    result.transform !== 'stft' ||
    result.layout !== 'frame-major' ||
    result.quantity !== quantity
  ) {
    throw new TypeError(`Expected a frame-major STFT ${quantity} spectrogram`);
  }

  if (result.precision !== 'float32' && result.precision !== 'float64') {
    throw new TypeError('Invalid precision');
  }

  const { frameCount, binCount } = result.shape;

  if (!hasSafeFrameShape(frameCount, binCount)) {
    throw new RangeError('Invalid spectrogram shape');
  }

  const { fftSize, hopSize } = result.configuration;
  const { time } = result.axes;

  // Bin-based frequency calculations require the original uniformly spaced one-sided FFT axis.
  if (!hasValidFftCoordinates(result, fftSize, binCount)) {
    throw new RangeError('Invalid FFT frequency axis');
  }

  if (
    !Number.isSafeInteger(hopSize) ||
    hopSize < 1 ||
    hopSize > fftSize ||
    !Number.isFinite(time.start) ||
    time.start < 0 ||
    !Number.isFinite(time.step) ||
    time.step <= 0 ||
    time.step !== hopSize / result.sampleRate ||
    !Number.isFinite(time.start + Math.max(0, frameCount - 1) * time.step) ||
    time.unit !== 'seconds'
  ) {
    throw new RangeError('Invalid STFT time axis');
  }

  if (!Array.isArray(result.channels) || result.channels.length === 0) {
    throw new TypeError('Spectrogram must contain at least one channel');
  }

  if (result.valueUnit !== null && typeof result.valueUnit !== 'string') {
    throw new TypeError('Spectrogram valueUnit must be a string or null');
  }

  if (result.channelLabels !== undefined) {
    if (
      !Array.isArray(result.channelLabels) ||
      result.channelLabels.length !== result.channels.length
    ) {
      throw new RangeError('Channel labels must match the channel count');
    }

    for (const label of result.channelLabels) {
      if (typeof label !== 'string') {
        throw new TypeError('Channel labels must be strings');
      }
    }
  }

  for (const channel of result.channels) {
    validateNonnegativeSpectrogramChannel(
      channel,
      result.precision,
      frameCount * binCount,
    );
  }
}

/** Find the largest bin in a frame for stable normalized weighting. */
function frameMaximum(channel: PcmSamples, offset: number, binCount: number): number {
  let maximum = 0;

  for (let bin = 0; bin < binCount; bin++) {
    maximum = Math.max(maximum, channel[offset + bin]);
  }

  return maximum;
}

/** Calculate the magnitude-weighted mean bin index. */
function centroidBin(channel: PcmSamples, offset: number, binCount: number) {
  const scale = frameMaximum(channel, offset, binCount);
  if (scale === 0) {
    // Silence has no weighted mean frequency. Use zero as the feature convention.
    return { scale, total: 0, mean: 0 };
  }

  let total = 0;
  let weightedBins = 0;

  // Scaling by the largest weight preserves the mean without overflowing the weight sum.
  for (let bin = 0; bin < binCount; bin++) {
    const weight = channel[offset + bin] / scale;
    total += weight;
    weightedBins += bin * weight;
  }
  // Dividing the weighted bin sum by total magnitude gives the center in bin units.
  return { scale, total, mean: weightedBins / total };
}

/** Calculate the magnitude-weighted bin spread about the centroid. */
function bandwidthBin(channel: PcmSamples, offset: number, binCount: number): number {
  const { scale, total, mean } = centroidBin(channel, offset, binCount);

  if (total === 0) {
    return 0;
  }

  const rootScale = Math.sqrt(scale);
  let deviationNorm = 0;

  for (let bin = 0; bin < binCount; bin++) {
    // Take square roots before dividing so a tiny normalized weight can still contribute
    // to the representable standard deviation. hypot avoids squaring that term directly.
    const rootWeight = Math.sqrt(channel[offset + bin]) / rootScale;
    deviationNorm = Math.hypot(deviationNorm, rootWeight * (bin - mean));
  }

  return deviationNorm / Math.sqrt(total);
}

/** Find the first bin reaching the requested cumulative power fraction. */
function rolloffBin(
  channel: PcmSamples,
  offset: number,
  binCount: number,
  fraction: number,
): number {
  if (fraction === 1) {
    // Even power too small to affect the rounded sum must be included at fraction one.
    for (let bin = binCount - 1; bin >= 0; bin--) {
      if (channel[offset + bin] > 0) {
        return bin;
      }
    }

    return 0;
  }

  const maximum = frameMaximum(channel, offset, binCount);
  if (maximum === 0) {
    return 0;
  }

  // A power of two near the maximum keeps sums bounded without rounding each weight's mantissa.
  // Math.log2 can round the exponent of Number.MAX_VALUE up to 1024.
  const maxFiniteBinaryExponent = 1023;
  const scale = 2 ** Math.min(maxFiniteBinaryExponent, Math.floor(Math.log2(maximum)));
  let total = 0;

  for (let bin = 0; bin < binCount; bin++) {
    total += channel[offset + bin] / scale;
  }

  const threshold = fraction * total;
  let cumulative = 0;

  for (let bin = 0; bin < binCount; bin++) {
    cumulative += channel[offset + bin] / scale;
    if (cumulative >= threshold) {
      return bin;
    }
  }

  return binCount - 1;
}

/** Calculate the distance between adjacent magnitude frames. */
function fluxValue(channel: PcmSamples, offset: number, binCount: number): number {
  if (offset === 0) {
    // The first frame has no predecessor, so its flux is defined as zero.
    return 0;
  }

  // Accumulate the squared distances relative to their largest value to avoid overflow.
  let scale = 0;
  let squaredSum = 0;

  for (let bin = 0; bin < binCount; bin++) {
    const difference = Math.abs(channel[offset + bin] - channel[offset - binCount + bin]);
    if (difference > scale) {
      // Rescale the accumulated squared distances when a larger difference is found.
      const ratio = scale / difference;
      squaredSum = 1 + squaredSum * ratio * ratio;
      scale = difference;
    } else if (difference > 0) {
      const ratio = difference / scale;
      squaredSum += ratio * ratio;
    }
  }

  return scale * Math.sqrt(squaredSum);
}

/** Allocate and calculate one scalar spectral feature per frame. */
function calculateSpectralFeature<Unit extends string | null, Feature>(
  result: SpectrogramResult,
  sourceQuantity: SpectrogramResult['quantity'],
  valueUnit: Unit,
  feature: Feature,
  calculate: (
    channel: PcmSamples,
    offset: number,
    binCount: number,
    frequencyStep: number,
  ) => number,
  execution?: StftExecutionOptions,
  requiresOrigin = false,
) {
  validateSource(result, sourceQuantity);

  if (requiresOrigin && result.axes.time.start !== 0) {
    throw new RangeError(
      'Spectral flux requires a zero time origin until cross-tile previous-frame state is supported',
    );
  }

  const { frameCount, binCount } = result.shape;
  // Pass the starting offset of each frame and retain the original frame timeline.
  return {
    ...frameFeatureMetadata(
      result.sampleRate,
      frameCount,
      result.axes.time,
      valueUnit,
      result.channelLabels,
    ),
    configuration: { stft: { ...result.configuration }, feature },
    ...calculateFrameSeries(
      result.precision,
      frameCount,
      result.channels.length,
      (channelIndex, frameIndex) =>
        calculate(
          result.channels[channelIndex],
          frameIndex * binCount,
          binCount,
          result.axes.frequency.step,
        ),
      execution,
    ),
  };
}

/**
 * Compute the magnitude-weighted mean frequency for each frame, in hertz.
 * @see https://librosa.org/doc/0.11.0/generated/librosa.feature.spectral_centroid.html
 */
export function spectralCentroid(
  result: Extract<SpectrogramResult<'magnitude'>, { precision: 'float32' }>,
  execution?: StftExecutionOptions,
): Extract<SpectralCentroidResult, { precision: 'float32' }>;
/** Compute magnitude-weighted mean frequency per frame preserving Float64 precision. */
export function spectralCentroid(
  result: Extract<SpectrogramResult<'magnitude'>, { precision: 'float64' }>,
  execution?: StftExecutionOptions,
): Extract<SpectralCentroidResult, { precision: 'float64' }>;
/** Compute magnitude-weighted mean frequency per frame preserving input precision. */
export function spectralCentroid(
  result: SpectrogramResult<'magnitude'>,
  execution?: StftExecutionOptions,
): SpectralCentroidResult;
/** Compute magnitude-weighted mean frequency per frame preserving input precision. */
export function spectralCentroid(
  result: SpectrogramResult<'magnitude'>,
  execution?: StftExecutionOptions,
): SpectralCentroidResult {
  return {
    transform: 'spectral-centroid',
    quantity: 'frequency',
    ...calculateSpectralFeature(
      result,
      'magnitude',
      'hertz',
      { weighting: 'magnitude' } as const,
      (channel, offset, binCount, frequencyStep) =>
        centroidBin(channel, offset, binCount).mean * frequencyStep,
      execution,
    ),
  };
}

/**
 * Compute the magnitude-weighted standard deviation about each frame's centroid, in hertz.
 * @see https://librosa.org/doc/0.11.0/generated/librosa.feature.spectral_bandwidth.html Normalized bandwidth with order 2.
 */
export function spectralBandwidth(
  result: Extract<SpectrogramResult<'magnitude'>, { precision: 'float32' }>,
  execution?: StftExecutionOptions,
): Extract<SpectralBandwidthResult, { precision: 'float32' }>;
/** Compute magnitude-weighted frequency spread per frame preserving Float64 precision. */
export function spectralBandwidth(
  result: Extract<SpectrogramResult<'magnitude'>, { precision: 'float64' }>,
  execution?: StftExecutionOptions,
): Extract<SpectralBandwidthResult, { precision: 'float64' }>;
/** Compute magnitude-weighted frequency spread per frame preserving input precision. */
export function spectralBandwidth(
  result: SpectrogramResult<'magnitude'>,
  execution?: StftExecutionOptions,
): SpectralBandwidthResult;
/** Compute magnitude-weighted frequency spread per frame preserving input precision. */
export function spectralBandwidth(
  result: SpectrogramResult<'magnitude'>,
  execution?: StftExecutionOptions,
): SpectralBandwidthResult {
  return {
    transform: 'spectral-bandwidth',
    quantity: 'frequency',
    ...calculateSpectralFeature(
      result,
      'magnitude',
      'hertz',
      { weighting: 'magnitude', order: 2 } as const,
      (channel, offset, binCount, frequencyStep) =>
        bandwidthBin(channel, offset, binCount) * frequencyStep,
      execution,
    ),
  };
}

/**
 * Find the lowest bin reaching the requested cumulative power fraction in each frame.
 * @see https://librosa.org/doc/0.11.0/generated/librosa.feature.spectral_rolloff.html Cumulative spectral threshold.
 */
export function spectralRolloff(
  result: Extract<SpectrogramResult<'power'>, { precision: 'float32' }>,
  options: SpectralRolloffOptions,
  execution?: StftExecutionOptions,
): Extract<SpectralRolloffResult, { precision: 'float32' }>;
/** Find the cumulative power threshold frequency per frame preserving Float64 precision. */
export function spectralRolloff(
  result: Extract<SpectrogramResult<'power'>, { precision: 'float64' }>,
  options: SpectralRolloffOptions,
  execution?: StftExecutionOptions,
): Extract<SpectralRolloffResult, { precision: 'float64' }>;
/** Find the cumulative power threshold frequency per frame preserving input precision. */
export function spectralRolloff(
  result: SpectrogramResult<'power'>,
  options: SpectralRolloffOptions,
  execution?: StftExecutionOptions,
): SpectralRolloffResult;
/** Find the cumulative power threshold frequency per frame preserving input precision. */
export function spectralRolloff(
  result: SpectrogramResult<'power'>,
  options: SpectralRolloffOptions,
  execution?: StftExecutionOptions,
): SpectralRolloffResult {
  const fraction = options?.fraction;
  if (!Number.isFinite(fraction) || fraction <= 0 || fraction > 1) {
    throw new RangeError('Rolloff fraction must be greater than zero and at most one');
  }

  return {
    transform: 'spectral-rolloff',
    quantity: 'frequency',
    ...calculateSpectralFeature(
      result,
      'power',
      'hertz',
      { weighting: 'power', fraction } as const,
      (channel, offset, binCount, frequencyStep) =>
        rolloffBin(channel, offset, binCount, fraction) * frequencyStep,
      execution,
    ),
  };
}

/**
 * Compute the Euclidean distance between consecutive magnitude frames. The first value is zero.
 * @see https://essentia.upf.edu/reference/std_Flux.html L2 spectral difference without half rectification.
 */
export function spectralFlux(
  result: Extract<SpectrogramResult<'magnitude'>, { precision: 'float32' }>,
  execution?: StftExecutionOptions,
): Extract<SpectralFluxResult, { precision: 'float32' }>;
/** Compute the distance between successive magnitude frames preserving Float64 precision. */
export function spectralFlux(
  result: Extract<SpectrogramResult<'magnitude'>, { precision: 'float64' }>,
  execution?: StftExecutionOptions,
): Extract<SpectralFluxResult, { precision: 'float64' }>;
/** Compute the distance between successive magnitude frames preserving input precision. */
export function spectralFlux(
  result: SpectrogramResult<'magnitude'>,
  execution?: StftExecutionOptions,
): SpectralFluxResult;
/** Compute the distance between successive magnitude frames preserving input precision. */
export function spectralFlux(
  result: SpectrogramResult<'magnitude'>,
  execution?: StftExecutionOptions,
): SpectralFluxResult {
  return {
    transform: 'spectral-flux',
    quantity: 'spectral-flux',
    ...calculateSpectralFeature(
      result,
      'magnitude',
      result.valueUnit,
      { weighting: 'magnitude', norm: 'l2', firstFrame: 'zero' } as const,
      fluxValue,
      execution,
      true,
    ),
  };
}
