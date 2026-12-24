/** @file Projection of power spectra into Mel bands. */

import { copyChannelLabels } from '../results/metadata.js';
import type { RealChannelValues } from '../results/types.js';
import {
  hasSafeFrameShape,
  hasValidFftCoordinates,
  validateNonnegativeSpectrogramChannel,
} from '../results/validation.js';
import type { PcmSamples } from '../pcm.js';
import { checkOutputSize, createRealChannelValues } from '../buffers.js';
import type { SpectrogramResult } from '../stft/spectrogram.js';
import type { StftExecutionOptions } from '../stft/types.js';
import {
  createMelFilterBank,
  validateMelBandCount,
  type MelOptions,
} from './filter-bank.js';

/** Power projected onto Mel bands, with nonuniform frequency coordinates. */
export type MelSpectrogramResult = Omit<
  SpectrogramResult<'power'>,
  'transform' | 'axes' | 'configuration' | 'precision' | 'channels'
> & {
  readonly transform: 'mel-spectrogram';
  readonly axes: {
    readonly time: SpectrogramResult['axes']['time'];
    readonly frequency: { readonly unit: 'hertz'; readonly values: Float64Array };
  };
  readonly filterPointsHz: Float64Array;
  readonly configuration: {
    readonly stft: SpectrogramResult['configuration'];
    readonly mel: MelOptions;
  };
} & RealChannelValues;

/** Copy Mel coordinates and metadata for a derived result. */
export function copyMelMetadata(result: MelSpectrogramResult) {
  // Nonuniform frequency coordinates and filter boundaries are mutable typed arrays, so copy both.
  return {
    transform: result.transform,
    layout: result.layout,
    sampleRate: result.sampleRate,
    ...copyChannelLabels(result.channelLabels),
    shape: { ...result.shape },
    axes: {
      time: { ...result.axes.time },
      frequency: { unit: 'hertz' as const, values: result.axes.frequency.values.slice() },
    },
    filterPointsHz: result.filterPointsHz.slice(),
    configuration: {
      stft: { ...result.configuration.stft },
      mel: { ...result.configuration.mel },
    },
  };
}

/** Validate the input shape, coordinates, and values required by this transform. */
function validateSource(result: SpectrogramResult<'power'>): void {
  if (
    result.transform !== 'stft' ||
    result.quantity !== 'power' ||
    result.layout !== 'frame-major'
  ) {
    throw new TypeError('Expected frame-major power spectrogram');
  }

  if (result.precision !== 'float32' && result.precision !== 'float64') {
    throw new TypeError('Invalid precision');
  }

  const { frameCount, binCount } = result.shape;
  const fftSize = result.configuration.fftSize;
  if (!hasValidFftCoordinates(result, fftSize, binCount)) {
    throw new RangeError('Invalid FFT frequency axis');
  }

  if (!hasSafeFrameShape(frameCount, binCount)) {
    throw new RangeError('Invalid spectrogram shape');
  }

  if (!Array.isArray(result.channels) || result.channels.length === 0) {
    throw new TypeError('Invalid channels');
  }

  for (const channel of result.channels) {
    validateNonnegativeSpectrogramChannel(
      channel,
      result.precision,
      frameCount * binCount,
    );
  }
}

/** Apply the filter bank to each frame and channel. */
function projectChannels<T extends PcmSamples>(
  result: SpectrogramResult<'power'>,
  options: MelOptions,
  bank: ReturnType<typeof createMelFilterBank>,
  allocate: (size: number) => T,
): T[] {
  const { frameCount, binCount } = result.shape;

  return result.channels.map((channel) => {
    const output = allocate(frameCount * options.bandCount);

    // Each band's value is the dot product of FFT powers and its triangular filter weights.
    for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
      for (let bandIndex = 0; bandIndex < options.bandCount; bandIndex++) {
        const filter = bank.bands[bandIndex];
        let sum = 0;

        for (let binOffset = 0; binOffset < filter.weights.length; binOffset++) {
          sum +=
            channel[frameIndex * binCount + filter.firstBin + binOffset] *
            filter.weights[binOffset];
        }

        // Keep frame-major layout after replacing the FFT bin axis with the Mel band axis.
        const index = frameIndex * options.bandCount + bandIndex;
        output[index] = sum;
        if (!Number.isFinite(output[index])) {
          throw new RangeError('Mel value is not finite in the requested precision');
        }
      }
    }

    return output;
  });
}

/** Project raw one-sided power into Mel bands, preserving the input precision. */
export function melSpectrogram(
  result: Extract<SpectrogramResult<'power'>, { precision: 'float32' }>,
  options: MelOptions,
  execution?: StftExecutionOptions,
): Extract<MelSpectrogramResult, { precision: 'float32' }>;
/** Project one-sided power into Mel bands preserving Float64 precision. */
export function melSpectrogram(
  result: Extract<SpectrogramResult<'power'>, { precision: 'float64' }>,
  options: MelOptions,
  execution?: StftExecutionOptions,
): Extract<MelSpectrogramResult, { precision: 'float64' }>;
/** Project one-sided power into Mel bands preserving input precision. */
export function melSpectrogram(
  result: SpectrogramResult<'power'>,
  options: MelOptions,
  execution?: StftExecutionOptions,
): MelSpectrogramResult;
/** Project one-sided power into Mel bands preserving input precision. */
export function melSpectrogram(
  result: SpectrogramResult<'power'>,
  options: MelOptions,
  execution?: StftExecutionOptions,
): MelSpectrogramResult {
  validateSource(result);
  const { frameCount } = result.shape;
  const fftSize = result.configuration.fftSize;
  if (!options) {
    throw new RangeError('Invalid Mel options');
  }

  validateMelBandCount(options.bandCount);
  checkOutputSize(
    frameCount,
    options.bandCount,
    result.channels.length,
    result.precision,
    execution,
    1,
  );

  // Filters depend on sample rate, FFT size, and Mel options. Reuse the bank for every frame and channel.
  const bank = createMelFilterBank(result.sampleRate, fftSize, options);
  const metadata = {
    transform: 'mel-spectrogram' as const,
    quantity: 'power' as const,
    layout: 'frame-major' as const,
    sampleRate: result.sampleRate,
    // Area-normalized weights have inverse-hertz units, which carry through to the projected power.
    valueUnit:
      options.normalization === 'slaney' && result.valueUnit !== null
        ? `(${result.valueUnit})/Hz`
        : result.valueUnit,
    ...copyChannelLabels(result.channelLabels),
    shape: { frameCount, binCount: options.bandCount },
    axes: {
      time: { ...result.axes.time },
      frequency: { unit: 'hertz' as const, values: bank.centersHz },
    },
    filterPointsHz: bank.filterPointsHz,
    configuration: { stft: { ...result.configuration }, mel: { ...options } },
  };
  return {
    ...metadata,
    ...createRealChannelValues(result.precision, (allocate) =>
      projectChannels(result, options, bank, allocate),
    ),
  };
}
