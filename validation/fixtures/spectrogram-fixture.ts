import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { StftResult } from '../../packages/core/src/index.js';
import references from './spectrogram.json';
import stftReferences from './stft.json';

type Fixture = (typeof stftReferences.fixtures)[number];

export function assertSpectrogramFixtureSource(): void {
  const source = readFileSync(new URL('./stft.json', import.meta.url));
  if (createHash('sha256').update(source).digest('hex') !== references.sourceSha256) {
    throw new Error('STFT fixture source changed; regenerate spectrogram fixtures');
  }

  if (references.fixtures.length !== stftReferences.fixtures.length) {
    throw new Error('Spectrogram fixture count does not match STFT fixtures');
  }
}

export function referenceStft(source: StftResult, fixture: Fixture): StftResult {
  if (source.precision === 'float32') {
    return {
      ...source,
      channels: fixture.outputs.map(({ real, imaginary }) => ({
        real: new Float32Array(real),
        imaginary: new Float32Array(imaginary),
      })),
    };
  }

  return {
    ...source,
    channels: fixture.outputs.map(({ real, imaginary }) => ({
      real: new Float64Array(real),
      imaginary: new Float64Array(imaginary),
    })),
  };
}
