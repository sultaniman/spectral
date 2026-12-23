/** @file Verifies cross library numerical behavior and contracts. */

import { describe, expect, it } from 'vitest';
import {
  assertCrossLibrarySources,
  crossLibraryReferences,
  evaluateCrossLibrary,
  measureCrossLibrary,
} from '../../../validation/fixtures/cross-library-fixture.js';

describe(`Cross-library validation against librosa ${crossLibraryReferences.librosaVersion} and SciPy ${crossLibraryReferences.scipyVersion}`, () => {
  it('uses the pinned generator and verified audio fixture sources', () => {
    expect(crossLibraryReferences.generatorVersion).toBe(1);
    expect(crossLibraryReferences.numpyVersion).toBe('2.2.6');
    expect(crossLibraryReferences.scipyVersion).toBe('1.15.3');
    expect(crossLibraryReferences.librosaVersion).toBe('0.11.0');
    assertCrossLibrarySources();
  });

  for (const fixture of crossLibraryReferences.fixtures) {
    it(`${fixture.name} / ${fixture.precision} / ${fixture.stftReference}`, () => {
      const { pcm, spectrum, endToEnd, isolated, comparisons } =
        evaluateCrossLibrary(fixture);
      const {
        options,
        sampleRate,
        frameCount,
        binCount,
        melOptions,
        coefficientCount,
        decibel,
        rolloffFraction,
      } = fixture;
      const metadata = {
        layout: 'frame-major',
        precision: fixture.precision,
        sampleRate,
        channelLabels: pcm.channelLabels,
      };
      const stftConfiguration = {
        ...options,
        frameAnchor: 'left',
        tail: 'zero-pad',
        sidedness: 'one-sided',
        fftNormalization: 'none',
        windowNormalization: 'none',
        oneSidedScaling: 'none',
      };
      const time = { start: 0, step: options.hopSize / sampleRate, unit: 'seconds' };
      const frequency = { start: 0, step: sampleRate / options.fftSize, unit: 'hertz' };
      const linearShape = { frameCount, binCount };
      const magnitudeUnit = pcm.sampleUnit;
      const powerUnit = `(${magnitudeUnit})^2`;
      const melUnit =
        melOptions.normalization === 'slaney' ? `(${powerUnit})/Hz` : powerUnit;

      expect(spectrum).toMatchObject({
        ...metadata,
        transform: 'stft',
        quantity: 'complex-coefficient',
        valueUnit: magnitudeUnit,
      });
      expect(spectrum.shape).toEqual(linearShape);
      expect(spectrum.axes).toEqual({ time, frequency });
      expect(spectrum.configuration).toEqual(stftConfiguration);

      for (const results of [endToEnd, isolated]) {
        for (const result of Object.values(results)) {
          expect(result).toMatchObject(metadata);
          expect(result.axes.time).toEqual(time);
        }

        for (const [result, quantity, valueUnit] of [
          [results.magnitude, 'magnitude', magnitudeUnit],
          [results.power, 'power', powerUnit],
          [results.magnitudeDb, 'decibels', 'dB'],
          [results.powerDb, 'decibels', 'dB'],
        ] as const) {
          expect(result).toMatchObject({ transform: 'stft', quantity, valueUnit });
          expect(result.shape).toEqual(linearShape);
          expect(result.configuration).toEqual(stftConfiguration);
          expect(result.axes.frequency).toEqual(frequency);
        }

        expect(results.magnitudeDb.decibel).toEqual({
          sourceQuantity: 'magnitude',
          referenceUnit: magnitudeUnit,
          ...decibel,
        });
        expect(results.powerDb.decibel).toEqual({
          sourceQuantity: 'power',
          referenceUnit: powerUnit,
          ...decibel,
        });

        for (const [result, quantity, valueUnit] of [
          [results.mel, 'power', melUnit],
          [results.melDb, 'decibels', 'dB'],
        ] as const) {
          expect(result).toMatchObject({
            transform: 'mel-spectrogram',
            quantity,
            valueUnit,
          });
          expect(result.shape).toEqual({ frameCount, binCount: melOptions.bandCount });
          expect(result.configuration).toEqual({
            stft: stftConfiguration,
            mel: melOptions,
          });
          expect(result.filterPointsHz).toBeInstanceOf(Float64Array);
          expect(result.filterPointsHz).toHaveLength(fixture.melPointsHz.length);
          expect(result.axes.frequency.unit).toBe('hertz');
          expect(result.axes.frequency.values).toBeInstanceOf(Float64Array);
          expect(result.axes.frequency.values).toHaveLength(melOptions.bandCount);

          for (const [index, expected] of fixture.melPointsHz.entries()) {
            expect(
              Math.abs(result.filterPointsHz[index]! - expected),
            ).toBeLessThanOrEqual(1e-9);
          }

          for (const [index, expected] of fixture.melPointsHz.slice(1, -1).entries()) {
            expect(
              Math.abs(result.axes.frequency.values[index]! - expected),
            ).toBeLessThanOrEqual(1e-9);
          }
        }

        expect(results.melDb.decibel).toEqual({
          sourceQuantity: 'power',
          referenceUnit: melUnit,
          ...decibel,
        });
        expect(results.mfcc).toMatchObject({
          transform: 'mfcc',
          quantity: 'cepstral-coefficient',
          valueUnit: null,
        });
        expect(results.mfcc.shape).toEqual({ frameCount, coefficientCount });
        expect(results.mfcc.axes).toEqual({
          time,
          coefficient: { start: 0, step: 1, unit: 'index' },
        });
        expect(results.mfcc.configuration).toEqual({
          stft: stftConfiguration,
          mel: melOptions,
          decibel: results.melDb.decibel,
          mfcc: { coefficientCount, dctType: 2, normalization: 'ortho' },
        });

        for (const [result, transform, quantity, valueUnit, feature] of [
          [
            results.centroid,
            'spectral-centroid',
            'frequency',
            'hertz',
            { weighting: 'magnitude' },
          ],
          [
            results.bandwidth,
            'spectral-bandwidth',
            'frequency',
            'hertz',
            { weighting: 'magnitude', order: 2 },
          ],
          [
            results.rolloff,
            'spectral-rolloff',
            'frequency',
            'hertz',
            { weighting: 'power', fraction: rolloffFraction },
          ],
          [
            results.flux,
            'spectral-flux',
            'spectral-flux',
            magnitudeUnit,
            { weighting: 'magnitude', norm: 'l2', firstFrame: 'zero' },
          ],
        ] as const) {
          expect(result).toMatchObject({ transform, quantity, valueUnit });
          expect(result.shape).toEqual({ frameCount });
          expect(result.axes).toEqual({ time });
          expect(result.configuration).toEqual({ stft: stftConfiguration, feature });
        }
      }

      expect(endToEnd.rms).toMatchObject({
        transform: 'rms-energy',
        quantity: 'rms-amplitude',
        valueUnit: magnitudeUnit,
      });
      expect(endToEnd.rms.shape).toEqual({ frameCount });
      expect(endToEnd.rms.axes).toEqual({ time });
      expect(endToEnd.rms.configuration).toEqual({
        windowLength: options.windowLength,
        hopSize: options.hopSize,
        window: 'rectangular',
        frameAnchor: 'left',
        tail: 'zero-pad',
      });

      const ArrayType = fixture.precision === 'float32' ? Float32Array : Float64Array;
      for (const comparison of comparisons) {
        expect(comparison.channels).toHaveLength(fixture.channels.length);
        for (const channel of comparison.channels) {
          expect(channel).toBeInstanceOf(ArrayType);
        }

        const metrics = measureCrossLibrary(fixture, comparison);
        expect(metrics.valueCount).toBeGreaterThan(0);
        expect(
          metrics.maxToleranceRatio,
          `${comparison.quantity} / ${comparison.path} / ${metrics.worst}`,
        ).toBeLessThanOrEqual(1);
      }
    });
  }
});
