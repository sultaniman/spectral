/** Load committed MFCC reference data and reconstruct Mel inputs for numerical comparisons. */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  decibelSpectrogram,
  mfcc,
  type MelDecibelSpectrogramResult,
} from '../../packages/core/src/index.js';
import { assertMelSource, evaluateMel } from './mel-fixture.js';
import melReferences from './mel.json';
import references from './mfcc.json';
import stftReferences from './stft.json';

const sources = [...stftReferences.fixtures, ...melReferences.denseSources];

/** Check the Mel source hash and dimensions of stored log-Mel and MFCC values. */
export function assertMfccSource(): void {
  assertMelSource();
  const source = readFileSync(new URL('./mel.json', import.meta.url));
  if (createHash('sha256').update(source).digest('hex') !== references.sourceSha256) {
    throw new Error('Mel source changed; regenerate MFCC fixtures');
  }

  if (references.logMelInputs.length !== melReferences.fixtures.length)
    throw new Error('Invalid log-Mel count');

  let expectedCount = 0;

  for (const [index, mel] of melReferences.fixtures.entries()) {
    const sourceFixture = sources[mel.sourceIndex]!;
    const bands = mel.options.bandCount;
    const counts = [...new Set([1, bands, Math.min(13, bands)])];
    const inputs = references.logMelInputs[index]!;
    if (
      inputs.length !== sourceFixture.channels.length ||
      inputs.some((channel) => channel.length !== sourceFixture.frameCount * bands)
    ) {
      throw new Error('Invalid log-Mel input dimensions');
    }

    for (const count of counts) {
      const matches = references.fixtures.filter(
        (fixture) => fixture.melIndex === index && fixture.coefficientCount === count,
      );
      if (
        matches.length !== 1 ||
        matches[0]!.channels.length !== inputs.length ||
        matches[0]!.channels.some(
          (channel) => channel.length !== sourceFixture.frameCount * count,
        )
      ) {
        throw new Error('Invalid MFCC fixture dimensions or count');
      }
    }

    expectedCount += counts.length;
  }

  if (references.fixtures.length !== expectedCount)
    throw new Error('Invalid MFCC fixture index or count');
}

/** Evaluate MFCCs from stored log-Mel values and from the complete PCM pipeline. */
export function evaluateMfcc(fixture: (typeof references.fixtures)[number]) {
  const melFixture = melReferences.fixtures[fixture.melIndex]!;
  const { endToEnd, sourceFixture } = evaluateMel(melFixture);
  const actualInput = decibelSpectrogram(endToEnd, references.decibel);
  const inputs = references.logMelInputs[fixture.melIndex]!;
  // Preserve the public result metadata while replacing only the stored log-Mel values.
  const referenceInput: MelDecibelSpectrogramResult =
    actualInput.precision === 'float32'
      ? { ...actualInput, channels: inputs.map((channel) => new Float32Array(channel)) }
      : { ...actualInput, channels: inputs.map((channel) => new Float64Array(channel)) };
  const options = { coefficientCount: fixture.coefficientCount };
  return {
    sourceFixture,
    actualInput,
    isolated: mfcc(referenceInput, options),
    endToEnd: mfcc(actualInput, options),
  };
}
