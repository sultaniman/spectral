/** Load independent cross-library numerical references and associated metadata. */

import { readFileSync } from 'node:fs';
import {
  decibelSpectrogram,
  magnitudeSpectrogram,
  melSpectrogram,
  mfcc,
  powerSpectrogram,
  rmsEnergy,
  spectralBandwidth,
  spectralCentroid,
  spectralFlux,
  spectralRolloff,
  stft,
  type DecibelOptions,
  type MelOptions,
  type PcmSamples,
  type PcmSignal,
  type Precision,
  type StftOptions,
  type StftResult,
} from '../../packages/core/src/index.js';
import {
  audioManifest,
  manifestUrl,
  readValidationAudio,
  sha256,
} from './audio-fixture.js';

const frameFeatureQuantities = [
  'centroid',
  'bandwidth',
  'rolloff',
  'flux',
  'rms',
] as const;
const realQuantities = [
  'magnitude',
  'power',
  'magnitudeDb',
  'powerDb',
  'mel',
  'melDb',
  'mfcc',
  ...frameFeatureQuantities,
] as const;
const quantities = ['real', 'imaginary', ...realQuantities] as const;
/** A stored numerical quantity, including complex STFT components. */
type Quantity = (typeof quantities)[number];
/** A real-valued quantity produced by a public analysis operation. */
type RealQuantity = (typeof realQuantities)[number];

/** One independently generated reference case and its input provenance. */
export interface CrossLibraryFixture {
  name: string;
  precision: Precision;
  sampleRate: number;
  frameCount: number;
  binCount: number;
  source:
    | { kind: 'synthetic'; channels: number[][] }
    | {
        kind: 'wav';
        file: string;
        sha256: string;
        startFrame: number;
        frameCount: number;
        channelCount: number;
      };
  options: Omit<StftOptions, 'precision'>;
  stftReference: string;
  melOptions: MelOptions;
  melPointsHz: number[];
  decibel: DecibelOptions;
  coefficientCount: number;
  rolloffFraction: number;
  channels: Record<Quantity, number[]>[];
}

/** Versioned reference data used by the cross-library comparison suite. */
export const crossLibraryReferences = JSON.parse(
  readFileSync(new URL('./cross-library.json', import.meta.url), 'utf8'),
) as {
  generatorVersion: number;
  numpyVersion: string;
  scipyVersion: string;
  librosaVersion: string;
  audioManifestSha256: string;
  fixtures: CrossLibraryFixture[];
};

/** Reconstruct PCM from synthetic channels or a verified WAV segment. */
function fixturePcm(fixture: CrossLibraryFixture): PcmSignal {
  const { source, sampleRate, precision } = fixture;
  let channels: readonly ArrayLike<number>[];
  let sampleCount: number;

  if (source.kind === 'wav') {
    const recording = audioManifest.recordings.find(
      (recording) => recording.file === source.file,
    );
    if (
      !recording ||
      recording.sha256 !== source.sha256 ||
      recording.sampleRate !== sampleRate ||
      recording.channelCount !== source.channelCount ||
      !Number.isInteger(source.startFrame) ||
      !Number.isInteger(source.frameCount) ||
      source.startFrame < 0 ||
      source.frameCount <= 0 ||
      source.startFrame + source.frameCount > recording.frameCount
    ) {
      throw new Error(`Invalid reference audio segment: ${fixture.name}`);
    }

    sampleCount = source.frameCount;
    channels = readValidationAudio(recording).map((channel) =>
      channel.subarray(source.startFrame, source.startFrame + sampleCount),
    );
  } else {
    sampleCount = source.channels[0]?.length ?? 0;
    if (
      source.channels.length === 0 ||
      source.channels.some((channel) => channel.length !== sampleCount)
    ) {
      throw new Error(`Invalid synthetic channel lengths: ${fixture.name}`);
    }

    channels = source.channels;
  }

  const format = {
    sampleRate,
    frameCount: sampleCount,
    sampleUnit: 'amplitude',
    channelLabels: channels.map((_, index) => `Channel ${index + 1}`),
  };

  return precision === 'float32'
    ? {
        ...format,
        precision,
        channels: channels.map((channel) => new Float32Array(channel)),
      }
    : {
        ...format,
        precision,
        channels: channels.map((channel) => new Float64Array(channel)),
      };
}

