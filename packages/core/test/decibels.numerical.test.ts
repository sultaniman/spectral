/** @file Verifies decibels numerical behavior and contracts. */

import { describe, expect, it } from 'vitest';
import { decodeStftFixture } from '../../../validation/fixtures/stft-fixture.js';
import references from '../../../validation/fixtures/decibels.json';
import {
  assertDecibelFixtureSource,
  referenceSpectrogram,
} from '../../../validation/fixtures/decibel-fixture.js';
import stftReferences from '../../../validation/fixtures/stft.json';
import {
  decibelSpectrogram,
  magnitudeSpectrogram,
  powerSpectrogram,
  stft,
} from '../src/index.js';

describe('decibels against NumPy 2.2.6', () => {
  it('uses the committed scalar and STFT fixture revisions', () => {
    assertDecibelFixtureSource();
  });
  for (const [fixtureIndex, fixture] of stftReferences.fixtures.entries()) {
    it(`${fixture.name}: ${fixture.inputPrecision} input to ${fixture.outputPrecision} output`, () => {
      const { input, options } = decodeStftFixture(fixture);
      const source = stft(input, options);
      for (const [quantity, convert] of [
        ['magnitude', magnitudeSpectrogram],
        ['power', powerSpectrogram],
      ] as const) {
        const linear = convert(source);
        const referenceSource = referenceSpectrogram(linear, fixtureIndex);
        for (const [configIndex, config] of references.configs.entries()) {
          const actual = decibelSpectrogram(referenceSource, config);
          const endToEnd = decibelSpectrogram(linear, config);
          expect(actual.quantity).toBe('decibels');
          expect(actual.valueUnit).toBe('dB');
          expect(actual.precision).toBe(linear.precision);
          expect(actual.shape).toEqual(linear.shape);
          expect(actual.axes).toEqual(linear.axes);
          expect(actual.configuration).toEqual(linear.configuration);
          expect(actual.channelLabels).toEqual(linear.channelLabels);
          expect(actual.channels).toHaveLength(fixture.outputs.length);
          expect(actual.decibel).toEqual({
            sourceQuantity: quantity,
            reference: config.reference,
            referenceUnit: linear.valueUnit,
            floorDb: config.floorDb,
          });
          for (const [channelIndex, channel] of actual.channels.entries()) {
            const expected =
              references.fixtures[fixtureIndex]!.channels[channelIndex]![quantity][
                configIndex
              ]!;
            expect(channel).toHaveLength(expected.length);
            expect(channel).toHaveLength(linear.shape.frameCount * linear.shape.binCount);
            for (const [index, value] of expected.entries()) {
              expect(Math.abs(channel[index]! - value)).toBeLessThanOrEqual(
                fixture.outputPrecision === 'float32' ? 0.00001 : 1e-12,
              );
              expect(
                Math.abs(endToEnd.channels[channelIndex]![index]! - value),
              ).toBeLessThanOrEqual(
                fixture.outputPrecision === 'float32' ? 0.0001 : 1e-10,
              );
            }
          }
        }
      }
    });
  }
});
