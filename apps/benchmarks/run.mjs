/** Measure decoding, worker analysis, viewport navigation, cache use, and viewer rendering in a real Chromium session. */

import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const full = process.argv.includes('--full');
/** Read a positive integer scenario option from the command line. */
const option = (name, fallback) => {
  const argument = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  if (!argument) return fallback;
  const value = Number(argument.slice(name.length + 3));
  if (!Number.isInteger(value) || value <= 0) throw new Error(`Invalid --${name} value`);
  return value;
};
const custom = process.argv.some((arg) => /^--(minutes|channels|sample-rate)=/.test(arg));
if (full && custom) throw new Error('Use --full or custom scenario options, not both');
// Full runs cover duration, channel count, and sample rate independently.
const scenarios = full
  ? [1, 10, 60].flatMap((minutes) =>
      [1, 2].flatMap((channels) =>
        [44100, 48000].map((sampleRate) => ({ minutes, channels, sampleRate })),
      ),
    )
  : [
      {
        minutes: option('minutes', 1),
        channels: option('channels', 1),
        sampleRate: option('sample-rate', 44100),
      },
    ];
if (scenarios.some((scenario) => scenario.channels > 2))
  throw new Error('Channels must be 1 or 2');
const origin = 'http://spectral.test';
const browser = await chromium.launch();
const results = [];
const browserVersion = browser.version();
try {
  for (const scenario of scenarios) {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    await page.route(`${origin}/`, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><script type="importmap">{"imports":{"@spectrals/core":"/core.js","@spectrals/annotations":"/annotations.js","@spectrals/visualization":"/visualization.js","@spectrals/render-canvas":"/render-canvas.js","@spectrals/render-svg":"/render-svg.js","@spectrals/workers":"/workers.js"}}</script><div id="spectrogram" style="width:960px;height:400px"></div><div id="waveform" style="width:960px;height:150px"></div>',
      }),
    );
    for (const name of [
      'core',
      'annotations',
      'visualization',
      'controller',
      'workers',
      'render-canvas',
      'render-svg',
      'viewer',
      'audio-file',
    ]) {
      const path = fileURLToPath(
        new URL(`../../packages/${name}/dist/index.js`, import.meta.url),
      );
      await page.route(`${origin}/${name}.js`, (route) =>
        route.fulfill({ contentType: 'text/javascript', path }),
      );
    }
    await page.route(`${origin}/worker.js`, (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        path: fileURLToPath(
          new URL('../../packages/workers/dist/worker.js', import.meta.url),
        ),
      }),
    );
    await page.goto(`${origin}/`);
    results.push(
      await page.evaluate(async (config) => {
        const { createController } = await import('/controller.js');
        const { parseAudioMetadata, decodeAudio } = await import('/audio-file.js');
        const { createWorkerTiledAnalysisProvider, extractWaveformEnvelope } =
          await import('/workers.js');
        // Keep the whole-buffer fixture bounded independently of the range-readable workload.
        const wavDurationSeconds = 60;
        const frames = config.sampleRate * wavDurationSeconds;
        // Construct a PCM16 WAV to measure browser parsing and decoding on the same bytes.
        const wav = new ArrayBuffer(44 + frames * config.channels * 2);
        const view = new DataView(wav);
        const tag = (offset, value) =>
          [...value].forEach((character, i) =>
            view.setUint8(offset + i, character.charCodeAt(0)),
          );
        tag(0, 'RIFF');
        view.setUint32(4, wav.byteLength - 8, true);
        tag(8, 'WAVE');
        tag(12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, config.channels, true);
        view.setUint32(24, config.sampleRate, true);
        view.setUint32(28, config.sampleRate * config.channels * 2, true);
        view.setUint16(32, config.channels * 2, true);
        view.setUint16(34, 16, true);
        tag(36, 'data');
        view.setUint32(40, wav.byteLength - 44, true);
        for (let i = 0; i < frames * config.channels; i++)
          view.setInt16(44 + i * 2, Math.round(12000 * Math.sin(i * 0.03)), true);
        let mark = performance.now();
        parseAudioMetadata(wav);
        const parseMs = performance.now() - mark;
        const audioContext = new AudioContext({ sampleRate: config.sampleRate });
        mark = performance.now();
        const decoded = await decodeAudio(wav, audioContext);
        const decodeMs = performance.now() - mark;
        await audioContext.close();
        mark = performance.now();
        const waveformWorkerSamples = [];
        const decodedEnvelope = await extractWaveformEnvelope(
          decoded,
          { bucketCount: 2048 },
          {
            onPerformance: (sample) => waveformWorkerSamples.push(sample),
          },
        );
        const waveformExtractionMs = performance.now() - mark;
        const wavMeasurement = {
          durationSeconds: wavDurationSeconds,
          inputBytes: wav.byteLength,
          decodedBytes: decoded.channels.reduce(
            (sum, channel) => sum + channel.byteLength,
            0,
          ),
          parseMs,
          decodeMs,
          decodedSampleRate: decoded.sampleRate,
          waveformExtractionMs,
          waveformExecution: 'worker',
          waveformWorkerSamples,
          waveformBytes:
            decodedEnvelope.bucketEdges.byteLength +
            decodedEnvelope.channels.reduce(
              (sum, channel) => sum + channel.min.byteLength + channel.max.byteLength,
              0,
            ),
        };
        const { mountSpectrogram, mountWaveform } = await import('/viewer.js');
        const plan = {
          output: 'power',
          stft: {
            fftSize: 1024,
            windowLength: 1024,
            hopSize: 256,
            window: 'hann-periodic',
            precision: 'float32',
          },
        };
        const tileOptions = {
          framesPerTile: 128,
          maxTiles: 16,
          maxBytes: 64 * 1024 * 1024,
        };
        const reads = [],
          workers = [],
          renders = [],
          gaps = [],
          longTasks = [],
          actions = [];
        let previous,
          running = true;
        // Frame gaps and long tasks reveal main-thread stalls during analysis and rendering.
        const tick = (now) => {
          if (previous !== undefined) gaps.push(now - previous);
          previous = now;
          if (running) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        let observer;
        if (PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
          observer = new PerformanceObserver((list) =>
            longTasks.push(...list.getEntries().map((entry) => entry.duration)),
          );
          observer.observe({ type: 'longtask' });
        }
        // Generate only requested ranges so long scenarios do not allocate whole-source PCM.
        const source = {
          sampleRate: config.sampleRate,
          sampleUnit: null,
          frameCount: config.minutes * 60 * config.sampleRate,
          precision: 'float32',
          channelCount: config.channels,
          seekable: true,
          async read(start, count, signal) {
            const began = performance.now();
            signal?.throwIfAborted();
            const length = Math.min(count, this.frameCount - start);
            const channels = Array.from({ length: config.channels }, (_, channel) =>
              Float32Array.from(
                { length },
                (_, i) =>
                  0.4 *
                  Math.sin(
                    (2 * Math.PI * (220 + channel * 110) * (start + i)) /
                      config.sampleRate,
                  ),
              ),
            );
            reads.push({
              elapsedMs: performance.now() - began,
              bytes: length * config.channels * 4,
            });
            return { startFrame: start, frameCount: length, channels };
          },
        };
        const started = performance.now();
        const controller = createController();
        const stopSpectrogram = mountSpectrogram(
          document.querySelector('#spectrogram'),
          controller,
          {
            onRender: (sample) =>
              renders.push({ ...sample, timestampMs: performance.now() - started }),
          },
        );
        const bucketCount = 256;
        const envelope = {
          sampleRate: config.sampleRate,
          sampleUnit: null,
          sourceFrameCount: source.frameCount,
          startFrame: 0,
          endFrame: source.frameCount,
          bucketCount,
          precision: 'float32',
          bucketEdges: Float64Array.from({ length: bucketCount + 1 }, (_, i) =>
            Math.floor((i * source.frameCount) / bucketCount),
          ),
          channels: Array.from({ length: config.channels }, () => ({
            min: new Float32Array(bucketCount).fill(-0.4),
            max: new Float32Array(bucketCount).fill(0.4),
          })),
        };
        const stopWaveform = mountWaveform(
          document.querySelector('#waveform'),
          controller,
          {
            envelope,
            onRender: (sample) =>
              renders.push({ ...sample, timestampMs: performance.now() - started }),
          },
        );
        // Resolve on controller readiness and reject terminal states that cannot finish.
        const ready = () =>
          new Promise((resolve, reject) => {
            const check = () => {
              const s = controller.getSnapshot();
              if (s.analysis.status === 'ready') {
                unsubscribe();
                resolve();
              } else if (s.analysis.status === 'error') {
                unsubscribe();
                reject(s.analysis.error);
              } else if (
                s.analysis.status === 'limited' ||
                s.analysis.status === 'cancelled'
              ) {
                unsubscribe();
                reject(
                  new Error(`Benchmark analysis did not finish: ${s.analysis.status}`),
                );
              }
            };
            const unsubscribe = controller.subscribe(check);
            check();
          });
        // Two animation frames allow a pending render to run before sampling its metrics.
        const frame = () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
        controller.setSource(source);
        controller.startTiledAnalysis({
          provider: createWorkerTiledAnalysisProvider(plan, {
            onPerformance: (sample) => workers.push(sample),
          }),
          ...tileOptions,
        });
        const initialViewport = controller.getSnapshot().viewport;
        controller.setViewport({
          timeSeconds: { min: 0, max: 1 },
          frequencyHz: initialViewport.frequencyHz,
        });
        await ready();
        const readyMs = performance.now() - started;
        await frame();
        const firstRenderMs =
          renders.find(
            (sample) =>
              sample.kind === 'spectrogram' && sample.hasData && sample.contentDrawn,
          )?.timestampMs ?? null;
        if (firstRenderMs === null)
          throw new Error('The initial spectrogram did not render any analysis data');
        const initial = controller.getSnapshot().viewport;
        let peakCachedBytes = controller.getSnapshot().tiled?.cachedBytes ?? 0;
        let peakRetainedBytes = peakCachedBytes;
        const cacheKeys = [
          'cacheHits',
          'cacheMisses',
          'cacheEvictions',
          'cachedBytes',
          'overviewBytes',
          'cachedTiles',
        ];
        const cacheSnapshot = () =>
          Object.fromEntries(
            cacheKeys.map((key) => [key, controller.getSnapshot().tiled?.[key] ?? 0]),
          );
        const rasterSnapshot = () =>
          renders.findLast(
            (sample) => sample.kind === 'spectrogram' && sample.rasterCache,
          )?.rasterCache ?? {
            hits: 0,
            misses: 0,
            evictions: 0,
            bytes: 0,
            columns: 0,
          };
        // Track cache peaks throughout the run, including transient retained overview bytes.
        const unsubscribeCache = controller.subscribe(() => {
          const cache = controller.getSnapshot().tiled;
          if (cache) {
            peakCachedBytes = Math.max(peakCachedBytes, cache.cachedBytes);
            peakRetainedBytes = Math.max(
              peakRetainedBytes,
              cache.cachedBytes + cache.overviewBytes,
            );
          }
        });
        /** Measure one viewport action and the work it triggers. */
        async function action(name, fn) {
          const before = cacheSnapshot();
          const rasterBefore = rasterSnapshot();
          const beforeWorkers = workers.length;
          const beforeReads = reads.length;
          const beforeLongTasks = longTasks.length;
          const began = performance.now();
          fn();
          await ready();
          const readyMs = performance.now() - began;
          await frame();
          const after = cacheSnapshot();
          const rasterAfter = rasterSnapshot();
          // Report per-action changes separately from cumulative cache counters.
          const cacheDelta = Object.fromEntries(
            cacheKeys.map((key) => [key, after[key] - before[key]]),
          );
          const rasterCacheDelta = Object.fromEntries(
            Object.keys(rasterAfter).map((key) => [
              key,
              rasterAfter[key] - rasterBefore[key],
            ]),
          );
          const actionWorkers = workers.slice(beforeWorkers);
          actions.push({
            name,
            readyMs,
            elapsedMs: performance.now() - began,
            cacheDelta,
            rasterCacheDelta,
            completedWorkerJobs: actionWorkers.length,
            sourceReads: reads.length - beforeReads,
            workerInputBytes: actionWorkers.reduce(
              (sum, sample) => sum + sample.inputBytes,
              0,
            ),
            workerOutputBytes: actionWorkers.reduce(
              (sum, sample) => sum + sample.outputBytes,
              0,
            ),
            longTaskCount: longTasks.length - beforeLongTasks,
          });
        }
        const frequencyHz = initial.frequencyHz;
        await action('cold-pan', () =>
          controller.setViewport({ timeSeconds: { min: 5, max: 6 }, frequencyHz }),
        );
        await action('warm-pan', () =>
          controller.setViewport({ timeSeconds: { min: 0, max: 1 }, frequencyHz }),
        );
        await action('zoom', () =>
          controller.setViewport({ timeSeconds: { min: 0, max: 0.5 }, frequencyHz }),
        );
        await action('dynamic-range', () =>
          controller.setIntensity({ mode: 'stored', range: { min: 0, max: 0.1 } }),
        );
        // Fill the detail cache with two disjoint ranges to exercise real eviction under pan.
        const detailSpanSeconds =
          ((tileOptions.maxTiles - 4) * tileOptions.framesPerTile * plan.stft.hopSize) /
          config.sampleRate;
        const duration = config.minutes * 60;
        const span = Math.min(detailSpanSeconds, duration / 4);
        await action('cold-jump', () =>
          controller.setViewport({
            timeSeconds: { min: duration - span, max: duration },
            frequencyHz,
          }),
        );
        await action('eviction-pan', () =>
          controller.setViewport({
            timeSeconds: { min: duration / 2, max: duration / 2 + span },
            frequencyHz,
          }),
        );
        await action('fit', () => controller.resetViewport());
        await action('detail-before-warm-fit', () =>
          controller.setViewport({ timeSeconds: { min: 0, max: 1 }, frequencyHz }),
        );
        await action('warm-fit', () => controller.resetViewport());
        const tiled = controller.getSnapshot().tiled;
        const cache =
          tiled &&
          Object.fromEntries(
            [
              'cacheHits',
              'cacheMisses',
              'cacheEvictions',
              'cachedBytes',
              'overviewBytes',
              'cachedTiles',
            ].map((key) => [key, tiled[key]]),
          );
        unsubscribeCache();
        running = false;
        if (observer) {
          longTasks.push(...observer.takeRecords().map((entry) => entry.duration));
          observer.disconnect();
        }
        stopSpectrogram();
        stopWaveform();
        controller.dispose();
        /** Summarize samples using nearest-rank percentiles. */
        const summary = (values) => {
          const sorted = values.slice().sort((a, b) => a - b);
          const at = (p) =>
            sorted.length ? sorted[Math.ceil(p * sorted.length) - 1] : null;
          return {
            count: sorted.length,
            p50: at(0.5),
            p95: at(0.95),
            p99: at(0.99),
            max: sorted.at(-1) ?? null,
          };
        };
        return {
          config,
          wav: wavMeasurement,
          analysis: { output: plan.output, ...plan.stft, ...tileOptions },
          browser: {
            userAgent: navigator.userAgent,
            hardwareConcurrency: navigator.hardwareConcurrency,
            deviceMemoryGiB: navigator.deviceMemory ?? null,
            devicePixelRatio,
          },
          timingUnit: 'ms',
          readyMs,
          firstRenderMs,
          actions,
          reads,
          workers,
          renders,
          cache: { ...cache, peakCachedBytes, peakRetainedBytes },
          rasterCache: {
            ...rasterSnapshot(),
            peakBytes: Math.max(
              0,
              ...renders.map((sample) => sample.rasterCache?.bytes ?? 0),
            ),
          },
          workerTotals: {
            requests: workers.length,
            inputBytes: workers.reduce((n, sample) => n + sample.inputBytes, 0),
            outputBytes: workers.reduce((n, sample) => n + sample.outputBytes, 0),
          },
          summaries: {
            readMs: summary(reads.map((s) => s.elapsedMs)),
            workerMs: summary(workers.map((s) => s.elapsedMs)),
            workerDurationMs: summary(
              workers
                .map((s) => s.workerDurationMs)
                .filter((value) => value !== undefined),
            ),
            renderMs: summary(renders.map((s) => s.durationMs)),
            spectrogramContentMs: summary(
              renders
                .filter((s) => s.kind === 'spectrogram' && s.contentDrawn)
                .map((s) => s.contentDurationMs),
            ),
            waveformContentMs: summary(
              renders
                .filter((s) => s.kind === 'waveform' && s.contentDrawn)
                .map((s) => s.contentDurationMs),
            ),
            frameGapMs: summary(gaps),
            longTaskMs: summary(longTasks),
          },
          longTasksSupported: Boolean(observer),
        };
      }, scenario),
    );
    await page.close();
    console.log(
      `Completed ${scenario.minutes} min, ${scenario.channels} channel(s), ${scenario.sampleRate} Hz`,
    );
  }
} finally {
  await browser.close();
}
await mkdir('benchmark-results', { recursive: true });
const output = {
  schemaVersion: 1,
  createdAt: new Date().toISOString(),
  mode: full ? 'full' : custom ? 'custom' : 'smoke',
  environment: {
    platform: os.platform(),
    release: os.release(),
    architecture: os.arch(),
    cpu: os.cpus()[0]?.model,
    logicalCpus: os.cpus().length,
    totalMemoryBytes: os.totalmem(),
    node: process.version,
    browser: browserVersion,
  },
  results,
};
const report = `${JSON.stringify(output, null, 2)}\n`;
const archive = `benchmark-results/${output.createdAt.replaceAll(':', '-')}-${output.mode}.json`;
await writeFile(archive, report);
await writeFile('benchmark-results/latest.json', report);
console.log(`Wrote ${archive} and benchmark-results/latest.json`);
