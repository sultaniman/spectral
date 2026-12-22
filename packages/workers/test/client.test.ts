import { describe, expect, it, vi } from 'vitest';
import { powerSpectrogram, stft, type PcmSignal } from '@spectral/core';
import { createWorkerAnalysisExecutor, createWorkerAnalyzer } from '../src/client.js';

class FakeWorker extends EventTarget {
  postMessage = vi.fn();
  terminate = vi.fn();
  send(data: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
}
const pcm: PcmSignal = {
  sampleRate: 8000,
  frameCount: 2,
  channels: [new Float32Array([1, 2])],
  precision: 'float32',
  sampleUnit: null,
};
const plan = {
  output: 'power',
  stft: { fftSize: 4, windowLength: 4, hopSize: 2, window: 'rectangular', precision: 'float32' },
} as const;
const power = powerSpectrogram(stft(pcm, plan.stft));
const response = (id: number, extra: object) => ({ version: 1, id, ...extra });

describe('worker analyzer', () => {
  it('copies input, reports progress, and cleans up on success', async () => {
    const worker = new FakeWorker();
    const analyzer = createWorkerAnalyzer({ createWorker: () => worker as unknown as Worker });
    const progress = vi.fn();
    const result = analyzer.analyze(pcm, plan, { reportProgress: progress });
    const [request, transfers] = worker.postMessage.mock.calls[0]!;
    expect(request.pcm.channels[0]).not.toBe(pcm.channels[0]);
    expect(transfers).toContain(request.pcm.channels[0].buffer);
    worker.send(response(request.id, { type: 'progress', fraction: 0.5 }));
    worker.send(response(request.id, { type: 'result', result: power }));
    expect(await result).toEqual(power);
    expect(progress).toHaveBeenCalledWith(0.5);
    expect(worker.terminate).toHaveBeenCalledOnce();
    worker.send(response(request.id, { type: 'progress', fraction: 0.9 }));
    expect(progress).toHaveBeenCalledOnce();
  });

  it('rejects busy jobs and supports abort listener reentry', async () => {
    const workers: FakeWorker[] = [];
    const analyzer = createWorkerAnalyzer({
      createWorker: () => {
        const w = new FakeWorker();
        workers.push(w);
        return w as unknown as Worker;
      },
    });
    const controller = new AbortController();
    let next: Promise<unknown> | undefined;
    controller.signal.addEventListener('abort', () => {
      next = analyzer.analyze(pcm, plan);
    });
    const first = analyzer.analyze(pcm, plan, { signal: controller.signal });
    await expect(analyzer.analyze(pcm, plan)).rejects.toThrow('busy');
    controller.abort();
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers).toHaveLength(2);
    analyzer.dispose();
    await expect(next).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers.every((w) => w.terminate.mock.calls.length === 1)).toBe(true);
  });

  it('rejects malformed responses and reconstructs remote errors', async () => {
    const worker = new FakeWorker();
    const analyzer = createWorkerAnalyzer({ createWorker: () => worker as unknown as Worker });
    const first = analyzer.analyze(pcm, plan);
    worker.send(response(999, { type: 'progress', fraction: 0.1 }));
    await expect(first).rejects.toThrow('protocol');
    const second = analyzer.analyze(pcm, plan);
    worker.send(response(2, { type: 'error', error: { name: 'RangeError', message: 'bad' } }));
    await expect(second).rejects.toBeInstanceOf(RangeError);
  });

  it('cleans up when posting or progress callbacks throw', async () => {
    const worker = new FakeWorker();
    worker.postMessage.mockImplementationOnce(() => {
      throw new Error('post');
    });
    const analyzer = createWorkerAnalyzer({ createWorker: () => worker as unknown as Worker });
    await expect(analyzer.analyze(pcm, plan)).rejects.toThrow('post');
    const result = analyzer.analyze(pcm, plan, {
      reportProgress: () => {
        throw new Error('callback');
      },
    });
    worker.send(response(2, { type: 'progress', fraction: 0.5 }));
    await expect(result).rejects.toThrow('callback');
    expect(worker.terminate).toHaveBeenCalledTimes(2);
  });

