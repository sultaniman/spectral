/** Expose deterministic STFT reference cases and convert fixture values into Spectral input types. */

import type { PcmSignal, StftOptions } from '../../packages/core/src/index.js';
import type references from './stft.json';

/** One stored STFT input, configuration, and reference output. */
type StftFixture = (typeof references.fixtures)[number];

/** Convert a committed case into typed PCM and STFT options. */
export function decodeStftFixture(fixture: StftFixture): {
  input: PcmSignal;
  options: StftOptions;
} {
  const { channels, inputPrecision, outputPrecision, sampleRate } = fixture;
  const { window, fftSize, windowLength, hopSize } = fixture.options;
  const firstChannel = channels[0];
  if (firstChannel === undefined)
    throw new Error(`Missing PCM channels in fixture: ${fixture.name}`);

  if (window !== 'rectangular' && window !== 'hann-periodic') {
    throw new Error(`Invalid fixture window: ${window}`);
  }

  if (outputPrecision !== 'float32' && outputPrecision !== 'float64') {
    throw new Error(`Invalid fixture output precision: ${outputPrecision}`);
  }

  const options: StftOptions = {
    window,
    fftSize,
    windowLength,
    hopSize,
    precision: outputPrecision,
  };
  const format = { sampleRate, frameCount: firstChannel.length, sampleUnit: null };
  if (inputPrecision === 'float32') {
    const input: PcmSignal = {
      ...format,
      precision: 'float32',
      channels: channels.map((channel) => new Float32Array(channel)),
    };
    return { input, options };
  }

  if (inputPrecision === 'float64') {
    const input: PcmSignal = {
      ...format,
      precision: 'float64',
      channels: channels.map((channel) => new Float64Array(channel)),
    };
    return { input, options };
  }

  throw new Error(`Invalid fixture input precision: ${inputPrecision}`);
}
