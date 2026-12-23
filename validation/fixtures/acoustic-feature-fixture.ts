/** Load and reconstruct committed framewise acoustic-feature references for numerical validation. */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  magnitudeSpectrogram,
  powerSpectrogram,
  rmsEnergy,
  spectralBandwidth,
  spectralCentroid,
  spectralFlux,
  spectralRolloff,
  stft,
  type SpectrogramResult,
} from '../../packages/core/src/index.js';
import references from './acoustic-features.json';
import melReferences from './mel.json';
import { assertSpectrogramFixtureSource } from './spectrogram-fixture.js';
import spectrogramReferences from './spectrogram.json';
import { decodeStftFixture } from './stft-fixture.js';
import stftReferences from './stft.json';

/** One committed acoustic-feature reference case. */
type Fixture = (typeof references.fixtures)[number];

/** STFT and dense Mel sources in the order used by acoustic feature references. */
export const acousticSources = [
  ...stftReferences.fixtures,
  ...melReferences.denseSources,
];
const spectra = [...spectrogramReferences.fixtures, ...references.denseInputs];

/** Check source hashes and dimensions before comparing acoustic features. */
export function assertAcousticFeatureSources(): void {
  assertSpectrogramFixtureSource();

  for (const filename of ['stft.json', 'spectrogram.json', 'mel.json'] as const) {
    const expectedHash = references.sourceSha256[filename];
    const source = readFileSync(new URL(filename, import.meta.url));
    const actualHash = createHash('sha256').update(source).digest('hex');
    if (actualHash !== expectedHash) {
      throw new Error(`${filename} changed; regenerate acoustic feature fixtures`);
    }
  }

  if (
    references.fixtures.length !== acousticSources.length ||
    references.denseInputs.length !== melReferences.denseSources.length ||
    spectra.length !== acousticSources.length
  ) {
    throw new Error('Invalid acoustic feature fixture count');
  }

  for (const [index, fixture] of references.fixtures.entries()) {
    const source = acousticSources[index]!;
    const spectralInputs = spectra[index]!.channels;
    if (
      fixture.sourceIndex !== index ||
      fixture.channels.length !== source.channels.length ||
      spectralInputs.length !== source.channels.length
    ) {
      throw new Error('Invalid acoustic feature fixture index or channel count');
    }

    for (const channel of fixture.channels) {
      if (Object.values(channel).some((values) => values.length !== source.frameCount)) {
        throw new Error('Invalid acoustic feature output dimensions');
      }
    }

    for (const channel of spectralInputs) {
      if (
        Object.values(channel).some(
          (values) => values.length !== source.frameCount * source.binCount,
        )
      ) {
        throw new Error('Invalid acoustic feature spectral input dimensions');
      }
    }

    for (const channel of source.channels) {
      if (Math.ceil(channel.length / source.options.hopSize) !== source.frameCount) {
        throw new Error('Invalid acoustic feature PCM dimensions');
      }
    }
  }
}

/** Replace computed channels with stored values at the result precision. */
function referenceSpectrum<Q extends 'magnitude' | 'power'>(
  spectrum: SpectrogramResult<Q>,
  channels: readonly number[][],
): SpectrogramResult<Q> {
  if (spectrum.precision === 'float32') {
    return {
      ...spectrum,
      channels: channels.map((channel) => new Float32Array(channel)),
    };
  }

  return { ...spectrum, channels: channels.map((channel) => new Float64Array(channel)) };
}

/** Compute the spectral features shared by isolated and end-to-end comparisons. */
function spectralFeatures(
  magnitude: SpectrogramResult<'magnitude'>,
  power: SpectrogramResult<'power'>,
) {
  return {
    centroid: spectralCentroid(magnitude),
    bandwidth: spectralBandwidth(magnitude),
    rolloff: spectralRolloff(power, { fraction: references.rolloffFraction }),
    flux: spectralFlux(magnitude),
  };
}

/** Evaluate features from stored spectra and from the complete PCM pipeline. */
export function evaluateAcousticFeatures(fixture: Fixture) {
  const source = acousticSources[fixture.sourceIndex]!;
  const spectrum = spectra[fixture.sourceIndex]!;
  const { input, options } = decodeStftFixture(source);
  const pcm = {
    ...input,
    sampleUnit: input.channels.length > 1 ? 'Pa' : null,
    channelLabels: input.channels.map((_, index) => `Channel ${index + 1}`),
  };
  const transformed = stft(pcm, options);
  const magnitude = magnitudeSpectrogram(transformed);
  const power = powerSpectrogram(transformed);
  // Stored spectra isolate feature errors from the preceding STFT and scalar conversions.
  const isolated = spectralFeatures(
    referenceSpectrum(
      magnitude,
      spectrum.channels.map((channel) => channel.magnitude),
    ),
    referenceSpectrum(
      power,
      spectrum.channels.map((channel) => channel.power),
    ),
  );
  // The full path also captures error accumulated while converting PCM to spectra.
  const endToEnd = spectralFeatures(magnitude, power);
  const rms = rmsEnergy(pcm, {
    windowLength: options.windowLength,
    hopSize: options.hopSize,
    precision: options.precision,
  });
  const paths = [
    { feature: 'centroid', path: 'isolated', result: isolated.centroid },
    { feature: 'bandwidth', path: 'isolated', result: isolated.bandwidth },
    { feature: 'rolloff', path: 'isolated', result: isolated.rolloff },
    { feature: 'flux', path: 'isolated', result: isolated.flux },
    { feature: 'centroid', path: 'end-to-end', result: endToEnd.centroid },
    { feature: 'bandwidth', path: 'end-to-end', result: endToEnd.bandwidth },
    { feature: 'rolloff', path: 'end-to-end', result: endToEnd.rolloff },
    { feature: 'flux', path: 'end-to-end', result: endToEnd.flux },
    { feature: 'rms', path: 'PCM', result: rms },
  ] as const;
  return { pcm, paths };
}
