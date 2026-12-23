/** @file Verifies stft numerical behavior and contracts. */

import { describe, expect, it } from 'vitest';
import { decodeStftFixture } from '../../../validation/fixtures/stft-fixture.js';
import references from '../../../validation/fixtures/stft.json';
import { stft } from '../src/index.js';

describe('STFT against NumPy 2.2.6', () => {
  for (const fixture of references.fixtures) {
    it(`${fixture.name}: ${fixture.inputPrecision} input to ${fixture.outputPrecision} output`, () => {
      const { input, options } = decodeStftFixture(fixture);
      const result = stft(input, options);
      expect(result.shape).toEqual({
        frameCount: fixture.frameCount,
        binCount: fixture.binCount,
      });
      expect(result.layout).toBe('frame-major');
      expect(result.axes.time).toEqual({
        start: 0,
        step: options.hopSize / fixture.sampleRate,
        unit: 'seconds',
      });
      expect(result.axes.frequency).toEqual({
        start: 0,
        step: fixture.sampleRate / options.fftSize,
        unit: 'hertz',
      });
      expect(result.channels).toHaveLength(fixture.channels.length);
      expect(result.precision).toBe(fixture.outputPrecision);
      for (let channel = 0; channel < fixture.outputs.length; channel++) {
        const actual = result.channels[channel]!;
        const expected = fixture.outputs[channel]!;
        const ArrayType =
          fixture.outputPrecision === 'float32' ? Float32Array : Float64Array;
        for (const component of ['real', 'imaginary'] as const) {
          expect(actual[component]).toBeInstanceOf(ArrayType);
          expect(actual[component]).toHaveLength(fixture.frameCount * fixture.binCount);
          for (let index = 0; index < expected[component].length; index++) {
            const value = expected[component][index]!;
            const sum = expected.frameSums[Math.floor(index / fixture.binCount)]!;
            const error = Math.abs(actual[component][index]! - value);
            const tolerance =
              (fixture.outputPrecision === 'float32' ? 1e-7 : 1e-12) * sum +
              (fixture.outputPrecision === 'float32' ? 1e-5 : 1e-10) * Math.abs(value);
            expect(
              error,
              `${fixture.name} channel ${channel} ${component}[${index}]`,
            ).toBeLessThanOrEqual(tolerance);
          }
        }
      }
    });
  }
});
