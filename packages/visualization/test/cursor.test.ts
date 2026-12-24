/** Exercises cursor behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import {
  decibelSpectrogram,
  magnitudeSpectrogram,
  melSpectrogram,
  powerSpectrogram,
  stft,
  type PcmSignal,
} from '@spectrals/core';
import {
  cursorFromPosition,
  projectCursor,
  readSpectrogramCursor,
} from '../src/cursor.js';
import { createFrequencyScale, createLinearScale } from '../src/scales.js';
import { createSpectrogramModel } from '../src/spectrogram.js';
import { readWaveformSample } from '../src/waveform.js';

const time = createLinearScale({ min: 0, max: 1 }, { start: 0, end: 100 });
const frequency = createFrequencyScale(
  { min: 0, max: 4 },
  { start: 100, end: 0 },
  'linear',
);
const scales = { time, frequency };

function model(empty = false) {
  const signal: PcmSignal = {
    precision: 'float64',
    sampleRate: 8,
    frameCount: empty ? 0 : 8,
    sampleUnit: 'V',
    channels: [new Float64Array(empty ? [] : [1, 0, 0, 0, 0, 2, 0, 0])],
  };
  return createSpectrogramModel(
    magnitudeSpectrogram(
      stft(signal, {
        fftSize: 4,
        windowLength: 4,
        hopSize: 4,
        window: 'rectangular',
        precision: 'float64',
      }),
    ),
  );
}

describe('cursor', () => {
  it('shares time across views and preserves the originating frequency only', () => {
    const cursor = cursorFromPosition('spectrum', scales, { x: 25, y: 50 });
    expect(cursor).toEqual({ viewId: 'spectrum', timeSeconds: 0.25, frequencyHz: 2 });
    expect(projectCursor(cursor, 'spectrum', scales)).toEqual({ x: 25, y: 50 });
    expect(projectCursor(cursor, 'wave', scales)).toEqual({ x: 25 });
    expect(cursorFromPosition('wave', { time }, { x: 25, y: NaN })).toEqual({
      viewId: 'wave',
      timeSeconds: 0.25,
    });
    expect(projectCursor(undefined, 'wave', scales)).toBeUndefined();
  });

  it('rejects misses and the time endpoint, and suppresses cropped frequency', () => {
    expect(cursorFromPosition('s', scales, { x: 100, y: 0 })).toBeUndefined();
    expect(cursorFromPosition('s', scales, { x: NaN, y: 0 })).toBeUndefined();
    expect(cursorFromPosition('s', scales, { x: 0, y: 101 })).toBeUndefined();
    expect(cursorFromPosition('s', scales, { x: 0, y: 0 })?.frequencyHz).toBe(4);
    expect(projectCursor({ viewId: 's', timeSeconds: 1 }, 's', scales)).toBeUndefined();
    expect(
      projectCursor({ viewId: 's', timeSeconds: 0, frequencyHz: Infinity }, 's', scales),
    ).toEqual({ x: 0 });
  });

  it.each([
    'log',
    { kind: 'mel', convention: 'htk' },
    { kind: 'mel', convention: 'slaney' },
  ] as const)('uses nonlinear frequency scales: %s', (kind) => {
    const nonlinear = createFrequencyScale(
      { min: 1, max: 1000 },
      { start: 100, end: 0 },
      kind,
    );
    const cursor = cursorFromPosition(
      's',
      { time, frequency: nonlinear },
      { x: 50, y: 50 },
    );
    expect(projectCursor(cursor, 's', { time, frequency: nonlinear })?.y).toBeCloseTo(50);
  });

  it('returns a Mel decibel cell in the padded tail while PCM has no sample', () => {
    const pcm: PcmSignal = {
      precision: 'float64',
      sampleRate: 8,
      frameCount: 3,
      sampleUnit: 'V',
      channels: [new Float64Array([1, 0, -1])],
    };
    const power = powerSpectrogram(
      stft(pcm, {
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
    const result = decibelSpectrogram(mel, { reference: 1, floorDb: -100 });
    const m = createSpectrogramModel(result);
    const paddedScales = {
      time: createLinearScale(m.time.extent!, { start: 0, end: 100 }),
      frequency: createFrequencyScale(
        m.frequency.extent!,
        { start: 100, end: 0 },
        { kind: 'mel', convention: 'htk' },
      ),
    };
    const cursor = {
      viewId: 'mel',
      timeSeconds: 0.4,
      frequencyHz: m.frequency.coordinateAt(1),
    };
    const hit = readSpectrogramCursor(m, 0, cursor, 'mel', paddedScales);
    expect(hit).toEqual({
      ...m.query(0, 0.4, cursor.frequencyHz),
      quantity: 'decibels',
      valueUnit: 'dB',
    });
    expect(hit?.binIndex).toBe(1);
    expect(readWaveformSample(pcm, 0, cursor.timeSeconds)).toBeUndefined();
  });

  it('returns actual spectral samples and excludes cells touching a crop', () => {
    const m = model();
    const cursor = { viewId: 's', timeSeconds: 0.1, frequencyHz: 2 };
    expect(readSpectrogramCursor(m, 0, cursor, 's', scales)).toEqual({
      ...m.query(0, 0.1, 2),
      quantity: m.result.quantity,
      valueUnit: m.result.valueUnit,
    });
    expect(readSpectrogramCursor(m, 0, cursor, 'other', scales)).toBeUndefined();
    expect(readSpectrogramCursor(model(true), 0, cursor, 's', scales)).toBeUndefined();
    const crop = {
      time,
      frequency: createFrequencyScale(
        { min: 0, max: 1 },
        { start: 100, end: 0 },
        'linear',
      ),
    };
    expect(
      readSpectrogramCursor(m, 0, { ...cursor, frequencyHz: 1 }, 's', crop),
    ).toBeUndefined();
    expect(
      readSpectrogramCursor(m, 0, { ...cursor, frequencyHz: 4 }, 's', scales)?.binIndex,
    ).toBe(2);
  });
});
