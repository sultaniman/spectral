/** Streams bounded blocks to a reduction worker with cancellation. */

import { createWaveformBucketEdges, matchesPrecision } from '@spectrals/core';
import { copyPcmForTransfer, resultTransferables } from './transfer.js';
import type { WorkerPerformanceSample } from './client.js';
import { ANALYSIS_WORKER_PROTOCOL_VERSION } from './protocol.js';
import type {
  ReductionBlock,
  ReductionRequest,
  ReductionResponse,
  ReductionResultFor,
  ReductionSpec,
} from './reduction-protocol.js';

/** Validate a returned reduction against the requested output shape. */
function matchesReduction(
  spec: ReductionSpec,
  result: ReductionResultFor<ReductionSpec>,
): boolean {
  if (
    !result ||
    !Array.isArray(result.channels) ||
    result.channels.length !== spec.channelCount
  )
    return false;
  if (spec.kind === 'spectrogram-overview') {
    if (!('framesPerBucket' in result) || result.framesPerBucket !== spec.framesPerBucket)
      return false;
    const bins =
      spec.plan.output === 'mel'
        ? spec.plan.mel.bandCount
        : spec.plan.stft.fftSize / 2 + 1;
    const length = Math.ceil(spec.totalFrames / spec.framesPerBucket) * bins;
    return result.channels.every(
      (channel) =>
        matchesPrecision(channel, spec.plan.stft.precision) && channel.length === length,
    );
  }

  if (!('bucketCount' in result)) return false;
  const count = Math.min(spec.bucketCount, spec.endFrame - spec.startFrame);
  if (
    !(result.bucketEdges instanceof Float64Array) ||
    result.bucketEdges.length !== count + 1
  )
    return false;
  const expectedEdges = createWaveformBucketEdges(spec.startFrame, spec.endFrame, count);
  return (
    result.bucketCount === count &&
    result.sourceFrameCount === spec.sourceFrameCount &&
    result.startFrame === spec.startFrame &&
    result.endFrame === spec.endFrame &&
    result.sampleRate === spec.sampleRate &&
    result.sampleUnit === spec.sampleUnit &&
    result.precision === spec.precision &&
    JSON.stringify(result.channelLabels) === JSON.stringify(spec.channelLabels) &&
    result.bucketEdges.every((edge, index) => edge === expectedEdges[index]) &&
    result.channels.every(
      (channel) =>
        matchesPrecision(channel.min, spec.precision) &&
        channel.min.length === count &&
        matchesPrecision(channel.max, spec.precision) &&
        channel.max.length === count,
    )
  );
}