  it('rejects pre-aborted jobs and streaming sources without spawning', async () => {
    const factory = vi.fn();
    const analyzer = createWorkerAnalyzer({ createWorker: factory });
    const signal = AbortSignal.abort();
    await expect(analyzer.analyze(pcm, plan, { signal })).rejects.toMatchObject({ name: 'AbortError' });
    const executor = createWorkerAnalysisExecutor(plan, { createWorker: factory });
    await expect(
      executor({ source: { read() {} } as never, signal: new AbortController().signal, reportProgress() {} }),
    ).rejects.toThrow('PCM');
    expect(factory).not.toHaveBeenCalled();
  });
  it('reserves the slot during factory reentry and terminates after disposal in factory', async () => {
    const worker = new FakeWorker();
    let nested: Promise<unknown> | undefined;
    const analyzer = createWorkerAnalyzer({
      createWorker: () => {
        nested = analyzer.analyze(pcm, plan);
        analyzer.dispose();
        return worker as unknown as Worker;
      },
    });
    await expect(analyzer.analyze(pcm, plan)).rejects.toMatchObject({ name: 'AbortError' });
    await expect(nested).rejects.toThrow('busy');
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(worker.postMessage).not.toHaveBeenCalled();
  });

  it('terminates on listener setup failure and allows another job', async () => {
    const worker = new FakeWorker();
    const add = vi.spyOn(worker, 'addEventListener').mockImplementationOnce(() => {
      throw new Error('setup');
    });
    const analyzer = createWorkerAnalyzer({ createWorker: () => worker as unknown as Worker });
    await expect(analyzer.analyze(pcm, plan)).rejects.toThrow('setup');
    expect(worker.terminate).toHaveBeenCalledOnce();
    add.mockRestore();
    const next = analyzer.analyze(pcm, plan);
    analyzer.dispose();
    await expect(next).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects undefined thrown from progress and mismatched results', async () => {
    const worker = new FakeWorker();
    const analyzer = createWorkerAnalyzer({ createWorker: () => worker as unknown as Worker });
    const first = analyzer.analyze(pcm, plan, {
      reportProgress: () => {
        throw undefined;
      },
    });
    worker.send(response(1, { type: 'progress', fraction: 0.5 }));
    await expect(first).rejects.toBeUndefined();
    const second = analyzer.analyze(pcm, plan);
    worker.send(response(2, { type: 'result', result: { transform: 'stft', quantity: 'magnitude' } }));
    await expect(second).rejects.toThrow('protocol');
  });
  it('terminates a worker returned after factory aborts the signal', async () => {
    const worker = new FakeWorker();
    const controller = new AbortController();
    const analyzer = createWorkerAnalyzer({
      createWorker: () => {
        controller.abort();
        return worker as unknown as Worker;
      },
    });
    await expect(analyzer.analyze(pcm, plan, { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(worker.postMessage).not.toHaveBeenCalled();
  });

  it('uses the submitted plan and rejects incomplete returned buffers', async () => {
    const worker = new FakeWorker();
    const analyzer = createWorkerAnalyzer({ createWorker: () => worker as unknown as Worker });
    const mutablePlan: { output: 'power' | 'magnitude'; stft: typeof plan.stft } = { ...plan };
    const result = analyzer.analyze(pcm, mutablePlan);
    mutablePlan.output = 'magnitude';
    expect(worker.postMessage.mock.calls[0]![0].plan.output).toBe('power');
    worker.send(response(1, { type: 'result', result: power }));
    await expect(result).resolves.toEqual(power);

    const invalid = analyzer.analyze(pcm, plan);
    worker.send(response(2, { type: 'result', result: { ...power, channels: [new Float32Array(0)] } }));
    await expect(invalid).rejects.toThrow('protocol');
  });
});
