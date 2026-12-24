/** Verify projected, committed, and preview selections across differently sized plots. */

import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const origin = 'http://spectral.test';

test('shares committed and preview selections across differently sized plots', async ({
  page,
}) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
      <script type="importmap">{"imports":{"@spectrals/core":"/core.js","@spectrals/annotations":"/annotations.js","@spectrals/visualization":"/visualization.js"}}</script>
      <style>body { margin-left: 32px } .panel { position: relative; height: 100px } .overlay { position: absolute; inset: 0; pointer-events: none }</style>
      <div class="panel" style="width:200px"><canvas id="spectrum" width="400" height="200" style="width:200px;height:100px"></canvas><svg class="overlay" width="200" height="100"><g id="s-committed"></g><g id="s-preview"></g><g id="cursor"></g></svg></div>
      <div class="panel" style="width:400px"><svg id="wave" width="400" height="100"></svg><svg class="overlay" width="400" height="100"><g id="w-committed"></g><g id="w-preview"></g></svg></div>
      <output id="state"></output>`,
    }),
  );
  for (const name of [
    'core',
    'annotations',
    'visualization',
    'render-svg',
    'render-canvas',
  ]) {
    const path = fileURLToPath(
      new URL(`../../packages/${name}/dist/index.js`, import.meta.url),
    );
    await page.route(`${origin}/${name}.js`, (route) =>
      route.fulfill({ contentType: 'text/javascript', path }),
    );
  }

  await page.goto(`${origin}/`);
  await page.evaluate(async () => {
    const coreUrl = '/core.js';
    const visualizationUrl = '/visualization.js';
    const svgUrl = '/render-svg.js';
    const canvasUrl = '/render-canvas.js';
    const { stft, powerSpectrogram, waveformEnvelope } = (await import(
      coreUrl
    )) as typeof import('../../packages/core/src/index.js');
    const {
      createLinearScale,
      projectSelection,
      projectCursor,
      createSpectrogramModel,
      createViewportModel,
      createIntensityMapper,
      createColorMap,
    } = (await import(
      visualizationUrl
    )) as typeof import('../../packages/visualization/src/index.js');
    const {
      bindSelectionInteraction,
      drawSelection,
      bindCursorInteraction,
      drawCursor,
      drawWaveform,
    } = (await import(svgUrl)) as typeof import('../../packages/render-svg/src/index.js');
    const { drawSpectrogram } = (await import(
      canvasUrl
    )) as typeof import('../../packages/render-canvas/src/index.js');
    const samples = Float32Array.from({ length: 18000 }, (_, i) =>
      Math.sin((i * Math.PI) / 10),
    );
    const pcm = {
      precision: 'float32' as const,
      frameCount: samples.length,
      sampleRate: 2000,
      sampleUnit: 'V',
      channels: [samples],
    };
    const model = createSpectrogramModel(
      powerSpectrogram(
        stft(pcm, {
          fftSize: 4096,
          windowLength: 4096,
          hopSize: 4000,
          precision: 'float32',
          window: 'rectangular',
        }),
      ),
    );
    const navigation = createViewportModel(model, { frequencyScale: 'linear' })!;
    const spectrum = navigation.scales(navigation.bounds, {
      time: { start: 0, end: 200 },
      frequency: { start: 100, end: 0 },
    });
    const waveform = {
      time: createLinearScale(navigation.bounds.timeSeconds, { start: 0, end: 400 }),
    };
    const sourceBounds = () => ({
      timeSeconds: { min: 0, max: pcm.frameCount / pcm.sampleRate },
    });
    const canvas = document.querySelector<HTMLCanvasElement>('#spectrum')!;
    const wave = document.querySelector<SVGSVGElement>('#wave')!;
    drawSpectrogram(canvas.getContext('2d')!, {
      model,
      viewportModel: navigation,
      viewport: navigation.bounds,
      channelIndex: 0,
      intensity: createIntensityMapper({ mode: 'stored', range: { min: 0, max: 1e6 } }),
      colorMap: createColorMap('grayscale'),
    });
    drawWaveform(wave, {
      envelope: waveformEnvelope(pcm, { bucketCount: 30 }),
      timeSeconds: navigation.bounds.timeSeconds,
      width: 400,
      height: 100,
      channelIndex: 0,
      amplitudeLimit: 1,
    });
    const initialPixels = canvas.toDataURL();
    const initialBars = wave.innerHTML;
    const vertical = { start: 0, end: 100 };
    type Selection = import('../../packages/visualization/src/index.js').Selection;
    let committed: Selection | undefined;
    let preview: Selection | undefined;
    const group = (id: string) => document.querySelector<SVGGElement>(id)!;
    const draw = () => {
      for (const [id, scales] of [
        ['s', spectrum],
        ['w', waveform],
      ] as const) {
        drawSelection(
          group(`#${id}-committed`),
          projectSelection(committed, scales, vertical),
        );
        drawSelection(
          group(`#${id}-preview`),
          projectSelection(preview, scales, vertical),
        );
      }
      document.querySelector('#state')!.textContent = JSON.stringify({
        committed,
        preview,
        plotsPreserved:
          canvas.toDataURL() === initialPixels && wave.innerHTML === initialBars,
      });
    };
    const dispose = bindSelectionInteraction(
      [
        {
          element: canvas,
          viewId: 'spectrum',
          getScales: () => spectrum,
          getMode: () => 'time-frequency',
          getBounds: sourceBounds,
        },
        {
          element: wave,
          viewId: 'waveform',
          getScales: () => waveform,
          getMode: () => 'time',
          getBounds: sourceBounds,
        },
      ],
      (event) => {
        if (event.type === 'preview') preview = event.selection;
        if (event.type === 'commit') {
          committed = event.selection;
          preview = undefined;
        }
        if (event.type === 'clear') {
          committed = undefined;
          preview = undefined;
        }
        if (event.type === 'cancel') preview = undefined;
        draw();
      },
    );
    document.addEventListener('dispose-selection', dispose);
    bindCursorInteraction(
      [{ element: canvas, viewId: 'spectrum', getScales: () => spectrum }],
      (cursor) => {
        drawCursor(group('#cursor'), {
          projection: projectCursor(cursor, 'spectrum', spectrum),
          time: spectrum.time.range,
          vertical,
        });
      },
    );
  });

  const wave = (await page.locator('#wave').boundingBox())!;
  const spectrum = (await page.locator('#spectrum').boundingBox())!;
  await page.mouse.move(wave.x + 100, wave.y + 20);
  await page.mouse.down();
  await page.mouse.move(wave.x + 300, wave.y + 80);
  await expect(page.locator('#s-preview rect')).toHaveAttribute('x', '50');
  await expect(page.locator('#s-preview rect')).toHaveAttribute('width', '100');
  await page.mouse.up();
  await expect(page.locator('#w-committed rect')).toHaveAttribute('height', '100');
  expect(JSON.parse((await page.locator('#state').textContent())!).committed).toEqual({
    timeSeconds: { min: 2.5, max: 7.5 },
  });

  await page.mouse.move(spectrum.x + 150, spectrum.y + 25);
  await page.mouse.down();
  await page.mouse.move(spectrum.x + 50, spectrum.y + 75);
  await expect(page.locator('#s-preview rect')).toHaveAttribute('y', '25');
  await expect(page.locator('#s-preview rect')).toHaveAttribute('height', '50');
  await expect(page.locator('#w-preview rect')).toHaveAttribute('height', '100');
  await expect(page.locator('#cursor line')).toHaveCount(2);
  await page.mouse.up();
  expect(JSON.parse((await page.locator('#state').textContent())!).committed).toEqual({
    timeSeconds: { min: 2.5, max: 7.5 },
    frequencyHz: { min: 250, max: 750 },
  });

  await page.mouse.move(spectrum.x + 150, spectrum.y + 25);
  await page.mouse.down();
  await page.mouse.move(spectrum.x - 20, spectrum.y + 75);
  await page.mouse.up();
  expect(JSON.parse((await page.locator('#state').textContent())!).committed).toEqual({
    timeSeconds: { min: 0, max: 7.5 },
    frequencyHz: { min: 250, max: 750 },
  });

  await page.mouse.move(wave.x + 50, wave.y + 50);
  await page.mouse.down();
  await page.mouse.move(wave.x + 150, wave.y + 50);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('#w-preview rect')).toHaveCount(0);
  await expect(page.locator('#s-committed rect')).toHaveAttribute('height', '50');
  await page.mouse.click(wave.x + 50, wave.y + 50);
  await expect(page.locator('#s-committed rect')).toHaveCount(0);

  await page.mouse.move(spectrum.x + 50, spectrum.y + 75);
  await page.mouse.down();
  await page.mouse.move(spectrum.x + 240, spectrum.y + 25);
  await page.mouse.up();
  expect(JSON.parse((await page.locator('#state').textContent())!).committed).toEqual({
    timeSeconds: { min: 2.5, max: 9 },
    frequencyHz: { min: 250, max: 750 },
  });

  await page.mouse.move(wave.x + 50, wave.y + 50);
  await page.mouse.down();
  await page.mouse.move(wave.x + 150, wave.y + 50);
  await page.locator('#wave').dispatchEvent('pointercancel', { pointerId: 99 });
  await expect(page.locator('#w-preview rect')).toHaveCount(1);
  await page.evaluate(() => document.dispatchEvent(new Event('dispose-selection')));
  await expect(page.locator('#w-preview rect')).toHaveCount(0);
  await expect(page.locator('#s-committed rect')).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator('#wave rect')).toHaveCount(30);
  expect(JSON.parse((await page.locator('#state').textContent())!).plotsPreserved).toBe(
    true,
  );
});

