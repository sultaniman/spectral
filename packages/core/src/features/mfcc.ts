/** @file Mel-frequency cepstral coefficient computation. */

import { hasSafeFrameShape, hasValidMelCoordinates } from '../results/validation.js';
import { copyChannelLabels } from '../results/metadata.js';
import type { RealChannelValues } from '../results/types.js';
import { validateMelBandCount } from '../mel/filter-bank.js';
import { matchesPrecision, type PcmSamples } from '../pcm.js';
import type { MelDecibelSpectrogramResult } from '../stft/decibels.js';
import { checkOutputSize, createRealChannelValues } from '../buffers.js';
import type { StftExecutionOptions } from '../stft/types.js';

/** Settings for the cepstral coefficient projection. */
export interface MfccOptions {
  readonly coefficientCount: number;
}

/** Frame-major cepstral coefficients and their transform metadata. */
export type MfccResult = {
  readonly transform: 'mfcc';
  readonly quantity: 'cepstral-coefficient';
  readonly valueUnit: null;
  readonly layout: 'frame-major';
  readonly sampleRate: number;
  readonly channelLabels?: readonly string[];
  readonly shape: { readonly frameCount: number; readonly coefficientCount: number };
  readonly axes: {
    readonly time: MelDecibelSpectrogramResult['axes']['time'];
    readonly coefficient: { readonly start: 0; readonly step: 1; readonly unit: 'index' };
  };
  readonly configuration: {
    readonly stft: MelDecibelSpectrogramResult['configuration']['stft'];
    readonly mel: MelDecibelSpectrogramResult['configuration']['mel'];
    readonly decibel: MelDecibelSpectrogramResult['decibel'];
    readonly mfcc: {
      readonly coefficientCount: number;
      readonly dctType: 2;
      readonly normalization: 'ortho';
    };
  };
} & RealChannelValues;

/** Validate the input shape, coordinates, and values required by this transform. */
function validateSource(result: MelDecibelSpectrogramResult): void {
  if (
    !result ||
    result.transform !== 'mel-spectrogram' ||
    result.layout !== 'frame-major' ||
    result.quantity !== 'decibels' ||
    result.valueUnit !== 'dB' ||
    result.decibel?.sourceQuantity !== 'power'
  ) {
    throw new TypeError('Expected a Mel power decibel spectrogram');
  }

  if (result.precision !== 'float32' && result.precision !== 'float64') {
    throw new TypeError('Invalid precision');
  }

  const { frameCount, binCount } = result.shape;
  validateMelBandCount(binCount);
  if (
    !hasSafeFrameShape(frameCount, binCount) ||
    result.configuration.mel.bandCount !== binCount
  ) {
    throw new RangeError('Invalid shape');
  }

  if (
    !Number.isFinite(result.decibel.reference) ||
    result.decibel.reference <= 0 ||
    !Number.isFinite(result.decibel.floorDb) ||
    result.decibel.floorDb > 0
  ) {
    throw new RangeError('Invalid decibel configuration');
  }

  if (
    result.precision === 'float32' &&
    !Number.isFinite(Math.fround(result.decibel.floorDb))
  ) {
    throw new RangeError('floorDb is not finite in float32');
  }

  const time = result.axes.time;
  if (
    !Number.isFinite(time.start) ||
    !Number.isFinite(time.step) ||
    time.step <= 0 ||
    time.unit !== 'seconds'
  ) {
    throw new RangeError('Invalid time axis');
  }

  if (!hasValidMelCoordinates(result.axes.frequency, result.filterPointsHz, binCount)) {
    throw new RangeError('Invalid Mel frequency coordinates');
  }

  if (!Array.isArray(result.channels) || result.channels.length === 0) {
    throw new TypeError('Invalid channels');
  }

  for (const channel of result.channels) {
    if (!matchesPrecision(channel, result.precision)) {
      throw new TypeError('Invalid channel precision');
    }

    if (channel.length !== frameCount * binCount) {
      throw new RangeError('Invalid channel length');
    }

    for (const value of channel) {
      if (!Number.isFinite(value)) {
        throw new RangeError('Nonfinite input');
      }
    }
  }
}

