/** Verify reference Canvas2D output against scalar cells and color mappings at backing-pixel centers. */

import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const origin = 'http://spectral.test';

test.beforeEach(async ({ page }) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><script type="importmap">{"imports":{"@spectrals/core":"/core.js","@spectrals/annotations":"/annotations.js","@spectrals/visualization":"/visualization.js"}}</script>',
    }),
  );

  for (const name of ['core', 'annotations', 'visualization', 'render-canvas']) {
    const path = fileURLToPath(
      new URL(`../../packages/${name}/dist/index.js`, import.meta.url),
    );
    await page.route(`${origin}/${name}.js`, (route) =>
      route.fulfill({ contentType: 'text/javascript', path }),
    );
  }

  await page.goto(`${origin}/`);
});

test('renders scalar cells into an sRGB canvas at backing-pixel centers', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const coreUrl = '/core.js';
    const visualizationUrl = '/visualization.js';
    const canvasUrl = '/render-canvas.js';
    const { stft, powerSpectrogram, melSpectrogram } = (await import(
      coreUrl
    )) as typeof import('../../packages/core/src/index.js');
    const {
      createSpectrogramModel,
      createViewportModel,
      createIntensityMapper,
      createColorMap,
      lookupColorIndex,
    } = (await import(
      visualizationUrl
    )) as typeof import('../../packages/visualization/src/index.js');
    const { calculateCanvasDimensions, resizeCanvas, drawSpectrogram } = (await import(
      canvasUrl
    )) as typeof import('../../packages/render-canvas/src/index.js');

    const samples = new Float64Array(16);
    const power = powerSpectrogram(
      stft(
        {
          precision: 'float64',
          channels: [samples, samples.slice()],
          frameCount: samples.length,
          sampleRate: 8,
          sampleUnit: null,
        },
        {
          fftSize: 4,
          windowLength: 4,
          hopSize: 4,
          window: 'rectangular',
          precision: 'float64',
        },
      ),
    );
    const mel = melSpectrogram(power, {
      bandCount: 3,
      minFrequency: 0,
      maxFrequency: 4,
      scale: 'htk',
      normalization: 'none',
    });

    // Keep the real transform metadata and use distinct, known scalar cells in each channel.
    for (const source of [power, mel]) {
      for (let frame = 0; frame < source.shape.frameCount; frame++) {
        for (let bin = 0; bin < source.shape.binCount; bin++) {
          const value = (frame + (bin === 0 ? 0 : 1)) % 2;
          source.channels[0][frame * source.shape.binCount + bin] = value;
          source.channels[1][frame * source.shape.binCount + bin] = 1 - value;
        }
      }
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: true, colorSpace: 'srgb' });
    if (!ctx) throw new Error('Canvas 2D is unavailable');
    const options = { cssWidth: 3, cssHeight: 4, devicePixelRatio: 1.5 };
    const calculated = calculateCanvasDimensions(options);
    const resized = resizeCanvas(canvas, options);
    const intensity = createIntensityMapper({
      mode: 'stored',
      range: { min: 0, max: 1 },
    });
    const colorMap = createColorMap('grayscale');
    const table = colorMap.createLookupTable(256);

    /** Compare actual Canvas pixels with the independent cell-center color reference. */
    function compare(
      model: ReturnType<typeof createSpectrogramModel>,
      viewportModel: NonNullable<ReturnType<typeof createViewportModel>>,
      viewport: typeof viewportModel.bounds,
      channelIndex: number,
      colors = colorMap,
    ) {
      drawSpectrogram(ctx!, {
        model,
        viewportModel,
        viewport,
        channelIndex,
        intensity,
        colorMap: colors,
      });
      const actual = Array.from(
        ctx!.getImageData(0, 0, canvas.width, canvas.height).data,
      );
      const expected: number[] = [];
      const lookup = colors === colorMap ? table : colors.createLookupTable(256);
      const scales = viewportModel.scales(viewport, {
        time: { start: 0, end: canvas.width },
        frequency: { start: canvas.height, end: 0 },
      });

      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const value = model.query(
            channelIndex,
            scales.time.fromPosition(x + 0.5),
            scales.frequency.fromPosition(y + 0.5),
          );
          if (!value) throw new Error('Pixel center was outside the spectrogram');
          const offset = lookupColorIndex(intensity.toIntensity(value.value), 256) * 4;
          expected.push(...lookup.subarray(offset, offset + 4));
        }
      }

      return { actual, expected };
    }

    const model = createSpectrogramModel(power);
    const linear = createViewportModel(model, { frequencyScale: 'linear' })!;
    const full = compare(model, linear, linear.bounds, 0);
    const otherChannel = compare(model, linear, linear.bounds, 1);
    const crop = compare(
      model,
      linear,
      { timeSeconds: { min: 0.2, max: 1.7 }, frequencyHz: { min: 0.2, max: 3.8 } },
      0,
    );
    const log = createViewportModel(model, {
      frequencyScale: 'log',
      frequencyBounds: { min: 0.1, max: 4 },
    })!;
    const logarithmic = compare(model, log, log.bounds, 0);
    const melModel = createSpectrogramModel(mel);
    const melViewport = createViewportModel(melModel, {
      frequencyScale: { kind: 'mel', convention: 'htk' },
    })!;
    const melPixels = compare(melModel, melViewport, melViewport.bounds, 0);
    const transparentMap = createColorMap([
      { position: 0, color: [0, 0, 0, 0] },
      { position: 1, color: [255, 255, 255, 255] },
    ]);
    const transparent = compare(model, linear, linear.bounds, 0, transparentMap);
    const beforeResize = Array.from(
      ctx.getImageData(0, 0, canvas.width, canvas.height).data,
    );
    resizeCanvas(canvas, options);
    const afterResize = Array.from(
      ctx.getImageData(0, 0, canvas.width, canvas.height).data,
    );
    const emptyPower = powerSpectrogram(
      stft(
        {
          precision: 'float64',
          channels: [new Float64Array(0)],
          frameCount: 0,
          sampleRate: 8,
          sampleUnit: null,
        },
        {
          fftSize: 4,
          windowLength: 4,
          hopSize: 4,
          window: 'rectangular',
          precision: 'float64',
        },
      ),
    );
    const emptyModel = createSpectrogramModel(emptyPower);
    drawSpectrogram(ctx, {
      model: emptyModel,
      viewportModel: undefined,
      viewport: undefined,
      channelIndex: 0,
      intensity,
      colorMap,
    });
    const cleared = Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data);

    return {
      calculated,
      resized,
      width: canvas.width,
      height: canvas.height,
      full,
      otherChannel,
      crop,
      logarithmic,
      melPixels,
      transparent,
      beforeResize,
      afterResize,
      cleared,
      melCenters: Array.from(mel.axes.frequency.values),
      logBottomFrequency: log
        .scales(log.bounds, {
          time: { start: 0, end: canvas.width },
          frequency: { start: canvas.height, end: 0 },
        })
        .frequency.fromPosition(canvas.height - 0.5),
      dcMax: model.frequency.cellBounds(0).max,
    };
  });

  expect(result.calculated).toEqual({
    cssWidth: 3,
    cssHeight: 4,
    devicePixelRatio: 1.5,
    pixelWidth: 5,
    pixelHeight: 6,
  });
  expect(result.resized).toEqual(result.calculated);
  expect([result.width, result.height]).toEqual([5, 6]);

  for (const image of [
    result.full,
    result.otherChannel,
    result.crop,
    result.logarithmic,
    result.melPixels,
    result.transparent,
  ]) {
    expect(image.actual).toEqual(image.expected);
  }

  expect(result.full.actual.slice(0, 4)).toEqual([255, 255, 255, 255]);
  const bottomRowOffset = (result.height - 1) * result.width * 4;
  expect(result.full.actual.slice(bottomRowOffset, bottomRowOffset + 4)).toEqual([
    0, 0, 0, 255,
  ]);
  expect(result.otherChannel.actual.slice(0, 4)).toEqual([0, 0, 0, 255]);
  expect(result.logBottomFrequency).toBeLessThan(result.dcMax);
  expect(result.melCenters[2] - result.melCenters[1]).toBeGreaterThan(
    result.melCenters[1] - result.melCenters[0],
  );
  expect(result.transparent.actual.filter((_, index) => index % 4 === 3)).toContain(0);
  expect(result.transparent.actual.filter((_, index) => index % 4 === 3)).toContain(255);
  expect(result.afterResize).toEqual(result.beforeResize);
  expect(result.cleared.every((value) => value === 0)).toBe(true);
});
