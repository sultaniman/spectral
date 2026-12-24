/** Verify synchronized cursor projection and numeric readouts across differently sized plots. */

import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const origin = 'http://spectral.test';

test('shares cursor positions across differently sized plots without changing their content', async ({
  page,
}) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><script type="importmap">{"imports":{"@spectrals/core":"/core.js","@spectrals/annotations":"/annotations.js","@spectrals/visualization":"/visualization.js"}}</script><canvas width="4" height="4" style="width:200px;height:100px"></canvas><svg width="400" height="100"><rect width="400" height="100"/><g id="cursor"></g></svg>',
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
  const result = await page.evaluate(async () => {
    const visualizationUrl = '/visualization.js';
    const rendererUrl = '/render-svg.js';
    const { createLinearScale, cursorFromPosition, projectCursor } = (await import(
      visualizationUrl
    )) as typeof import('../../packages/visualization/src/index.js');
    const { bindCursorInteraction, drawCursor } = (await import(
      rendererUrl
    )) as typeof import('../../packages/render-svg/src/index.js');
    const canvas = document.querySelector('canvas')!;
    const svg = document.querySelector('svg')!;
    const group = document.querySelector('#cursor') as SVGGElement;
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'red';
    context.fillRect(0, 0, 4, 4);
    const spectrum = {
      time: createLinearScale({ min: 0, max: 10 }, { start: 0, end: 200 }),
      frequency: createLinearScale({ min: 0, max: 1000 }, { start: 100, end: 0 }),
    };
    const waveform = {
      time: createLinearScale({ min: 0, max: 10 }, { start: 0, end: 400 }),
    };
    const changes: (number | undefined)[] = [];
    const stop = bindCursorInteraction(
      [
        { element: canvas, viewId: 'spectrum', getScales: () => spectrum },
        { element: svg, viewId: 'waveform', getScales: () => waveform },
      ],
      (cursor) => {
        changes.push(cursor?.timeSeconds);
        drawCursor(group, {
          projection: projectCursor(cursor, 'waveform', waveform),
          time: { start: 0, end: 400 },
          vertical: { start: 0, end: 100 },
        });
      },
    );
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: rect.left + 100,
        clientY: rect.top + 25,
      }),
    );
    const projectedX = group.firstElementChild?.getAttribute('x1');
    const source = cursorFromPosition('spectrum', spectrum, { x: 100, y: 25 });
    svg.dispatchEvent(new PointerEvent('pointerleave'));
    const remains = group.childElementCount;
    const svgRect = svg.getBoundingClientRect();
    svg.dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: svgRect.left + 100,
        clientY: svgRect.top + 50,
      }),
    );
    canvas.dispatchEvent(new PointerEvent('pointerleave'));
    const afterOtherLeave = group.childElementCount;
    stop();
    stop();
    return {
      projectedX,
      source,
      remains,
      afterOtherLeave,
      changes,
      children: group.childElementCount,
      rect: svg.querySelectorAll('rect').length,
      pixel: [...context.getImageData(0, 0, 1, 1).data],
    };
  });
  expect(result).toEqual({
    projectedX: '200',
    source: { viewId: 'spectrum', timeSeconds: 5, frequencyHz: 750 },
    remains: 1,
    afterOtherLeave: 1,
    changes: [5, 2.5, undefined],
    children: 0,
    rect: 1,
    pixel: [255, 0, 0, 255],
  });
});

