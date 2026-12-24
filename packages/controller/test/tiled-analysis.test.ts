/** Tests for controller tiled analysis behavior. */

import { describe, expect, it, vi } from 'vitest';
import { powerSpectrogram, stft, type AudioSource } from '@spectrals/core';
import { selectAnalysisResource } from '../src/analysis-resource.js';
import { createController } from '../src/controller.js';
import {
  createTiledAnalysisSession,
  type OverviewLoadRequest,
  type TileLoadRequest,
} from '../src/tiled-analysis.js';

function setup(frameCount = 40) {
  const source: AudioSource = {
    precision: 'float32',
    sampleRate: 8,
    sampleUnit: null,
    channelCount: 1,
    frameCount,
    seekable: true,
    read: vi.fn(),
  };
  const make = (start: number, count: number) => {
    const pcm = {
      precision: 'float32' as const,
      sampleRate: 8,
      sampleUnit: null,
      frameCount: count * 2,
      channels: [new Float32Array(count * 2)],
    };
    const result = powerSpectrogram(
      stft(pcm, {
        fftSize: 4,
        windowLength: 4,
        hopSize: 2,
        window: 'rectangular',
        precision: 'float32',
      }),
    );
    return {
      ...result,
      axes: {
        ...result.axes,
        time: { ...result.axes.time, start: start * result.axes.time.step },
      },
    };
  };
  const provider = {
    describe: () => make(0, 0),
    loadTile: vi.fn((request: TileLoadRequest) =>
      make(request.startFrame, request.endFrame - request.startFrame),
    ),
  };
  return { source, make, provider };
}
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe('tiled analysis session', () => {
  it('loads one bounded overview for wide views and reuses it while returning to detail', async () => {
    const { source, provider } = setup();
    const loadOverview = vi.fn(async (request: OverviewLoadRequest) => {
      request.reportProgress(0.5);
      return {
        framesPerBucket: request.framesPerBucket,
        channels: [new Float32Array(15).fill(2)],
      };
    });
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      {
        provider: { ...provider, loadOverview },
        framesPerTile: 4,
        maxTiles: 1,
        overview: { maxBuckets: 5, maxBytes: 60 },
      },
      change,
    );
    session.request({ start: 0, endExclusive: 20 });
    await flush();
    expect(loadOverview).toHaveBeenCalledOnce();
    expect(provider.loadTile).not.toHaveBeenCalled();
    expect(session.getSnapshot()).toMatchObject({
      overviewActive: true,
      overviewBytes: 60,
      cachedTiles: 0,
      cacheHits: 0,
      cacheMisses: 0,
    });
    expect(session.getSnapshot().model.displayValueAt(0, 19, 0)).toBe(2);
    expect(session.getSnapshot().model.valueAt(0, 19, 0)).toBeUndefined();
    expect(change.mock.lastCall?.[1]).toEqual({ status: 'ready' });
    session.request({ start: 0, endExclusive: 4 });
    await flush();
    expect(session.getSnapshot().overviewActive).toBe(false);
    expect(session.getSnapshot().model.displayValueAt(0, 0, 0)).toBe(0);
    session.request({ start: 8, endExclusive: 20 });
    await flush();
    expect(loadOverview).toHaveBeenCalledOnce();
    expect(session.getSnapshot().model.overviewActive).toBe(true);
    session.request({ start: 12, endExclusive: 16 });
    await flush();
    expect(session.getSnapshot()).toMatchObject({ cacheHits: 0, cacheMisses: 2 });
  });

  it('cancels a pending overview when zooming into detail and ignores a late result', async () => {
    const { source, provider } = setup();
    let resolve!: (value: { framesPerBucket: number; channels: Float32Array[] }) => void;
    const loadOverview = vi.fn(
      (request: OverviewLoadRequest) =>
        new Promise<{ framesPerBucket: number; channels: Float32Array[] }>((done) => {
          resolve = done;
          request.reportProgress(0.25);
        }),
    );
    const session = createTiledAnalysisSession(
      source,
      {
        provider: { ...provider, loadOverview },
        framesPerTile: 4,
        maxTiles: 1,
        overview: { maxBuckets: 5 },
      },
      vi.fn(),
    );
    session.request({ start: 0, endExclusive: 20 });
    await flush();
    const request = loadOverview.mock.calls[0][0];
    session.request({ start: 0, endExclusive: 4 });
    expect(request.signal.aborted).toBe(true);
    resolve({
      framesPerBucket: request.framesPerBucket,
      channels: [new Float32Array(15).fill(9)],
    });
    await flush();
    expect(session.getSnapshot().overviewBytes).toBe(0);
    expect(session.getSnapshot().cachedTiles).toBe(1);
  });

  it('prefetches a single overview without blocking detail tiles or cancelling it during navigation', async () => {
    const { source, provider } = setup();
    let resolve!: (value: { framesPerBucket: number; channels: Float32Array[] }) => void;
    const loadOverview = vi.fn(
      (request: OverviewLoadRequest) =>
        new Promise<{ framesPerBucket: number; channels: Float32Array[] }>((done) => {
          resolve = done;
          request.reportProgress(0.25);
        }),
    );
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      {
        provider: { ...provider, loadOverview },
        framesPerTile: 4,
        maxTiles: 1,
        overview: { maxBuckets: 5, prefetch: true },
      },
      change,
    );
    session.request({ start: 0, endExclusive: 4 });
    expect(session.getSnapshot().overviewPending).toBe(true);
    await flush();
    expect(loadOverview).toHaveBeenCalledOnce();
    expect(session.getSnapshot()).toMatchObject({
      cachedTiles: 1,
      detailCoverage: 'complete',
      refinement: 'complete',
      overviewActive: false,
      overviewPending: true,
    });
    expect(change.mock.lastCall?.[1]).toEqual({ status: 'running', progress: 0.625 });

    const request = loadOverview.mock.calls[0][0];
    session.request({ start: 0, endExclusive: 20 });
    session.request({ start: 16, endExclusive: 20 });
    await flush();
    expect(request.signal.aborted).toBe(false);
    expect(session.getSnapshot().model.valueAt(0, 16, 0)).toBe(0);
    expect(change.mock.lastCall?.[1]).toEqual({ status: 'running', progress: 0.625 });

    resolve({
      framesPerBucket: request.framesPerBucket,
      channels: [new Float32Array(15).fill(9)],
    });
    await flush();
    expect(session.getSnapshot().model.displayValueAt(0, 0, 0)).toBe(9);
    expect(session.getSnapshot().model.displayValueAt(0, 16, 0)).toBe(0);
    expect(change.mock.lastCall?.[1]).toEqual({ status: 'ready' });
    session.request({ start: 0, endExclusive: 20 });
    await flush();
    expect(loadOverview).toHaveBeenCalledOnce();
    expect(session.getSnapshot().model.overviewActive).toBe(true);
    session.dispose();
  });

  it('reports an active overview retry after background prefetch fails', async () => {
    const { source, provider } = setup();
    let retry!: OverviewLoadRequest;
    let finish!: (value: { framesPerBucket: number; channels: Float32Array[] }) => void;
    const loadOverview = vi
      .fn<
        (
          request: OverviewLoadRequest,
        ) => Promise<{ framesPerBucket: number; channels: Float32Array[] }>
      >()
      .mockRejectedValueOnce(new Error('prefetch failed'))
      .mockImplementationOnce((request) => {
        retry = request;
        return new Promise((resolve) => {
          finish = resolve;
        });
      });
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      {
        provider: { ...provider, loadOverview },
        framesPerTile: 4,
        maxTiles: 1,
        overview: { maxBuckets: 5, prefetch: true },
      },
      change,
    );
    session.request({ start: 0, endExclusive: 4 });
    await flush();
    expect(loadOverview).toHaveBeenCalledOnce();
    expect(session.getSnapshot()).toMatchObject({
      cachedTiles: 1,
      overviewPending: false,
    });

    session.request({ start: 4, endExclusive: 8 });
    await flush();
    expect(loadOverview).toHaveBeenCalledOnce();
    expect(session.getSnapshot().overviewPending).toBe(false);

    session.request({ start: 0, endExclusive: 20 });
    expect(session.getSnapshot().overviewPending).toBe(true);
    await flush();
    expect(loadOverview).toHaveBeenCalledTimes(2);
    retry.reportProgress(0.5);
    const analysis = change.mock.lastCall![1];
    const controller = createController();
    expect(
      selectAnalysisResource({
        ...controller.getSnapshot(),
        tiled: session.getSnapshot(),
        analysis,
      }),
    ).toMatchObject({
      overviewPending: true,
      isRefining: true,
      progress: 0.5,
    });

    session.cancel();
    expect(retry.signal.aborted).toBe(true);
    expect(session.getSnapshot().overviewPending).toBe(false);
    finish({ framesPerBucket: retry.framesPerBucket, channels: [new Float32Array(15)] });
    await flush();
    expect(session.getSnapshot().overviewBytes).toBe(0);
    expect(change.mock.lastCall?.[1].status).toBe('cancelled');
    session.dispose();
    controller.dispose();
  });

  it('starts empty and handles empty requests without loading', async () => {
    const { source, provider } = setup();
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4 },
      change,
    );
    expect(change).not.toHaveBeenCalled();
    session.request({ start: 3, endExclusive: 3 });
    await flush();
    expect(provider.loadTile).not.toHaveBeenCalled();
    expect(change.mock.lastCall?.[1]).toEqual({ status: 'ready' });
    expect(session.getSnapshot().overviewPending).toBe(false);
  });

  it('loads the short final tile when a full tile exceeds the budget', async () => {
    const { source, provider } = setup(18);
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4, maxBytes: 12 },
      vi.fn(),
    );
    session.request({ start: 0, endExclusive: 9 });
    await flush();
    expect(provider.loadTile).toHaveBeenCalledOnce();
    expect(provider.loadTile.mock.calls[0][0]).toMatchObject({
      startFrame: 8,
      endFrame: 9,
    });
    expect(session.getSnapshot()).toMatchObject({
      cachedTiles: 1,
      cachedBytes: 12,
      limited: true,
    });
  });

  it('evicts least recently used off-target tiles and avoids repeat reads', async () => {
    const { source, provider } = setup();
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4, maxTiles: 2 },
      vi.fn(),
    );
    for (const start of [0, 4, 0, 8]) {
      session.request({ start, endExclusive: start + 4 });
      await flush();
    }

    expect(provider.loadTile.mock.calls.map(([r]) => r.startFrame)).toEqual([0, 4, 8]);
    expect(session.getSnapshot()).toMatchObject({
      cacheHits: 1,
      cacheMisses: 3,
      cacheEvictions: 1,
    });
    expect(session.getSnapshot().model.tiles.map((tile) => tile.startFrame)).toEqual([
      0, 8,
    ]);
  });

  it('retries failures only after a new request', async () => {
    const { source, provider } = setup();
    provider.loadTile.mockImplementationOnce(() => {
      throw new Error('failed');
    });
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4 },
      change,
    );
    session.request({ start: 0, endExclusive: 4 });
    await flush();
    expect(change.mock.lastCall?.[1].status).toBe('error');
    expect(provider.loadTile).toHaveBeenCalledOnce();
    session.request({ start: 0, endExclusive: 4 });
    await flush();
    expect(change.mock.lastCall?.[1].status).toBe('ready');
    expect(provider.loadTile).toHaveBeenCalledTimes(2);
  });

  it('ignores stale responses and permits reentrant cancellation', async () => {
    const { source, make } = setup();
    let resolve!: (value: ReturnType<typeof make>) => void;
    const provider = {
      describe: () => make(0, 0),
      loadTile: vi.fn(
        () =>
          new Promise<ReturnType<typeof make>>((r) => {
            resolve = r;
          }),
      ),
    };
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4 },
      change,
    );
    session.request({ start: 0, endExclusive: 4 });
    await flush();
    const signal = provider.loadTile.mock.calls[0][0].signal;
    session.cancel();
    expect(signal.aborted).toBe(true);
    resolve(make(0, 4));
    await flush();
    expect(session.getSnapshot().cachedTiles).toBe(0);
    expect(change.mock.lastCall?.[1].status).toBe('cancelled');
  });
  it('cancels from a running callback before provider invocation', async () => {
    const { source, provider } = setup();
    let session: ReturnType<typeof createTiledAnalysisSession>;
    session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4 },
      (_snapshot, state) => {
        if (state.status === 'running') session.cancel();
      },
    );
    session.request({ start: 0, endExclusive: 4 });
    await flush();
    expect(provider.loadTile).not.toHaveBeenCalled();
  });

  it('rejects invalid results and retries on request', async () => {
    const { source, provider, make } = setup();
    provider.loadTile.mockImplementationOnce(() => make(0, 3));
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4 },
      change,
    );
    session.request({ start: 0, endExclusive: 4 });
    await flush();
    expect(change.mock.lastCall?.[1].status).toBe('error');
    expect(session.getSnapshot().cachedTiles).toBe(0);
    session.request({ start: 0, endExclusive: 4 });
    await flush();
    expect(change.mock.lastCall?.[1].status).toBe('ready');
  });

  it('reports an error when no tile fits the budget', async () => {
    const { source, provider } = setup();
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4, maxBytes: 1 },
      change,
    );
    session.request({ start: 0, endExclusive: 20 });
    await flush();
    expect(change.mock.lastCall?.[1].status).toBe('error');
    expect(provider.loadTile).not.toHaveBeenCalled();
  });

  it('caps a huge viewport before enumerating or loading any tiles', async () => {
    const { source, provider } = setup(1_000_000_000_000);
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4, maxTiles: 2, maxBytes: 96 },
      vi.fn(),
    );
    session.request({ start: 0, endExclusive: 500_000_000_000 });
    await flush();
    const snapshot = session.getSnapshot();
    expect(snapshot.limited).toBe(true);
    expect(snapshot.cachedTiles).toBe(2);
    expect(snapshot.cachedBytes).toBe(96);
    expect(snapshot.requestedFrames.endExclusive - snapshot.requestedFrames.start).toBe(
      8,
    );
    expect(provider.loadTile).toHaveBeenCalledTimes(2);
  });

  it('retains a pending overlap and aborts obsolete work without overwriting reentrant requests', async () => {
    const { source, make } = setup();
    const pending: Array<{
      request: TileLoadRequest;
      resolve: (value: ReturnType<typeof make>) => void;
    }> = [];
    const provider = {
      describe: () => make(0, 0),
      loadTile: vi.fn(
        (request: TileLoadRequest) =>
          new Promise<ReturnType<typeof make>>((resolve) =>
            pending.push({ request, resolve }),
          ),
      ),
    };
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4, maxTiles: 2 },
      change,
    );
    session.request({ start: 0, endExclusive: 4 });
    await flush();
    session.request({ start: 1, endExclusive: 5 });
    expect(pending[0].request.signal.aborted).toBe(false);
    // The obsolete request's abort listener chooses a newer target before the replacement can start.
    pending[0].request.signal.addEventListener('abort', () =>
      session.request({ start: 12, endExclusive: 16 }),
    );
    session.request({ start: 8, endExclusive: 12 });
    await flush();
    expect(pending[0].request.signal.aborted).toBe(true);
    expect(pending.map(({ request }) => request.startFrame)).toEqual([0, 12]);
    pending[0].resolve(make(0, 4));
    pending[1].resolve(make(12, 4));
    await flush();
    expect(session.getSnapshot().requestedFrames).toEqual({
      start: 12,
      endExclusive: 16,
    });
    expect(session.getSnapshot().model.tiles.map((tile) => tile.startFrame)).toEqual([
      12,
    ]);
    expect(change.mock.lastCall?.[1].status).toBe('ready');
  });

  it('reports a bounded subset as limited rather than ready', async () => {
    const { source, provider } = setup();
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4, maxTiles: 1, overview: false },
      change,
    );
    session.request({ start: 0, endExclusive: 20 });
    await flush();
    expect(change.mock.lastCall?.[1]).toEqual({ status: 'limited' });
    expect(session.getSnapshot()).toMatchObject({
      limited: true,
      detailCoverage: 'partial',
      displayCoverage: 'partial',
      refinement: 'limited',
    });
    session.request({ start: 8, endExclusive: 12 });
    await flush();
    expect(change.mock.lastCall?.[1]).toEqual({ status: 'ready' });
    expect(session.getSnapshot()).toMatchObject({
      limited: false,
      detailCoverage: 'complete',
      displayCoverage: 'complete',
      refinement: 'complete',
    });
  });

  it('rejects a target that cannot admit actual backing buffers and permits explicit retry', async () => {
    const { source, provider, make } = setup();
    provider.loadTile.mockImplementationOnce((request) => make(request.startFrame, 4));
    provider.loadTile.mockImplementationOnce((request) => {
      const result = make(request.startFrame, 4);
      return {
        ...result,
        channels: [new Float32Array(16).subarray(0, result.channels[0].length)],
      };
    });
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4, maxBytes: 96 },
      change,
    );
    session.request({ start: 0, endExclusive: 8 });
    await flush();
    expect(change.mock.lastCall?.[1].status).toBe('error');
    expect(session.getSnapshot()).toMatchObject({
      limited: false,
      detailCoverage: 'partial',
      displayCoverage: 'partial',
      refinement: 'stopped',
      cachedBytes: 48,
    });
    session.request({ start: 0, endExclusive: 8 });
    await flush();
    expect(change.mock.lastCall?.[1]).toEqual({ status: 'ready' });
    expect(session.getSnapshot()).toMatchObject({
      detailCoverage: 'complete',
      cachedBytes: 96,
    });
    expect(provider.loadTile).toHaveBeenCalledTimes(3);
  });

  it('preserves partial data on cancellation and resumes only missing tiles on retry', async () => {
    const { source, make } = setup();
    let finish!: (value: ReturnType<typeof make>) => void;
    let pendingSignal: AbortSignal | undefined;
    const provider = {
      describe: () => make(0, 0),
      loadTile: vi.fn((request: TileLoadRequest) => {
        if (request.startFrame === 4 && !pendingSignal) {
          pendingSignal = request.signal;
          return new Promise<ReturnType<typeof make>>((resolve) => {
            finish = resolve;
          });
        }

        return make(request.startFrame, request.endFrame - request.startFrame);
      }),
    };
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4, maxTiles: 2 },
      change,
    );
    session.request({ start: 0, endExclusive: 8 });
    await flush();
    const model = session.getSnapshot().model;
    session.cancel();
    expect(pendingSignal?.aborted).toBe(true);
    expect(session.getSnapshot().model).toBe(model);
    expect(session.getSnapshot()).toMatchObject({
      detailCoverage: 'partial',
      refinement: 'stopped',
    });
    finish(make(4, 4));
    await flush();
    expect(session.getSnapshot().model).toBe(model);
    session.request({ start: 0, endExclusive: 8 });
    await flush();
    expect(change.mock.lastCall?.[1]).toEqual({ status: 'ready' });
    expect(session.getSnapshot().detailCoverage).toBe('complete');
    expect(provider.loadTile.mock.calls.map(([request]) => request.startFrame)).toEqual([
      0, 4, 4,
    ]);
  });

  it('retains the model and its buffers through overview progress notifications', async () => {
    const { source, provider } = setup();
    let report!: (fraction: number) => void;
    let resolve!: (value: { framesPerBucket: number; channels: Float32Array[] }) => void;
    const loadOverview = (request: OverviewLoadRequest) =>
      new Promise<{ framesPerBucket: number; channels: Float32Array[] }>((done) => {
        report = request.reportProgress;
        resolve = done;
      });
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      {
        provider: { ...provider, loadOverview },
        framesPerTile: 4,
        maxTiles: 1,
        overview: { maxBuckets: 5 },
      },
      change,
    );
    session.request({ start: 0, endExclusive: 20 });
    await flush();
    const model = session.getSnapshot().model;
    report(0.25);
    expect(session.getSnapshot().model).toBe(model);
    expect(session.getSnapshot()).toMatchObject({
      detailCoverage: 'none',
      displayCoverage: 'none',
    });
    report(0.5);
    expect(session.getSnapshot().model).toBe(model);
    resolve({ framesPerBucket: 4, channels: [new Float32Array(15)] });
    await flush();
    expect(session.getSnapshot().model).not.toBe(model);
    expect(session.getSnapshot()).toMatchObject({
      displayCoverage: 'complete',
      refinement: 'limited',
    });
  });

  it('treats an empty visible range as complete even with cached offscreen data', async () => {
    const { source, provider } = setup();
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4, maxTiles: 1 },
      change,
    );
    session.request({ start: 0, endExclusive: 4 });
    await flush();
    session.request({ start: 9, endExclusive: 9 });
    await flush();
    expect(change.mock.lastCall?.[1]).toEqual({ status: 'ready' });
    expect(session.getSnapshot()).toMatchObject({
      detailCoverage: 'complete',
      displayCoverage: 'complete',
      refinement: 'complete',
      cachedTiles: 1,
    });
  });

  it('charges actual backing buffer sizes and rejects an oversized result view', async () => {
    const { source, provider, make } = setup();
    provider.loadTile.mockImplementationOnce(() => {
      const result = make(0, 4);
      const backing = new Float32Array(100);
      return { ...result, channels: [backing.subarray(0, result.channels[0].length)] };
    });
    const change = vi.fn();
    const session = createTiledAnalysisSession(
      source,
      { provider, framesPerTile: 4, maxBytes: 48 },
      change,
    );
    session.request({ start: 0, endExclusive: 4 });
    await flush();
    expect(change.mock.lastCall?.[1].status).toBe('error');
    expect(session.getSnapshot().cachedBytes).toBe(0);
    expect(session.getSnapshot().cachedTiles).toBe(0);
  });
});
