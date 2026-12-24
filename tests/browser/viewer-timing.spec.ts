/** Verify viewer render instrumentation, waveform refinement, and raster invalidation behavior. */

import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const origin = 'http://spectral.test';

/** Serve the production viewer and its dependencies through a local test origin. */
async function serveViewerModules(page: Page) {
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
}

test('viewer reports content and overlay draws without observer errors disrupting rendering', async ({
  page,
}) => {
  await serveViewerModules(page);
  const samples = await page.evaluate(async () => {
    const controllerUrl = '/controller.js';
    const viewerUrl = '/viewer.js';
    const { createController } = (await import(
      controllerUrl
    )) as typeof import('../../packages/controller/src/index.js');
    const { mountWaveform } = (await import(
      viewerUrl
    )) as typeof import('../../packages/viewer/src/index.js');
    const { waveformEnvelope } = (await import(
      '/core.js' as string
    )) as typeof import('../../packages/core/src/index.js');
    const controller = createController();
    controller.setSource(
      {
        precision: 'float32',
        frameCount: 8,
        sampleRate: 8,
        sampleUnit: 'V',
        channels: [new Float32Array(8)],
      },
      'fixture',
    );
    const samples: import('../../packages/viewer/src/index.js').ViewRenderSample[] = [];
    const cleanup = mountWaveform(document.querySelector('#host')!, controller, {
      loadEnvelope: async (source, options) =>
        waveformEnvelope(
          source as import('../../packages/core/src/index.js').PcmSignal,
          options,
        ),
      onRender(sample) {
        samples.push(sample);
        throw new Error('observer');
      },
    });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    controller.setCursor({ viewId: 'other', timeSeconds: 0.5 });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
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
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    await tick();
    controller.setSource(second);
    await tick();
    const aborted = requests[0].signal.aborted;
    requests[0].resolve(waveformEnvelope(first, { bucketCount: 2 }));
    await tick();
    const staleVisible =
      document.querySelectorAll('.spectral-waveform-svg rect').length > 0;
    requests[1].resolve(waveformEnvelope(second, { bucketCount: 2 }));
    await tick();
    const currentVisible =
      document.querySelectorAll('.spectral-waveform-svg rect').length > 0;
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
    const explicitVisible =
      document.querySelectorAll('.spectral-waveform-svg rect').length > 0;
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
    const unmountSequential = mountWaveform(
      document.querySelector('#host')!,
      controller,
      {
        onError: () => sequentialErrors++,
      },
    );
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
        sample.kind === 'waveform' &&
        sample.contentDrawn &&
        sample.hasData &&
        sample.width > 0 &&
        sample.height > 0,
    ),
  ).toBe(true);
  expect(
    samples.some(
      (sample) =>
        !sample.contentDrawn && sample.hasData && sample.contentDurationMs === 0,
    ),
  ).toBe(true);
  expect(
    samples.every(
      (sample) =>
        sample.durationMs >= sample.contentDurationMs && sample.devicePixelRatio > 0,
    ),
  ).toBe(true);
});

test('waveform retains and reprojects data while a zoomed envelope is pending', async ({
  page,
}) => {
  await serveViewerModules(page);
  const result = await page.evaluate(async () => {
    const { createController } = (await import(
      '/controller.js' as string
    )) as typeof import('../../packages/controller/src/index.js');
    const { mountWaveform } = (await import(
      '/viewer.js' as string
    )) as typeof import('../../packages/viewer/src/index.js');
    const { waveformEnvelope } = (await import(
      '/core.js' as string
    )) as typeof import('../../packages/core/src/index.js');
    const source = {
      precision: 'float32' as const,
      frameCount: 1000,
      sampleRate: 100,
      sampleUnit: null,
      channels: [new Float32Array(1000).fill(0.5)],
    };
    const controller = createController();
    controller.setSource(source);
    const requests: {
      options: import('../../packages/core/src/index.js').WaveformEnvelopeOptions;
      signal: AbortSignal;
      resolve: (value: ReturnType<typeof waveformEnvelope>) => void;
    }[] = [];
    const stop = mountWaveform(document.querySelector('#host')!, controller, {
      loadEnvelope: (_source, options, execution) =>
        new Promise((resolve) =>
          requests.push({ options, signal: execution!.signal!, resolve }),
        ),
    });
    const tick = () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    const count = () => document.querySelectorAll('.spectral-waveform-svg rect').length;
    const root = document.querySelector(
      '[data-spectral-component="waveform-viewer"][data-spectral-part="root"]',
    )!;
    const loading = root.querySelector('[data-spectral-part="loading"]') as HTMLElement;
    const busy = () => ({
      busy: root.getAttribute('aria-busy'),
      labelVisible: !loading.hidden,
    });
    const finish = (index: number) =>
      requests[index].resolve(waveformEnvelope(source, requests[index].options));
    await tick();
    const initialBusy = busy();
    finish(0);
    await tick();
    const initial = count();
    const initialReady = busy();

    controller.setTimeRange({ min: 2, max: 6 });
    await tick();
    const during = count();
    const refining = busy();
    controller.setTimeRange({ min: 3, max: 5 });
    await tick();
    const duringSecond = count();
    const callsDuringGesture = requests.length;
    await new Promise((resolve) => setTimeout(resolve, 120));
    const refinedRequest = requests[1]?.options;
    finish(1);
    await tick();
    const refined = count();
    const refinedReady = busy();

    controller.fitTime();
    await tick();
    const zoomOut = count();
    stop();
    controller.dispose();
    return {
      initial,
      during,
      duringSecond,
      callsDuringGesture,
      refinedRequest,
      refined,
      zoomOut,
      initialBusy,
      initialReady,
      refining,
      refinedReady,
    };
  });
  expect(result.initialBusy).toEqual({ busy: 'true', labelVisible: true });
  expect(result.initialReady).toEqual({ busy: 'false', labelVisible: false });
  expect(result.refining).toEqual({ busy: 'true', labelVisible: false });
  expect(result.refinedReady).toEqual({ busy: 'false', labelVisible: false });
  expect(result.initial).toBeGreaterThan(0);
  expect(result.during).toBeGreaterThan(0);
  expect(result.duringSecond).toBeGreaterThan(0);
  expect(result.callsDuringGesture).toBe(1);
  expect(result.refinedRequest).toMatchObject({ startFrame: 300, endFrame: 500 });
  expect(result.refined).toBeGreaterThan(result.duringSecond);
  expect(result.zoomOut).toBe(result.initial);
});

