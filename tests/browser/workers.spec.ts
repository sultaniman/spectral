/** Verify actual browser workers, analysis tile coordination, bounded reads, and waveform extraction. */

import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const origin = 'http://spectral.test';

/** Serve built analysis packages and the actual module-worker entry. */
async function serveWorkerModules(page: Page): Promise<void> {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><script type="importmap">{"imports":{"@spectrals/core":"/core.js","@spectrals/annotations":"/annotations.js","@spectrals/visualization":"/visualization.js"}}</script>`,
    }),
  );

  for (const name of [
    'core',
    'annotations',
    'visualization',
    'controller',
    'workers',
    'render-canvas',
  ]) {
    const path = fileURLToPath(
      new URL(`../../packages/${name}/dist/index.js`, import.meta.url),
    );
    await page.route(`${origin}/${name}.js`, (route) =>
      route.fulfill({ contentType: 'text/javascript', path }),
    );
  }

  const workerPath = fileURLToPath(
    new URL('../../packages/workers/dist/worker.js', import.meta.url),
  );
  await page.route(`${origin}/worker.js`, (route) =>
    route.fulfill({ contentType: 'text/javascript', path: workerPath }),
  );
  await page.goto(`${origin}/`);
}

test('a module worker analyzes PCM and integrates with the controller', async ({
  page,
}) => {
  await serveWorkerModules(page);

  const outcome = await page.evaluate(async () => {
    const urls = {
      core: '/core.js',
      controller: '/controller.js',
      workers: '/workers.js',
    };
    const {
      stft,
      powerSpectrogram,
      melSpectrogram,
      decibelSpectrogram,
      mfcc,
      waveformEnvelope,
    } = (await import(urls.core)) as typeof import('../../packages/core/src/index.js');
    const { createController } = (await import(
      urls.controller
    )) as typeof import('../../packages/controller/src/index.js');
    const { createWorkerAnalyzer, createWorkerAnalysisExecutor } = (await import(
      urls.workers
    )) as typeof import('../../packages/workers/src/index.js');
    const options = {
      fftSize: 16,
      windowLength: 16,
      hopSize: 8,
      window: 'rectangular' as const,
      precision: 'float64' as const,
    };
    const mel = {
      bandCount: 4,
      minFrequency: 0,
      maxFrequency: 4000,
      scale: 'htk' as const,
      normalization: 'none' as const,
    };
    const plan = { output: 'mel' as const, stft: options, mel };
    const buffers = [new Float64Array(70), new Float64Array(70)];
    const channels = buffers.map((buffer, channel) => {
      buffer.fill(99);
      const view = buffer.subarray(3, 67);
      for (let i = 0; i < view.length; i++) view[i] = Math.sin(i * 0.2 + channel);
      return view;
    });
    const original = buffers.map((buffer) => Array.from(buffer));
    const source = {
      precision: 'float64' as const,
      frameCount: 64,
      sampleRate: 8000,
      sampleUnit: 'V',
      channelLabels: ['left', 'right'],
      channels,
    };
    const expected = melSpectrogram(powerSpectrogram(stft(source, options)), mel);
    const performanceSamples: import('../../packages/workers/src/index.js').WorkerPerformanceSample[] =
      [];
    const analyzer = createWorkerAnalyzer({
      onPerformance: (sample) => performanceSamples.push(sample),
    });
    const result = await analyzer.analyze(source, plan);
    const floatBuffers = buffers.map((buffer) => new Float32Array(buffer));
    const floatSource = {
      ...source,
      precision: 'float32' as const,
      channels: floatBuffers.map((buffer) => buffer.subarray(3, 67)),
    };
    const floatOptions = { ...options, precision: 'float32' as const };
    const floatExpected = melSpectrogram(
      powerSpectrogram(stft(floatSource, floatOptions)),
      mel,
    );
    const floatResult = await analyzer.analyze(floatSource, {
      ...plan,
      stft: floatOptions,
    });
    const floatMatches =
      floatResult.channels.every((channel, index) =>
        Array.from(channel).every(
          (value, i) => value === floatExpected.channels[index][i],
        ),
      ) &&
      floatBuffers.every(
        (buffer) => buffer.byteLength > 0 && buffer[0] === 99 && buffer[69] === 99,
      );

    const complex = await analyzer.analyze(source, { output: 'stft', stft: options });
    const expectedComplex = stft(source, options);
    const waveform = await analyzer.analyze(source, {
      output: 'waveform-envelope',
      waveform: { bucketCount: 7 },
    });
    const expectedWaveform = waveformEnvelope(source, { bucketCount: 7 });
    const db = { reference: 1, floorDb: -80 };
    const features = await analyzer.analyze(source, {
      output: 'mfcc',
      stft: options,
      mel,
      decibels: db,
      mfcc: { coefficientCount: 3 },
    });
    const expectedFeatures = mfcc(decibelSpectrogram(expected, db), {
      coefficientCount: 3,
    });
    const arraysMatch = (a: ArrayLike<number>, b: ArrayLike<number>) =>
      a.length === b.length && Array.from(a).every((value, i) => value === b[i]);
    const additionalOutputsMatch =
      complex.channels.every(
        (channel, index) =>
          arraysMatch(channel.real, expectedComplex.channels[index].real) &&
          arraysMatch(channel.imaginary, expectedComplex.channels[index].imaginary),
      ) &&
      arraysMatch(waveform.bucketEdges, expectedWaveform.bucketEdges) &&
      waveform.channels.every(
        (channel, index) =>
          arraysMatch(channel.min, expectedWaveform.channels[index].min) &&
          arraysMatch(channel.max, expectedWaveform.channels[index].max),
      ) &&
      features.channels.every((channel, index) =>
        arraysMatch(channel, expectedFeatures.channels[index]),
      );
    analyzer.dispose();

    const controller = createController();
    controller.setSource(source);
    const statuses: string[] = [];
    controller.subscribe(() => statuses.push(controller.getSnapshot().analysis.status));
    let cancelled = false;
    const unsubscribe = controller.subscribe(() => {
      const analysis = controller.getSnapshot().analysis;
      if (
        !cancelled &&
        analysis.status === 'running' &&
        analysis.progress !== undefined &&
        analysis.progress > 0
      ) {
        cancelled = true;
        controller.cancel();
      }
    });
    const executor = createWorkerAnalysisExecutor(plan);
    const stale = await controller.analyze(executor);
    const afterCancel = controller.getSnapshot();
    unsubscribe();
    const installed = await controller.analyze(executor);
    const snapshot = controller.getSnapshot();
    const value = snapshot.spectrogram?.valueAt(1, 0, 0);
    controller.dispose();
    return {
      expected: {
        channels: expected.channels.map((channel) => Array.from(channel)),
        axes: Array.from(expected.axes.frequency.values),
        points: Array.from(expected.filterPointsHz),
      },
      actual: {
        channels: result.channels.map((channel) => Array.from(channel)),
        axes: Array.from(result.axes.frequency.values),
        points: Array.from(result.filterPointsHz),
      },
      floatMatches,
      additionalOutputsMatch,
      performanceSamples,
      unchanged: buffers.every(
        (buffer, index) =>
          buffer.byteLength > 0 &&
          Array.from(buffer).every((x, i) => x === original[index][i]),
      ),
      statuses,
      cancelled,
      stale:
        stale === undefined &&
        afterCancel.result === undefined &&
        afterCancel.analysis.status === 'cancelled',
      installed: installed === snapshot.result,
      value,
    };
  });

  expect(outcome.actual).toEqual(outcome.expected);
  expect(outcome.unchanged).toBe(true);
  expect(outcome.floatMatches).toBe(true);
  expect(outcome.additionalOutputsMatch).toBe(true);
  expect(outcome.performanceSamples).toHaveLength(5);
  expect(outcome.performanceSamples[0].inputBytes).toBe(
    64 * 2 * Float64Array.BYTES_PER_ELEMENT,
  );
  expect(outcome.performanceSamples[1].inputBytes).toBe(
    64 * 2 * Float32Array.BYTES_PER_ELEMENT,
  );
  for (const sample of outcome.performanceSamples) {
    expect(sample.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(sample.workerDurationMs).toBeGreaterThanOrEqual(0);
    expect(sample.outputBytes).toBeGreaterThan(0);
  }
  expect(outcome.statuses).toContain('running');
  expect(outcome.statuses).toContain('ready');
  expect(outcome.cancelled).toBe(true);
  expect(outcome.stale).toBe(true);
  expect(outcome.installed).toBe(true);
  expect(outcome.value).toBe(outcome.expected.channels[1][0]);
});

test('workers yield bounded Mel tiles with global coordinates for a sequential source', async ({
  page,
}) => {
  await serveWorkerModules(page);

  const outcome = await page.evaluate(async () => {
    const coreUrl = '/core.js';
    const workerUrl = '/workers.js';
    const visualizationUrl = '/visualization.js';
    const { stft, powerSpectrogram, melSpectrogram, decibelSpectrogram } = (await import(
      coreUrl
    )) as typeof import('../../packages/core/src/index.js');
    const { analyzeAudioSource } = (await import(
      workerUrl
    )) as typeof import('../../packages/workers/src/index.js');
    const { createSpectrogramModel } = (await import(
      visualizationUrl
    )) as typeof import('../../packages/visualization/src/index.js');

    const samples = Float32Array.from({ length: 37 }, (_, i) => Math.sin(i / 3));
    const pcm = {
      sampleRate: 8000,
      frameCount: samples.length,
      sampleUnit: null,
      precision: 'float32' as const,
      channels: [samples],
    };
    const reads: { start: number; count: number }[] = [];
    let position = 0;
    const source: import('../../packages/core/src/index.js').AudioSource = {
      sampleRate: pcm.sampleRate,
      sampleUnit: null,
      channelCount: 1,
      frameCount: null,
      precision: 'float32',
      seekable: false,
      async read(start, count, signal) {
        signal?.throwIfAborted();
        if (start !== position) throw new Error('Nonsequential source read');

        reads.push({ start, count });
        const values = samples.slice(start, start + count);
        position += values.length;
        return { startFrame: start, frameCount: values.length, channels: [values] };
      },
    };
    const plan = {
      output: 'mel' as const,
      stft: {
        fftSize: 16,
        windowLength: 8,
        hopSize: 3,
        window: 'hann-periodic',
        precision: 'float32',
      } as const,
      mel: {
        bandCount: 4,
        minFrequency: 0,
        maxFrequency: 4000,
        scale: 'htk',
        normalization: 'none',
      } as const,
      decibels: { reference: 1, floorDb: -80 },
    };
    const expected = decibelSpectrogram(
      melSpectrogram(powerSpectrogram(stft(pcm, plan.stft)), plan.mel),
      plan.decibels,
    );
    const starts: number[] = [];
    const values: number[] = [];
    let globalCoordinates = true;
    let backpressure = true;
    const limits = { framesPerChunk: 2, maxReadFrames: 4, maxInputBytes: 64 };

    for await (const chunk of analyzeAudioSource(source, plan, limits)) {
      const { result, startFrame } = chunk;
      starts.push(startFrame);
      values.push(...result.channels[0]);
      const model = createSpectrogramModel(result);
      globalCoordinates &&=
        model.time.extent?.min === startFrame * (plan.stft.hopSize / pcm.sampleRate);
      globalCoordinates &&=
        model.valueAt(0, 0, 0) ===
        expected.channels[0][startFrame * result.shape.binCount];

      const count = reads.length;
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      backpressure &&= reads.length === count;
    }

    // Cancel a second iterator after receiving a partial result. The next pull must reject without another read.
    position = 0;
    const abort = new AbortController();
    const iterator = analyzeAudioSource(source, plan, {
      ...limits,
      signal: abort.signal,
    });
    await iterator.next();
    const readsBeforeAbort = reads.length;
    abort.abort();
    let cancelled = false;
    try {
      await iterator.next();
    } catch (error) {
      cancelled = error instanceof DOMException && error.name === 'AbortError';
    }

    return {
      starts,
      values,
      expected: Array.from(expected.channels[0]),
      boundedReads: reads.every(
        ({ count }) => count > 0 && count <= limits.maxReadFrames,
      ),
      globalCoordinates,
      backpressure,
      cancelled: cancelled && reads.length === readsBeforeAbort,
      originalAttached: samples.length === 37,
    };
  });

  expect(outcome.starts).toEqual([0, 2, 4, 6, 8, 10, 12]);
  expect(outcome.values).toEqual(outcome.expected);
  expect(outcome.boundedReads).toBe(true);
  expect(outcome.globalCoordinates).toBe(true);
  expect(outcome.backpressure).toBe(true);
  expect(outcome.cancelled).toBe(true);
  expect(outcome.originalAttached).toBe(true);
});

test('a shared controller loads viewport tiles, reuses overlap and renders cached values', async ({
  page,
}) => {
  await serveWorkerModules(page);

  const outcome = await page.evaluate(async () => {
    const urls = {
      core: '/core.js',
      workers: '/workers.js',
      controller: '/controller.js',
      visualization: '/visualization.js',
      renderer: '/render-canvas.js',
    };
    const { stft, powerSpectrogram, melSpectrogram, decibelSpectrogram } = (await import(
      urls.core
    )) as typeof import('../../packages/core/src/index.js');
    const { createWorkerTiledAnalysisProvider } = (await import(
      urls.workers
    )) as typeof import('../../packages/workers/src/index.js');
    const { createController } = (await import(
      urls.controller
    )) as typeof import('../../packages/controller/src/index.js');
    const { createSpectrogramModel } = (await import(
      urls.visualization
    )) as typeof import('../../packages/visualization/src/index.js');
    const { drawSpectrogram } = (await import(
      urls.renderer
    )) as typeof import('../../packages/render-canvas/src/index.js');

    const samples = Float32Array.from({ length: 64 }, (_, i) => Math.sin(i * 0.3));
    const pcm = {
      sampleRate: 8000,
      sampleUnit: null,
      frameCount: samples.length,
      precision: 'float32' as const,
      channels: [samples],
    };
    const reads: { start: number; count: number }[] = [];
    const source: import('../../packages/core/src/index.js').AudioSource = {
      sampleRate: pcm.sampleRate,
      sampleUnit: pcm.sampleUnit,
      frameCount: pcm.frameCount,
      precision: 'float32',
      channelCount: 1,
      seekable: true,
      async read(start, count, signal) {
        signal?.throwIfAborted();
        reads.push({ start, count });
        const channel = samples.slice(start, start + count);
        return { startFrame: start, frameCount: channel.length, channels: [channel] };
      },
    };
    const plan = {
      output: 'power' as const,
      stft: {
        fftSize: 8,
        windowLength: 8,
        hopSize: 2,
        window: 'hann-periodic',
        precision: 'float32',
      } as const,
    };
    const controller = createController();
    const ready = async () => {
      const current = controller.getSnapshot();
      if (current.analysis.status === 'ready') return current;
      if (current.analysis.status === 'error') throw current.analysis.error;
      await new Promise<void>((resolve, reject) => {
        const unsubscribe = controller.subscribe(() => {
          const { analysis } = controller.getSnapshot();
          if (analysis.status === 'ready') {
            unsubscribe();
            resolve();
          } else if (analysis.status === 'error') {
            unsubscribe();
            reject(analysis.error);
          }
        });
      });
      return controller.getSnapshot();
    };
    controller.setSource(source);
    let workersCreated = 0;
    const performanceSamples: import('../../packages/workers/src/index.js').WorkerPerformanceSample[] =
      [];
    controller.startTiledAnalysis({
      provider: createWorkerTiledAnalysisProvider(plan, {
        maxReadFrames: 8,
        // Five analysis frames per chunk, crossing the four-frame overview bucket boundaries.
        maxInputBytes: 64,
        createWorker: () => {
          workersCreated++;
          return new Worker('/worker.js', { type: 'module' });
        },
        onPerformance: (sample) => performanceSamples.push(sample),
      }),
      framesPerTile: 4,
      maxTiles: 2,
      maxBytes: 160,
      overview: { maxBuckets: 8, maxBytes: 160 },
    });
    const initial = await ready();
    const overviewWorker = { count: workersCreated, samples: performanceSamples.slice() };
    const limited =
      initial.tiled?.limited === true &&
      initial.tiled.cachedTiles === 0 &&
      initial.tiled.model.overviewActive &&
      initial.tiled.overviewBytes === 160;
    const missing = initial.tiled?.model.valueAt(0, 0, 0) === undefined;
    const reference = powerSpectrogram(stft(pcm, plan.stft));
    const overviewParity =
      initial.tiled?.model.overview?.framesPerBucket === 4 &&
      Array.from({ length: reference.shape.frameCount }, (_, frame) => frame).every(
        (frame) => {
          const bucket = Math.floor(frame / 4) * 4;
          const expected = Math.max(
            ...Array.from(
              { length: 4 },
              (_, index) =>
                reference.channels[0][(bucket + index) * reference.shape.binCount],
            ),
          );
          return initial.tiled?.model.displayValueAt(0, frame, 0) === expected;
        },
      );
    if (!initial.viewport) throw new Error('Missing global viewport');
    const step = plan.stft.hopSize / pcm.sampleRate;
    const frequencyHz = initial.viewport.frequencyHz;
    controller.setViewport({ timeSeconds: { min: 0, max: 8 * step }, frequencyHz });
    const visible = await ready();
    if (
      !visible.tiled ||
      !visible.viewport ||
      !visible.viewportModel ||
      !visible.display.intensity
    )
      throw new Error('Missing visible tile state');

    const dense = createSpectrogramModel(powerSpectrogram(stft(pcm, plan.stft)));
    const draw = (
      model: import('../../packages/visualization/src/index.js').SpectrogramReadModel,
    ) => {
      const canvas = document.createElement('canvas');
      canvas.width = 8;
      canvas.height = 5;
      const context = canvas.getContext('2d')!;
      drawSpectrogram(context, {
        model,
        viewport: visible.viewport,
        viewportModel: visible.viewportModel,
        channelIndex: 0,
        intensity: visible.display.intensity!,
        colorMap: visible.display.colorMap,
      });
      return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data);
    };
    const tiledPixels = draw(visible.tiled.model);
    const densePixels = draw(dense);
    const readout = visible.tiled.model.query(0, 5 * step, 0);
    const parity = readout?.frameIndex === 5 && readout.value === dense.valueAt(0, 5, 0);
    const beforePan = reads.length;
    controller.setViewport({
      timeSeconds: { min: 4 * step, max: 12 * step },
      frequencyHz,
    });
    const panned = await ready();
    const newReads = reads.slice(beforePan);
    const beforeDisplay = reads.length;
    controller.setColorMap('magma');
    controller.setViewport({
      timeSeconds: { min: 4 * step, max: 12 * step },
      frequencyHz: { min: frequencyHz.min, max: frequencyHz.max / 2 },
    });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const displayReused = reads.length === beforeDisplay;
    const cacheBounded =
      panned.tiled?.cachedBytes === 160 && panned.tiled.cachedTiles === 2;

    const mel = {
      bandCount: 4,
      minFrequency: 0,
      maxFrequency: 4000,
      scale: 'htk',
      normalization: 'none',
    } as const;
    const decibels = { reference: 1, floorDb: -80 };
    controller.startTiledAnalysis({
      provider: createWorkerTiledAnalysisProvider(
        { ...plan, output: 'mel', mel, decibels },
        { maxReadFrames: 8 },
      ),
      framesPerTile: 4,
      maxTiles: 2,
      maxBytes: 288,
    });
    const melSnapshot = await ready();
    const melDense = decibelSpectrogram(
      melSpectrogram(powerSpectrogram(stft(pcm, plan.stft)), mel),
      decibels,
    );
    const melParity =
      melSnapshot.tiled?.model.valueAt(0, 5, 0) ===
      melDense.channels[0][5 * melDense.shape.binCount];
    const melBudget =
      melSnapshot.tiled?.cachedBytes === 288 && melSnapshot.tiled.cachedTiles === 2;
    controller.dispose();

    return {
      limited,
      missing,
      overviewParity,
      overviewWorker,
      parity,
      tiledPixels,
      densePixels,
      displayReused,
      cacheBounded,
      melParity,
      melBudget,
      overlapReused:
        newReads.length > 0 &&
        newReads.every(({ start }) => start >= 8 * plan.stft.hopSize),
      boundedReads: reads.every(({ count }) => count <= 8),
    };
  });

  expect(outcome.limited).toBe(true);
  expect(outcome.missing).toBe(true);
  expect(outcome.overviewParity).toBe(true);
  expect(outcome.overviewWorker.count).toBe(1);
  expect(outcome.overviewWorker.samples).toHaveLength(1);
  expect(outcome.overviewWorker.samples[0].outputBytes).toBe(160);
  expect(outcome.overviewWorker.samples[0].workerDurationMs).toBeGreaterThanOrEqual(0);
  expect(outcome.parity).toBe(true);
  expect(outcome.tiledPixels).toEqual(outcome.densePixels);
  expect(outcome.overlapReused).toBe(true);
  expect(outcome.displayReused).toBe(true);
  expect(outcome.cacheBounded).toBe(true);
  expect(outcome.melParity).toBe(true);
  expect(outcome.melBudget).toBe(true);
  expect(outcome.boundedReads).toBe(true);
});

test('one worker extracts exact waveform extrema across bounded PCM reads', async ({
  page,
}) => {
  await serveWorkerModules(page);

  const outcome = await page.evaluate(async () => {
    const urls = { core: '/core.js', workers: '/workers.js' };
    const { waveformEnvelope } = (await import(
      urls.core
    )) as typeof import('../../packages/core/src/index.js');
    const { extractWaveformEnvelope } = (await import(
      urls.workers
    )) as typeof import('../../packages/workers/src/index.js');
    const channels = [
      Float64Array.from({ length: 37 }, (_, i) => (i % 7 === 0 ? -0 : Math.sin(i))),
      Float64Array.from({ length: 37 }, (_, i) => (i % 5 === 0 ? 0 : Math.cos(i))),
    ];
    const pcm = {
      sampleRate: 8000,
      sampleUnit: 'V',
      channelLabels: ['left', 'right'],
      frameCount: 37,
      precision: 'float64' as const,
      channels,
    };
    const original = channels.map((channel) => channel.slice());
    const reads: { start: number; count: number }[] = [];
    const source: import('../../packages/core/src/index.js').AudioSource = {
      sampleRate: pcm.sampleRate,
      sampleUnit: pcm.sampleUnit,
      channelLabels: pcm.channelLabels,
      frameCount: pcm.frameCount,
      precision: 'float64',
      channelCount: channels.length,
      seekable: true,
      async read(start, count, signal) {
        signal?.throwIfAborted();
        reads.push({ start, count });
        return {
          startFrame: start,
          frameCount: count,
          channels: channels.map((channel) => channel.slice(start, start + count)),
        };
      },
    };
    const options = { startFrame: 2, endFrame: 31, bucketCount: 5 };
    const reference = waveformEnvelope(pcm, options);
    const samples: import('../../packages/workers/src/index.js').WorkerPerformanceSample[] =
      [];
    let workersCreated = 0;
    const execution = {
      maxReadFrames: 4,
      maxInputBytes: 64,
      createWorker: () => {
        workersCreated++;
        return new Worker('/worker.js', { type: 'module' });
      },
      onPerformance: (
        sample: import('../../packages/workers/src/index.js').WorkerPerformanceSample,
      ) => samples.push(sample),
    };
    const actual = await extractWaveformEnvelope(source, options, execution);
    const fromPcm = await extractWaveformEnvelope(pcm, options, execution);
    const equal = (a: ArrayLike<number>, b: ArrayLike<number>) =>
      a.length === b.length && Array.from(a).every((value, i) => Object.is(value, b[i]));
    const parity = [actual, fromPcm].every(
      (result) =>
        result.sourceFrameCount === reference.sourceFrameCount &&
        result.startFrame === reference.startFrame &&
        result.endFrame === reference.endFrame &&
        result.sampleRate === reference.sampleRate &&
        result.sampleUnit === reference.sampleUnit &&
        result.channelLabels?.join() === reference.channelLabels?.join() &&
        equal(result.bucketEdges, reference.bucketEdges) &&
        result.channels.every(
          (channel, i) =>
            equal(channel.min, reference.channels[i].min) &&
            equal(channel.max, reference.channels[i].max),
        ),
    );
    return {
      parity,
      workersCreated,
      samples,
      boundedReads:
        reads.length > 1 &&
        reads.every(
          ({ start, count }) => start >= 2 && count <= 4 && start + count <= 31,
        ),
      unchanged: channels.every((channel, i) => equal(channel, original[i])),
    };
  });

  expect(outcome.parity).toBe(true);
  expect(outcome.unchanged).toBe(true);
  expect(outcome.boundedReads).toBe(true);
  expect(outcome.workersCreated).toBe(2);
  expect(outcome.samples).toHaveLength(2);
  for (const sample of outcome.samples) {
    expect(sample.inputBytes).toBe(29 * 2 * Float64Array.BYTES_PER_ELEMENT);
    expect(sample.outputBytes).toBe((6 + 5 * 2 * 2) * Float64Array.BYTES_PER_ELEMENT);
  }
});
