/** Tests for workers reduction client behavior. */

import { describe, expect, it } from 'vitest';
import { runReduction } from '../src/reduction-client.js';
import type {
  ReductionRequest,
  WaveformReductionSpec,
} from '../src/reduction-protocol.js';

const spec: WaveformReductionSpec = {
  kind: 'waveform-envelope',
  sourceFrameCount: 2,
  startFrame: 0,
  endFrame: 2,
  bucketCount: 1,
  sampleRate: 1,
  sampleUnit: null,
  channelCount: 1,
  precision: 'float32',
  maxBytes: 1024,
};
class FakeWorker extends EventTarget {
  terminated = false;
  requests: ReductionRequest[] = [];
  bucketEdges = new Float64Array([0, 2]);
  postMessage(request: ReductionRequest, transfer: ArrayBuffer[] = []) {
    const copy = structuredClone(request, { transfer });
    this.requests.push(copy);
    queueMicrotask(() =>
      this.dispatchEvent(
        new MessageEvent('message', {
          data: {
            version: 2,
            id: 1,
            sequence: request.sequence,
            workerDurationMs: 1,
            ...(request.type === 'reduction-finish'
              ? {
                  type: 'reduction-result',
                  result: {
                    bucketCount: 1,
                    sourceFrameCount: 2,
                    startFrame: 0,
                    endFrame: 2,
                    sampleRate: 1,
                    sampleUnit: null,
                    precision: 'float32',
                    bucketEdges: this.bucketEdges,
                    channels: [
                      { min: new Float32Array([1]), max: new Float32Array([2]) },
                    ],
                  },
                }
              : { type: 'reduction-ack' }),
          },
        }),
      ),
    );
  }
  terminate() {
    this.terminated = true;
  }
}

describe('streaming reduction transport', () => {
  it('copies blocks and uses one worker with sequential acknowledgements', async () => {
    const worker = new FakeWorker();
    const samples = new Float32Array([1, 2]);
    async function* blocks() {
      yield {
        startFrame: 0,
        frameCount: 2,
        pcm: {
          sampleRate: 1,
          frameCount: 2,
          sampleUnit: null,
          precision: 'float32' as const,
          channels: [samples],
        },
      };
    }
    let inputBytes = 0;
    await runReduction(spec, blocks(), {
      createWorker: () => worker as unknown as Worker,
      onPerformance: (sample) => {
        inputBytes = sample.inputBytes;
      },
    });
    expect(samples).toEqual(new Float32Array([1, 2]));
    expect(worker.requests.map((request) => request.type)).toEqual([
      'reduction-start',
      'reduction-block',
      'reduction-finish',
    ]);
    expect(inputBytes).toBe(8);
    expect(worker.terminated).toBe(true);
  });
  it('aborts while waiting for a source block', async () => {
    const worker = new FakeWorker();
    const controller = new AbortController();
    const blocks: AsyncIterable<never> = {
      [Symbol.asyncIterator]: () => ({ next: () => new Promise(() => {}) }),
    };
    const result = runReduction(spec, blocks, {
      createWorker: () => worker as unknown as Worker,
      signal: controller.signal,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.terminated).toBe(true);
  });

  it('rejects a result with incorrect absolute bucket edges and terminates the worker', async () => {
    const worker = new FakeWorker();
    worker.bucketEdges = new Float64Array([0, 1]);
    async function* blocks() {
      yield {
        startFrame: 0,
        frameCount: 2,
        pcm: {
          sampleRate: 1,
          frameCount: 2,
          sampleUnit: null,
          precision: 'float32' as const,
          channels: [new Float32Array([1, 2])],
        },
      };
    }
    await expect(
      runReduction(spec, blocks(), { createWorker: () => worker as unknown as Worker }),
    ).rejects.toThrow('Invalid worker protocol response');
    expect(worker.terminated).toBe(true);
  });
});
