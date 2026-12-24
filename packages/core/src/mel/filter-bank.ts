/** @file Triangular Mel filter construction and validation. */

import { isSupportedFftSize } from '../dsp/fft.js';
import {
  frequencyToMelUnchecked,
  melToFrequencyUnchecked,
  type MelScale,
} from './scale.js';

/** Mel band geometry, scale, and filter normalization settings. */
export interface MelOptions {
  readonly bandCount: number;
  readonly minFrequency: number;
  readonly maxFrequency: number;
  readonly scale: MelScale;
  readonly normalization: 'none' | 'slaney';
}

const maxBandCount = 65536;

/** Require a safe, supported number of Mel bands. */
export function validateMelBandCount(bandCount: number): void {
  if (!Number.isInteger(bandCount) || bandCount < 1 || bandCount > maxBandCount) {
    throw new RangeError(`bandCount must be an integer from 1 through ${maxBandCount}`);
  }
}

/** @see https://librosa.org/doc/0.11.0/generated/librosa.filters.mel.html Triangular filters and Slaney area normalization. */
export function createMelFilterBank(
  sampleRate: number,
  fftSize: number,
  options: MelOptions,
): {
  readonly bands: readonly {
    readonly firstBin: number;
    readonly weights: Float64Array;
  }[];
  readonly filterPointsHz: Float64Array;
  readonly centersHz: Float64Array;
} {
  const { bandCount, minFrequency, maxFrequency, scale, normalization } = options;

  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || !isSupportedFftSize(fftSize)) {
    throw new RangeError('Invalid sample rate or FFT size');
  }

  const frequencyStep = sampleRate / fftSize;
  if (!Number.isFinite(frequencyStep) || frequencyStep <= 0) {
    throw new RangeError('Invalid frequency step');
  }

  validateMelBandCount(bandCount);

  if (
    !Number.isFinite(minFrequency) ||
    !Number.isFinite(maxFrequency) ||
    minFrequency < 0 ||
    minFrequency >= maxFrequency ||
    maxFrequency > sampleRate / 2
  ) {
    throw new RangeError('Invalid frequency range');
  }

  if (
    (scale !== 'htk' && scale !== 'slaney') ||
    (normalization !== 'none' && normalization !== 'slaney')
  ) {
    throw new RangeError('Invalid Mel scale or normalization');
  }

  const minMel = frequencyToMelUnchecked(minFrequency, scale);
  const maxMel = frequencyToMelUnchecked(maxFrequency, scale);

  // Uniform spacing in Mel produces nonuniform spacing in Hz. The two outer points bound the filters.
  const points = new Float64Array(bandCount + 2);
  points[0] = minFrequency;
  points[bandCount + 1] = maxFrequency;

  for (let pointIndex = 1; pointIndex <= bandCount; pointIndex++) {
    points[pointIndex] = melToFrequencyUnchecked(
      minMel + (maxMel - minMel) * (pointIndex / (bandCount + 1)),
      scale,
    );
  }

  for (let pointIndex = 1; pointIndex < points.length; pointIndex++) {
    if (
      !Number.isFinite(points[pointIndex]) ||
      points[pointIndex] <= points[pointIndex - 1]
    ) {
      throw new RangeError('Degenerate Mel filter points');
    }
  }

  const bands: { firstBin: number; weights: Float64Array }[] = [];

  for (let bandIndex = 0; bandIndex < bandCount; bandIndex++) {
    // Adjacent triplets form overlapping triangles with a peak at each band's center.
    const left = points[bandIndex];
    const center = points[bandIndex + 1];
    const right = points[bandIndex + 2];

    // Slaney's area normalization divides by the triangle's area in Hz.
    const factor = normalization === 'slaney' ? 2 / (right - left) : 1;
    if (!Number.isFinite(factor)) {
      throw new RangeError('Nonfinite Mel normalization');
    }

    // Store only bins near the triangle's support to avoid a dense band-by-bin weight matrix.
    // Include a neighboring bin on either side to avoid rounding away edge bins.
    const firstBin = Math.max(0, Math.floor(left / frequencyStep) - 1);
    const lastBin = Math.min(fftSize / 2, Math.ceil(right / frequencyStep) + 1);
    const weights = new Float64Array(Math.max(0, lastBin - firstBin + 1));
    for (let bin = firstBin; bin <= lastBin; bin++) {
      const frequency = bin * frequencyStep;
      // The minimum of the rising and falling slopes defines the triangle, clamped to zero outside it.
      const weight =
        Math.max(
          0,
          Math.min(
            (frequency - left) / (center - left),
            (right - frequency) / (right - center),
          ),
        ) * factor;
      if (!Number.isFinite(weight)) {
        throw new RangeError('Nonfinite Mel weight');
      }

      weights[bin - firstBin] = weight;
    }

    bands.push({ firstBin, weights });
  }

  return { bands, filterPointsHz: points, centersHz: points.slice(1, -1) };
}