/** Keep one reducer alive while feeding it one acknowledged PCM block at a time. */
export async function runReduction<S extends ReductionSpec>(
  spec: S,
  blocks: AsyncIterable<ReductionBlock>,
  options: {
    signal?: AbortSignal;
    createWorker?: () => Worker;
    onPerformance?: (sample: WorkerPerformanceSample) => void;
    onBlock?: (block: ReductionBlock) => void;
  } = {},
): Promise<ReductionResultFor<S>> {
  const { signal } = options;
  const abortError = () => new DOMException('Analysis aborted', 'AbortError');
  if (signal?.aborted) throw abortError();
  const started = performance.now();
  const worker = (
    options.createWorker ??
    (() => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }))
  )();
  if (signal?.aborted) {
    worker.terminate();
    throw abortError();
  }

  let rejectPending: ((error: unknown) => void) | undefined;
  let sequence = 0;
  let inputBytes = 0;
  let workerDurationMs = 0;
  let failure: { error: unknown } | undefined;
  const fail = (error: unknown) => {
    failure = { error };
    rejectPending?.(error);
  };
  const checkFailure = () => {
    if (failure) throw failure.error;
  };
  const onAbort = () => fail(abortError());
  const onError = (event: ErrorEvent) =>
    fail(event.error ?? new Error(event.message || 'Worker error'));
  const onMessageError = () => fail(new Error('Worker message could not be decoded'));
  const exchange = (
    request: ReductionRequest,
    transfer: ArrayBuffer[] = [],
  ): Promise<ReductionResponse> =>
    new Promise((resolve, reject) => {
      if (failure) {
        reject(failure.error);
        return;
      }

      let settled = false;
      const settle = (response?: ReductionResponse, error?: unknown) => {
        if (settled) return;
        settled = true;
        rejectPending = undefined;
        try {
          worker.removeEventListener('message', onMessage);
        } catch (cleanupError) {
          reject(cleanupError);
          return;
        }

        if (response) resolve(response);
        else reject(error);
      };
      const onMessage = (event: MessageEvent<ReductionResponse>) => {
        const message = event.data;
        if (
          !message ||
          message.version !== request.version ||
          message.id !== request.id ||
          message.sequence !== request.sequence
        ) {
          settle(undefined, new Error('Invalid worker protocol response'));
          return;
        }

        if (
          message.type === 'reduction-error' &&
          message.error &&
          typeof message.error.message === 'string' &&
          typeof message.error.name === 'string'
        ) {
          const error = new Error(message.error.message);
          error.name = message.error.name;
          settle(undefined, error);
          return;
        }

        if (
          (request.type === 'reduction-finish'
            ? message.type !== 'reduction-result'
            : message.type !== 'reduction-ack') ||
          !('workerDurationMs' in message) ||
          !Number.isFinite(message.workerDurationMs) ||
          message.workerDurationMs < 0
        ) {
          settle(undefined, new Error('Invalid worker protocol response'));
          return;
        }

        workerDurationMs += message.workerDurationMs;
        settle(message);
      };
      rejectPending = (error) => settle(undefined, error);
      try {
        worker.addEventListener('message', onMessage);
        if (!settled) worker.postMessage(request, transfer);
      } catch (error) {
        settle(undefined, error);
      }
    });
  let iterator: AsyncIterator<ReductionBlock> | undefined;
  let exhausted = false;
  let result: ReductionResultFor<S>;
  try {
    signal?.addEventListener('abort', onAbort, { once: true });
    worker.addEventListener('error', onError);
    worker.addEventListener('messageerror', onMessageError);
    iterator = blocks[Symbol.asyncIterator]();
    if (signal?.aborted) throw abortError();
    const base = { version: ANALYSIS_WORKER_PROTOCOL_VERSION, id: 1 };
    await exchange({
      ...base,
      sequence: sequence++,
      type: 'reduction-start',
      spec: structuredClone(spec),
    });
    while (true) {
      const next = await new Promise<IteratorResult<ReductionBlock>>(
        (resolve, reject) => {
          if (failure) {
            reject(failure.error);
            return;
          }

          const rejectRead = (error: unknown) => {
            rejectPending = undefined;
            reject(error);
          };
          rejectPending = rejectRead;
          Promise.resolve()
            .then(() => {
              checkFailure();
              return iterator!.next();
            })
            .then(
              (value) => {
                if (rejectPending === rejectRead) rejectPending = undefined;
                resolve(value);
              },
              (error) => {
                if (rejectPending === rejectRead) rejectPending = undefined;
                reject(error);
              },
            );
        },
      );
      checkFailure();
      if (next.done) {
        exhausted = true;
        break;
      }
      // Transfer a copy so streaming does not detach buffers owned by the source.
      const snapshot = copyPcmForTransfer(next.value.pcm);
      inputBytes += snapshot.transfer.reduce((sum, buffer) => sum + buffer.byteLength, 0);
      await exchange(
        {
          ...base,
          sequence: sequence++,
          type: 'reduction-block',
          block: { ...next.value, pcm: snapshot.pcm },
        },
        snapshot.transfer,
      );
      options.onBlock?.(next.value);
      checkFailure();
    }

    const response = await exchange({
      ...base,
      sequence: sequence++,
      type: 'reduction-finish',
    });
    checkFailure();
    if (response.type !== 'reduction-result' || !matchesReduction(spec, response.result))
      throw new Error('Invalid worker protocol response');
    result = response.result as ReductionResultFor<S>;
  } finally {
    try {
      signal?.removeEventListener('abort', onAbort);
      worker.removeEventListener('error', onError);
      worker.removeEventListener('messageerror', onMessageError);
    } finally {
      try {
        worker.terminate();
      } finally {
        if (!exhausted && iterator?.return)
          void Promise.resolve()
            .then(() => iterator!.return!())
            .catch(() => {});
      }
    }
  }

  try {
    options.onPerformance?.({
      elapsedMs: performance.now() - started,
      workerDurationMs,
      inputBytes,
      outputBytes: resultTransferables(result).reduce(
        (sum, buffer) => sum + buffer.byteLength,
        0,
      ),
    });
  } catch {
    /* Instrumentation is optional. */
  }

  return result;
}
