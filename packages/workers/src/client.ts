/** Manages analysis worker requests, validation, cancellation, and chunked sources. */

import type { AnalysisExecutor } from '@spectrals/controller';
import {
  matchesPrecision,
  readStftBlocks,
  type AudioSource,
  type ChunkedStftOptions,
  type StftChunk,
  type PcmSignal,
  type Precision,
} from '@spectrals/core';
import {
  ANALYSIS_WORKER_PROTOCOL_VERSION,
  type SpectrogramAnalysisPlan,
  type WorkerAnalysisPlan,
  type WorkerRequest,
  type WorkerResponse,
  type WorkerResultFor,
} from './protocol.js';
import { copyPcmForTransfer, resultTransferables } from './transfer.js';

/** Report worker job timing and transferred byte counts. */
export interface WorkerPerformanceSample {
  /** Client-side job duration including preparation, messaging, and cleanup. */
  readonly elapsedMs: number;
  /** Execution duration measured in the worker, when provided by its protocol response. */
  readonly workerDurationMs?: number;
  /** Bytes of PCM backing buffers transferred to the worker. */
  readonly inputBytes: number;
  /** Bytes of distinct result backing buffers transferred to the client. */
  readonly outputBytes: number;
}

/** Configure worker creation and performance observation. */
export interface WorkerAnalyzerOptions {
  readonly onPerformance?: (sample: WorkerPerformanceSample) => void;
  readonly createWorker?: () => Worker;
}

/** Configure cancellation and progress for one analysis job. */
export interface WorkerRunOptions {
  readonly signal?: AbortSignal;
  readonly reportProgress?: (fraction: number) => void;
}

/** Run worker analysis and release active resources on disposal. */
export interface WorkerAnalyzer {
  analyze<P extends WorkerAnalysisPlan>(
    pcm: PcmSignal,
    plan: P,
    options?: WorkerRunOptions,
  ): Promise<WorkerResultFor<P>>;
  dispose(): void;
}

/** Create the standard cancellation error returned to the worker client caller. */
function abortError(): DOMException {
  return new DOMException('Analysis aborted', 'AbortError');
}

/** Reconstruct the reported worker error while preserving its name and message. */
function remoteError(error: { name: string; message: string }): Error {
  const result =
    error.name === 'RangeError'
      ? new RangeError(error.message)
      : error.name === 'TypeError'
        ? new TypeError(error.message)
        : new Error(error.message);
  result.name = error.name;
  return result;
}

/** Recognize object-valued protocol messages before checking their fields. */
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/** Check a returned sample buffer against the expected precision and element count. */
function hasBuffer(value: unknown, precision: Precision, length: number): boolean {
  return matchesPrecision(value, precision) && value.length === length;
}

/** Map a plan to the transform and quantity expected in its result metadata. */
function expectedKind(
  plan: WorkerAnalysisPlan,
): readonly [transform: string, quantity: string] | undefined {
  switch (plan.output) {
    case 'stft':
      return ['stft', 'complex-coefficient'];
    case 'magnitude':
    case 'power':
      return ['stft', plan.decibels === undefined ? plan.output : 'decibels'];
    case 'mel':
      return ['mel-spectrogram', plan.decibels === undefined ? 'power' : 'decibels'];
    case 'mfcc':
      return ['mfcc', 'cepstral-coefficient'];
    case 'rms':
      return ['rms-energy', 'rms-amplitude'];
    case 'spectral-flux':
      return ['spectral-flux', 'spectral-flux'];
    case 'spectral-centroid':
    case 'spectral-bandwidth':
    case 'spectral-rolloff':
      return [plan.output, 'frequency'];
    default:
      return undefined;
  }
}

