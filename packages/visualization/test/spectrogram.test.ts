/** Exercises spectrogram behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import {
  decibelSpectrogram,
  magnitudeSpectrogram,
  melSpectrogram,
  powerSpectrogram,
  stft,
  type PcmSignal,
  type Precision,
} from '@spectrals/core';
import {
  createSpectrogramModel,
  createTiledSpectrogramModel,
  type SpectrogramData,
} from '../src/spectrogram.js';

function results(precision: Precision, empty = false) {
  const samples = empty ? [] : [1, 0, 0, 0, 0, 2, 0, 0];
  const channelSamples = [samples, samples.map((value) => value * 2)];
  const format = {
    frameCount: samples.length,
    sampleRate: 8,
    sampleUnit: 'V',
    channelLabels: ['left', 'right'],
  };

  const input: PcmSignal =
    precision === 'float32'
      ? {
          ...format,
          precision,
          channels: channelSamples.map((values) => new Float32Array(values)),
        }
      : {
          ...format,
          precision,
          channels: channelSamples.map((values) => new Float64Array(values)),
        };
  const coefficients = stft(input, {
    fftSize: 4,
    windowLength: 4,
    hopSize: 4,
    window: 'rectangular',
    precision,
  });
  const magnitude = magnitudeSpectrogram(coefficients);
  const power = powerSpectrogram(coefficients);
  const mel = melSpectrogram(power, {
    bandCount: 2,
    minFrequency: 0,
    maxFrequency: 4,
    scale: 'htk',
    normalization: 'none',
  });
  return [
    magnitude,
    power,
    decibelSpectrogram(magnitude, { reference: 1, floorDb: -80 }),
    mel,
    decibelSpectrogram(mel, { reference: 1, floorDb: -80 }),
  ] as const;
}

describe('spectrogram model', () => {
  it.each(['float32', 'float64'] as const)(
    'queries all scalar transforms in %s without copying',
    (precision) => {
      for (const result of results(precision)) {
        const model = createSpectrogramModel(result);
        expect(model.result).toBe(result);
        expect(model.result.channels[1]).toBe(result.channels[1]);
        expect(model.channelCount).toBe(2);
        const frequencyHz = model.frequency.coordinateAt(1);
        const hit = model.query(1, model.time.coordinateAt(1), frequencyHz);
        expect(hit).toEqual({
          channelIndex: 1,
          frameIndex: 1,
          binIndex: 1,
          timeSeconds: model.time.coordinateAt(1),
          frequencyHz,
          value: result.channels[1][result.shape.binCount + 1],
        });
        expect(model.valueAt(1, 0, 0)).toBe(result.channels[1][0]);
        const frame = model.displayFrameAt!(1, 1)!;
        expect(frame.values).toBe(result.channels[1]);
        expect(frame.offset).toBe(result.shape.binCount);
        expect(frame.values[frame.offset + 1]).toBe(model.valueAt(1, 1, 1));
        expect(() => model.displayFrameAt!(2, 0)).toThrow(RangeError);
        expect(() => model.displayFrameAt!(0, 2)).toThrow(RangeError);
        expect(model.query(0, NaN, frequencyHz)).toBeUndefined();
        expect(model.query(0, 100, frequencyHz)).toBeUndefined();
        expect(() => model.query(2, NaN, NaN)).toThrow(RangeError);
        expect(() => model.valueAt(0, -1, 0)).toThrow(RangeError);
        expect(() => model.valueAt(0, 0, result.shape.binCount)).toThrow(RangeError);
        expect(() => model.valueAt(0, 0.5, 0)).toThrow(RangeError);
      }
    },
  );

  it('uses frame starts and Mel centers when querying cell boundaries', () => {
    const result = results('float64')[3];
    const model = createSpectrogramModel(result);
    const first = model.frequency.cellBounds(0);
    const last = model.frequency.cellBounds(1);
    expect(
      model.query(0, model.time.coordinateAt(0), model.frequency.coordinateAt(0))
        ?.frequencyHz,
    ).toBe(result.axes.frequency.values[0]);
    expect(model.frequency.indexAt(first.min)).toBe(0);
    expect(model.frequency.indexAt(last.max)).toBe(1);
    const boundary = first.max;
    const index = model.frequency.indexAt(boundary);
    expect(index).toBe(1);
    expect(model.query(0, model.time.coordinateAt(0), boundary)?.binIndex).toBe(index);
  });

  it('uses the supplied time origin and step', () => {
    const result = results('float64')[0];
    const shifted = {
      ...result,
      axes: { ...result.axes, time: { start: 5, step: 0.25, unit: 'seconds' as const } },
    };
    const model = createSpectrogramModel(shifted);
    expect(model.query(0, 5.3, 0)?.timeSeconds).toBe(5.25);
    expect(model.query(0, 5.5, 0)).toBeUndefined();
  });

  it('accepts empty results and reports coordinate misses', () => {
    for (const result of results('float32', true)) {
      const model = createSpectrogramModel(result);
      expect(model.time.count).toBe(0);
      expect(model.query(0, 0, 0)).toBeUndefined();
      expect(() => model.valueAt(0, 0, 0)).toThrow(RangeError);
    }
  });

  it('rejects malformed result metadata and buffers', () => {
    const result = results('float64')[0];
    const invalid = [
      { ...result, transform: 'other' },
      { ...result, quantity: 'complex-coefficient' },
      { ...result, layout: 'bin-major' },
      { ...result, precision: 'float32' },
      { ...result, valueUnit: 123 },
      { ...result, shape: { ...result.shape, frameCount: -1 } },
      { ...result, shape: { frameCount: Number.MAX_SAFE_INTEGER, binCount: 3 } },
      { ...result, channels: [] },
      { ...result, channels: [new Float64Array(1)] },
      { ...result, channelLabels: [] },
      { ...result, channelLabels: Array(2) },
      { ...result, sampleRate: 0 },
      { ...result, axes: { ...result.axes, time: { ...result.axes.time, step: 0 } } },
      {
        ...result,
        axes: { ...result.axes, frequency: { ...result.axes.frequency, step: 1 } },
      },
    ];
    for (const input of invalid) {
      expect(() => createSpectrogramModel(input as SpectrogramData)).toThrow();
    }

    const mel = results('float64')[3];
    expect(() =>
      createSpectrogramModel({
        ...mel,
        filterPointsHz: new Float64Array(1),
      } as SpectrogramData),
    ).toThrow();

    const decibels = results('float64')[2];
    expect(() =>
      createSpectrogramModel({ ...decibels, valueUnit: 'V' } as SpectrogramData),
    ).toThrow(TypeError);
  });
});

describe('tiled spectrogram model', () => {
  it.each([0, 3])(
    'reads global coordinates and missing frames for transform %s',
    (index) => {
      const source = results('float64')[index];
      const metadata = results('float64', true)[index];
      const tile = {
        startFrame: 1,
        result: {
          ...source,
          axes: {
            ...source.axes,
            time: { ...source.axes.time, start: source.axes.time.step },
          },
        },
      } as { startFrame: number; result: SpectrogramData };
      const model = createTiledSpectrogramModel(metadata, 4, [tile]);
      expect(model.valueAt(0, 0, 0)).toBeUndefined();
      expect(model.displayFrameAt!(0, 0)).toBeUndefined();
      expect(model.displayValueAt(0, 0, 0)).toBeUndefined();
      expect(model.displayFrameAt!(0, 2)).toEqual({
        values: source.channels[0],
        offset: source.shape.binCount,
      });
      expect(model.valueAt(0, 1, 0)).toBe(source.channels[0][0]);
      expect(model.valueAt(0, 2, 0)).toBe(source.channels[0][source.shape.binCount]);
      expect(
        model.query(0, model.time.coordinateAt(1), model.frequency.coordinateAt(0))
          ?.frameIndex,
      ).toBe(1);
      expect(
        model.query(0, model.time.coordinateAt(3), model.frequency.coordinateAt(0)),
      ).toBeUndefined();
      expect(Object.isFrozen(model.tiles)).toBe(true);
      expect(Object.isFrozen(model.tiles[0])).toBe(true);
      expect(() => model.valueAt(0, 4, 0)).toThrow();
      expect(() => model.displayFrameAt!(0, 4)).toThrow(RangeError);
      expect(() => model.displayValueAt(0, 4, 0)).toThrow(RangeError);
    },
  );

  it('rejects invalid metadata, geometry, overlap, and mismatched descriptors', () => {
    const source = results('float64')[0];
    const metadata = results('float64', true)[0];
    const tile = { startFrame: 0, result: source };
    expect(() => createTiledSpectrogramModel(source, 2, [])).toThrow();
    expect(() => createTiledSpectrogramModel(metadata, 1, [tile])).toThrow();
    expect(() => createTiledSpectrogramModel(metadata, 4, [tile, tile])).toThrow();
    expect(() =>
      createTiledSpectrogramModel(metadata, 2, [
        { ...tile, result: { ...source, valueUnit: 'other' } },
      ]),
    ).toThrow();
    expect(() =>
      createTiledSpectrogramModel(metadata, 2, [{ ...tile, startFrame: 1 }]),
    ).toThrow();
  });

  it('uses a peak overview for wide views and retains exact tile queries', () => {
    const source = results('float64')[0];
    const metadata = results('float64', true)[0];
    const overview = {
      framesPerBucket: 2,
      channels: metadata.channels.map(() => {
        const values = new Float64Array(metadata.shape.binCount * 2);
        values.fill(7, 0, metadata.shape.binCount);
        values.fill(9, metadata.shape.binCount);
        return values;
      }),
    };
    const tile = { startFrame: 0, result: source };
    const wide = createTiledSpectrogramModel(metadata, 4, [tile], {
      overview,
      preferOverview: true,
    });
    expect(wide.displayValueAt(0, 0, 0)).toBe(7);
    expect(wide.displayValueAt(0, 3, 0)).toBe(9);
    expect(wide.valueAt(0, 0, 0)).toBe(source.channels[0][0]);
    expect(wide.valueAt(0, 3, 0)).toBeUndefined();
    const detail = createTiledSpectrogramModel(metadata, 4, [tile], { overview });
    expect(detail.displayValueAt(0, 0, 0)).toBe(source.channels[0][0]);
    expect(detail.displayValueAt(0, 3, 0)).toBe(9);
    expect(wide.displayFrameAt!(0, 0)?.values).toBe(overview.channels[0]);
    expect(wide.displayFrameAt!(0, 1)?.offset).toBe(0);
    expect(detail.displayFrameAt!(0, 0)?.values).toBe(source.channels[0]);
    expect(detail.displayFrameAt!(0, 3)?.offset).toBe(metadata.shape.binCount);
    expect(detail.displayFrameAt!(0, 3)?.values).toBe(overview.channels[0]);
    for (const model of [wide, detail]) {
      expect(() => model.displayFrameAt!(2, 0)).toThrow(RangeError);
      expect(() => model.displayValueAt(0, 0, model.frequency.count)).toThrow(RangeError);
      for (let frameIndex = 0; frameIndex < model.time.count; frameIndex++) {
        const frame = model.displayFrameAt!(1, frameIndex)!;
        for (let bin = 0; bin < model.frequency.count; bin++) {
          expect(frame.values[frame.offset + bin]).toBe(
            model.displayValueAt(1, frameIndex, bin),
          );
        }
      }
    }

    expect(() =>
      createTiledSpectrogramModel(metadata, 4, [], {
        overview: { ...overview, framesPerBucket: 1 },
      }),
    ).toThrow();
  });
});