test('reads actual spectral cells and PCM samples as the pointer moves between plots', async ({
  page,
}) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
    <script type="importmap">{"imports":{"@spectrals/core":"/core.js","@spectrals/annotations":"/annotations.js","@spectrals/visualization":"/visualization.js"}}</script>
    <style>.panel { position: relative; height: 100px } .overlay { position: absolute; inset: 0; pointer-events: none }</style>
    <div class="panel" style="width:200px">
      <canvas id="spectrum" width="400" height="200" style="width:200px;height:100px"></canvas>
      <svg class="overlay" width="200" height="100"><g id="spectrum-cursor"/></svg>
    </div>
    <div class="panel" style="width:400px">
      <svg id="waveform" width="400" height="100"></svg>
      <svg class="overlay" width="400" height="100"><g id="waveform-cursor"/></svg>
    </div>
    <output id="readout"></output>`,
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
  const expected = await page.evaluate(async () => {
    const urls = {
      core: '/core.js',
      visualization: '/visualization.js',
      svg: '/render-svg.js',
      canvas: '/render-canvas.js',
    };
    const { stft, powerSpectrogram, waveformEnvelope } = (await import(
      urls.core
    )) as typeof import('../../packages/core/src/index.js');
    const {
      createSpectrogramModel,
      createViewportModel,
      createLinearScale,
      createIntensityMapper,
      createColorMap,
      projectCursor,
      readSpectrogramCursor,
      readWaveformSample,
    } = (await import(
      urls.visualization
    )) as typeof import('../../packages/visualization/src/index.js');
    const { drawWaveform, drawCursor, bindCursorInteraction } = (await import(
      urls.svg
    )) as typeof import('../../packages/render-svg/src/index.js');
    const { drawSpectrogram } = (await import(
      urls.canvas
    )) as typeof import('../../packages/render-canvas/src/index.js');
    const pcm = {
      precision: 'float32' as const,
      frameCount: 8,
      sampleRate: 8,
      sampleUnit: 'V',
      channels: [new Float32Array([1, 0, 0.25, 0, -0.75, 0, 0.5, 0])],
    };
    const model = createSpectrogramModel(
      powerSpectrogram(
        stft(pcm, {
          fftSize: 4,
          windowLength: 4,
          hopSize: 4,
          window: 'rectangular',
          precision: 'float32',
        }),
      ),
    );
    const navigation = createViewportModel(model, { frequencyScale: 'linear' })!;
    const viewport = navigation.bounds;
    const spectrum = navigation.scales(viewport, {
      time: { start: 0, end: 200 },
      frequency: { start: 100, end: 0 },
    });
    const waveform = {
      time: createLinearScale(viewport.timeSeconds, { start: 0, end: 400 }),
    };
    const canvas = document.querySelector<HTMLCanvasElement>('#spectrum')!;
    const wave = document.querySelector<SVGSVGElement>('#waveform')!;
    const context = canvas.getContext('2d')!;
    drawSpectrogram(context, {
      model,
      viewportModel: navigation,
      viewport,
      channelIndex: 0,
      intensity: createIntensityMapper({ mode: 'stored', range: { min: 0, max: 2 } }),
      colorMap: createColorMap('grayscale'),
    });
    drawWaveform(wave, {
      envelope: waveformEnvelope(pcm, { bucketCount: 4 }),
      timeSeconds: viewport.timeSeconds,
      width: 400,
      height: 100,
      channelIndex: 0,
      amplitudeLimit: 1,
    });
    const initialPixels = canvas.toDataURL();
    const initialWaveform = wave.innerHTML;
    const spectrumGroup = document.querySelector<SVGGElement>('#spectrum-cursor')!;
    const waveformGroup = document.querySelector<SVGGElement>('#waveform-cursor')!;
    const output = document.querySelector<HTMLOutputElement>('#readout')!;

    bindCursorInteraction(
      [
        { element: canvas, viewId: 'spectrum', getScales: () => spectrum },
        { element: wave, viewId: 'waveform', getScales: () => waveform },
      ],
      (cursor) => {
        const vertical = { start: 0, end: 100 };
        drawCursor(spectrumGroup, {
          projection: projectCursor(cursor, 'spectrum', spectrum),
          time: spectrum.time.range,
          vertical,
        });
        drawCursor(waveformGroup, {
          projection: projectCursor(cursor, 'waveform', waveform),
          time: waveform.time.range,
          vertical,
        });
        output.value = JSON.stringify({
          cursor,
          spectral: readSpectrogramCursor(model, 0, cursor, 'spectrum', spectrum),
          sample: cursor && readWaveformSample(pcm, 0, cursor.timeSeconds),
          plotsPreserved:
            canvas.toDataURL() === initialPixels && wave.innerHTML === initialWaveform,
        });
      },
    );

    return { spectralValue: model.valueAt(0, 1, 1) };
  });

  const spectrumBox = (await page.locator('#spectrum').boundingBox())!;
  await page.mouse.move(spectrumBox.x + 100, spectrumBox.y + 50);
  await expect(page.locator('#spectrum-cursor line')).toHaveCount(2);
  await expect(page.locator('#spectrum-cursor line').first()).toHaveAttribute(
    'x1',
    '100',
  );
  await expect(page.locator('#waveform-cursor line')).toHaveCount(1);
  await expect(page.locator('#waveform-cursor line')).toHaveAttribute('x1', '200');
  const spectralReadout = JSON.parse((await page.locator('#readout').textContent())!);
  expect(spectralReadout).toMatchObject({
    cursor: { timeSeconds: 0.5, frequencyHz: 2 },
    spectral: {
      frameIndex: 1,
      binIndex: 1,
      quantity: 'power',
      value: expected.spectralValue,
    },
    sample: { frameIndex: 4, value: -0.75, sampleUnit: 'V' },
    plotsPreserved: true,
  });

  const waveformBox = (await page.locator('#waveform').boundingBox())!;
  await page.mouse.move(waveformBox.x + 100, waveformBox.y + 50);
  await expect(page.locator('#spectrum-cursor line')).toHaveCount(1);
  await expect(page.locator('#spectrum-cursor line')).toHaveAttribute('x1', '50');
  await expect(page.locator('#waveform-cursor line')).toHaveAttribute('x1', '100');
  const waveformReadout = JSON.parse((await page.locator('#readout').textContent())!);
  expect(waveformReadout.cursor).toEqual({ viewId: 'waveform', timeSeconds: 0.25 });
  expect(waveformReadout.spectral).toBeUndefined();
  expect(waveformReadout.sample).toMatchObject({ frameIndex: 2, value: 0.25 });
  expect(waveformReadout.plotsPreserved).toBe(true);

  await page.mouse.move(waveformBox.x + waveformBox.width + 10, waveformBox.y + 50);
  await expect(page.locator('#spectrum-cursor line')).toHaveCount(0);
  await expect(page.locator('#waveform-cursor line')).toHaveCount(0);
});
