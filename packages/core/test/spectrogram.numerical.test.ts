/** @file Verifies spectrogram numerical behavior and contracts. */

import { describe, expect, it } from 'vitest';
import {
  assertSpectrogramFixtureSource,
  referenceStft,
} from '../../../validation/fixtures/spectrogram-fixture.js';
import { decodeStftFixture } from '../../../validation/fixtures/stft-fixture.js';
import references from '../../../validation/fixtures/spectrogram.json';
import stftReferences from '../../../validation/fixtures/stft.json';
import { magnitudeSpectrogram, powerSpectrogram, stft } from '../src/index.js';

describe('spectrograms against NumPy 2.2.6', () => {
  it('uses the committed STFT fixture revision', () => {
    assertSpectrogramFixtureSource();
  });
  for (const [fixtureIndex, fixture] of stftReferences.fixtures.entries()) {
    it(`${fixture.name}: ${fixture.inputPrecision} input to ${fixture.outputPrecision} output`, () => {
      const { input, options } = decodeStftFixture(fixture);
      const source = stft(input, options);
      const ArrayType =
        fixture.outputPrecision === 'float32' ? Float32Array : Float64Array;
      const referenceSource = referenceStft(source, fixture);
      for (const [quantity, convert] of [
        ['magnitude', magnitudeSpectrogram],
        ['power', powerSpectrogram],
      ] as const) {
        const result = convert(referenceSource);
        const endToEnd = convert(source);
        expect(result.quantity).toBe(quantity);
        expect(result.precision).toBe(source.precision);
        expect(result.shape).toEqual(source.shape);
        expect(result.axes).toEqual(source.axes);
        expect(result.layout).toBe(source.layout);
        expect(result.channels).toHaveLength(fixture.outputs.length);
        for (const [channelIndex, actual] of result.channels.entries()) {
          expect(actual).toBeInstanceOf(ArrayType);
          const expected =
            references.fixtures[fixtureIndex]!.channels[channelIndex]![quantity];
          expect(actual).toHaveLength(expected.length);
          for (const [index, value] of expected.entries()) {
            const tolerance =
              (fixture.outputPrecision === 'float32' ? 1e-7 : 3e-16) * Math.abs(value);
            expect(Math.abs(actual[index]! - value)).toBeLessThanOrEqual(tolerance);
            const frameSum =
              fixture.outputs[channelIndex]!.frameSums[
                Math.floor(index / fixture.binCount)
              ]!;
            const coefficientScale = Math.hypot(
              fixture.outputs[channelIndex]!.real[index]!,
              fixture.outputs[channelIndex]!.imaginary[index]!,
            );
            const scale =
              quantity === 'magnitude'
                ? frameSum
                : frameSum * (frameSum + coefficientScale);
            const endToEndTolerance =
              (fixture.outputPrecision === 'float32' ? 1e-6 : 1e-12) * scale;
            expect(
              Math.abs(endToEnd.channels[channelIndex]![index]! - value),
            ).toBeLessThanOrEqual(endToEndTolerance);
          }
        }
      }
    });
  }
});
