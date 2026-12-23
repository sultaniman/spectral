/** @file Verifies acoustic features numerical behavior and contracts. */

import { describe, expect, it } from 'vitest';
import {
  acousticSources,
  assertAcousticFeatureSources,
  evaluateAcousticFeatures,
} from '../../../validation/fixtures/acoustic-feature-fixture.js';
import references from '../../../validation/fixtures/acoustic-features.json';

const metadata = {
  centroid: { transform: 'spectral-centroid', quantity: 'frequency' },
  bandwidth: { transform: 'spectral-bandwidth', quantity: 'frequency' },
  rolloff: { transform: 'spectral-rolloff', quantity: 'frequency' },
  flux: { transform: 'spectral-flux', quantity: 'spectral-flux' },
  rms: { transform: 'rms-energy', quantity: 'rms-amplitude' },
} as const;

const spectralConfiguration = {
  centroid: { weighting: 'magnitude' },
  bandwidth: { weighting: 'magnitude', order: 2 },
  rolloff: { weighting: 'power', fraction: references.rolloffFraction },
  flux: { weighting: 'magnitude', norm: 'l2', firstFrame: 'zero' },
} as const;

describe('acoustic features against NumPy 2.2.6', () => {
  it('uses the committed fixture sources', assertAcousticFeatureSources);

  for (const fixture of references.fixtures) {
    const source = acousticSources[fixture.sourceIndex]!;
    it(`${source.name}: ${source.inputPrecision} input to ${source.outputPrecision} output`, () => {
      const { pcm, paths } = evaluateAcousticFeatures(fixture);

      for (const { feature: key, path, result } of paths) {
        expect(result).toMatchObject(metadata[key]);
        expect(result.layout).toBe('frame-major');
        expect(result.sampleRate).toBe(source.sampleRate);
        expect(result.precision).toBe(source.outputPrecision);
        expect(result.valueUnit).toBe(
          key === 'flux' || key === 'rms' ? pcm.sampleUnit : 'hertz',
        );
        expect(result.shape).toEqual({ frameCount: source.frameCount });
        expect(result.axes).toEqual({
          time: {
            start: 0,
            step: source.options.hopSize / source.sampleRate,
            unit: 'seconds',
          },
        });
        expect(result.channelLabels).toEqual(pcm.channelLabels);
        if (key === 'rms') {
          expect(result.configuration).toEqual({
            windowLength: source.options.windowLength,
            hopSize: source.options.hopSize,
            window: 'rectangular',
            frameAnchor: 'left',
            tail: 'zero-pad',
          });
        } else {
          expect(result.configuration).toEqual({
            stft: {
              ...source.options,
              frameAnchor: 'left',
              tail: 'zero-pad',
              sidedness: 'one-sided',
              fftNormalization: 'none',
              windowNormalization: 'none',
              oneSidedScaling: 'none',
            },
            feature: spectralConfiguration[key],
          });
        }
        expect(result.channels).toHaveLength(fixture.channels.length);
        for (const [channelIndex, reference] of fixture.channels.entries()) {
          const actual = result.channels[channelIndex]!;
          const expected = reference[key];
          expect(actual).toBeInstanceOf(
            result.precision === 'float32' ? Float32Array : Float64Array,
          );
          expect(actual).toHaveLength(source.frameCount);
          expect(actual).toHaveLength(expected.length);
          for (const [index, value] of expected.entries()) {
            if (key === 'rolloff') {
              expect(
                actual[index],
                `${key} ${path} channel ${channelIndex} frame ${index}`,
              ).toBe(value);
            } else {
              const epsilon = result.precision === 'float32' ? 2e-6 : 2e-11;
              const tolerance = epsilon * Math.max(1, Math.abs(value));
              expect(
                Math.abs(actual[index]! - value),
                `${key} ${path} channel ${channelIndex} frame ${index}`,
              ).toBeLessThanOrEqual(tolerance);
            }
          }
        }
      }
    });
  }
});