/** Check returned metadata and buffer shape without scanning numerical values on the main thread. */
function matchesResult(
  plan: WorkerAnalysisPlan,
  value: unknown,
  source: PcmSignal,
  block?: { readonly startFrame: number; readonly frameCount: number },
): boolean {
  if (
    !record(plan) ||
    !record(value) ||
    value.sampleRate !== source.sampleRate ||
    !Array.isArray(value.channels) ||
    value.channels.length !== source.channels.length
  ) {
    return false;
  }

  const { precision, channels, shape } = value;
  const expectedPrecision =
    'stft' in plan
      ? plan.stft.precision
      : plan.output === 'rms'
        ? plan.rms.precision
        : source.precision;
  if (
    (precision !== 'float32' && precision !== 'float64') ||
    precision !== expectedPrecision
  ) {
    return false;
  }

  if (plan.output === 'waveform-envelope') {
    const count = value.bucketCount;
    return (
      typeof count === 'number' &&
      Number.isSafeInteger(count) &&
      count ===
        Math.min(
          plan.waveform.bucketCount,
          (plan.waveform.endFrame ?? source.frameCount) - (plan.waveform.startFrame ?? 0),
        ) &&
      value.sourceFrameCount === source.frameCount &&
      value.startFrame === (plan.waveform.startFrame ?? 0) &&
      value.endFrame === (plan.waveform.endFrame ?? source.frameCount) &&
      hasBuffer(value.bucketEdges, 'float64', count + 1) &&
      Array.from(channels).every(
        (channel) =>
          record(channel) &&
          hasBuffer(channel.min, precision, count) &&
          hasBuffer(channel.max, precision, count),
      )
    );
  }

  const kind = expectedKind(plan);
  if (
    !kind ||
    value.transform !== kind[0] ||
    value.quantity !== kind[1] ||
    !record(shape)
  ) {
    return false;
  }

  const frames = shape.frameCount;
  const bins =
    plan.output === 'mfcc'
      ? shape.coefficientCount
      : plan.output === 'stft' ||
          plan.output === 'magnitude' ||
          plan.output === 'power' ||
          plan.output === 'mel'
        ? shape.binCount
        : 1;
  if (
    typeof frames !== 'number' ||
    typeof bins !== 'number' ||
    !Number.isSafeInteger(frames) ||
    frames < 0 ||
    !Number.isSafeInteger(bins) ||
    bins < 1 ||
    !Number.isSafeInteger(frames * bins)
  ) {
    return false;
  }

  const settings = 'stft' in plan ? plan.stft : plan.rms;
  const expectedFrames =
    block?.frameCount ?? Math.ceil(source.frameCount / settings.hopSize);
  const axes = value.axes;
  const configuration = value.configuration;
  if (
    frames !== expectedFrames ||
    !record(axes) ||
    !record(axes.time) ||
    axes.time.start !==
      (block?.startFrame ?? 0) * (settings.hopSize / source.sampleRate) ||
    axes.time.step !== settings.hopSize / source.sampleRate ||
    axes.time.unit !== 'seconds' ||
    !record(configuration)
  ) {
    return false;
  }

  const stftConfiguration =
    plan.output === 'stft' || plan.output === 'magnitude' || plan.output === 'power'
      ? configuration
      : configuration.stft;
  if ('stft' in plan) {
    if (
      !record(stftConfiguration) ||
      stftConfiguration.fftSize !== plan.stft.fftSize ||
      stftConfiguration.windowLength !== plan.stft.windowLength ||
      stftConfiguration.hopSize !== plan.stft.hopSize ||
      stftConfiguration.window !== plan.stft.window ||
      ((plan.output === 'stft' ||
        plan.output === 'magnitude' ||
        plan.output === 'power') &&
        bins !== plan.stft.fftSize / 2 + 1) ||
      (plan.output === 'mel' && bins !== plan.mel.bandCount) ||
      (plan.output === 'mfcc' && bins !== plan.mfcc.coefficientCount)
    ) {
      return false;
    }

    if (plan.output === 'mel' || plan.output === 'mfcc') {
      const mel = configuration.mel;
      if (
        !record(mel) ||
        mel.bandCount !== plan.mel.bandCount ||
        mel.minFrequency !== plan.mel.minFrequency ||
        mel.maxFrequency !== plan.mel.maxFrequency ||
        mel.scale !== plan.mel.scale ||
        mel.normalization !== plan.mel.normalization
      ) {
        return false;
      }
    }

    if (
      plan.output === 'stft' ||
      plan.output === 'magnitude' ||
      plan.output === 'power'
    ) {
      if (
        !record(axes.frequency) ||
        axes.frequency.start !== 0 ||
        axes.frequency.step !== source.sampleRate / plan.stft.fftSize ||
        axes.frequency.unit !== 'hertz'
      ) {
        return false;
      }
    }
  } else if (
    configuration.windowLength !== plan.rms.windowLength ||
    configuration.hopSize !== plan.rms.hopSize
  ) {
    return false;
  }

  const length = frames * bins;
  if (plan.output === 'stft') {
    return Array.from(channels).every(
      (channel) =>
        record(channel) &&
        hasBuffer(channel.real, precision, length) &&
        hasBuffer(channel.imaginary, precision, length),
    );
  }

  if (plan.output === 'mel') {
    const axes = value.axes;
    if (
      !record(axes) ||
      !record(axes.frequency) ||
      !hasBuffer(axes.frequency.values, 'float64', bins) ||
      !hasBuffer(value.filterPointsHz, 'float64', bins + 2)
    ) {
      return false;
    }
  }

  return Array.from(channels).every((channel) => hasBuffer(channel, precision, length));
}

