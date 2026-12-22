import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const origin = 'http://spectral.test';

test('viewer reports content and overlay draws without observer errors disrupting rendering', async ({ page }) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><script type="importmap">{"imports":{"@spectral/workers":"/workers.js","@spectral/core":"/core.js","@spectral/annotations":"/annotations.js","@spectral/visualization":"/visualization.js","@spectral/render-svg":"/render-svg.js","@spectral/render-canvas":"/render-canvas.js"}}</script><div id="host" style="width:400px;height:200px"></div>`,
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
    const path = fileURLToPath(new URL(`../../packages/${name}/dist/index.js`, import.meta.url));
    await page.route(`${origin}/${name}.js`, (route) => route.fulfill({ contentType: 'text/javascript', path }));
  }
  await page.goto(`${origin}/`);
  const samples = await page.evaluate(async () => {
    const controllerUrl = '/controller.js';
    const viewerUrl = '/viewer.js';
    const { createController } = (await import(
      controllerUrl
    )) as typeof import('../../packages/controller/src/index.js');
    const { mountWaveform } = (await import(viewerUrl)) as typeof import('../../packages/viewer/src/index.js');
    const { waveformEnvelope } = (await import(
      '/core.js' as string
    )) as typeof import('../../packages/core/src/index.js');
    const controller = createController();
    controller.setSource(
      { precision: 'float32', frameCount: 8, sampleRate: 8, sampleUnit: 'V', channels: [new Float32Array(8)] },
      'fixture',
    );
    const samples: import('../../packages/viewer/src/index.js').ViewRenderSample[] = [];
    const cleanup = mountWaveform(document.querySelector('#host')!, controller, {
      loadEnvelope: async (source, options) =>
        waveformEnvelope(source as import('../../packages/core/src/index.js').PcmSignal, options),
      onRender(sample) {
        samples.push(sample);
        throw new Error('observer');
      },
    });
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    controller.setCursor({ viewId: 'other', timeSeconds: 0.5 });
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    cleanup();
    return samples;
  });
  const cancellation = await page.evaluate(async () => {
    const { createController } = (await import(
      '/controller.js' as string
    )) as typeof import('../../packages/controller/src/index.js');
    const { mountWaveform } = (await import(
      '/viewer.js' as string
    )) as typeof import('../../packages/viewer/src/index.js');
    const { waveformEnvelope } = (await import(
      '/core.js' as string
    )) as typeof import('../../packages/core/src/index.js');
    const controller = createController();
    const first = {
      precision: 'float32' as const,
      frameCount: 8,
      sampleRate: 8,
      sampleUnit: 'V',
      channels: [new Float32Array(8)],
    };
    const second = { ...first, channels: [new Float32Array(8).fill(1)] };
    const requests: {
      options: import('../../packages/core/src/index.js').WaveformEnvelopeOptions;
      signal: AbortSignal;
      resolve: (value: ReturnType<typeof waveformEnvelope>) => void;
    }[] = [];
    controller.setSource(first);
    const cleanup = mountWaveform(document.querySelector('#host')!, controller, {
      loadEnvelope: (_source, _options, execution) =>
        new Promise((resolve) => {
          requests.push({ options: _options, signal: execution!.signal!, resolve });
        }),
    });
    const tick = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await tick();
    controller.setSource(second);
    await tick();
    const aborted = requests[0].signal.aborted;
    requests[0].resolve(waveformEnvelope(first, { bucketCount: 2 }));
    await tick();
    const staleVisible = document.querySelectorAll('.spectral-waveform-svg rect').length > 0;
    requests[1].resolve(waveformEnvelope(second, { bucketCount: 2 }));
    await tick();
    const currentVisible = document.querySelectorAll('.spectral-waveform-svg rect').length > 0;
    const denseCount = requests[0].options.bucketCount;
    cleanup();
    const source = {
      precision: 'float32' as const,
      frameCount: 8,
      sampleRate: 8,
      sampleUnit: 'V',
      channelCount: 1,
      seekable: true,
      async read(startFrame: number, frameCount: number) {
        return { startFrame, frameCount, channels: [new Float32Array(frameCount)] };
      },
    };
    controller.setSource(source);
    let rangeCount = 0;
    const unmountRange = mountWaveform(document.querySelector('#host')!, controller, {
      loadEnvelope: async (_source, options) => {
        rangeCount = options.bucketCount;
        return waveformEnvelope(first, { bucketCount: 2 });
      },
    });
    await tick();
    unmountRange();
    let explicitCalls = 0;
    const unmountExplicit = mountWaveform(document.querySelector('#host')!, controller, {
      envelope: waveformEnvelope(first, { bucketCount: 2 }),
      loadEnvelope: async () => {
        explicitCalls++;
        return waveformEnvelope(first, { bucketCount: 2 });
      },
    });
    await tick();
    const explicitVisible = document.querySelectorAll('.spectral-waveform-svg rect').length > 0;
    unmountExplicit();
    let sequentialReads = 0;
    let sequentialErrors = 0;
    controller.setSource({
      ...source,
      seekable: false,
      async read(startFrame, frameCount) {
        sequentialReads++;
        return source.read(startFrame, frameCount);
      },
    });
    const unmountSequential = mountWaveform(document.querySelector('#host')!, controller, {
      onError: () => sequentialErrors++,
    });
    await tick();
    unmountSequential();
    return {
      aborted,
      staleVisible,
      currentVisible,
      denseCount,
      rangeCount,
      explicitCalls,
      explicitVisible,
      sequentialReads,
      sequentialErrors,
    };
  });
  expect(cancellation).toEqual({
    aborted: true,
    staleVisible: false,
    currentVisible: true,
    denseCount: 84,
    rangeCount: 2048,
    explicitCalls: 0,
    explicitVisible: true,
    sequentialReads: 0,
    sequentialErrors: 0,
  });
  expect(
    samples.some(
      (sample) =>
        sample.kind === 'waveform' && sample.contentDrawn && sample.hasData && sample.width > 0 && sample.height > 0,
    ),
  ).toBe(true);
  expect(samples.some((sample) => !sample.contentDrawn && sample.hasData && sample.contentDurationMs === 0)).toBe(true);
  expect(samples.every((sample) => sample.durationMs >= sample.contentDurationMs && sample.devicePixelRatio > 0)).toBe(
    true,
  );
});