/** Validate provenance, precision coverage, dimensions, and finite reference values. */
export function assertCrossLibrarySources(): void {
  if (sha256(readFileSync(manifestUrl)) !== crossLibraryReferences.audioManifestSha256) {
    throw new Error('Audio manifest changed; regenerate cross-library fixtures');
  }

  if (audioManifest.version !== 1 || audioManifest.recordings.length === 0) {
    throw new Error('Invalid real audio manifest');
  }

  for (const recording of audioManifest.recordings) {
    if (
      !recording.sourceUrl ||
      !recording.license ||
      !recording.attribution ||
      !/^[a-f0-9]{64}$/.test(recording.sourceSha256)
    ) {
      throw new Error(`Missing audio provenance: ${recording.id}`);
    }

    readValidationAudio(recording);
  }

  // Both storage precisions must be exercised for the synthetic and every real audio source.
  for (const precision of ['float32', 'float64'] as const) {
    const fixtures = crossLibraryReferences.fixtures.filter(
      (fixture) => fixture.precision === precision,
    );
    if (!fixtures.some((fixture) => fixture.source.kind === 'synthetic')) {
      throw new Error(`Missing synthetic ${precision} reference`);
    }

    for (const recording of audioManifest.recordings) {
      if (
        !fixtures.some(
          (fixture) =>
            fixture.source.kind === 'wav' && fixture.source.file === recording.file,
        )
      ) {
        throw new Error(`Missing ${precision} reference for ${recording.id}`);
      }
    }
  }

  for (const fixture of crossLibraryReferences.fixtures) {
    const pcm = fixturePcm(fixture);
    const { frameCount, binCount, melOptions, coefficientCount } = fixture;
    if (
      frameCount !== Math.ceil(pcm.frameCount / fixture.options.hopSize) ||
      binCount !== fixture.options.fftSize / 2 + 1 ||
      fixture.channels.length !== pcm.channels.length ||
      fixture.melPointsHz.length !== melOptions.bandCount + 2
    ) {
      throw new Error(`Invalid reference dimensions: ${fixture.name}`);
    }

    const sizes: Record<Quantity, number> = {
      real: frameCount * binCount,
      imaginary: frameCount * binCount,
      magnitude: frameCount * binCount,
      power: frameCount * binCount,
      magnitudeDb: frameCount * binCount,
      powerDb: frameCount * binCount,
      mel: frameCount * melOptions.bandCount,
      melDb: frameCount * melOptions.bandCount,
      mfcc: frameCount * coefficientCount,
      centroid: frameCount,
      bandwidth: frameCount,
      rolloff: frameCount,
      flux: frameCount,
      rms: frameCount,
    };

    for (const channel of fixture.channels) {
      for (const quantity of quantities) {
        if (
          channel[quantity]?.length !== sizes[quantity] ||
          !channel[quantity].every(Number.isFinite)
        ) {
          throw new Error(`Invalid ${quantity} reference values: ${fixture.name}`);
        }
      }
    }
  }
}

/** Rebuild a typed STFT result from the stored complex coefficients. */
function referenceStft(result: StftResult, fixture: CrossLibraryFixture): StftResult {
  if (result.precision === 'float32') {
    return {
      ...result,
      channels: fixture.channels.map(({ real, imaginary }) => ({
        real: new Float32Array(real),
        imaginary: new Float32Array(imaginary),
      })),
    };
  }

  return {
    ...result,
    channels: fixture.channels.map(({ real, imaginary }) => ({
      real: new Float64Array(real),
      imaginary: new Float64Array(imaginary),
    })),
  };
}

/** Supply stored real channels while retaining the computed result metadata. */
function referenceChannels<
  T extends { precision: Precision; channels: readonly PcmSamples[] },
>(result: T, fixture: CrossLibraryFixture, quantity: RealQuantity): T {
  return {
    ...result,
    channels: fixture.channels.map((channel) =>
      result.precision === 'float32'
        ? new Float32Array(channel[quantity])
        : new Float64Array(channel[quantity]),
    ),
  };
}

/** One output path and its channels for comparison with a reference. */
interface Comparison {
  quantity: Quantity;
  path: 'end-to-end' | 'isolated';
  channels: readonly PcmSamples[];
}