/** Manage one active worker job and validate responses before resolving it. */
function createInternalWorkerAnalyzer(options: WorkerAnalyzerOptions = {}) {
  let disposed = false;
  let nextId = 0;
  let active: { signal?: AbortSignal; cancel: () => void } | undefined;
  // Keep the module URL relative to the published entry, or let the caller supply a bundled asset.
  // https://developer.mozilla.org/en-US/docs/Web/API/Worker/Worker
  const createWorker =
    options.createWorker ??
    (() => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }));
  const onPerformance = options.onPerformance;

  /** Run one validated PCM analysis job, settling once and releasing its worker. */
  function analyze<P extends WorkerAnalysisPlan>(
    pcm: PcmSignal,
    plan: P,
    runOptions: WorkerRunOptions & {
      readonly block?: { readonly startFrame: number; readonly frameCount: number };
    } = {},
  ): Promise<WorkerResultFor<P>> {
    const { signal, reportProgress } = runOptions;
    if (active?.signal?.aborted) active.cancel();
    if (disposed) {
      return Promise.reject(new Error('Worker analyzer is disposed'));
    }

    if (signal?.aborted) {
      return Promise.reject(abortError());
    }

    if (active) {
      return Promise.reject(new Error('Worker analyzer is busy'));
    }

    if (!pcm || typeof pcm !== 'object' || !('channels' in pcm)) {
      return Promise.reject(new TypeError('Expected in-memory PCM'));
    }

    const started = onPerformance ? performance.now() : 0;
    return new Promise<WorkerResultFor<P>>((resolve, reject) => {
      let inputBytes = 0;
      let worker: Worker | undefined;
      let job: P;
      let input: PcmSignal;
      let finished = false;
      let lastProgress: number | undefined;
      const id = ++nextId;
      type Settlement =
        | { type: 'result'; result: WorkerResultFor<P> }
        | { type: 'error'; error: unknown };

      const finish = (settlement: Settlement) => {
        if (finished) {
          return false;
        }

        // Clear the active job before cleanup can trigger reentrant abort or message handlers.
        finished = true;
        active = undefined;

        try {
          signal?.removeEventListener('abort', onAbort);
          worker?.removeEventListener('message', onMessage);
          worker?.removeEventListener('error', onError);
          worker?.removeEventListener('messageerror', onMessageError);
        } catch (error) {
          if (settlement.type === 'result') settlement = { type: 'error', error };
        }

        // Terminate even when listener cleanup fails; the worker may still be executing a synchronous transform.
        // https://developer.mozilla.org/en-US/docs/Web/API/Worker/terminate
        try {
          worker?.terminate();
        } catch (error) {
          if (settlement.type === 'result') settlement = { type: 'error', error };
        }

        if (settlement.type === 'result') {
          resolve(settlement.result);
          return true;
        }

        reject(settlement.error);
        return false;
      };
      const fail = (error: unknown) => finish({ type: 'error', error });
      const onAbort = () => fail(abortError());
      const onError = (event: ErrorEvent) =>
        fail(event.error ?? new Error(event.message || 'Worker error'));
      const onMessageError = () => fail(new Error('Worker message could not be decoded'));
      const onMessage = (event: MessageEvent<WorkerResponse>) => {
        if (finished) {
          return;
        }

        const message = event.data;
        if (
          !message ||
          typeof message !== 'object' ||
          message.version !== ANALYSIS_WORKER_PROTOCOL_VERSION ||
          message.id !== id
        ) {
          fail(new Error('Invalid worker protocol response'));
          return;
        }

        if (
          message.type === 'progress' &&
          typeof message.fraction === 'number' &&
          Number.isFinite(message.fraction) &&
          message.fraction >= 0 &&
          message.fraction <= 1
        ) {
          if (lastProgress !== undefined && message.fraction <= lastProgress) {
            return;
          }

          lastProgress = message.fraction;
          try {
            reportProgress?.(message.fraction);
          } catch (error) {
            fail(error);
          }
        } else if (
          message.type === 'result' &&
          matchesResult(job, message.result, input, runOptions.block) &&
          (!runOptions.block ||
            (record(message.result) &&
              record(message.result.shape) &&
              message.result.shape.frameCount === runOptions.block.frameCount &&
              record(message.result.axes) &&
              record(message.result.axes.time) &&
              message.result.axes.time.start ===
                runOptions.block.startFrame *
                  (('stft' in job ? job.stft.hopSize : 0) / input.sampleRate)))
        ) {
          const succeeded = finish({
            type: 'result',
            result: message.result as WorkerResultFor<P>,
          });
          if (succeeded && onPerformance) {
            try {
              onPerformance({
                elapsedMs: performance.now() - started,
                workerDurationMs:
                  typeof message.workerDurationMs === 'number' &&
                  Number.isFinite(message.workerDurationMs) &&
                  message.workerDurationMs >= 0
                    ? message.workerDurationMs
                    : undefined,
                inputBytes,
                outputBytes: resultTransferables(message.result).reduce(
                  (sum, buffer) => sum + buffer.byteLength,
                  0,
                ),
              });
            } catch {
              // Instrumentation cannot affect analysis.
            }
          }
        } else if (
          message.type === 'error' &&
          message.error &&
          typeof message.error.name === 'string' &&
          typeof message.error.message === 'string'
        ) {
          fail(remoteError(message.error));
        } else {
          fail(new Error('Invalid worker protocol response'));
        }
      };
      active = { signal, cancel: onAbort };
      try {
        signal?.addEventListener('abort', onAbort, { once: true });
        job = structuredClone(plan);
        const snapshot = copyPcmForTransfer(pcm);
        input = snapshot.pcm;
        if (onPerformance)
          inputBytes = snapshot.transfer.reduce(
            (sum, buffer) => sum + buffer.byteLength,
            0,
          );
        if (finished) {
          return;
        }

        const created = createWorker();
        if (finished) {
          created.terminate();
          return;
        }

        worker = created;
        if (signal?.aborted || disposed) {
          onAbort();
          return;
        }

        worker.addEventListener('message', onMessage);
        if (finished) {
          return;
        }

        worker.addEventListener('error', onError);
        if (finished) {
          return;
        }

        worker.addEventListener('messageerror', onMessageError);
        if (finished) {
          return;
        }

        const request: WorkerRequest = {
          version: ANALYSIS_WORKER_PROTOCOL_VERSION,
          type: 'run',
          id,
          pcm: snapshot.pcm,
          plan: job,
          ...(runOptions.block ? { block: runOptions.block } : {}),
        };
        worker.postMessage(request, snapshot.transfer);
      } catch (error) {
        fail(error);
      }
    });
  }

  return {
    analyze,
    dispose() {
      if (disposed) {
        return;
      }

      disposed = true;
      active?.cancel();
    },
  };
}

