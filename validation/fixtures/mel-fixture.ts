/** Load committed Mel reference data and reconstruct the inputs needed for numerical comparisons. */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  melSpectrogram,
  powerSpectrogram,
  stft,
  type MelOptions,
  type SpectrogramResult,
} from '../../packages/core/src/index.js';
import { decodeStftFixture } from './stft-fixture.js';
import references from './mel.json';
import stftReferences from './stft.json';

const sources = [...stftReferences.fixtures, ...references.denseSources];

/** Check the STFT source hash and the Mel fixture structure. */
export function assertMelSource(): void {
  const source = readFileSync(new URL('./stft.json', import.meta.url));
  if (createHash('sha256').update(source).digest('hex') !== references.sourceSha256) {
    throw new Error('STFT source changed; regenerate Mel fixtures');
  }

  // Dense sources exercise both a wide and a narrow frequency range.
  if (
    references.fixtures.length !==
    (sources.length + references.denseSources.length) * 4
  ) {
    throw new Error('Mel fixture count does not match sources');
  }

  for (const fixture of references.fixtures) {
    if (!Number.isInteger(fixture.sourceIndex) || !sources[fixture.sourceIndex]) {
      throw new Error('Invalid Mel fixture source index');
    }

    if (fixture.points.length !== fixture.options.bandCount + 2) {
      throw new Error('Invalid Mel fixture point count');
    }
  }
}

/** Convert stored complex coefficients to power at the source precision. */
function referencePower(
  linear: SpectrogramResult<'power'>,
  source: (typeof sources)[number],
): SpectrogramResult<'power'> {
  // Recreate power from the quantized complex coefficients for the isolated projection.
  const power = source.outputs.map(({ real, imaginary }) =>
    real.map((value, index) => value * value + imaginary[index] * imaginary[index]),
  );
  if (linear.precision === 'float32') {
    return { ...linear, channels: power.map((channel) => new Float32Array(channel)) };
  }

  return { ...linear, channels: power.map((channel) => new Float64Array(channel)) };
}

/** Compare Mel projection from reference power with the complete PCM pipeline. */
export function evaluateMel(fixture: (typeof references.fixtures)[number]) {
  const sourceFixture = sources[fixture.sourceIndex]!;
  const decoded = decodeStftFixture(sourceFixture);
  const source = stft(
    { ...decoded.input, sampleRate: fixture.sampleRate },
    decoded.options,
  );
  const sourcePower = powerSpectrogram(source);
  const options = fixture.options as MelOptions;
  return {
    sourceFixture,
    sourcePower,
    isolated: melSpectrogram(referencePower(sourcePower, sourceFixture), options),
    endToEnd: melSpectrogram(sourcePower, options),
  };
}
