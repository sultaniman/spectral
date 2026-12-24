/** Verify independent viewer parts, root-owned resources, and synchronized or isolated controllers. */

import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const origin = 'http://spectral-composition.test';

test('parts mount independently while roots own their resources and controllers remain shared or isolated', async ({
  page,
}) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><script type="importmap">{"imports":{"@spectrals/workers":"/workers.js","@spectrals/core":"/core.js","@spectrals/annotations":"/annotations.js","@spectrals/visualization":"/visualization.js","@spectrals/render-svg":"/render-svg.js","@spectrals/render-canvas":"/render-canvas.js"}}</script><div id="one" style="width:400px;height:200px"></div><div id="two" style="width:400px;height:200px"></div><div id="three" style="width:400px;height:200px"></div>`,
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
  const result = await page.evaluate(async () => {
    const { createController } = (await import(
      '/controller.js' as string
    )) as typeof import('../../packages/controller/src/index.js');
    const { mountWaveformRoot, mountSpectrogramRoot } = (await import(
      '/viewer.js' as string
    )) as typeof import('../../packages/viewer/src/index.js');
    const { waveformEnvelope } = (await import(
      '/core.js' as string
    )) as typeof import('../../packages/core/src/index.js');
    const tick = () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    const shared = createController();
    const isolated = createController();
    const source = {
      precision: 'float32' as const,
      frameCount: 8,
      sampleRate: 8,
      sampleUnit: 'V',
      channels: [new Float32Array(8).fill(0.5)],
    };
    shared.setSource(source, 'shared');
    isolated.setSource(source, 'isolated');
    const options = { envelope: waveformEnvelope(source, { bucketCount: 4 }) };
    const one = mountWaveformRoot(document.querySelector('#one')!, shared, options);
    const two = mountWaveformRoot(document.querySelector('#two')!, shared, options);
    const three = mountWaveformRoot(document.querySelector('#three')!, isolated, options);
    const noPartsInitially = !one.root.querySelector('[data-spectral-part="surface"]');
    const selection = one.mountPart('selection');
    const cursor = one.mountPart('cursor');
    const otherSelection = two.mountPart('selection');
    const isolatedSelection = three.mountPart('selection');
    const time = one.mountPart('time-axis');
    await tick();
    const resourceWithoutSurface = !!one.waveform?.getSnapshot().envelope;
    const axisIndependent =
      !!one.root.querySelector('[data-spectral-part="time-axis"]') &&
      !one.root.querySelector('[data-spectral-part="vertical-axis"]');
    shared.setSelections([{ timeSeconds: { min: 0.1, max: 0.5 } }]);
    await tick();
    const drawnShared =
      selection.element.childElementCount > 0 &&
      otherSelection.element.childElementCount > 0;
    const isolatedEmpty = isolatedSelection.element.childElementCount === 0;
    const firstSelection = selection.element.firstChild;
    shared.setCursor({ viewId: one.plot.viewId, timeSeconds: 0.2 });
    await tick();
    const unrelatedPreserved = selection.element.firstChild === firstSelection;
    selection.dispose();
    shared.setSelections([{ timeSeconds: { min: 0.2, max: 0.6 } }]);
    await tick();
    const inactiveUntouched = selection.element.childElementCount === 0;
    const remounted = one.mountPart('selection');
    await tick();
    const remountedDrawn = remounted.element.childElementCount > 0;
    const surface = one.mountPart('surface');
    await tick();
    const surfaceDrawn = surface.element.childElementCount > 0;
    surface.dispose();
    const spectrogram = mountSpectrogramRoot(document.querySelector('#three')!, isolated);
    const raster = spectrogram.mountPart('surface');
    const canvas = raster.element as HTMLCanvasElement;
    canvas.width = 4;
    canvas.height = 4;
    canvas.getContext('2d')!.fillRect(0, 0, 4, 4);
    raster.dispose();
    const remountedRaster = spectrogram.mountPart('surface');
    const noStalePixels =
      canvas.width === 0 && canvas.height === 0 && remountedRaster.element === canvas;
    spectrogram.dispose();
    const resourceSurvived = !!one.waveform?.getSnapshot().envelope;
    const stillShared =
      shared.getSnapshot().selections.length === 1 &&
      otherSelection.element.childElementCount > 0;
    one.dispose();
    const otherSurvived =
      two.root.isConnected && shared.getSnapshot().selections.length === 1;
    cursor.dispose();
    time.dispose();
    remounted.dispose();
    two.dispose();
    three.dispose();
    shared.dispose();
    isolated.dispose();
    return {
      noStalePixels,
      noPartsInitially,
      resourceWithoutSurface,
      axisIndependent,
      drawnShared,
      isolatedEmpty,
      unrelatedPreserved,
      inactiveUntouched,
      remountedDrawn,
      surfaceDrawn,
      resourceSurvived,
      stillShared,
      otherSurvived,
    };
  });
  expect(Object.values(result)).toEqual(Array(Object.keys(result).length).fill(true));
});
