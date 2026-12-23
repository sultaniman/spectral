/** @file Verifies mel numerical behavior and contracts. */

import { describe, expect, it } from 'vitest';
import {
  assertMelSource,
  evaluateMel,
} from '../../../validation/fixtures/mel-fixture.js';
import references from '../../../validation/fixtures/mel.json';
import stftReferences from '../../../validation/fixtures/stft.json';

const sources = [...stftReferences.fixtures, ...references.denseSources];

describe('Mel projection against NumPy 2.2.6', () => {
  it('uses the committed STFT source', assertMelSource);
  for (const fixture of references.fixtures) {
    const source = sources[fixture.sourceIndex]!;
    const { minFrequency, maxFrequency, scale, normalization, bandCount } =
      fixture.options;
    it(`${source.name} ${source.inputPrecision} to ${source.outputPrecision}: ${minFrequency}-${maxFrequency} Hz ${scale} ${normalization}`, () => {
      const { sourceFixture, sourcePower, isolated, endToEnd } = evaluateMel(fixture);
      expect(fixture.channels).toHaveLength(sourceFixture.channels.length);
      for (const result of [isolated, endToEnd]) {
        expect(result.transform).toBe('mel-spectrogram');
        expect(result.quantity).toBe('power');
        expect(result.layout).toBe('frame-major');
        expect(result.precision).toBe(sourceFixture.outputPrecision);
        expect(result.sampleRate).toBe(fixture.sampleRate);
        expect(result.shape).toEqual({
          frameCount: sourceFixture.frameCount,
          binCount: bandCount,
        });
        expect(result.channels).toHaveLength(sourceFixture.channels.length);
        expect(result.configuration).toEqual({
          stft: sourcePower.configuration,
          mel: fixture.options,
        });
        expect(result.axes.time).toEqual(sourcePower.axes.time);
        expect(result.valueUnit).toBe(
          normalization === 'slaney' && sourcePower.valueUnit !== null
            ? `(${sourcePower.valueUnit})/Hz`
            : sourcePower.valueUnit,
        );
        expect(result.axes.frequency.unit).toBe('hertz');
        expect(result.axes.frequency.values).toBeInstanceOf(Float64Array);
        expect(result.axes.frequency.values).toHaveLength(bandCount);
        expect(result.filterPointsHz).toBeInstanceOf(Float64Array);
        expect(result.filterPointsHz).toHaveLength(bandCount + 2);
        for (const [index, point] of fixture.points.entries()) {
          expect(Math.abs(result.filterPointsHz[index]! - point)).toBeLessThan(1e-9);
        }

        for (const [index, point] of fixture.points.slice(1, -1).entries()) {
          expect(Math.abs(result.axes.frequency.values[index]! - point)).toBeLessThan(
            1e-9,
          );
        }

        for (const [channelIndex, expected] of fixture.channels.entries()) {
          const actual = result.channels[channelIndex]!;
          expect(actual).toBeInstanceOf(
            result.precision === 'float32' ? Float32Array : Float64Array,
          );
          expect(expected).toHaveLength(sourceFixture.frameCount * bandCount);
          expect(actual).toHaveLength(expected.length);
          for (const [index, value] of expected.entries()) {
            const tolerance =
              (result.precision === 'float32' ? 2e-6 : 2e-12) *
              Math.max(1, Math.abs(value));
            expect(Math.abs(actual[index]! - value)).toBeLessThanOrEqual(tolerance);
          }
        }
      }
    });
  }
});
