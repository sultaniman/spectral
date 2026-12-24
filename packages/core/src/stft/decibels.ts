/** @file Decibel projection of linear and Mel spectrograms. */

import { hasValidMelCoordinates } from '../results/validation.js';
import type { RealChannelValues } from '../results/types.js';
import { validateMelBandCount } from '../mel/filter-bank.js';
import { copyMelMetadata, type MelSpectrogramResult } from '../mel/spectrogram.js';
import { matchesPrecision, type PcmSamples } from '../pcm.js';
import { checkOutputSize, createRealChannelValues } from '../buffers.js';
import {
  createDecibelConverter,
  validateDecibelOptions,
  type DecibelOptions,
} from '../dsp/decibel.js';
import { copySpectrogramMetadata, type SpectrogramResult } from './spectrogram.js';
import type { StftExecutionOptions } from './types.js';

export type { DecibelOptions } from '../dsp/decibel.js';

/** Linear-frequency spectrogram converted to decibels. */
export type DecibelSpectrogramResult = Omit<
  SpectrogramResult,
  'quantity' | 'valueUnit' | 'precision' | 'channels'
> & {
  readonly quantity: 'decibels';
  readonly valueUnit: 'dB';
  readonly decibel: {
    readonly sourceQuantity: 'magnitude' | 'power';
    readonly reference: number;
    readonly referenceUnit: string | null;
    readonly floorDb: number;
  };
} & RealChannelValues;

/** Mel-frequency spectrogram converted to decibels. */
export type MelDecibelSpectrogramResult = Omit<
  MelSpectrogramResult,
  'quantity' | 'valueUnit' | 'precision' | 'channels'
> &
  Pick<DecibelSpectrogramResult, 'quantity' | 'valueUnit' | 'decibel'> &
  RealChannelValues;

type Source = SpectrogramResult | MelSpectrogramResult;

/** Allocate and convert each channel while preserving requested precision. */
function convertChannels<T extends PcmSamples>(
  result: Source,
  options: DecibelOptions,
  coefficientCount: number,
  allocate: (length: number) => T,
): T[] {
  const convert = createDecibelConverter(result.quantity, options);

  return result.channels.map((channel) => {
    const output = allocate(coefficientCount);

    for (let index = 0; index < coefficientCount; index++) {
      output[index] = convert(channel[index]);
    }

    return output;
  });
}

/** Validate options against the supported calculation contract. */
function validateOptions(options: DecibelOptions, result: Source): void {
  validateDecibelOptions(options);

  if (result.precision === 'float32' && !Number.isFinite(Math.fround(options.floorDb))) {
    throw new RangeError('floorDb is not finite in float32');
  }
}

/** Validate the input shape, coordinates, and values required by this transform. */
function validateSource(result: Source): number {
  if (
    (result.transform !== 'stft' && result.transform !== 'mel-spectrogram') ||
    result.layout !== 'frame-major' ||
    (result.quantity !== 'magnitude' && result.quantity !== 'power') ||
    (result.transform === 'mel-spectrogram' && result.quantity !== 'power')
  ) {
    throw new TypeError('Expected a frame-major magnitude or power spectrogram');
  }

  if (result.precision !== 'float32' && result.precision !== 'float64') {
    throw new TypeError('Invalid spectrogram precision');
  }

  const { frameCount, binCount } = result.shape;
  const coefficientCount = frameCount * binCount;
  if (
    !Number.isSafeInteger(frameCount) ||
    frameCount < 0 ||
    !Number.isSafeInteger(binCount) ||
    binCount < 1 ||
    !Number.isSafeInteger(coefficientCount)
  ) {
    throw new RangeError('Invalid spectrogram shape');
  }

  if (!Array.isArray(result.channels) || result.channels.length === 0) {
    throw new TypeError('Spectrogram channels must be a nonempty array');
  }

  if (result.transform === 'mel-spectrogram') {
    validateMelBandCount(binCount);
    const frequency = result.axes.frequency;
    if (!hasValidMelCoordinates(frequency, result.filterPointsHz, binCount)) {
      throw new RangeError('Invalid Mel frequency coordinates');
    }
  }

  for (const channel of result.channels) {
    if (!matchesPrecision(channel, result.precision)) {
      throw new TypeError('Invalid spectrogram channel precision');
    }

    if (channel.length !== coefficientCount) {
      throw new RangeError('Invalid spectrogram channel length');
    }
  }

  return coefficientCount;
}

/** Convert magnitude or power to decibels relative to an explicit reference. */
export function decibelSpectrogram(
  result: Extract<MelSpectrogramResult, { precision: 'float32' }>,
  options: DecibelOptions,
  execution?: StftExecutionOptions,
): Extract<MelDecibelSpectrogramResult, { precision: 'float32' }>;
/** Convert the spectrogram to decibels relative to the reference preserving Float64 precision. */
export function decibelSpectrogram(
  result: Extract<MelSpectrogramResult, { precision: 'float64' }>,
  options: DecibelOptions,
  execution?: StftExecutionOptions,
): Extract<MelDecibelSpectrogramResult, { precision: 'float64' }>;
/** Convert the spectrogram to decibels relative to the reference preserving input precision. */
export function decibelSpectrogram(
  result: MelSpectrogramResult,
  options: DecibelOptions,
  execution?: StftExecutionOptions,
): MelDecibelSpectrogramResult;
/** Convert the spectrogram to decibels relative to the reference preserving input precision. */
export function decibelSpectrogram(
  result: Extract<SpectrogramResult, { precision: 'float32' }>,
  options: DecibelOptions,
  execution?: StftExecutionOptions,
): Extract<DecibelSpectrogramResult, { precision: 'float32' }>;
/** Convert the spectrogram to decibels relative to the reference preserving Float64 precision. */
export function decibelSpectrogram(
  result: Extract<SpectrogramResult, { precision: 'float64' }>,
  options: DecibelOptions,
  execution?: StftExecutionOptions,
): Extract<DecibelSpectrogramResult, { precision: 'float64' }>;
/** Convert the spectrogram to decibels relative to the reference preserving input precision. */
export function decibelSpectrogram(
  result: SpectrogramResult,
  options: DecibelOptions,
  execution?: StftExecutionOptions,
): DecibelSpectrogramResult;
/** Convert the spectrogram to decibels relative to the reference preserving input precision. */
export function decibelSpectrogram(
  result: Source,
  options: DecibelOptions,
  execution?: StftExecutionOptions,
): DecibelSpectrogramResult | MelDecibelSpectrogramResult;
/** Convert the spectrogram to decibels relative to the reference preserving input precision. */
export function decibelSpectrogram(
  result: Source,
  options: DecibelOptions,
  execution?: StftExecutionOptions,
): DecibelSpectrogramResult | MelDecibelSpectrogramResult {
  validateOptions(options, result);
  const coefficientCount = validateSource(result);
  const { frameCount, binCount } = result.shape;

  checkOutputSize(
    frameCount,
    binCount,
    result.channels.length,
    result.precision,
    execution,
    1,
  );

  const metadata = {
    ...(result.transform === 'stft'
      ? copySpectrogramMetadata(result)
      : copyMelMetadata(result)),
    quantity: 'decibels' as const,
    valueUnit: 'dB' as const,
    // The reference and original quantity define how each dB value was calculated.
    decibel: {
      sourceQuantity: result.quantity,
      reference: options.reference,
      referenceUnit: result.valueUnit,
      floorDb: options.floorDb,
    },
  };
  return {
    ...metadata,
    ...createRealChannelValues(result.precision, (allocate) =>
      convertChannels(result, options, coefficientCount, allocate),
    ),
  };
}
