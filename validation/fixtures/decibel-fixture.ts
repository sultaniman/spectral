/** Load reference scalar-to-decibel conversions and their stored input metadata. */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { SpectrogramResult } from '../../packages/core/src/index.js';
import references from './decibels.json';
import scalars from './spectrogram.json';
import stft from './stft.json';

/** Check source hashes and channel counts before using decibel references. */
export function assertDecibelFixtureSource(): void {
  for (const [filename, hash] of [
    ['spectrogram.json', references.sourceSha256],
    ['stft.json', references.stftSha256],
  ] as const) {
    const source = readFileSync(new URL(filename, import.meta.url));
    if (createHash('sha256').update(source).digest('hex') !== hash) {
      throw new Error(`${filename} changed; regenerate decibel fixtures`);
    }
  }

  if (
    references.fixtures.length !== scalars.fixtures.length ||
    references.fixtures.length !== stft.fixtures.length
  ) {
    throw new Error('Decibel fixture count does not match source fixtures');
  }

  for (const [index, fixture] of references.fixtures.entries()) {
    if (
      fixture.channels.length !== scalars.fixtures[index]!.channels.length ||
      fixture.channels.length !== stft.fixtures[index]!.outputs.length
    ) {
      throw new Error(`Decibel fixture ${index} channel count does not match source`);
    }
  }
}

/** Reconstruct the requested linear quantity from its stored reference values. */
export function referenceSpectrogram(
  linear: SpectrogramResult,
  fixtureIndex: number,
): SpectrogramResult {
  const channels = scalars.fixtures[fixtureIndex]!.channels;
  if (linear.precision === 'float32') {
    return {
      ...linear,
      channels: channels.map((channel) => new Float32Array(channel[linear.quantity])),
    };
  }

  return {
    ...linear,
    channels: channels.map((channel) => new Float64Array(channel[linear.quantity])),
  };
}
