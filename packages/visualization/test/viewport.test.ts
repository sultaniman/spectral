/** Exercises viewport behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import { melSpectrogram, powerSpectrogram, stft, type PcmSignal } from '@spectrals/core';
import { createSpectrogramModel } from '../src/spectrogram.js';
import { createViewportModel, type Viewport } from '../src/viewport.js';

function models(empty = false) {
  const samples = new Float64Array(empty ? 0 : 16);
  const signal: PcmSignal = {
    precision: 'float64',
    channels: [samples],
    frameCount: samples.length,
    sampleRate: 8,
    sampleUnit: null,
  };
  const power = powerSpectrogram(
    stft(signal, {
      fftSize: 4,
      windowLength: 4,
      hopSize: 4,
      window: 'rectangular',
      precision: 'float64',
    }),
  );
  const mel = melSpectrogram(power, {
    bandCount: 2,
    minFrequency: 0,
    maxFrequency: 4,
    scale: 'htk',
    normalization: 'none',
  });
  return { linear: createSpectrogramModel(power), mel: createSpectrogramModel(mel) };
}

describe('viewport model', () => {
  it('accepts spectrogram axes and returns undefined for empty time axes', () => {
    const { linear, mel } = models();
    expect(createViewportModel(linear, { frequencyScale: 'linear' })?.bounds).toEqual({
      timeSeconds: { min: 0, max: 2 },
      frequencyHz: { min: 0, max: 4 },
    });
    expect(
      createViewportModel(mel, { frequencyScale: 'linear' })?.visibleRanges({
        timeSeconds: { min: 0, max: 2 },
        frequencyHz: { min: 0, max: 4 },
      }),
    ).toEqual({
      frames: { start: 0, endExclusive: 4 },
      bins: { start: 0, endExclusive: 2 },
    });
    expect(
      createViewportModel(models(true).linear, { frequencyScale: 'linear' }),
    ).toBeUndefined();
  });

  it('crops both axes, zooms around anchors and pans within the bounds', () => {
    const model = createViewportModel(models().linear, {
      frequencyScale: 'log',
      timeBounds: { min: 0.5, max: 2 },
      frequencyBounds: { min: 1, max: 4 },
    })!;
    const initial = model.bounds;
    const zoomed = model.zoom(initial, {
      time: { factor: 2, anchor: 0 },
      frequency: { factor: 2 },
    });
    expect(zoomed.timeSeconds).toEqual({ min: 0.5, max: 1.25 });
    expect(zoomed.frequencyHz.min).toBeCloseTo(Math.SQRT2);
    expect(zoomed.frequencyHz.max).toBeCloseTo(2 * Math.SQRT2);
    const moved = model.pan(zoomed, { time: 10, frequency: -10 });
    expect(moved.timeSeconds).toEqual({ min: 1.25, max: 2 });
    expect(moved.frequencyHz.min).toBe(1);
    expect(moved.frequencyHz.max).toBeCloseTo(2);
    expect(model.zoom(zoomed, {}).frequencyHz).toEqual(zoomed.frequencyHz);
    expect(model.pan(zoomed, { time: 0 })).toEqual(zoomed);
    expect(initial).toEqual({
      timeSeconds: { min: 0.5, max: 2 },
      frequencyHz: { min: 1, max: 4 },
    });
  });

  it('maps to directed screen coordinates and finds cells at exact edges', () => {
    const axes = models().linear;
    const model = createViewportModel(axes, { frequencyScale: 'linear' })!;
    const viewport: Viewport = {
      timeSeconds: { min: 0.5, max: 1.5 },
      frequencyHz: { min: 1, max: 3 },
    };
    const scales = model.scales(viewport, {
      time: { start: 10, end: 110 },
      frequency: { start: 100, end: 0 },
    });
    expect(scales.time.toPosition(1)).toBe(60);
    expect(scales.frequency.toPosition(1)).toBe(100);
    expect(scales.frequency.fromPosition(0)).toBe(3);
    expect(model.visibleRanges(viewport)).toEqual({
      frames: { start: 1, endExclusive: 3 },
      bins: { start: 1, endExclusive: 2 },
    });
    const melAxes = models().mel;
    const edge = melAxes.frequency.cellBounds(0).max;
    const melModel = createViewportModel(melAxes, { frequencyScale: 'linear' })!;
    expect(
      melModel.visibleRanges({
        timeSeconds: { min: 0, max: 0.5 },
        frequencyHz: { min: edge, max: 4 },
      }).bins,
    ).toEqual({ start: 1, endExclusive: 2 });
  });

  it('copies configuration and bounds independently of caller-owned objects', () => {
    const frequencyScale = { kind: 'mel' as const, convention: 'htk' as const };
    const timeBounds = { min: 0, max: 1 };
    const model = createViewportModel(models().linear, { frequencyScale, timeBounds })!;
    timeBounds.max = 2;
    Object.assign(frequencyScale, { convention: 'slaney' });
    expect(model.bounds.timeSeconds.max).toBe(1);
    expect(model.frequencyScale).toEqual({ kind: 'mel', convention: 'htk' });
    expect(
      model
        .scales(model.bounds, {
          time: { start: 0, end: 1 },
          frequency: { start: 0, end: 1 },
        })
        .frequency.toPosition(2),
    ).toBeGreaterThan(0.5);
  });

  it('rejects invalid bounds, viewports and operation options', () => {
    const axes = models().linear;
    expect(() => createViewportModel(axes, { frequencyScale: 'log' })).toThrow();
    expect(() =>
      createViewportModel(axes, {
        frequencyScale: 'linear',
        timeBounds: { min: -1, max: 1 },
      }),
    ).toThrow();
    expect(() =>
      createViewportModel(axes, {
        frequencyScale: 'linear',
        frequencyBounds: { min: 2, max: 2 },
      }),
    ).toThrow();
    const model = createViewportModel(axes, { frequencyScale: 'linear' })!;
    const bad = { ...model.bounds, frequencyHz: { min: -1, max: 2 } };
    expect(() => model.zoom(bad, { time: { factor: 2 } })).toThrow();
    expect(() => model.pan(bad, {})).toThrow();
    expect(() => model.visibleRanges(bad)).toThrow();
    expect(() =>
      model.scales(bad, { time: { start: 0, end: 1 }, frequency: { start: 0, end: 1 } }),
    ).toThrow();
    expect(() => model.zoom(model.bounds, { time: { factor: 0 } })).toThrow();
    expect(() => model.zoom(model.bounds, { time: { factor: 2, anchor: 2 } })).toThrow();
    expect(() => model.pan(model.bounds, { time: NaN })).toThrow();
    expect(() => model.zoom(model.bounds, { time: null } as never)).toThrow();
    expect(() => model.pan(model.bounds, { time: null } as never)).toThrow();
  });
});
