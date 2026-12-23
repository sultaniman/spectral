/** @file Frame-wise root-mean-square energy. */

import { availableFrameSamples, frameGeometry } from '../framing.js';
import { validatePcm, type PcmSamples, type PcmSignal, type Precision } from '../pcm.js';
import type { StftExecutionOptions } from '../stft/types.js';
import {
  calculateFrameSeries,
  frameFeatureMetadata,
  type FrameFeatureMetadata,
  type FrameFeatureResult,
} from './frame-series.js';

/** Window and hop settings for frame-wise RMS. */
export interface RmsOptions {
  readonly windowLength: number;
  readonly hopSize: number;
  readonly precision: Precision;
}

interface RmsEnergyMetadata extends FrameFeatureMetadata {
  readonly transform: 'rms-energy';
  readonly quantity: 'rms-amplitude';
  readonly configuration: Omit<RmsOptions, 'precision'> & {
    readonly window: 'rectangular';
    readonly frameAnchor: 'left';
    readonly tail: 'zero-pad';
  };
}

/** RMS values and frame coordinates for each channel. */
export type RmsEnergyResult = FrameFeatureResult<RmsEnergyMetadata>;

/** Validate options against the supported calculation contract. */
function validateOptions(options: RmsOptions): void {
  const { windowLength, hopSize, precision } = options;

  if (!Number.isSafeInteger(windowLength) || windowLength < 1) {
    throw new RangeError('windowLength must be a positive safe integer');
  }

  if (!Number.isSafeInteger(hopSize) || hopSize < 1 || hopSize > windowLength) {
    throw new RangeError('hopSize must be an integer between 1 and windowLength');
  }

  if (precision !== 'float32' && precision !== 'float64') {
    throw new TypeError('RMS precision must be float32 or float64');
  }
}

/** Calculate RMS over one frame, including a zero-padded tail. */
function calculateRms(
  samples: PcmSamples,
  frameStart: number,
  windowLength: number,
): number {
  // Only actual samples need to be visited since padded samples contribute zero to the sum.
  const availableSamples = availableFrameSamples(
    samples.length,
    frameStart,
    windowLength,
  );
  let maxAmplitude = 0;

  for (let sampleIndex = 0; sampleIndex < availableSamples; sampleIndex++) {
    const amplitude = Math.abs(samples[frameStart + sampleIndex]);
    maxAmplitude = Math.max(maxAmplitude, amplitude);
  }

  if (maxAmplitude === 0) {
    return 0;
  }

  // Scale by the largest amplitude to avoid overflow or underflow when squaring samples.
  let sumSquares = 0;

  for (let sampleIndex = 0; sampleIndex < availableSamples; sampleIndex++) {
    const scaledSample = samples[frameStart + sampleIndex] / maxAmplitude;
    sumSquares += scaledSample * scaledSample;
  }
  // Divide by the full window length so partial tail frames count the zero-valued padding.
  return maxAmplitude * Math.sqrt(sumSquares / windowLength);
}

/**
 * Compute one RMS amplitude per left-aligned frame and channel, with zero padding at the tail.
 * @see https://librosa.org/doc/0.11.0/generated/librosa.feature.rms.html RMS amplitude definition.
 */
export function rmsEnergy(
  input: PcmSignal,
  options: RmsOptions & { readonly precision: 'float32' },
  execution?: StftExecutionOptions,
): Extract<RmsEnergyResult, { precision: 'float32' }>;
/** Compute frame-wise RMS amplitude in Float64 precision. */
export function rmsEnergy(
  input: PcmSignal,
  options: RmsOptions & { readonly precision: 'float64' },
  execution?: StftExecutionOptions,
): Extract<RmsEnergyResult, { precision: 'float64' }>;
/** Compute frame-wise RMS amplitude with the requested precision. */
export function rmsEnergy(
  input: PcmSignal,
  options: RmsOptions,
  execution?: StftExecutionOptions,
): RmsEnergyResult;
/** Compute frame-wise RMS amplitude with the requested precision. */
export function rmsEnergy(
  input: PcmSignal,
  options: RmsOptions,
  execution?: StftExecutionOptions,
): RmsEnergyResult {
  validateOptions(options);
  validatePcm(input);

  const { windowLength, hopSize, precision } = options;

  // Match STFT's left-aligned frame starts, including the final partial window.
  const { frameCount, timeStep, lastFrameTime } = frameGeometry(
    input.frameCount,
    hopSize,
    input.sampleRate,
  );

  if (!Number.isFinite(timeStep) || timeStep <= 0 || !Number.isFinite(lastFrameTime)) {
    throw new RangeError(
      'sampleRate and RMS settings must produce representable axis coordinates',
    );
  }

  const metadata: RmsEnergyMetadata = {
    ...frameFeatureMetadata(
      input.sampleRate,
      frameCount,
      { start: 0, step: timeStep, unit: 'seconds' },
      input.sampleUnit,
      input.channelLabels,
    ),
    transform: 'rms-energy',
    quantity: 'rms-amplitude',
    configuration: {
      windowLength,
      hopSize,
      window: 'rectangular',
      frameAnchor: 'left',
      tail: 'zero-pad',
    },
  };
  const values = calculateFrameSeries(
    precision,
    frameCount,
    input.channels.length,
    (channelIndex, frameIndex) =>
      calculateRms(input.channels[channelIndex], frameIndex * hopSize, windowLength),
    execution,
  );
  return { ...metadata, ...values };
}