test('spectrogram viewer skips progress-only rasterization and reuses columns on viewport changes', async ({
  page,
}) => {
  await serveViewerModules(page);
  const result = await page.evaluate(async () => {
    const { createController } = (await import(
      '/controller.js' as string
    )) as typeof import('../../packages/controller/src/index.js');
    const { mountSpectrogram } = (await import(
      '/viewer.js' as string
    )) as typeof import('../../packages/viewer/src/index.js');
    const { powerSpectrogram, stft } = (await import(
      '/core.js' as string
    )) as typeof import('../../packages/core/src/index.js');
    const pcm = {
      sampleRate: 8,
      sampleUnit: null,
      precision: 'float32' as const,
      frameCount: 0,
      channels: [new Float32Array(0)],
    };
    const metadata = powerSpectrogram(
      stft(pcm, {
        fftSize: 4,
        windowLength: 4,
        hopSize: 4,
        window: 'rectangular',
        precision: 'float32',
      }),
    );
    const controller = createController();
    controller.setSource({
      sampleRate: 8,
      sampleUnit: null,
      precision: 'float32',
      frameCount: 8,
      channelCount: 1,
      seekable: true,
      async read(startFrame, frameCount) {
        return { startFrame, frameCount, channels: [new Float32Array(frameCount)] };
      },
    });
    let reportProgress: ((fraction: number) => void) | undefined;
    let finishOverview: (() => void) | undefined;
    controller.startTiledAnalysis({
      framesPerTile: 1,
      maxTiles: 1,
      provider: {
        describe: () => metadata,
        loadTile: () => {
          throw new Error('Expected an overview request');
        },
        loadOverview: (request) =>
          new Promise((resolve) => {
            reportProgress = request.reportProgress;
            finishOverview = () =>
              resolve({
                framesPerBucket: request.framesPerBucket,
                channels: [
                  new Float32Array(
                    Math.ceil(2 / request.framesPerBucket) * metadata.shape.binCount,
                  ).fill(0.5),
                ],
              });
          }),
      },
    });
    const samples: import('../../packages/viewer/src/index.js').ViewRenderSample[] = [];
    const stop = mountSpectrogram(document.querySelector('#host')!, controller, {
      onRender: (sample) => samples.push(sample),
    });
    const tick = () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    await tick();
    reportProgress!(0.25);
    await tick();
    reportProgress!(0.75);
    await tick();
    const progressDraws = samples.filter((sample) => sample.contentDrawn).length;
    finishOverview!();
    await tick();
    const first = samples.at(-1)?.rasterCache;
    const viewport = controller.getSnapshot().viewport!;
    controller.setViewport({
      timeSeconds: { min: 0, max: 0.875 },
      frequencyHz: viewport.frequencyHz,
    });
    await tick();
    const after = samples.at(-1)?.rasterCache;
    const beforeCursor = samples.filter((sample) => sample.contentDrawn).length;
    controller.setCursor({ viewId: 'other', timeSeconds: 0.5 });
    await tick();
    const afterCursor = samples.filter((sample) => sample.contentDrawn).length;
    stop();
    controller.dispose();
    return { progressDraws, first, after, beforeCursor, afterCursor };
  });
  expect(result.progressDraws).toBe(0);
  expect(result.first?.misses).toBe(2);
  expect(result.after?.hits).toBeGreaterThan(result.first!.hits);
  expect(result.after?.misses).toBe(result.first?.misses);
  expect(result.beforeCursor).toBeGreaterThan(0);
  expect(result.afterCursor).toBe(result.beforeCursor);
});
