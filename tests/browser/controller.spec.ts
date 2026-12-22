import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const origin = 'http://spectral.test';

test('one controller coordinates rendered views, shared interactions and analysis state', async ({ page }) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
    <script type="importmap">{"imports":{"@spectral/core":"/core.js","@spectral/annotations":"/annotations.js","@spectral/visualization":"/visualization.js"}}</script>
    <style>.panel { position: relative; height: 100px } .overlay { position: absolute; inset: 0; pointer-events: none }</style>
    <div class="panel" style="width:200px"><canvas id="spectrum" width="400" height="200" style="width:200px;height:100px"></canvas><svg class="overlay" width="200" height="100"><g id="s-selection"/><g id="s-cursor"/></svg></div>
    <div class="panel" style="width:400px"><svg id="waveform" width="400" height="100"></svg><svg class="overlay" width="400" height="100"><g id="w-selection"/><g id="w-cursor"/></svg></div>
    <output id="state"></output>`,
    }),
  );

  for (const name of ['core', 'annotations', 'visualization', 'controller', 'render-svg', 'render-canvas']) {
    const path = fileURLToPath(new URL(`../../packages/${name}/dist/index.js`, import.meta.url));
    await page.route(`${origin}/${name}.js`, (route) => route.fulfill({ contentType: 'text/javascript', path }));
  }

  await page.goto(`${origin}/`);
  const expected = await page.evaluate(async () => {
    const urls = {
      core: '/core.js',
      controller: '/controller.js',
      visualization: '/visualization.js',
      svg: '/render-svg.js',
      canvas: '/render-canvas.js',
    };
    const { stft, powerSpectrogram, waveformEnvelope } = (await import(
      urls.core
    )) as typeof import('../../packages/core/src/index.js');
    const { createController } = (await import(
      urls.controller
    )) as typeof import('../../packages/controller/src/index.js');
    const { createLinearScale, projectCursor, projectSelection, readWaveformSample, readSpectrogramCursor } =
      (await import(urls.visualization)) as typeof import('../../packages/visualization/src/index.js');
    const { drawWaveform, drawCursor, drawSelection, bindCursorInteraction, bindSelectionInteraction } = (await import(
      urls.svg
    )) as typeof import('../../packages/render-svg/src/index.js');
    const { drawSpectrogram } = (await import(
      urls.canvas
    )) as typeof import('../../packages/render-canvas/src/index.js');
    const signal = {
      precision: 'float32' as const,
      frameCount: 8,
      sampleRate: 8,
      sampleUnit: 'V',
      channels: [new Float32Array([1, 0, 0.25, 0, -0.75, 0, 0.5, 0])],
    };
    const envelope = waveformEnvelope(signal, { bucketCount: 4 });
    const canvas = document.querySelector<HTMLCanvasElement>('#spectrum')!;
    const wave = document.querySelector<SVGSVGElement>('#waveform')!;
    const group = (id: string) => document.querySelector<SVGGElement>(id)!;
    const context = canvas.getContext('2d')!;
    const controller = createController();
    const { getSnapshot } = controller;
    const spectrumPositions = { time: { start: 0, end: 200 }, frequency: { start: 100, end: 0 } };
    const waveformPositions = { start: 0, end: 400 };
    const vertical = { start: 0, end: 100 };

    function spectrumScales() {
      const { viewportModel, viewport } = getSnapshot();
      return viewportModel && viewport ? viewportModel.scales(viewport, spectrumPositions) : undefined;
    }

    function waveformScales() {
      const { timeRange } = getSnapshot();
      return timeRange ? { time: createLinearScale(timeRange, waveformPositions) } : undefined;
    }

    type Snapshot = ReturnType<typeof getSnapshot>;
    let drawn: Snapshot | undefined;
    let redraws = 0;
    const statuses: string[] = [];

    controller.subscribe(() => {
      const snapshot = getSnapshot();
      statuses.push(snapshot.analysis.status);
      const {
        spectrogram,
        viewportModel,
        viewport,
        display,
        timeRange,
        channelIndex,
        cursor,
        selectionPreview,
        selections,
      } = snapshot;
      const spectrum = spectrumScales();
      const waveform = waveformScales();

      if (
        spectrogram &&
        viewportModel &&
        viewport &&
        display.intensity &&
        timeRange &&
        channelIndex !== undefined &&
        (!drawn ||
          drawn.result !== snapshot.result ||
          drawn.viewport !== viewport ||
          drawn.display !== display ||
          drawn.channelIndex !== channelIndex)
      ) {
        drawSpectrogram(context, {
          model: spectrogram,
          viewportModel,
          viewport,
          channelIndex,
          intensity: display.intensity,
          colorMap: display.colorMap,
        });
        drawWaveform(wave, {
          envelope,
          timeSeconds: timeRange,
          width: 400,
          height: 100,
          channelIndex,
          amplitudeLimit: display.waveformAmplitudeLimit,
        });
        drawn = snapshot;
        redraws++;
      }

      const selection = selectionPreview ?? selections[0];
      if (spectrum) {
        drawCursor(group('#s-cursor'), {
          projection: projectCursor(cursor, 'spectrum', spectrum),
          time: spectrum.time.range,
          vertical,
        });
        drawSelection(group('#s-selection'), projectSelection(selection, spectrum, vertical));
      }

      if (waveform) {
        drawCursor(group('#w-cursor'), {
          projection: projectCursor(cursor, 'waveform', waveform),
          time: waveform.time.range,
          vertical,
        });
        drawSelection(group('#w-selection'), projectSelection(selection, waveform, vertical));
      }

      const spectralValue =
        spectrogram && spectrum && channelIndex !== undefined
          ? readSpectrogramCursor(spectrogram, channelIndex, cursor, 'spectrum', spectrum)
          : undefined;
      const sample =
        cursor && channelIndex !== undefined && readWaveformSample(signal, channelIndex, cursor.timeSeconds);
      document.querySelector('#state')!.textContent = JSON.stringify({
        status: snapshot.analysis.status,
        cursor,
        selections,
        spectralValue,
        sample,
        redraws,
      });
    });

    controller.setSource(signal, 'urn:audio:fixture');
    const result = await controller.analyze(async ({ source, reportProgress }) => {
      if (!('channels' in source)) throw new Error('Expected PCM');
      reportProgress(0.5);
      return powerSpectrogram(
        stft(source, { fftSize: 4, windowLength: 4, hopSize: 4, window: 'rectangular', precision: 'float32' }),
      );
    });

    const plots = [
      { element: canvas, viewId: 'spectrum', getScales: spectrumScales, getMode: () => 'time-frequency' as const },
      { element: wave, viewId: 'waveform', getScales: waveformScales, getMode: () => 'time' as const },
    ];
    bindCursorInteraction(plots, controller.setCursor);
    bindSelectionInteraction(plots, controller.updateSelection);
    document.addEventListener('zoom-controller', () => controller.zoom({ time: { factor: 2 } }));
    return { statuses, borrowed: result === getSnapshot().result, value: getSnapshot().spectrogram!.valueAt(0, 1, 1) };
  });

  expect(expected.statuses).toEqual(['idle', 'running', 'running', 'ready']);
  expect(expected.borrowed).toBe(true);
  const canvas = (await page.locator('#spectrum').boundingBox())!;
  const wave = (await page.locator('#waveform').boundingBox())!;
  await page.mouse.move(canvas.x + 100, canvas.y + 50);
  await expect(page.locator('#s-cursor line')).toHaveCount(2);
  await expect(page.locator('#w-cursor line')).toHaveAttribute('x1', '200');
  const state = async () => JSON.parse((await page.locator('#state').textContent())!);
  expect(await state()).toMatchObject({
    status: 'ready',
    cursor: { timeSeconds: 0.5, frequencyHz: 2 },
    spectralValue: { value: expected.value },
    sample: { frameIndex: 4, value: -0.75 },
    redraws: 1,
  });

  await page.mouse.move(wave.x + 100, wave.y + 50);
  await page.mouse.down();
  await page.mouse.move(wave.x + 300, wave.y + 50);
  await page.mouse.up();
  expect((await state()).selections).toEqual([{ timeSeconds: { min: 0.25, max: 0.75 } }]);
  expect((await state()).redraws).toBe(1);
  await expect(page.locator('#s-selection rect')).toHaveAttribute('width', '100');
  await expect(page.locator('#w-selection rect')).toHaveAttribute('width', '200');

  await page.evaluate(() => document.dispatchEvent(new Event('zoom-controller')));
  await expect(page.locator('#s-selection rect')).toHaveAttribute('width', '200');
  await expect(page.locator('#w-selection rect')).toHaveAttribute('width', '400');
  expect((await state()).redraws).toBe(2);
});