/** Create a disposable worker-backed analyzer for PCM input. */
export function createWorkerAnalyzer(
  options: WorkerAnalyzerOptions = {},
): WorkerAnalyzer {
  return createInternalWorkerAnalyzer(options);
}

/** Adapt a spectrogram plan to the controller analysis executor contract. */
export function createWorkerAnalysisExecutor(
  plan: SpectrogramAnalysisPlan,
  options?: WorkerAnalyzerOptions,
): AnalysisExecutor {
  if (
    plan?.output !== 'magnitude' &&
    plan?.output !== 'power' &&
    plan?.output !== 'mel'
  ) {
    throw new TypeError('Expected a spectrogram analysis plan');
  }

  const analyzer = createWorkerAnalyzer(options);
  const snapshot = structuredClone(plan);
  return ({ source, signal, reportProgress }) => {
    if (!('channels' in source)) {
      return Promise.reject(new TypeError('Expected in-memory PCM'));
    }

    return analyzer.analyze(source, snapshot, { signal, reportProgress });
  };
}

/** Identify plans that support chunked source analysis. */
export type ChunkedAnalysisPlan =
  | SpectrogramAnalysisPlan
  | Extract<WorkerAnalysisPlan, { output: 'stft' }>;
/** Configure bounded source reads, cancellation, and worker creation. */
export interface ChunkedWorkerOptions extends Omit<ChunkedStftOptions, 'maxOutputBytes'> {
  readonly onPerformance?: (sample: WorkerPerformanceSample) => void;
  readonly createWorker?: () => Worker;
}

/** Pull one bounded result tile per worker job, using the execution budget from the plan. */
export async function* analyzeAudioSource<P extends ChunkedAnalysisPlan>(
  source: AudioSource,
  plan: P,
  options: ChunkedWorkerOptions = {},
): AsyncGenerator<StftChunk<WorkerResultFor<P>>, void, unknown> {
  const settings = { ...options };
  settings.signal?.throwIfAborted();
  const snapshot = structuredClone(plan);
  if (!snapshot || !['stft', 'magnitude', 'power', 'mel'].includes(snapshot.output)) {
    throw new TypeError('Invalid chunked analysis output');
  }

  const analyzer = createInternalWorkerAnalyzer({
    createWorker: settings.createWorker,
    onPerformance: settings.onPerformance,
  });
  try {
    for await (const block of readStftBlocks(source, snapshot.stft, {
      ...settings,
      maxOutputBytes: snapshot.execution?.maxOutputBytes,
    })) {
      const result = await analyzer.analyze(block.pcm, snapshot, {
        signal: settings.signal,
        block: { startFrame: block.startFrame, frameCount: block.frameCount },
      });
      settings.signal?.throwIfAborted();
      yield { startFrame: block.startFrame, result };
    }
  } finally {
    analyzer.dispose();
  }
}
