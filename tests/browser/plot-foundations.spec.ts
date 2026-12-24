/** Verify independent plot display settings, shared geometry, and renderer updates in the browser. */

import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const origin = 'http://spectral-viewer.test';

test('independent plots render local display settings and update without remounting', async ({
  page,
}) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><script type="importmap">{"imports":{"@spectrals/workers":"/workers.js","@spectrals/core":"/core.js","@spectrals/annotations":"/annotations.js","@spectrals/visualization":"/visualization.js","@spectrals/render-svg":"/render-svg.js","@spectrals/render-canvas":"/render-canvas.js"}}</script><div id="a" style="width:400px;height:200px"></div><div id="b" style="width:300px;height:200px"></div><div id="c" style="width:400px;height:200px"></div><div id="d" style="width:400px;height:200px"></div>`,
    }),
  );
  for (const name of [
    'core',
    'annotations',
    'visualization',
    'controller',
    'render-svg',
    'render-canvas',
    'viewer',
    'workers',
  ]) {
    const path = fileURLToPath(
      new URL(`../../packages/${name}/dist/index.js`, import.meta.url),
    );
    await page.route(`${origin}/${name}.js`, (route) =>
      route.fulfill({ contentType: 'text/javascript', path }),
    );
  }
  await page.goto(`${origin}/`);
  await page.addStyleTag({
    path: fileURLToPath(new URL('../../packages/viewer/styles.css', import.meta.url)),
  });
  const result = await page.evaluate(async () => {
    const { createController } = (await import(
      '/controller.js' as string
    )) as typeof import('../../packages/controller/src/index.js');
    const { mountWaveform, mountSpectrogram } = (await import(
      '/viewer.js' as string
    )) as typeof import('../../packages/viewer/src/index.js');
    const { waveformEnvelope, powerSpectrogram, stft } = (await import(
      '/core.js' as string
    )) as typeof import('../../packages/core/src/index.js');
    const { createColorMap, createIntensityMapper } = (await import(
      '/visualization.js' as string
    )) as typeof import('../../packages/visualization/src/index.js');
    const source = {
      precision: 'float32' as const,
      frameCount: 8,
      sampleRate: 8,
      sampleUnit: null,
      channels: [new Float32Array(8).fill(0.1), new Float32Array(8).fill(0.5)],
    };
    const controller = createController();
    controller.setSource(source, 'source');
    const envelope = waveformEnvelope(source, { bucketCount: 2 });
    const tick = () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    let waveformDraws = 0;
    const waveformOnly = mountWaveform(document.querySelector('#a')!, controller, {
      envelope,
      onRender: (sample) => {
        if (sample.contentDrawn) waveformDraws++;
      },
    });
    await tick();
    controller.zoomTime({ factor: 2 });
    await tick();
    const zoomed = waveformOnly.plot.getSnapshot().timeRange;
    controller.panTime(0.5);
    await tick();
    const panned = waveformOnly.plot.getSnapshot().timeRange;
    controller.fitTime();
    await tick();
    const fitted = waveformOnly.plot.getSnapshot().timeRange;
    waveformOnly();
    controller.setResult(
      powerSpectrogram(
        stft(source, {
          fftSize: 4,
          windowLength: 4,
          hopSize: 2,
          window: 'rectangular',
          precision: 'float32',
        }),
      ),
      'source',
    );
    const waveA = mountWaveform(document.querySelector('#a')!, controller, { envelope });
    const waveB = mountWaveform(document.querySelector('#b')!, controller, {
      envelope,
      display: { channelIndex: 1 },
    });
    document.querySelector<HTMLElement>('#a')!.dataset.spectralTheme = 'light';
    const darkHost = document.querySelector<HTMLElement>('#b')!;
    darkHost.dataset.spectralTheme = 'dark';
    const gray = createColorMap('grayscale');
    const magma = createColorMap('magma');
    const intensity = createIntensityMapper({
      mode: 'stored',
      range: { min: 0, max: 1 },
    });
    const specA = mountSpectrogram(document.querySelector('#c')!, controller, {
      display: { colorMap: gray, intensity },
    });
    const specB = mountSpectrogram(document.querySelector('#d')!, controller, {
      display: { colorMap: magma, intensity, channelIndex: 1 },
    });
    await tick();
    const barHeight = (selector: string) =>
      Number(
        document
          .querySelector(`${selector} .spectral-waveform-svg rect`)
          ?.getAttribute('height'),
      );
    const pixels = (selector: string) => {
      const canvas = document.querySelector<HTMLCanvasElement>(`${selector} canvas`)!;
      return [
        ...canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data,
      ];
    };
    const firstHeight = barHeight('#a');
    const secondHeight = barHeight('#b');
    const waveformColor = (selector: string) =>
      getComputedStyle(document.querySelector(`${selector} .spectral-waveform-svg rect`)!)
        .fill;
    const lightWaveformColor = waveformColor('#a');
    const darkWaveformColor = waveformColor('#b');
    darkHost.style.setProperty('--spectral-waveform', '#777');
    const customWaveformColor = waveformColor('#b');
    const unchangedLightColor = waveformColor('#a');
    const barBefore = Number(
      document.querySelector('#b [data-spectral-part="bar"]')?.getAttribute('width'),
    );
    const firstPixels = pixels('#c');
    const secondPixels = pixels('#d');
    const colorsDiffer = firstPixels.some((value, i) => value !== secondPixels[i]);
    const id = waveB.plot.viewId;
    waveB.setOptions({
      envelope,
      display: { channelIndex: 1, waveformAmplitudeLimit: 0.5 },
      waveformStyle: { gapRatio: 0, borderRadius: 0 },
    });
    specB.setOptions({ display: { colorMap: gray, intensity } });
    await tick();
    const changedHeight = barHeight('#b');
    const barAfter = Number(
      document.querySelector('#b [data-spectral-part="bar"]')?.getAttribute('width'),
    );
    const barRadius = document
      .querySelector('#b [data-spectral-part="bar"]')
      ?.getAttribute('rx');
    const updatedPixels = pixels('#d');
    const colorsMatch = firstPixels.every((value, i) => value === updatedPixels[i]);
    const anatomy = [
      'root',
      'plot',
      'surface',
      'overlay',
      'axes',
      'selection',
      'playhead',
      'cursor',
    ].every(
      (part) =>
        !!document.querySelector(
          `#b [data-spectral-component="waveform-viewer"][data-spectral-part="${part}"]`,
        ),
    );
    const state = {
      zoomed,
      panned,
      fitted,
      waveformDraws,
      firstHeight,
      secondHeight,
      lightWaveformColor,
      darkWaveformColor,
      customWaveformColor,
      unchangedLightColor,
      barBefore,
      barAfter,
      barRadius,
      changedHeight,
      colorsDiffer,
      colorsMatch,
      anatomy,
      stableId: waveB.plot.viewId === id,
      widthA: waveA.plot.getSnapshot().width,
      widthB: waveB.plot.getSnapshot().width,
      controllerChannel: controller.getSnapshot().channelIndex,
      controllerAmplitude: controller.getSnapshot().display.waveformAmplitudeLimit,
    };
    waveA();
    waveB();
    specA();
    specB();
    controller.dispose();
    return state;
  });
  expect(result.zoomed).toEqual({ min: 0.25, max: 0.75 });
  expect(result.panned).toEqual({ min: 0.5, max: 1 });
  expect(result.fitted).toEqual({ min: 0, max: 1 });
  expect(result.waveformDraws).toBeGreaterThanOrEqual(4);
  expect(result.secondHeight).toBeGreaterThan(result.firstHeight);
  expect(result.lightWaveformColor).toBe('rgb(17, 17, 17)');
  expect(result.darkWaveformColor).toBe('rgb(245, 245, 245)');
  expect(result.customWaveformColor).toBe('rgb(119, 119, 119)');
  expect(result.unchangedLightColor).toBe(result.lightWaveformColor);
  expect(result.barAfter).toBeGreaterThan(result.barBefore);
  expect(result.barRadius).toBe('0');
  expect(result.changedHeight).toBeGreaterThan(result.secondHeight);
  expect(result.colorsDiffer).toBe(true);
  expect(result.colorsMatch).toBe(true);
  expect(result.anatomy).toBe(true);
  expect(result.stableId).toBe(true);
  expect(result.widthA).toBeGreaterThan(result.widthB);
  expect(result.controllerChannel).toBe(0);
  expect(result.controllerAmplitude).toBe(1);
});