/** Evaluate the entire public pipeline, then isolate transforms using the reference inputs. */
export function evaluateCrossLibrary(fixture: CrossLibraryFixture) {
  const pcm = fixturePcm(fixture);
  const { options, precision, melOptions, decibel, coefficientCount, rolloffFraction } =
    fixture;
  const spectrum = stft(pcm, { ...options, precision });
  const magnitude = magnitudeSpectrogram(spectrum);
  const power = powerSpectrogram(spectrum);
  const mel = melSpectrogram(power, melOptions);
  const melDb = decibelSpectrogram(mel, decibel);
  const rolloffOptions = { fraction: rolloffFraction };
  const endToEnd = {
    magnitude,
    power,
    magnitudeDb: decibelSpectrogram(magnitude, decibel),
    powerDb: decibelSpectrogram(power, decibel),
    mel,
    melDb,
    mfcc: mfcc(melDb, { coefficientCount }),
    centroid: spectralCentroid(magnitude),
    bandwidth: spectralBandwidth(magnitude),
    rolloff: spectralRolloff(power, rolloffOptions),
    flux: spectralFlux(magnitude),
    rms: rmsEnergy(pcm, {
      windowLength: options.windowLength,
      hopSize: options.hopSize,
      precision,
    }),
  };

  // Each isolated operation receives stored inputs at the same precision as its public output.
  const expectedStft = referenceStft(spectrum, fixture);
  const expectedMagnitude = referenceChannels(magnitude, fixture, 'magnitude');
  const expectedPower = referenceChannels(power, fixture, 'power');
  const expectedMel = referenceChannels(mel, fixture, 'mel');
  const expectedMelDb = referenceChannels(melDb, fixture, 'melDb');
  const isolated = {
    magnitude: magnitudeSpectrogram(expectedStft),
    power: powerSpectrogram(expectedStft),
    magnitudeDb: decibelSpectrogram(expectedMagnitude, decibel),
    powerDb: decibelSpectrogram(expectedPower, decibel),
    mel: melSpectrogram(expectedPower, melOptions),
    melDb: decibelSpectrogram(expectedMel, decibel),
    mfcc: mfcc(expectedMelDb, { coefficientCount }),
    centroid: spectralCentroid(expectedMagnitude),
    bandwidth: spectralBandwidth(expectedMagnitude),
    rolloff: spectralRolloff(expectedPower, rolloffOptions),
    flux: spectralFlux(expectedMagnitude),
  };

  const comparisons: Comparison[] = [
    {
      quantity: 'real',
      path: 'end-to-end',
      channels: spectrum.channels.map((channel) => channel.real),
    },
    {
      quantity: 'imaginary',
      path: 'end-to-end',
      channels: spectrum.channels.map((channel) => channel.imaginary),
    },
  ];

  for (const quantity of realQuantities) {
    comparisons.push({
      quantity,
      path: 'end-to-end',
      channels: endToEnd[quantity].channels,
    });
    if (quantity !== 'rms') {
      comparisons.push({
        quantity,
        path: 'isolated',
        channels: isolated[quantity].channels,
      });
    }
  }

  return { pcm, spectrum, endToEnd, isolated, comparisons };
}

/** Tolerance constants keyed by output storage precision. */
type PrecisionEpsilon = Record<Precision, number>;

const spectralEpsilon: PrecisionEpsilon = { float32: 2e-6, float64: 2e-12 };
const featureEpsilon: PrecisionEpsilon = { float32: 2e-6, float64: 2e-11 };
const mfccEpsilon: PrecisionEpsilon = { float32: 2e-5, float64: 2e-11 };
const decibelEpsilon: Record<Comparison['path'], PrecisionEpsilon> = {
  'end-to-end': { float32: 1e-4, float64: 1e-10 },
  isolated: { float32: 1e-5, float64: 1e-12 },
};

/** Error allowances for stored reference values, including absolute error near zero. */
function tolerance(
  comparison: Comparison,
  precision: Precision,
  expected: number,
): number {
  const { quantity, path } = comparison;
  // Rolloff selects a discrete bin, so its stored frequency must match exactly.
  if (quantity === 'rolloff') return 0;
  if (quantity === 'magnitudeDb' || quantity === 'powerDb' || quantity === 'melDb')
    return decibelEpsilon[path][precision];

  const epsilon =
    quantity === 'mfcc'
      ? mfccEpsilon
      : frameFeatureQuantities.some((feature) => feature === quantity)
        ? featureEpsilon
        : spectralEpsilon;
  return epsilon[precision] * Math.max(1, Math.abs(expected));
}

/** Compute errors for every value and retain the worst tolerance utilization for gating. */
export function measureCrossLibrary(
  fixture: CrossLibraryFixture,
  comparison: Comparison,
) {
  const { quantity, channels } = comparison;
  if (channels.length !== fixture.channels.length) {
    throw new Error(`Invalid actual channel count: ${fixture.name} ${quantity}`);
  }

  let valueCount = 0;
  let maxAbsolute = 0;
  let maxScaled = 0;
  let maxToleranceRatio = 0;
  let worst = '';

  for (const [channelIndex, channel] of channels.entries()) {
    const expected = fixture.channels[channelIndex]![quantity];
    if (channel.length !== expected.length) {
      throw new Error(
        `Invalid actual value count: ${fixture.name} ${quantity} channel ${channelIndex}`,
      );
    }

    for (const [index, reference] of expected.entries()) {
      const actual = channel[index]!;
      const error = Math.abs(actual - reference);
      if (!Number.isFinite(error)) {
        throw new Error(
          `Nonfinite value: ${fixture.name} ${quantity} channel ${channelIndex} index ${index}`,
        );
      }

      const allowed = tolerance(comparison, fixture.precision, reference);
      // Exact matches remain valid for quantities with a zero tolerance.
      const ratio = error === 0 ? 0 : error / allowed;
      if (ratio > maxToleranceRatio) {
        worst = `channel ${channelIndex} index ${index}: actual ${actual}, reference ${reference}, tolerance ${allowed}`;
      }

      valueCount++;
      maxAbsolute = Math.max(maxAbsolute, error);
      maxScaled = Math.max(maxScaled, error / Math.max(1, Math.abs(reference)));
      maxToleranceRatio = Math.max(maxToleranceRatio, ratio);
    }
  }

  return { valueCount, maxAbsolute, maxScaled, maxToleranceRatio, worst };
}
