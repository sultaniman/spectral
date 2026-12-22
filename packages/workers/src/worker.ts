import { executeAnalysis } from './execute.js';
import { ANALYSIS_WORKER_PROTOCOL_VERSION, type WorkerRequest, type WorkerResponse } from './protocol.js';
import { resultTransferables } from './transfer.js';

type WorkerScope = {
  addEventListener(type: 'message', listener: (event: { data: WorkerRequest }) => void): void;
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
    const result = executeAnalysis(
      data.pcm,
      data.plan,
      (fraction) => scope.postMessage({ ...base, type: 'progress', fraction }),
      data.block,
    );
    scope.postMessage({ ...base, type: 'result', result }, resultTransferables(result));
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