test('routes optional annotation taps and resize gestures without changing the ordinary selection', async ({
  page,
}) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
      <script type="importmap">{"imports":{"@spectrals/core":"/core.js","@spectrals/annotations":"/annotations.js","@spectrals/visualization":"/visualization.js"}}</script>
      <div id="plot" style="position:relative;width:200px;height:100px;touch-action:none">
        <div id="annotation" style="position:absolute;left:40px;width:60px;height:100%"></div>
        <div id="handle" style="position:absolute;left:96px;top:46px;width:8px;height:8px"></div>
      </div>
      <output id="state"></output>`,
    }),
  );
  for (const name of ['core', 'annotations', 'visualization', 'render-svg']) {
    const path = fileURLToPath(
      new URL(`../../packages/${name}/dist/index.js`, import.meta.url),
    );
    await page.route(`${origin}/${name}.js`, (route) =>
      route.fulfill({ contentType: 'text/javascript', path }),
    );
  }
  await page.goto(`${origin}/`);
  await page.evaluate(async () => {
    const visualizationUrl = '/visualization.js';
    const svgUrl = '/render-svg.js';
    const { createLinearScale } = (await import(
      visualizationUrl
    )) as typeof import('../../packages/visualization/src/index.js');
    const { bindSelectionInteraction } = (await import(
      svgUrl
    )) as typeof import('../../packages/render-svg/src/index.js');
    type Selection = import('../../packages/visualization/src/index.js').Selection;
    const plot = document.querySelector<HTMLElement>('#plot')!;
    const annotationElement = document.querySelector<HTMLElement>('#annotation')!;
    const handle = document.querySelector<HTMLElement>('#handle')!;
    const scales = {
      time: createLinearScale({ min: 0, max: 10 }, { start: 0, end: 200 }),
    };
    let selection: Selection | undefined = { timeSeconds: { min: 1, max: 4 } };
    let annotation: Selection = { timeSeconds: { min: 2, max: 5 } };
    const ordinary: string[] = [];
    const resize: string[] = [];
    let taps = 0;
    const report = () => {
      document.querySelector('#state')!.textContent = JSON.stringify({
        selection,
        annotation,
        ordinary,
        resize,
        taps,
      });
    };
    bindSelectionInteraction(
      [
        {
          element: plot,
          viewId: 'test',
          getScales: () => scales,
          getMode: () => 'time',
          getTapAction: (pointer) =>
            pointer.target === annotationElement
              ? () => {
                  taps++;
                  report();
                }
              : undefined,
          getResizeTarget: (pointer) =>
            pointer.target === handle
              ? {
                  selection: annotation,
                  handle: { time: 'max' },
                  bounds: { timeSeconds: { min: 0, max: 8 } },
                  onChange(event) {
                    resize.push(event.type);
                    if (event.type === 'commit') {
                      annotation = event.selection;
                      handle.style.left = `${annotation.timeSeconds.max * 20 - 4}px`;
                    }
                    report();
                  },
                }
              : undefined,
        },
      ],
      (event) => {
        ordinary.push(event.type);
        if (event.type === 'clear') selection = undefined;
        if (event.type === 'commit') selection = event.selection;
        report();
      },
    );
    report();
  });

  const plot = (await page.locator('#plot').boundingBox())!;
  const state = async () => JSON.parse((await page.locator('#state').textContent())!);
  const drag = async (from: number, to: number, cancel = false) => {
    await page.mouse.move(plot.x + from, plot.y + 50);
    await page.mouse.down();
    await page.mouse.move(plot.x + to, plot.y + 50);
    if (cancel) await page.keyboard.press('Escape');
    await page.mouse.up();
  };
  await page.mouse.click(plot.x + 60, plot.y + 50);
  expect(await state()).toMatchObject({
    selection: { timeSeconds: { min: 1, max: 4 } },
    ordinary: ['preview', 'cancel'],
    taps: 1,
  });
  await drag(60, 140);
  expect(await state()).toMatchObject({
    selection: { timeSeconds: { min: 3, max: 7 } },
    annotation: { timeSeconds: { min: 2, max: 5 } },
    taps: 1,
  });
  const previous = await state();

  await drag(100, 190);
  expect(await state()).toMatchObject({
    selection: previous.selection,
    ordinary: previous.ordinary,
    annotation: { timeSeconds: { min: 2, max: 8 } },
    resize: ['preview', 'preview', 'commit'],
  });
  await drag(160, 130, true);
  expect(await state()).toMatchObject({
    selection: previous.selection,
    ordinary: previous.ordinary,
    annotation: { timeSeconds: { min: 2, max: 8 } },
    resize: ['preview', 'preview', 'commit', 'preview', 'preview', 'cancel'],
  });
});
