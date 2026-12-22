import { describe, expect, it } from 'vitest';
import { magnitudeSpectrogram, stft, type PcmSignal } from '@spectral/core';
import { createFrequencyScale, createLinearScale } from '../src/scales.js';
import {
  createSelection,
  projectSelection,
  selectedSpectrogramCells,
  selectionPointFromPosition,
} from '../src/selection.js';
import { createSpectrogramModel } from '../src/spectrogram.js';

const time = createLinearScale({ min: 0, max: 1 }, { start: 100, end: 0 });
const frequency = createFrequencyScale({ min: 0, max: 4 }, { start: 100, end: 0 }, 'linear');
const scales = { time, frequency };

describe('selection', () => {
  it('clamps positions and keeps exact endpoints with descending scales', () => {
    expect(selectionPointFromPosition(scales, { x: -5, y: -3 }, 'time-frequency')).toEqual({
      timeSeconds: 1,
      frequencyHz: 4,
    });
    expect(selectionPointFromPosition(scales, { x: 200, y: NaN }, 'time')).toEqual({ timeSeconds: 0 });
    expect(selectionPointFromPosition({ time }, { x: 0, y: 0 }, 'time-frequency')).toBeUndefined();
  });

  it('normalizes and clips source bounds while excluding touching or invalid points', () => {
    expect(
      createSelection({ timeSeconds: 2, frequencyHz: 4 }, { timeSeconds: 0, frequencyHz: 0 }, 'time-frequency', {
        timeSeconds: { min: 0, max: 1 },
        frequencyHz: { min: 1, max: 3 },
      }),
    ).toEqual({ timeSeconds: { min: 0, max: 1 }, frequencyHz: { min: 1, max: 3 } });
    expect(
      createSelection({ timeSeconds: 1 }, { timeSeconds: 2 }, 'time', { timeSeconds: { min: 0, max: 1 } }),
    ).toBeUndefined();
    expect(createSelection({ timeSeconds: -1 }, { timeSeconds: 2 }, 'time')).toBeUndefined();
    expect(
      createSelection({ timeSeconds: 0.1, frequencyHz: 2 }, { timeSeconds: 0.5, frequencyHz: 2 }, 'time-frequency'),
    ).toBeUndefined();
    expect(() =>
      createSelection({ timeSeconds: 0 }, { timeSeconds: 1 }, 'time', { timeSeconds: { min: 1, max: 1 } }),
    ).toThrow();
  });

  it.each(['log', { kind: 'mel', convention: 'htk' }, { kind: 'mel', convention: 'slaney' }] as const)(
    'clips before nonlinear projection: %s',
    (kind) => {
      const nonlinear = createFrequencyScale({ min: 1, max: 4 }, { start: 100, end: 0 }, kind);
      const selection = { timeSeconds: { min: 0.25, max: 2 }, frequencyHz: { min: 0, max: 5 } };
      expect(projectSelection(selection, { time, frequency: nonlinear }, { start: 0, end: 100 })).toEqual({
        x: 0,
        y: 0,
        width: 75,
        height: 100,
      });
      expect(projectSelection(selection, { time }, { start: 100, end: 0 })).toEqual({
        x: 0,
        y: 0,
        width: 75,
        height: 100,
      });
      expect(projectSelection({ timeSeconds: { min: 1, max: 2 } }, scales, { start: 0, end: 100 })).toBeUndefined();
      expect(() => projectSelection({ timeSeconds: { min: 0, max: 0 } }, scales, { start: 0, end: 100 })).toThrow();
    },
  );

  it('projects a partial time-frequency region through log scales and preserves it when panned', () => {
    const log = createFrequencyScale({ min: 10, max: 1000 }, { start: 200, end: 0 }, 'log');
    const region = { timeSeconds: { min: 0.1, max: 0.6 }, frequencyHz: { min: 10, max: 100 } };
    const rect = projectSelection(region, { time, frequency: log }, { start: 200, end: 0 })!;
    expect(rect.x).toBeCloseTo(40);
    expect(rect.width).toBeCloseTo(50);
    expect(rect.y).toBeCloseTo(100);
    expect(rect.height).toBeCloseTo(100);

    const cropped = createFrequencyScale({ min: 100, max: 1000 }, { start: 200, end: 0 }, 'log');
    expect(projectSelection(region, { time, frequency: cropped }, { start: 200, end: 0 })).toBeUndefined();
    expect(projectSelection(region, { time }, { start: 0, end: 50 })?.height).toBe(50);
    expect(region).toEqual({ timeSeconds: { min: 0.1, max: 0.6 }, frequencyHz: { min: 10, max: 100 } });
  });

  it('returns cells with positive intersection', () => {
    const signal: PcmSignal = {
      precision: 'float64',
      sampleRate: 8,
      frameCount: 8,
      sampleUnit: 'V',
      channels: [new Float64Array(8)],
    };
    const model = createSpectrogramModel(
      magnitudeSpectrogram(
        stft(signal, { fftSize: 4, windowLength: 4, hopSize: 4, window: 'rectangular', precision: 'float64' }),
      ),
    );
    expect(
      selectedSpectrogramCells(model, { timeSeconds: { min: 0, max: 0.5 }, frequencyHz: { min: 1, max: 3 } }),
    ).toEqual({ frames: { start: 0, endExclusive: 1 }, bins: { start: 1, endExclusive: 2 } });
    expect(selectedSpectrogramCells(model, { timeSeconds: { min: 0, max: 1 } }).bins).toEqual({
      start: 0,
      endExclusive: 3,
    });
  });
});
