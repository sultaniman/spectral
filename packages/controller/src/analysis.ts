/** Runs cancellable dense analysis and publishes its lifecycle. */

import type { SpectrogramData } from '@spectrals/visualization';
import type { AnalysisExecutor, AnalysisState, ControllerSource } from './types.js';

interface Task {
  readonly controller: AbortController;
  readonly resolve: (result: SpectrogramData | undefined) => void;
  readonly reject: (error: unknown) => void;
  progress: number | undefined;
}

/** Coordinate one analysis generation at a time. @see https://developer.mozilla.org/en-US/docs/Web/API/AbortController */
export function createAnalysisRunner(hooks: {
  readonly onState: (state: AnalysisState) => void;
  readonly prepareResult: (result: SpectrogramData) => () => void;
}): {
  run(
    source: ControllerSource,
    executor: AnalysisExecutor,
  ): Promise<SpectrogramData | undefined>;
  detach(): (() => void) | undefined;
} {
  let current: Task | undefined;
  let generation = 0;

  /** Invalidate the current analysis generation and return its deferred abort action. */
  function detach(): (() => void) | undefined {
    generation += 1;
    const task = current;
    current = undefined;

    if (!task) {
      return undefined;
    }

    return () => {
      task.controller.abort();
      task.resolve(undefined);
    };
  }

  /** Start one analysis generation and ignore progress or results from superseded work. */
  function run(
    source: ControllerSource,
    executor: AnalysisExecutor,
  ): Promise<SpectrogramData | undefined> {
    const cleanup = detach();
    const taskGeneration = generation;
    let resolve!: Task['resolve'];
    let reject!: Task['reject'];
    const promise = new Promise<SpectrogramData | undefined>(
      (resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
      },
    );
    const task: Task = {
      controller: new AbortController(),
      resolve,
      reject,
      progress: undefined,
    };
    current = task;
    const isCurrent = () => current === task && generation === taskGeneration;

    const fail = (error: unknown) => {
      if (!isCurrent()) {
        return;
      }

      current = undefined;
      hooks.onState({ status: 'error', error });
      task.reject(error);
    };

    try {
      // The next executor may share a single-flight worker with the previous one.
      // Release the previous task before publishing running or invoking subscribers.
      cleanup?.();
      if (!isCurrent()) {
        return promise;
      }

      hooks.onState({ status: 'running', progress: undefined });

      if (!isCurrent()) {
        return promise;
      }

      const result = executor({
        source,
        signal: task.controller.signal,
        reportProgress: (progress) => {
          if (
            !isCurrent() ||
            !Number.isFinite(progress) ||
            progress < 0 ||
            progress > 1 ||
            (task.progress !== undefined && progress <= task.progress)
          ) {
            return;
          }

          task.progress = progress;
          hooks.onState({ status: 'running', progress });
        },
      });
      Promise.resolve(result).then((value) => {
        if (!isCurrent()) {
          return;
        }

        let commit: () => void;
        try {
          commit = hooks.prepareResult(value);
        } catch (error) {
          fail(error);
          return;
        }

        if (!isCurrent()) {
          return;
        }

        // The task has completed before ready subscribers can start another analysis.
        current = undefined;
        try {
          commit();
          task.resolve(value);
        } catch (error) {
          if (generation === taskGeneration) hooks.onState({ status: 'error', error });
          task.reject(error);
        }
      }, fail);
    } catch (error) {
      fail(error);
    }

    return promise;
  }

  return { run, detach };
}
