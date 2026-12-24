/** Tests for controller analysis behavior. */

import { describe, expect, it, vi } from 'vitest';
import type { SpectrogramData } from '@spectrals/visualization';
import { createAnalysisRunner } from '../src/analysis.js';
import type { AnalysisState, ControllerSource } from '../src/types.js';

const source = {} as ControllerSource;
const result = {} as SpectrogramData;

describe('analysis runner', () => {
  it('publishes progress in order and installs a synchronous result', async () => {
    const states: AnalysisState[] = [];
    const onResult = vi.fn();
    const runner = createAnalysisRunner({
      onState: (state) => states.push(state),
      prepareResult: (value) => () => onResult(value),
    });
    const promise = runner.run(source, ({ reportProgress }) => {
      for (const value of [NaN, -1, 0, 0, 0.5, 0.4, Infinity, 1, 2])
        reportProgress(value);

      return result;
    });

    await expect(promise).resolves.toBe(result);
    expect(states).toEqual([
      { status: 'running', progress: undefined },
      { status: 'running', progress: 0 },
      { status: 'running', progress: 0.5 },
      { status: 'running', progress: 1 },
    ]);
    expect(onResult).toHaveBeenCalledWith(result);
  });

  it('reports executor and result validation failures', async () => {
    const states: AnalysisState[] = [];
    const failure = new Error('failure');
    const runner = createAnalysisRunner({
      onState: (state) => states.push(state),
      prepareResult: () => {
        throw failure;
      },
    });

    await expect(
      runner.run(source, () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    await expect(runner.run(source, () => Promise.reject(failure))).rejects.toBe(failure);
    await expect(runner.run(source, () => result)).rejects.toBe(failure);
    expect(states.filter((state) => state.status === 'error')).toHaveLength(3);
  });

  it('settles cancelled work promptly and ignores late reports and rejection', async () => {
    const states: AnalysisState[] = [];
    const onResult = vi.fn();
    const runner = createAnalysisRunner({
      onState: (state) => states.push(state),
      prepareResult: (value) => () => onResult(value),
    });
    let reject!: (error: unknown) => void;
    let report!: (value: number) => void;
    let signal!: AbortSignal;
    const promise = runner.run(source, (request) => {
      report = request.reportProgress;
      signal = request.signal;
      return new Promise<SpectrogramData>((_resolve, rejectPromise) => {
        reject = rejectPromise;
      });
    });
    const cleanup = runner.detach();
    expect(signal.aborted).toBe(false);
    cleanup?.();
    await expect(promise).resolves.toBeUndefined();
    expect(signal.aborted).toBe(true);
    report(0.5);
    reject(new Error('late'));
    await Promise.resolve();
    expect(states).toEqual([{ status: 'running', progress: undefined }]);
    expect(onResult).not.toHaveBeenCalled();
  });

  it('does not invoke a task cancelled reentrantly by its running notification', async () => {
    const executor = vi.fn(() => result);
    const runner = createAnalysisRunner({
      onState: () => runner.detach()?.(),
      prepareResult: () => vi.fn(),
    });

    await expect(runner.run(source, executor)).resolves.toBeUndefined();
    expect(executor).not.toHaveBeenCalled();
  });

  it('checks identity after abort listeners start replacement work', async () => {
    const runner = createAnalysisRunner({
      onState: vi.fn(),
      prepareResult: () => vi.fn(),
    });
    let replacement: Promise<SpectrogramData | undefined> | undefined;
    const first = runner.run(source, ({ signal }) => {
      signal.addEventListener('abort', () => {
        replacement = runner.run(source, () => result);
      });
      return new Promise<SpectrogramData>(() => {});
    });
    const supersededExecutor = vi.fn(() => result);
    const second = runner.run(source, supersededExecutor);

    await expect(first).resolves.toBeUndefined();
    await expect(second).resolves.toBeUndefined();
    await expect(replacement).resolves.toBe(result);
    expect(supersededExecutor).not.toHaveBeenCalled();
  });

  it('aborts previous work before a running subscriber can start a replacement', async () => {
    let firstSignal: AbortSignal | undefined;
    let replacement: Promise<SpectrogramData | undefined> | undefined;
    const runner = createAnalysisRunner({
      onState: (state) => {
        if (state.status === 'running' && firstSignal && !replacement) {
          expect(firstSignal.aborted).toBe(true);
          // Set a placeholder before starting the reentrant task to prevent recursive replacement.
          replacement = Promise.resolve(undefined);
          replacement = runner.run(source, () => result);
        }
      },
      prepareResult: () => vi.fn(),
    });
    const first = runner.run(source, ({ signal }) => {
      firstSignal = signal;
      return new Promise<SpectrogramData>(() => {});
    });
    const second = runner.run(source, () => {
      throw new Error('Superseded executor must not run');
    });
    await expect(first).resolves.toBeUndefined();
    await expect(second).resolves.toBeUndefined();
    await expect(replacement).resolves.toBe(result);
  });
  it('settles a completed task when its ready listener starts another analysis', async () => {
    let replacement: Promise<SpectrogramData | undefined> | undefined;
    let firstSignal!: AbortSignal;
    let firstReport!: (value: number) => void;
    const states: AnalysisState[] = [];
    const runner = createAnalysisRunner({
      onState: (state) => states.push(state),
      prepareResult: () => () => {
        if (!replacement) replacement = runner.run(source, () => result);
      },
    });
    const first = runner.run(source, ({ signal, reportProgress }) => {
      firstSignal = signal;
      firstReport = reportProgress;
      return result;
    });

    await expect(first).resolves.toBe(result);
    await expect(replacement).resolves.toBe(result);
    expect(firstSignal.aborted).toBe(false);
    firstReport(0.5);
    expect(states).toEqual([
      { status: 'running', progress: undefined },
      { status: 'running', progress: undefined },
    ]);
  });
});
