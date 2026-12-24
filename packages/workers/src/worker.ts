/** Dispatches analysis and reduction messages inside the worker. */

import { createReductionKernel } from './reduction-kernel.js';
import type { ReductionRequest, ReductionResponse } from './reduction-protocol.js';
import { executeAnalysis } from './execute.js';
import {
  ANALYSIS_WORKER_PROTOCOL_VERSION,
  type WorkerRequest,
  type WorkerResponse,
} from './protocol.js';
import { resultTransferables } from './transfer.js';

type WorkerScope = {
  addEventListener(
    type: 'message',
    listener: (event: { data: WorkerRequest }) => void,
  ): void;
  postMessage(message: WorkerResponse, transfer?: ArrayBuffer[]): void;
};
const scope = globalThis as unknown as WorkerScope;
scope.addEventListener('message', ({ data }) => {
  if (!data || data.type !== 'run') {
    return;
  }

  const base = { version: ANALYSIS_WORKER_PROTOCOL_VERSION, id: data.id };
  if (data.version !== ANALYSIS_WORKER_PROTOCOL_VERSION) {
    scope.postMessage({
      ...base,
      type: 'error',
      error: { name: 'Error', message: 'Unsupported worker protocol version' },
    });
    return;
  }

  try {
    const started = performance.now();
    const result = executeAnalysis(
      data.pcm,
      data.plan,
      (fraction) => scope.postMessage({ ...base, type: 'progress', fraction }),
      data.block,
    );
    scope.postMessage(
      { ...base, type: 'result', result, workerDurationMs: performance.now() - started },
      resultTransferables(result),
    );
  } catch (error) {
    scope.postMessage({
      ...base,
      type: 'error',
      error: {
        name: error instanceof Error ? error.name : 'Error',
        message: error instanceof Error ? error.message : String(error),
      },
    });
  }
});

// A reduction owns its kernel for the lifetime of this worker job.

let reduction: ReturnType<typeof createReductionKernel> | undefined;
let reductionId: number | undefined;
let reductionSequence = 0;
const reductionScope = globalThis as unknown as {
  addEventListener(
    type: 'message',
    listener: (event: { data: ReductionRequest }) => void,
  ): void;
  postMessage(message: ReductionResponse, transfer?: ArrayBuffer[]): void;
};
reductionScope.addEventListener('message', ({ data }) => {
  if (
    !data ||
    !['reduction-start', 'reduction-block', 'reduction-finish'].includes(data.type)
  )
    return;
  const base = {
    version: ANALYSIS_WORKER_PROTOCOL_VERSION,
    id: data.id,
    sequence: data.sequence,
  };
  try {
    if (
      data.version !== ANALYSIS_WORKER_PROTOCOL_VERSION ||
      data.sequence !== reductionSequence ||
      (data.type !== 'reduction-start' && (reductionId !== data.id || !reduction)) ||
      (data.type === 'reduction-start' && reduction)
    )
      throw new Error('Invalid reduction protocol request');
    const started = performance.now();
    if (data.type === 'reduction-start') {
      reduction = createReductionKernel(data.spec);
      reductionId = data.id;
    } else if (data.type === 'reduction-block') {
      reduction!.push(data.block);
    } else {
      const result = reduction!.finish();
      reduction = undefined;
      reductionScope.postMessage(
        {
          ...base,
          type: 'reduction-result',
          result,
          workerDurationMs: performance.now() - started,
        },
        resultTransferables(result),
      );
      return;
    }

    reductionSequence++;
    reductionScope.postMessage({
      ...base,
      type: 'reduction-ack',
      workerDurationMs: performance.now() - started,
    });
  } catch (error) {
    reductionScope.postMessage({
      ...base,
      type: 'reduction-error',
      error: {
        name: error instanceof Error ? error.name : 'Error',
        message: error instanceof Error ? error.message : String(error),
      },
    });
  }
});
