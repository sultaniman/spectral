/** @file Validation of numerical result shapes and coordinates. */

import { isSupportedFftSize } from '../dsp/fft.js';
import { matchesPrecision, type PcmSamples, type Precision } from '../pcm.js';
import type { UniformAxis } from '../stft/types.js';

/** Validate the one-sided FFT coordinates needed by bin-based calculations. */
export function hasValidFftCoordinates(
  result: {
    readonly sampleRate: number;
    readonly axes: { readonly frequency: UniformAxis<'hertz'> };
  },
  fftSize: number,
  binCount: number,
): boolean {
  if (
    !isSupportedFftSize(fftSize) ||
    !Number.isFinite(result.sampleRate) ||
    result.sampleRate <= 0 ||
    binCount !== fftSize / 2 + 1
  ) {
    return false;
  }

  const frequency = result.axes.frequency;
  return (
    frequency.start === 0 &&
    Number.isFinite(frequency.step) &&
    frequency.step > 0 &&
    frequency.step === result.sampleRate / fftSize &&
    frequency.unit === 'hertz'
  );
}

/** Validate the typed coordinate buffers that describe Mel band centers and filter points. */
export function hasValidMelCoordinates(
  frequency: { readonly unit: string; readonly values: unknown },
  filterPointsHz: unknown,
  binCount: number,
): boolean {
  return (
    frequency.unit === 'hertz' &&
    matchesPrecision(frequency.values, 'float64') &&
    frequency.values.length === binCount &&
    matchesPrecision(filterPointsHz, 'float64') &&
    filterPointsHz.length === binCount + 2
  );
}

/** Check the frame dimension and coefficient count. Callers apply their own bin-count rules. */
export function hasSafeFrameShape(frameCount: number, binCount: number): boolean {
  return (
    Number.isSafeInteger(frameCount) &&
    frameCount >= 0 &&
    Number.isSafeInteger(frameCount * binCount)
  );
}

/** Check one real spectrogram channel, preserving the per-channel error order. */
export function validateNonnegativeSpectrogramChannel(
  channel: PcmSamples,
  precision: Precision,
  coefficientCount: number,
): void {
  if (!matchesPrecision(channel, precision)) {
    throw new TypeError('Invalid channel precision');
  }

  if (channel.length !== coefficientCount) {
    throw new RangeError('Invalid channel length');
  }

  for (const value of channel) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError('Spectrogram values must be finite and nonnegative');
    }
  }
}
