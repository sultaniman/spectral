/** Verify source replacement cancels captured selection, resize, and queued wheel interactions. */

import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const origin = 'http://viewer-gestures.test';

test('source replacement cancels captured selection, resize, and queued wheel zoom', async ({
  page,
}) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><script type="importmap">{"imports":{"@spectrals/workers":"/workers.js","@spectrals/core":"/core.js","@spectrals/annotations":"/annotations.js","@spectrals/visualization":"/visualization.js","@spectrals/render-svg":"/render-svg.js","@spectrals/render-canvas":"/render-canvas.js"}}</script><div id="host" style="width:400px;height:200px"></div>`,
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
  await page.evaluate(async () => {
    const { createController } = (await import(
      '/controller.js' as string
    )) as typeof import('../../packages/controller/src/index.js');
    const { mountWaveform } = (await import(
      '/viewer.js' as string
    )) as typeof import('../../packages/viewer/src/index.js');
    const controller = createController();
    const source = (seconds: number) => ({
      precision: 'float32' as const,
      frameCount: seconds * 100,
      sampleRate: 100,
      sampleUnit: 'V',
      channels: [new Float32Array(seconds * 100)],
    });
    controller.setSource(source(1), 'first');
    mountWaveform(document.querySelector('#host')!, controller, {
      wheelZoom: 'modifier',
    });
    Object.assign(window, { fixture: { controller, source } });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });

  const plot = page.locator('[data-spectral-part="plot"]');
  const box = (await plot.boundingBox())!;
  const replace = async () =>
    page.evaluate(() => {
      const { controller, source } = (
        window as unknown as {
          fixture: {
            controller: import('../../packages/controller/src/index.js').SpectralController;
            source: (
              seconds: number,
            ) => import('../../packages/core/src/index.js').PcmSignal;
          };
        }
      ).fixture;
      controller.setSource(source(2), 'second');
    });
  const state = async () =>
    page.evaluate(() => {
      const { controller } = (
        window as unknown as {
          fixture: {
            controller: import('../../packages/controller/src/index.js').SpectralController;
          };
        }
      ).fixture;
      const s = controller.getSnapshot();
      return {
        selections: s.selections,
        preview: s.selectionPreview,
        timeRange: s.timeRange,
      };
    });

  await page.mouse.move(box.x + 50, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 150, box.y + 50);
  await replace();
  await page.mouse.move(box.x + 260, box.y + 50);
  await page.mouse.up();
  expect((await state()).selections).toEqual([]);
  expect((await state()).preview).toBeUndefined();

  await page.mouse.move(box.x + 60, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 40);
  await page.mouse.up();
  await expect(
    page.locator('[data-spectral-part="selection-handle-hitbox"]').first(),
  ).toBeVisible();
  const hit = (await page
    .locator('[data-spectral-part="selection-handle-hitbox"]')
    .first()
    .boundingBox())!;
  await page.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + 40);
  await page.evaluate(() => {
    const { controller, source } = (
      window as unknown as {
        fixture: {
          controller: import('../../packages/controller/src/index.js').SpectralController;
          source: (
            seconds: number,
          ) => import('../../packages/core/src/index.js').PcmSignal;
        };
      }
    ).fixture;
    controller.setSource(source(3), 'third');
  });
  await page.mouse.up();
  expect((await state()).selections).toEqual([]);
  expect((await state()).preview).toBeUndefined();

  const wheel = await page.evaluate(() => {
    const { controller, source } = (
      window as unknown as {
        fixture: {
          controller: import('../../packages/controller/src/index.js').SpectralController;
          source: (
            seconds: number,
          ) => import('../../packages/core/src/index.js').PcmSignal;
        };
      }
    ).fixture;
    const plot = document.querySelector<HTMLElement>('[data-spectral-part="plot"]')!;
    const bounds = plot.getBoundingClientRect();
    const init = {
      deltaY: -120,
      clientX: bounds.left + bounds.width / 2,
      clientY: bounds.top + bounds.height / 2,
      cancelable: true,
    };
    const unmodified = plot.dispatchEvent(new WheelEvent('wheel', init));
    const modified = plot.dispatchEvent(
      new WheelEvent('wheel', { ...init, ctrlKey: true }),
    );
    controller.setSource(source(2), 'fourth');
    return { unmodified, modified };
  });
  expect(wheel).toEqual({ unmodified: true, modified: false });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  expect((await state()).timeRange).toEqual({ min: 0, max: 2 });

  const extent = await page.evaluate(async () => {
    const { createController } = (await import(
      '/controller.js' as string
    )) as typeof import('../../packages/controller/src/index.js');
    const { mountSpectrogram } = (await import(
      '/viewer.js' as string
    )) as typeof import('../../packages/viewer/src/index.js');
    const { stft, powerSpectrogram } = (await import(
      '/core.js' as string
    )) as typeof import('../../packages/core/src/index.js');
    const { controller: prior, source } = (
      window as unknown as {
        fixture: {
          controller: import('../../packages/controller/src/index.js').SpectralController;
          source: (
            seconds: number,
          ) => import('../../packages/core/src/index.js').PcmSignal;
        };
      }
    ).fixture;
    prior.dispose();
    const host = document.querySelector<HTMLElement>('#host')!;
    host.replaceChildren();
    const controller = createController();
    controller.setSource(source(1));
    controller.setResult(
      powerSpectrogram(
        stft(source(2), {
          fftSize: 32,
          windowLength: 32,
          hopSize: 16,
          precision: 'float32',
          window: 'rectangular',
        }),
      ),
    );
    mountSpectrogram(host, controller);
    Object.assign(window, { fixture: { controller, source } });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    return controller.getSnapshot().timeRange;
  });
  expect(extent!.max).toBeGreaterThan(1);
  const spectrum = (await plot.boundingBox())!;
  await page.mouse.move(spectrum.x + spectrum.width * 0.1, spectrum.y + 30);
  await page.mouse.down();
  await page.mouse.move(spectrum.x + spectrum.width * 0.9, spectrum.y + 80);
  await page.mouse.up();
  expect((await state()).selections[0].timeSeconds.max).toBe(1);
});
