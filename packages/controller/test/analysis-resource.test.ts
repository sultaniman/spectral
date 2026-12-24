/** Tests for controller analysis resource behavior. */

import { describe, expect, it, vi } from 'vitest';
import { powerSpectrogram, stft } from '@spectrals/core';
import { createTiledSpectrogramModel } from '@spectrals/visualization';
import {
  createAnalysisActions,
  equalAnalysisResource,
  selectAnalysisResource,
} from '../src/analysis-resource.js';
import { createController } from '../src/controller.js';

const source = {
  precision: 'float32' as const,
  sampleRate: 8,
  sampleUnit: null,
  frameCount: 8,
  channels: [new Float32Array(8)],
};
const result = powerSpectrogram(
  stft(source, {
    fftSize: 4,
    windowLength: 4,
    hopSize: 2,
    window: 'rectangular',
    precision: 'float32',
  }),
);

describe('analysis resource', () => {
  it('ignores interaction changes while exposing cached data during error and cancellation', async () => {
    const controller = createController();
    controller.setSource(source);
    controller.setResult(result);
    const before = selectAnalysisResource(controller.getSnapshot());
    controller.setCursor({ viewId: 'other', timeSeconds: 0.5 });
    expect(
      equalAnalysisResource(before, selectAnalysisResource(controller.getSnapshot())),
    ).toBe(true);

    const failure = new Error('failed');
    const actions = createAnalysisActions(controller, {
      executor: () => {
        throw failure;
      },
    });
    await expect(actions.run()).rejects.toBe(failure);
    expect(selectAnalysisResource(controller.getSnapshot())).toMatchObject({
      data: controller.getSnapshot().spectrogram,
      result,
      isError: true,
      error: failure,
    });

    const pending = createAnalysisActions(controller, {
      executor: () => new Promise(() => {}),
    });
    const run = pending.run();
    pending.cancel();
    await expect(run).resolves.toBeUndefined();
    expect(selectAnalysisResource(controller.getSnapshot())).toMatchObject({
      data: controller.getSnapshot().spectrogram,
      result,
      isCancelled: true,
    });
    controller.dispose();
  });

  it('does not count an empty dense result as visible data during new work', () => {
    const controller = createController();
    const emptySource = { ...source, frameCount: 0, channels: [new Float32Array()] };
    const emptyResult = powerSpectrogram(
      stft(emptySource, {
        fftSize: 4,
        windowLength: 4,
        hopSize: 2,
        window: 'rectangular',
        precision: 'float32',
      }),
    );
    controller.setSource(source);
    controller.setResult(emptyResult);
    const pending = createAnalysisActions(controller, {
      executor: () => new Promise(() => {}),
    });
    void pending.run();
    expect(selectAnalysisResource(controller.getSnapshot())).toMatchObject({
      isLoading: true,
      isRefining: false,
    });
    pending.cancel();
    controller.dispose();
  });

  it('distinguishes offscreen cache, visible refinement, and background overview', () => {
    const controller = createController();
    const snapshot = controller.getSnapshot();
    const model = createTiledSpectrogramModel(
      {
        ...result,
        shape: { ...result.shape, frameCount: 0 },
        channels: [new Float32Array()],
      },
      4,
      [{ startFrame: 0, result }],
    );
    const tiled = {
      model,
      visibleFrames: { start: 2, endExclusive: 4 },
      requestedFrames: { start: 2, endExclusive: 4 },
      limited: false,
      detailCoverage: 'none' as const,
      displayCoverage: 'none' as const,
      refinement: 'loading' as const,
      cachedTiles: 1,
      cachedBytes: 1,
      cacheHits: 0,
      cacheMisses: 0,
      cacheEvictions: 0,
      overviewActive: false,
      overviewPending: true,
      overviewBytes: 0,
    };
    const analysis = { status: 'running' as const, progress: 0.5 };
    expect(selectAnalysisResource({ ...snapshot, tiled, analysis })).toMatchObject({
      data: model,
      isLoading: true,
      isRefining: false,
      isBackground: false,
    });
    expect(
      selectAnalysisResource({
        ...snapshot,
        tiled: { ...tiled, displayCoverage: 'partial' },
        analysis,
      }),
    ).toMatchObject({
      isLoading: false,
      isRefining: true,
    });
    expect(
      selectAnalysisResource({
        ...snapshot,
        tiled: {
          ...tiled,
          detailCoverage: 'complete',
          displayCoverage: 'complete',
          refinement: 'complete',
        },
        analysis,
      }),
    ).toMatchObject({
      isLoading: false,
      isRefining: false,
      isBackground: true,
    });
    expect(
      selectAnalysisResource({
        ...snapshot,
        tiled: { ...tiled, visibleFrames: { start: 0, endExclusive: 0 } },
        analysis,
      }).isLoading,
    ).toBe(false);
    controller.dispose();
  });

  it('targets the supplied controller and retries without replacing either source', async () => {
    const first = createController();
    const second = createController();
    first.setSource(source);
    second.setSource(source);
    const execute = vi.fn(() => result);
    const actions = createAnalysisActions(first, { executor: execute });
    await actions.run();
    await actions.retry();
    expect(execute).toHaveBeenCalledTimes(2);
    expect(first.getSnapshot().source).toBe(source);
    expect(second.getSnapshot()).toMatchObject({ source, analysis: { status: 'idle' } });
    first.dispose();
    second.dispose();
  });
});