/** Apply the cepstral projection to each Mel frame and channel. */
function calculateCoefficients<T extends PcmSamples>(
  result: MelDecibelSpectrogramResult,
  coefficientCount: number,
  allocate: (length: number) => T,
): T[] {
  const { frameCount, binCount } = result.shape;
  const channels = result.channels.map(() => allocate(frameCount * coefficientCount));
  if (frameCount === 0) {
    return channels;
  }

  // Build one DCT-II basis row at a time and reuse it across frames and channels.
  const weights = new Float64Array(binCount);

  for (
    let coefficientIndex = 0;
    coefficientIndex < coefficientCount;
    coefficientIndex++
  ) {
    // Orthonormal DCT-II scales the constant basis by 1/sqrt(N) and the others by sqrt(2/N).
    const scale = Math.sqrt((coefficientIndex === 0 ? 1 : 2) / binCount);
    if (coefficientIndex === 0) {
      weights.fill(scale);
    } else {
      // DCT-II evaluates each cosine at a half-sample offset in the Mel band index.
      for (let bandIndex = 0; bandIndex < binCount; bandIndex++) {
        weights[bandIndex] =
          scale * Math.cos((Math.PI / binCount) * (bandIndex + 0.5) * coefficientIndex);
      }
    }

    for (let channelIndex = 0; channelIndex < channels.length; channelIndex++) {
      const inputChannel = result.channels[channelIndex];
      const outputChannel = channels[channelIndex];

      // Project each log-Mel frame onto the current basis to obtain one cepstral coefficient.
      for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
        const frameOffset = frameIndex * binCount;
        let sum = 0;

        for (let bandIndex = 0; bandIndex < binCount; bandIndex++) {
          sum += inputChannel[frameOffset + bandIndex] * weights[bandIndex];
        }

        const index = frameIndex * coefficientCount + coefficientIndex;
        outputChannel[index] = sum;
        if (!Number.isFinite(outputChannel[index])) {
          throw new RangeError('MFCC value is not finite in the requested precision');
        }
      }
    }
  }

  return channels;
}

/**
 * Compute orthonormal DCT-II coefficients from a Mel power spectrogram in decibels.
 * @see https://docs.scipy.org/doc/scipy/reference/generated/scipy.fft.dct.html DCT type II with orthonormal scaling.
 */
export function mfcc(
  result: Extract<MelDecibelSpectrogramResult, { precision: 'float32' }>,
  options: MfccOptions,
  execution?: StftExecutionOptions,
): Extract<MfccResult, { precision: 'float32' }>;
/** Compute cepstral coefficients from Mel power in decibels preserving Float64 precision. */
export function mfcc(
  result: Extract<MelDecibelSpectrogramResult, { precision: 'float64' }>,
  options: MfccOptions,
  execution?: StftExecutionOptions,
): Extract<MfccResult, { precision: 'float64' }>;
/** Compute cepstral coefficients from Mel power in decibels preserving input precision. */
export function mfcc(
  result: MelDecibelSpectrogramResult,
  options: MfccOptions,
  execution?: StftExecutionOptions,
): MfccResult;
/** Compute cepstral coefficients from Mel power in decibels preserving input precision. */
export function mfcc(
  result: MelDecibelSpectrogramResult,
  options: MfccOptions,
  execution?: StftExecutionOptions,
): MfccResult {
  validateSource(result);
  const { frameCount, binCount } = result.shape;
  const coefficientCount = options?.coefficientCount;
  // Retain a prefix of the DCT coefficients, with at most one coefficient per input Mel band.
  if (
    !Number.isSafeInteger(coefficientCount) ||
    coefficientCount < 1 ||
    coefficientCount > binCount
  ) {
    throw new RangeError('Invalid coefficient count');
  }

  checkOutputSize(
    frameCount,
    coefficientCount,
    result.channels.length,
    result.precision,
    execution,
    1,
  );

  const metadata = {
    transform: 'mfcc' as const,
    quantity: 'cepstral-coefficient' as const,
    valueUnit: null,
    layout: 'frame-major' as const,
    sampleRate: result.sampleRate,
    ...copyChannelLabels(result.channelLabels),
    shape: { frameCount, coefficientCount },
    axes: {
      time: { ...result.axes.time },
      // Cepstral coefficients describe cosine components across Mel bands and have an index axis.
      coefficient: { start: 0 as const, step: 1 as const, unit: 'index' as const },
    },
    configuration: {
      stft: { ...result.configuration.stft },
      mel: { ...result.configuration.mel },
      decibel: { ...result.decibel },
      mfcc: { coefficientCount, dctType: 2 as const, normalization: 'ortho' as const },
    },
  };
  return {
    ...metadata,
    ...createRealChannelValues(result.precision, (allocate) =>
      calculateCoefficients(result, coefficientCount, allocate),
    ),
  };
}
