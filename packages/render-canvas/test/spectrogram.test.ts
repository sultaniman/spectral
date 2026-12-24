/** Exercises spectrogram behavior and boundary cases. */

import { describe, expect, it, vi } from 'vitest';
import {
  decibelSpectrogram,
  melSpectrogram,
  powerSpectrogram,
  stft,
  type PcmSignal,
} from '@spectrals/core';
import {
  createColorMap,
  createIntensityMapper,
  createSpectrogramModel,
  createTiledSpectrogramModel,
  createViewportModel,
  type SpectrogramModel,
} from '@spectrals/visualization';
import {
  drawSpectrogram,
  type DrawSpectrogramOptions,
  type SpectrogramCanvasContext,
} from '../src/spectrogram.js';

function models(empty = false) {
  const samples = new Float64Array(empty ? 0 : 8);
  const signal: PcmSignal = {
    precision: 'float64',
    channels: [samples, samples.slice()],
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

  if (!empty) {
    power.channels[0].set([0, 0.2, 0.4, 0.6, 0.8, 1]);
    power.channels[1].set([1, 0.8, 0.6, 0.4, 0.2, 0]);
  }

  return { power, model: createSpectrogramModel(power) };
}

function canvas(width: number, height: number) {
  const createImageData = vi.fn(
    (w: number, h: number, _settings?: ImageDataSettings) =>
      ({
        width: w,
        height: h,
        colorSpace: 'srgb',
        data: new Uint8ClampedArray(w * h * 4),
      }) as ImageData,
  );
  const putImageData = vi.fn((_image: ImageData, _x: number, _y: number) => {});
  const context: SpectrogramCanvasContext = {
    canvas: { width, height },
    createImageData,
    putImageData,
  };
  return { context, createImageData, putImageData };
}

function options(model: SpectrogramModel): DrawSpectrogramOptions {
  const viewportModel = createViewportModel(model, { frequencyScale: 'linear' });
  return {
    model,
    viewportModel,
    viewport: viewportModel?.bounds,
    channelIndex: 0,
    intensity: createIntensityMapper({ mode: 'stored', range: { min: 0, max: 1 } }),
    colorMap: createColorMap('grayscale'),
  };
}

function bytes(target: ReturnType<typeof canvas>) {
  return Array.from(target.putImageData.mock.calls[0][0].data);
}

const gray = (value: number) => [value, value, value, 255];

describe('drawSpectrogram', () => {
  it('draws time left to right and high frequencies at the top, selecting a channel', () => {
    const { model } = models();
    const target = canvas(2, 4);
    drawSpectrogram(target.context, { ...options(model), channelIndex: 1 });
    expect(target.createImageData).toHaveBeenCalledOnce();
    expect(target.createImageData).toHaveBeenCalledWith(2, 4, { colorSpace: 'srgb' });
    expect(target.putImageData).toHaveBeenCalledOnce();
    expect(target.putImageData.mock.calls[0].slice(1)).toEqual([0, 0]);
    expect(bytes(target)).toEqual([
      ...gray(153),
      ...gray(0),
      ...gray(204),
      ...gray(51),
      ...gray(204),
      ...gray(51),
      ...gray(255),
      ...gray(102),
    ]);
  });

  it('uses custom alpha and respects viewport crops', () => {
    const { model } = models();
    const target = canvas(1, 1);
    const base = options(model);
    drawSpectrogram(target.context, {
      ...base,
      viewport: { timeSeconds: { min: 0.5, max: 1 }, frequencyHz: { min: 0, max: 1 } },
      colorMap: createColorMap([
        { position: 0, color: [10, 20, 30, 40] },
        { position: 1, color: [10, 20, 30, 40] },
      ]),
    });
    expect(bytes(target)).toEqual([10, 20, 30, 40]);

    const cropped = canvas(1, 1);
    drawSpectrogram(cropped.context, {
      ...base,
      viewport: { timeSeconds: { min: 0.5, max: 1 }, frequencyHz: { min: 0, max: 1 } },
    });
    expect(bytes(cropped)).toEqual(gray(153));
  });

  it('samples log-frequency DC and nonuniform Mel cells using the axis model', () => {
    const { power, model } = models();
    const logViewport = createViewportModel(model, {
      frequencyScale: 'log',
      frequencyBounds: { min: 0.1, max: 4 },
    })!;
    const target = canvas(1, 2);
    drawSpectrogram(target.context, {
      ...options(model),
      viewportModel: logViewport,
      viewport: logViewport.bounds,
    });
    expect(bytes(target)).toEqual([...gray(204), ...gray(153)]);

    const mel = melSpectrogram(power, {
      bandCount: 2,
      minFrequency: 0,
      maxFrequency: 4,
      scale: 'htk',
      normalization: 'none',
    });
    mel.channels[0].set([0, 1, 0, 1]);
    const melModel = createSpectrogramModel(mel);
    const melTarget = canvas(1, 2);
    drawSpectrogram(melTarget.context, options(melModel));
    expect(bytes(melTarget)).toEqual([...gray(255), ...gray(0)]);
  });

  it('clears empty data and avoids allocating for a zero-sized canvas', () => {
    const target = canvas(2, 1);
    drawSpectrogram(target.context, options(models(true).model));
    expect(bytes(target)).toEqual(Array(8).fill(0));
    const zero = canvas(0, 10);
    drawSpectrogram(zero.context, options(models().model));
    expect(zero.createImageData).not.toHaveBeenCalled();
    expect(zero.putImageData).not.toHaveBeenCalled();
  });

  it('rejects invalid channel, quantity, viewport and budget before drawing', () => {
    const { power, model } = models();
    const target = canvas(2, 2);
    const base = options(model);
    const db = createIntensityMapper({
      mode: 'decibels',
      sourceQuantity: 'magnitude',
      reference: 1,
      range: { min: -80, max: 0 },
    });
    expect(() => drawSpectrogram(target.context, { ...base, channelIndex: 2 })).toThrow(
      RangeError,
    );
    expect(() => drawSpectrogram(target.context, { ...base, intensity: db })).toThrow(
      TypeError,
    );
    const dbModel = createSpectrogramModel(
      decibelSpectrogram(power, { reference: 1, floorDb: -80 }),
    );
    expect(() =>
      drawSpectrogram(target.context, { ...options(dbModel), intensity: db }),
    ).toThrow(TypeError);
    expect(() =>
      drawSpectrogram(target.context, { ...base, viewport: undefined }),
    ).toThrow(TypeError);
    expect(() =>
      drawSpectrogram(target.context, { ...base, maxRasterBytes: 15 }),
    ).toThrow(RangeError);
    expect(() =>
      drawSpectrogram(target.context, {
        ...base,
        colorMap: { ...base.colorMap, createLookupTable: () => new Uint8Array(4) },
      }),
    ).toThrow(RangeError);
    expect(() => drawSpectrogram(canvas(-1, 2).context, base)).toThrow(RangeError);
    const larger = models().model;
    const fakeAxes = { ...larger, time: { ...larger.time, extent: { min: 0, max: 2 } } };
    const foreign = createViewportModel(fakeAxes, { frequencyScale: 'linear' })!;
    expect(() =>
      drawSpectrogram(target.context, {
        ...base,
        viewportModel: foreign,
        viewport: foreign.bounds,
      }),
    ).toThrow(RangeError);
    expect(target.putImageData).not.toHaveBeenCalled();
  });

  it('does not publish a partially rendered image when a value fails', () => {
    const { power, model } = models();
    power.channels[0][1] = NaN;
    const target = canvas(2, 2);
    expect(() => drawSpectrogram(target.context, options(model))).toThrow(RangeError);
    expect(target.putImageData).not.toHaveBeenCalled();
  });
});

it('renders available tiles identically and leaves missing frames transparent', () => {
  const { power, model } = models();
  const metadata = models(true).power;
  const full = createTiledSpectrogramModel(metadata, 2, [
    { startFrame: 0, result: power },
  ]);
  const denseTarget = canvas(2, 4);
  const fullTarget = canvas(2, 4);
  drawSpectrogram(denseTarget.context, options(model));
  drawSpectrogram(fullTarget.context, { ...options(model), model: full });
  expect(bytes(fullTarget)).toEqual(bytes(denseTarget));
  const first = {
    ...power,
    shape: { ...power.shape, frameCount: 1 },
    channels: power.channels.map((channel) => channel.slice(0, power.shape.binCount)),
  };
  const sparse = createTiledSpectrogramModel(metadata, 2, [
    { startFrame: 0, result: first },
  ]);
  const target = canvas(2, 4);
  drawSpectrogram(target.context, { ...options(model), model: sparse });
  const pixels = bytes(target);
  for (let row = 0; row < 4; row++) {
    expect(pixels.slice(row * 8, row * 8 + 4)).toEqual(
      bytes(denseTarget).slice(row * 8, row * 8 + 4),
    );
    expect(pixels.slice(row * 8 + 4, row * 8 + 8)).toEqual([0, 0, 0, 0]);
  }
});

it('caches borrowed frame columns with bounded LRU storage and preserves generic output', async () => {
  const { createSpectrogramRasterCache } = await import('../src/raster-cache.js');
  const { power, model } = models();
  const base = options(model);
  const rasterCache = createSpectrogramRasterCache({ maxBytes: 32, maxColumns: 2 });
  const frameModel = {
    ...model,
    displayFrameAt: (_channel: number, frame: number) => ({
      values: power.channels[0],
      offset: frame * 3,
    }),
  };
  const first = canvas(2, 4);
  drawSpectrogram(first.context, { ...base, model: frameModel, rasterCache });
  expect(rasterCache.getSnapshot()).toMatchObject({
    misses: 2,
    hits: 0,
    bytes: 32,
    columns: 2,
  });
  const second = canvas(2, 4);
  drawSpectrogram(second.context, { ...base, model: frameModel, rasterCache });
  expect(bytes(second)).toEqual(bytes(first));
  expect(rasterCache.getSnapshot().hits).toBe(2);
  const generic = canvas(2, 4);
  drawSpectrogram(generic.context, {
    ...base,
    model: { ...model, displayFrameAt: undefined },
    rasterCache,
  });
  expect(bytes(generic)).toEqual(bytes(first));
  expect(rasterCache.getSnapshot().hits).toBe(2);
  drawSpectrogram(canvas(2, 4).context, {
    ...base,
    model: frameModel,
    rasterCache,
    colorMap: createColorMap('grayscale'),
  });
  expect(rasterCache.getSnapshot()).toMatchObject({
    misses: 4,
    evictions: 0,
    bytes: 32,
    columns: 2,
  });
  rasterCache.clear();
  expect(rasterCache.getSnapshot()).toMatchObject({
    hits: 2,
    misses: 4,
    evictions: 0,
    bytes: 0,
    columns: 0,
  });
  const singleColumn = createSpectrogramRasterCache({ maxBytes: 16, maxColumns: 1 });
  drawSpectrogram(canvas(2, 4).context, {
    ...base,
    model: frameModel,
    rasterCache: singleColumn,
  });
  expect(singleColumn.getSnapshot()).toMatchObject({
    misses: 2,
    evictions: 1,
    bytes: 16,
    columns: 1,
  });
});

it('invalidates cached columns when the source, intensity, or bin mapping changes', async () => {
  const { createSpectrogramRasterCache } = await import('../src/raster-cache.js');
  const { power, model } = models();
  const base = options(model);
  const rasterCache = createSpectrogramRasterCache();
  const frameModel = {
    ...model,
    displayFrameAt: (_channel: number, frame: number) => ({
      values: power.channels[0],
      offset: frame * 3,
    }),
  };
  drawSpectrogram(canvas(1, 4).context, { ...base, model: frameModel, rasterCache });
  drawSpectrogram(canvas(1, 4).context, {
    ...base,
    model: frameModel,
    rasterCache,
    intensity: createIntensityMapper({ mode: 'stored', range: { min: 0, max: 2 } }),
  });
  drawSpectrogram(canvas(1, 2).context, { ...base, model: frameModel, rasterCache });
  const replacement = power.channels[0].slice();
  drawSpectrogram(canvas(1, 4).context, {
    ...base,
    model: {
      ...frameModel,
      displayFrameAt: (_channel, frame) => ({ values: replacement, offset: frame * 3 }),
    },
    rasterCache,
  });
  expect(rasterCache.getSnapshot()).toMatchObject({ misses: 4, hits: 0 });
  const disabled = createSpectrogramRasterCache({ maxBytes: 4, maxColumns: 1 });
  drawSpectrogram(canvas(1, 4).context, {
    ...base,
    model: frameModel,
    rasterCache: disabled,
  });
  expect(disabled.getSnapshot()).toMatchObject({ misses: 0, bytes: 0, columns: 0 });
});

it('reuses columns across tiled snapshots and respects overview and detail precedence', async () => {
  const { createSpectrogramRasterCache } = await import('../src/raster-cache.js');
  const { power, model } = models();
  const metadata = models(true).power;
  const overview = {
    framesPerBucket: 2,
    channels: [new Float64Array([0.3, 0.5, 0.7]), new Float64Array([0.7, 0.5, 0.3])],
  };
  const rasterCache = createSpectrogramRasterCache();
  const base = options(model);
  const draw = (tiled: ReturnType<typeof createTiledSpectrogramModel>) => {
    const target = canvas(2, 4);
    drawSpectrogram(target.context, { ...base, model: tiled, rasterCache });
    return bytes(target);
  };
  const overviewPixels = draw(createTiledSpectrogramModel(metadata, 2, [], { overview }));
  expect(rasterCache.getSnapshot()).toMatchObject({ misses: 1, hits: 1 });
  const tile = { startFrame: 0, result: power };
  const full = createTiledSpectrogramModel(metadata, 2, [tile], { overview });
  const detailPixels = draw(full);
  expect(detailPixels).not.toEqual(overviewPixels);
  const dense = canvas(2, 4);
  drawSpectrogram(dense.context, base);
  expect(detailPixels).toEqual(bytes(dense));
  expect(draw(createTiledSpectrogramModel(metadata, 2, [tile], { overview }))).toEqual(
    detailPixels,
  );
  expect(rasterCache.getSnapshot()).toMatchObject({ misses: 3, hits: 3 });
  expect(
    draw(
      createTiledSpectrogramModel(metadata, 2, [tile], {
        overview,
        preferOverview: true,
      }),
    ),
  ).toEqual(overviewPixels);
  expect(rasterCache.getSnapshot()).toMatchObject({ misses: 3, hits: 5 });
});
