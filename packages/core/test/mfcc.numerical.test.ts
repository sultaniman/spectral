/** @file Verifies mfcc numerical behavior and contracts. */

import { describe, expect, it } from 'vitest';
import {
  assertMfccSource,
  evaluateMfcc,
} from '../../../validation/fixtures/mfcc-fixture.js';
import references from '../../../validation/fixtures/mfcc.json';
import melReferences from '../../../validation/fixtures/mel.json';
import stftReferences from '../../../validation/fixtures/stft.json';

const sources = [...stftReferences.fixtures, ...melReferences.denseSources];

describe('MFCC against SciPy 1.15.3', () => {
  it('uses the committed Mel source', assertMfccSource);
  for (const fixture of references.fixtures) {
    const mel = melReferences.fixtures[fixture.melIndex]!;
    const source = sources[mel.sourceIndex]!;
    it(`${source.name} ${source.inputPrecision} to ${source.outputPrecision}, ${mel.options.scale} ${mel.options.normalization}, ${fixture.coefficientCount} coefficients`, () => {
      const { sourceFixture, actualInput, isolated, endToEnd } = evaluateMfcc(fixture);
      for (const result of [isolated, endToEnd]) {
        expect(result.transform).toBe('mfcc');
        expect(result.quantity).toBe('cepstral-coefficient');
        expect(result.valueUnit).toBeNull();
        expect(result.layout).toBe('frame-major');
        expect(result.precision).toBe(sourceFixture.outputPrecision);
        expect(result.sampleRate).toBe(actualInput.sampleRate);
        expect(result.shape).toEqual({
          frameCount: sourceFixture.frameCount,
          coefficientCount: fixture.coefficientCount,
        });
        expect(result.axes).toEqual({
          time: actualInput.axes.time,
          coefficient: { start: 0, step: 1, unit: 'index' },
        });
        expect(result.configuration).toEqual({
          ...actualInput.configuration,
          decibel: actualInput.decibel,
          mfcc: {
            coefficientCount: fixture.coefficientCount,
            dctType: 2,
            normalization: 'ortho',
          },
        });
        expect(result.channels).toHaveLength(fixture.channels.length);
        for (const [channelIndex, expected] of fixture.channels.entries()) {
          const actual = result.channels[channelIndex]!;
          expect(actual).toBeInstanceOf(
            result.precision === 'float32' ? Float32Array : Float64Array,
          );
          expect(actual).toHaveLength(
            sourceFixture.frameCount * fixture.coefficientCount,
          );
          expect(actual).toHaveLength(expected.length);
          for (const [index, value] of expected.entries()) {
            const tolerance =
              (result.precision === 'float32' ? 2e-5 : 2e-11) *
              Math.max(1, Math.abs(value));
            expect(Math.abs(actual[index]! - value)).toBeLessThanOrEqual(tolerance);
          }
        }
      }
    });
  }
});
