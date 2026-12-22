import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const origin = 'http://spectral.test';

test('a module worker analyzes PCM and integrates with the controller', async ({ page }) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><script type="importmap">{"imports":{"@spectral/core":"/core.js","@spectral/annotations":"/annotations.js","@spectral/visualization":"/visualization.js"}}</script>`,
    }),
  );

  for (const name of ['core', 'annotations', 'visualization', 'controller', 'workers']) {
    const path = fileURLToPath(new URL(`../../packages/${name}/dist/index.js`, import.meta.url));
    await page.route(`${origin}/${name}.js`, (route) => route.fulfill({ contentType: 'text/javascript', path }));
  }

  const workerPath = fileURLToPath(new URL('../../packages/workers/dist/worker.js', import.meta.url));
  await page.route(`${origin}/worker.js`, (route) =>
    route.fulfill({ contentType: 'text/javascript', path: workerPath }),
  );
  await page.goto(`${origin}/`);

  const outcome = await page.evaluate(async () => {
    const urls = { core: '/core.js', controller: '/controller.js', workers: '/workers.js' };
    const { stft, powerSpectrogram, melSpectrogram, decibelSpectrogram, mfcc, waveformEnvelope } = (await import(
      urls.core
    )) as typeof import('../../packages/core/src/index.js');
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
    const analyzer = createWorkerAnalyzer();
    const result = await analyzer.analyze(source, plan);
    const floatBuffers = buffers.map((buffer) => new Float32Array(buffer));
    const floatSource = {
      ...source,
      precision: 'float32' as const,
      channels: floatBuffers.map((buffer) => buffer.subarray(3, 67)),
    };
    const floatOptions = { ...options, precision: 'float32' as const };
    const floatExpected = melSpectrogram(powerSpectrogram(stft(floatSource, floatOptions)), mel);
    const floatResult = await analyzer.analyze(floatSource, { ...plan, stft: floatOptions });
    const floatMatches =
      floatResult.channels.every((channel, index) =>
        Array.from(channel).every((value, i) => value === floatExpected.channels[index][i]),
      ) && floatBuffers.every((buffer) => buffer.byteLength > 0 && buffer[0] === 99 && buffer[69] === 99);

    const complex = await analyzer.analyze(source, { output: 'stft', stft: options });
    const expectedComplex = stft(source, options);
    const waveform = await analyzer.analyze(source, { output: 'waveform-envelope', waveform: { bucketCount: 7 } });
    const expectedWaveform = waveformEnvelope(source, { bucketCount: 7 });
    const db = { reference: 1, floorDb: -80 };
    const features = await analyzer.analyze(source, {
      output: 'mfcc',
      stft: options,
      mel,
      decibels: db,
      mfcc: { coefficientCount: 3 },
    });
    const expectedFeatures = mfcc(decibelSpectrogram(expected, db), { coefficientCount: 3 });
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
      features.channels.every((channel, index) => arraysMatch(channel, expectedFeatures.channels[index]));
    analyzer.dispose();

    const controller = createController();
    controller.setSource(source);
    const statuses: string[] = [];
    controller.subscribe(() => statuses.push(controller.getSnapshot().analysis.status));
    let cancelled = false;
    const unsubscribe = controller.subscribe(() => {
      const analysis = controller.getSnapshot().analysis;
      if (!cancelled && analysis.status === 'running' && analysis.progress !== undefined && analysis.progress > 0) {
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
      unchanged: buffers.every(
        (buffer, index) => buffer.byteLength > 0 && Array.from(buffer).every((x, i) => x === original[index][i]),
      ),
      statuses,
      cancelled,
      stale: stale === undefined && afterCancel.result === undefined && afterCancel.analysis.status === 'cancelled',
      installed: installed === snapshot.result,
      value,
    };
  });

  expect(outcome.actual).toEqual(outcome.expected);
  expect(outcome.unchanged).toBe(true);
  expect(outcome.floatMatches).toBe(true);
  expect(outcome.additionalOutputsMatch).toBe(true);
  expect(outcome.statuses).toContain('running');
  expect(outcome.statuses).toContain('ready');
  expect(outcome.cancelled).toBe(true);
  expect(outcome.stale).toBe(true);
  expect(outcome.installed).toBe(true);
  expect(outcome.value).toBe(outcome.expected.channels[1][0]);
});
