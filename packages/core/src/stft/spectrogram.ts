/** @file Magnitude and power projections of complex STFT results. */

import { copyChannelLabels } from '../results/metadata.js';
import type { RealChannelValues } from '../results/types.js';
import { matchesPrecision, type PcmSamples } from '../pcm.js';
import { checkOutputSize, createRealChannelValues } from '../buffers.js';
import type {
  Float32StftResult,
  Float64StftResult,
  StftExecutionOptions,
  StftResult,
  StftResultMetadata,
} from './types.js';

type SpectrogramQuantity = 'magnitude' | 'power';
type SpectrogramResultMetadata<Q extends SpectrogramQuantity> = Omit<
  StftResultMetadata,
  'quantity'
> & {
  readonly quantity: Q;
};
/** Frame-major nonnegative magnitude or power values with STFT metadata. */
export type SpectrogramResult<Q extends SpectrogramQuantity = SpectrogramQuantity> =
  SpectrogramResultMetadata<Q> & RealChannelValues;

/** Copy STFT metadata for a real-valued spectral projection. */
export function copySpectrogramMetadata(
  result: Pick<
    StftResultMetadata,
    | 'transform'
    | 'layout'
    | 'sampleRate'
    | 'channelLabels'
    | 'shape'
    | 'axes'
    | 'configuration'
  >,
) {
  // Keep nested metadata independently owned along with the converted value arrays.
  return {
    transform: result.transform,
    layout: result.layout,
    sampleRate: result.sampleRate,
    ...copyChannelLabels(result.channelLabels),
    shape: { ...result.shape },
    axes: { time: { ...result.axes.time }, frequency: { ...result.axes.frequency } },
    configuration: { ...result.configuration },
  };
}

/** Validate the input shape, coordinates, and values required by this transform. */
function validateSource(result: StftResult): number {
  if (
    result.transform !== 'stft' ||
    result.quantity !== 'complex-coefficient' ||
    result.layout !== 'frame-major'
  ) {
    throw new TypeError('Expected frame-major STFT coefficients');
  }

  if (result.precision !== 'float32' && result.precision !== 'float64') {
    throw new TypeError('STFT precision must be float32 or float64');
  }

  const { frameCount, binCount } = result.shape;

  if (
    !Number.isSafeInteger(frameCount) ||
    frameCount < 0 ||
    !Number.isSafeInteger(binCount) ||
    binCount < 1 ||
    !Number.isSafeInteger(frameCount * binCount)
  ) {
    throw new RangeError('Invalid STFT shape');
  }

  if (!Array.isArray(result.channels) || result.channels.length === 0) {
    throw new TypeError('STFT channels must be a nonempty array');
  }

  const coefficientCount = frameCount * binCount;

  for (const channel of result.channels) {
    if (
      !channel ||
      !matchesPrecision(channel.real, result.precision) ||
      !matchesPrecision(channel.imaginary, result.precision)
    ) {
      throw new TypeError('Invalid STFT channel precision');
    }

    if (
      channel.real.length !== coefficientCount ||
      channel.imaginary.length !== coefficientCount
    ) {
      throw new RangeError('Invalid STFT channel length');
    }
  }

  return coefficientCount;
}

/** Allocate and convert each channel while preserving requested precision. */
function convertChannels<T extends PcmSamples>(
  result: StftResult,
  quantity: SpectrogramQuantity,
  coefficientCount: number,
  allocate: (length: number) => T,
): T[] {
  return result.channels.map(({ real, imaginary }) => {
    const values = allocate(coefficientCount);

    for (let index = 0; index < coefficientCount; index++) {
      const realPart = real[index];
      const imaginaryPart = imaginary[index];

      // Magnitude is the complex modulus. Power is its square, using the stored coefficients directly.
      values[index] =
        quantity === 'magnitude'
          ? Math.hypot(realPart, imaginaryPart)
          : realPart * realPart + imaginaryPart * imaginaryPart;

      // Check stored values because a finite Float64 calculation can overflow Float32.
      if (!Number.isFinite(values[index])) {
        throw new RangeError(
          'Spectrogram value is not finite in the requested precision',
        );
      }
    }

    return values;
  });
}

/** Validate and project each complex channel into a real-valued spectrum. */
function convert<Q extends SpectrogramQuantity>(
  result: StftResult,
  quantity: Q,
  execution?: StftExecutionOptions,
): SpectrogramResult<Q> {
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

  const metadata: SpectrogramResultMetadata<Q> = {
    ...copySpectrogramMetadata(result),
    quantity,
    valueUnit:
      quantity === 'power' && result.valueUnit !== null
        ? `(${result.valueUnit})^2`
        : result.valueUnit,
  };
  return {
    ...metadata,
    ...createRealChannelValues(result.precision, (allocate) =>
      convertChannels(result, quantity, coefficientCount, allocate),
    ),
  };
}

/** Compute raw magnitude from stored STFT coefficients, retaining storage precision. */
export function magnitudeSpectrogram(
  result: Float32StftResult,
  execution?: StftExecutionOptions,
): Extract<SpectrogramResult<'magnitude'>, { precision: 'float32' }>;
/** Compute magnitude from STFT coefficients preserving Float64 precision. */
export function magnitudeSpectrogram(
  result: Float64StftResult,
  execution?: StftExecutionOptions,
): Extract<SpectrogramResult<'magnitude'>, { precision: 'float64' }>;
/** Compute magnitude from STFT coefficients preserving input precision. */
export function magnitudeSpectrogram(
  result: StftResult,
  execution?: StftExecutionOptions,
): SpectrogramResult<'magnitude'>;
/** Compute magnitude from STFT coefficients preserving input precision. */
export function magnitudeSpectrogram(
  result: StftResult,
  execution?: StftExecutionOptions,
): SpectrogramResult<'magnitude'> {
  return convert(result, 'magnitude', execution);
}

/** Compute raw squared magnitude from stored STFT coefficients. */
export function powerSpectrogram(
  result: Float32StftResult,
  execution?: StftExecutionOptions,
): Extract<SpectrogramResult<'power'>, { precision: 'float32' }>;
/** Compute squared magnitude from STFT coefficients preserving Float64 precision. */
export function powerSpectrogram(
  result: Float64StftResult,
  execution?: StftExecutionOptions,
): Extract<SpectrogramResult<'power'>, { precision: 'float64' }>;
/** Compute squared magnitude from STFT coefficients preserving input precision. */
export function powerSpectrogram(
  result: StftResult,
  execution?: StftExecutionOptions,
): SpectrogramResult<'power'>;
/** Compute squared magnitude from STFT coefficients preserving input precision. */
export function powerSpectrogram(
  result: StftResult,
  execution?: StftExecutionOptions,
): SpectrogramResult<'power'> {
  return convert(result, 'power', execution);
}
