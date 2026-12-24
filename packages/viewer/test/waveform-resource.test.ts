/** Tests for viewer waveform resource behavior. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  waveformEnvelope,
  type PcmSignal,
  type WaveformEnvelopeOptions,
  type WaveformEnvelopeResult,
} from '@spectrals/core';
import type { extractWaveformEnvelope, WaveformWorkerOptions } from '@spectrals/workers';
import {
  createWaveformResource,
  type WaveformResourceInput,
} from '../src/waveform-resource.js';

function pcm(value = 0.5): PcmSignal {
  return {
    precision: 'float32',
    sampleUnit: null,
    sampleRate: 100,
    frameCount: 1000,
    channels: [new Float32Array(1000).fill(value)],
  };
}

function fixture() {
  const source = pcm();
  const calls: {
    source: Parameters<typeof extractWaveformEnvelope>[0];
    options: WaveformEnvelopeOptions;
    execution: WaveformWorkerOptions;
    resolve: (result: WaveformEnvelopeResult) => void;
    reject: (error: unknown) => void;
  }[] = [];
  const loader: typeof extractWaveformEnvelope = (source, options, execution = {}) =>
    new Promise((resolve, reject) =>
      calls.push({ source, options, execution, resolve, reject }),
    );
  let input: WaveformResourceInput = {
    source,
    sourceId: 'first',
    timeRange: { min: 0, max: 10 },
    width: 400,
    height: 100,
    channelIndex: 0,
    loadEnvelope: loader,
  };
  const onError = vi.fn();
  const resource = createWaveformResource({ getInput: () => input, onError });

  return {
    source,
    calls,
    loader,
    onError,
    resource,
    change: (next: Partial<WaveformResourceInput>) => {
      input = { ...input, ...next };
    },
    finish: async (index: number) => {
      const call = calls[index];
      const envelope = waveformEnvelope(call.source as PcmSignal, call.options);
      call.resolve(envelope);
      await Promise.resolve();
      return envelope;
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('waveform resource', () => {
  it('publishes the released data before clearing borrowed subscriptions on disposal', async () => {
    const f = fixture();
    const states: string[] = [];
    f.resource.subscribe(() => states.push(f.resource.getSnapshot().status));
    f.resource.update();
    await f.finish(0);

    f.resource.dispose();
    f.resource.update();

    expect(states).toEqual(['running', 'ready', 'idle']);
    expect(f.resource.getSnapshot().envelope).toBeUndefined();
  });

  it('shares stable snapshots, reports progress, and honors supplied envelopes', async () => {
    const f = fixture();
    const listener = vi.fn();
    const unsubscribe = f.resource.subscribe(listener);
    f.resource.update();
    expect(f.calls[0].options).toEqual({
      startFrame: 0,
      endFrame: 1000,
      bucketCount: 100,
    });
    expect(f.resource.getSnapshot()).toMatchObject({
      status: 'running',
      pending: true,
      isPreview: false,
    });
    f.calls[0].execution.reportProgress?.(0.5);
    const running = f.resource.getSnapshot();
    expect(running.progress).toBe(0.5);
    for (const fraction of [0.5, 0.3, 1.1, -1, NaN])
      f.calls[0].execution.reportProgress?.(fraction);

    expect(f.resource.getSnapshot()).toBe(running);
    f.change({ channelIndex: 0, height: 200 });
    f.resource.update();
    expect(f.resource.getSnapshot()).toBe(running);
    expect(f.calls).toHaveLength(1);

    const envelope = await f.finish(0);
    const ready = f.resource.getSnapshot();
    expect(ready).toMatchObject({
      status: 'ready',
      pending: false,
      envelope,
      overview: envelope,
    });
    f.change({
      envelope,
      loadEnvelope: () => {
        throw new Error('must not run');
      },
    });
    f.resource.update();
    expect(f.resource.getSnapshot().envelope).toBe(envelope);
    expect(f.calls).toHaveLength(1);
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    f.resource.dispose();
  });

  it('reprojects the overview during navigation and debounces the latest detail request', async () => {
    vi.useFakeTimers();
    const f = fixture();
    f.resource.update();
    const overview = await f.finish(0);
    f.change({ timeRange: { min: 2, max: 6 } });
    f.resource.update();
    expect(f.resource.getSnapshot()).toMatchObject({
      status: 'running',
      envelope: overview,
      isPreview: true,
    });
    vi.advanceTimersByTime(60);
    f.change({ timeRange: { min: 3, max: 5 }, width: 240 });
    f.resource.update();
    vi.advanceTimersByTime(79);
    expect(f.calls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(f.calls[1].options).toEqual({
      startFrame: 300,
      endFrame: 500,
      bucketCount: 60,
    });
    const detail = await f.finish(1);
    expect(f.resource.getSnapshot()).toMatchObject({
      status: 'ready',
      envelope: detail,
      overview,
    });

    f.change({ timeRange: { min: 0, max: 10 } });
    f.resource.update();
    expect(f.resource.getSnapshot()).toMatchObject({
      status: 'running',
      envelope: overview,
      isPreview: true,
    });
    f.resource.dispose();
    vi.advanceTimersByTime(100);
    expect(f.calls).toHaveLength(2);
  });

  it('checks live identity before accepting a completion and aborts obsolete work', async () => {
    const f = fixture();
    f.resource.update();
    const second = pcm(-0.5);
    f.change({ source: second, sourceId: 'second' });
    await f.finish(0); // No update call has occurred yet.
    expect(f.calls[0].execution.signal?.aborted).toBe(true);
    expect(f.calls).toHaveLength(2);
    expect(f.resource.getSnapshot()).toMatchObject({ status: 'running', pending: true });
    expect(f.resource.getSnapshot().envelope).toBeUndefined();
    const envelope = await f.finish(1);
    expect(f.resource.getSnapshot().envelope).toBe(envelope);

    f.change({ sourceId: 'replacement' });
    f.resource.update();
    expect(f.resource.getSnapshot().envelope).toBeUndefined();
    expect(f.calls).toHaveLength(3);
    f.resource.dispose();
    expect(f.calls[2].execution.signal?.aborted).toBe(true);
    await f.finish(2);
    expect(f.resource.getSnapshot().status).toBe('idle');
  });

  it('rejects stale range and size completions before the next update', async () => {
    vi.useFakeTimers();
    const f = fixture();
    f.resource.update();
    f.change({ timeRange: { min: 1, max: 4 }, width: 120 });
    await f.finish(0);
    expect(f.calls[0].execution.signal?.aborted).toBe(true);
    expect(f.calls[1].options).toEqual({
      startFrame: 100,
      endFrame: 400,
      bucketCount: 30,
    });
    expect(f.resource.getSnapshot().envelope).toBeUndefined();
    f.resource.dispose();
  });

  it('uses cached geometry on updates and fresh geometry to validate completions', async () => {
    const source = pcm();
    const reads: (boolean | undefined)[] = [];
    const calls: {
      options: WaveformEnvelopeOptions;
      resolve: (value: WaveformEnvelopeResult) => void;
    }[] = [];
    let measuredWidth = 400;
    const loader: typeof extractWaveformEnvelope = (_source, options) =>
      new Promise((resolve) => calls.push({ options, resolve }));
    const resource = createWaveformResource({
      getInput(fresh) {
        reads.push(fresh);
        return {
          source,
          timeRange: { min: 0, max: 10 },
          width: fresh ? measuredWidth : 400,
          height: 100,
          channelIndex: 0,
          loadEnvelope: loader,
        };
      },
    });
    resource.update();
    expect(reads.slice(0, 2)).toEqual([false, true]);
    measuredWidth = 240;
    calls[0].resolve(waveformEnvelope(source, calls[0].options));
    await Promise.resolve();
    expect(calls[1].options.bucketCount).toBe(60);
    expect(resource.getSnapshot().envelope).toBeUndefined();
    resource.dispose();
  });

  it('settles synchronous loader throws both initially and after a debounce', async () => {
    vi.useFakeTimers();
    const f = fixture();
    const error = new Error('loader failed');
    f.change({
      loadEnvelope: () => {
        throw error;
      },
    });
    f.resource.update();
    expect(f.resource.getSnapshot()).toMatchObject({
      status: 'error',
      pending: false,
      error,
    });
    expect(f.onError).toHaveBeenCalledWith(error);

    let shouldThrow = false;
    f.change({
      loadEnvelope: (source, options) => {
        if (shouldThrow) throw error;
        return Promise.resolve(waveformEnvelope(source as PcmSignal, options));
      },
    });
    f.resource.update();
    await Promise.resolve();
    const overview = f.resource.getSnapshot().envelope;
    shouldThrow = true;
    f.change({ timeRange: { min: 2, max: 4 } });
    f.resource.update();
    vi.advanceTimersByTime(80);
    expect(f.resource.getSnapshot()).toMatchObject({
      status: 'error',
      pending: false,
      error,
      envelope: overview,
    });
    expect(f.onError).toHaveBeenCalledTimes(2);
    f.resource.dispose();
  });

  it('cancels work until retry and ignores a cancelled rejection', async () => {
    const f = fixture();
    f.resource.update();
    f.resource.cancel();
    expect(f.calls[0].execution.signal?.aborted).toBe(true);
    expect(f.resource.getSnapshot().status).toBe('cancelled');
    f.resource.update();
    expect(f.calls).toHaveLength(1);
    f.calls[0].reject(new Error('aborted'));
    await Promise.resolve();
    expect(f.onError).not.toHaveBeenCalled();
    f.resource.retry();
    expect(f.calls).toHaveLength(2);
    await f.finish(1);
    expect(f.resource.getSnapshot().status).toBe('ready');
    f.resource.dispose();
  });

  it('keeps the newest request when abort listeners synchronously update the resource', () => {
    const f = fixture();
    const second = pcm(0.25);
    const third = pcm(-0.25);
    f.resource.update();
    f.calls[0].execution.signal?.addEventListener('abort', () => {
      f.change({ source: third });
      f.resource.update();
    });
    f.change({ source: second });
    f.resource.update();
    expect(f.calls.map((call) => call.source)).toEqual([f.source, third]);
    expect(f.resource.getSnapshot().status).toBe('running');
    f.resource.dispose();
    expect(f.calls[1].execution.signal?.aborted).toBe(true);
  });

  it('preserves a retry initiated by a cancellation listener', () => {
    const f = fixture();
    f.resource.update();
    f.calls[0].execution.signal?.addEventListener('abort', () => f.resource.retry());
    f.resource.cancel();
    expect(f.calls).toHaveLength(2);
    expect(f.resource.getSnapshot().status).toBe('running');
    expect(f.calls[1].execution.signal?.aborted).toBe(false);
    f.resource.dispose();
  });

  it('uses one whole recording request for a seekable source and avoids default reads of sequential sources', async () => {
    const f = fixture();
    const source = {
      precision: 'float32' as const,
      sampleUnit: null,
      sampleRate: 100,
      frameCount: 1000,
      channelCount: 1,
      seekable: true,
      read: vi.fn(),
    };
    f.change({ source });
    f.resource.update();
    expect(f.calls[0].options).toEqual({ bucketCount: 2048 });
    f.change({ timeRange: { min: 2, max: 4 }, width: 100 });
    f.resource.update();
    expect(f.calls).toHaveLength(1);
    f.change({ source: { ...source, seekable: false }, loadEnvelope: undefined });
    f.resource.update();
    expect(f.calls[0].execution.signal?.aborted).toBe(true);
    expect(f.resource.getSnapshot().status).toBe('idle');
    expect(source.read).not.toHaveBeenCalled();
    f.resource.dispose();
  });
});
