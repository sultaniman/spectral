import { describe, expect, it, vi } from 'vitest';
import { createAnnotation, createTextualBody } from '@spectral/annotations';
import { decibelSpectrogram, powerSpectrogram, stft, type AudioSource, type PcmSignal } from '@spectral/core';
import { createController } from '../src/index.js';

const sourceId = 'https://example.org/audio.wav';

function pcm(frameCount = 8, sampleRate = 8): PcmSignal {
  return {
    precision: 'float32',
    sampleRate,
    sampleUnit: 'V',
    frameCount,
    channels: [new Float32Array(frameCount).fill(0.5), new Float32Array(frameCount).fill(-0.25)],
  };
}

function power(source: PcmSignal) {
  return powerSpectrogram(
    stft(source, { fftSize: 4, windowLength: 4, hopSize: 4, window: 'rectangular', precision: 'float32' }),
  );
}

describe('headless controller', () => {
  it('exposes stable shared snapshots, borrowed data, and viewport and display actions', () => {
    const controller = createController();
    const { getSnapshot, subscribe } = controller;
    const initial = getSnapshot();
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    expect(getSnapshot()).toBe(initial);
    expect(listener).not.toHaveBeenCalled();

    const source = pcm();
    controller.setSource(source, sourceId);
    expect(getSnapshot()).toMatchObject({
      sourceId,
      sourceDurationSeconds: 1,
      timeRange: { min: 0, max: 1 },
      channelIndex: 0,
    });
    expect(getSnapshot().source).toBe(source);
    expect(listener).toHaveBeenCalledTimes(1);
    const result = power(source);
    controller.setResult(result);
    const ready = getSnapshot();
    expect(ready.result).toBe(result);
    expect(ready.spectrogram?.result).toBe(result);
    expect(ready.spectrogram?.valueAt(1, 0, 0)).toBe(result.channels[1][0]);
    expect(ready.analysis.status).toBe('ready');
    expect(ready.viewport?.timeSeconds).toEqual({ min: 0, max: 1 });
    expect(Object.isFrozen(source)).toBe(false);
    expect(Object.isFrozen(result)).toBe(false);
    expect(Object.isFrozen(ready.viewport?.timeSeconds)).toBe(true);

    controller.zoom({ time: { factor: 2 } });
    expect(getSnapshot().viewport?.timeSeconds).toEqual({ min: 0.25, max: 0.75 });
    const zoomed = getSnapshot();
    controller.pan({ time: 0 });
    expect(getSnapshot()).toBe(zoomed);
    controller.setViewportOptions({ frequencyScale: 'log', frequencyBounds: { min: 1, max: 4 } });
    expect(getSnapshot().viewport?.timeSeconds).toEqual({ min: 0.25, max: 0.75 });
    expect(getSnapshot().viewportModel?.frequencyScale).toBe('log');
    expect(getSnapshot().timeRange).toBe(getSnapshot().viewport?.timeSeconds);
    controller.setChannelIndex(1);
    controller.setIntensity({ mode: 'decibels', sourceQuantity: 'power', reference: 1, range: { min: -60, max: 0 } });
    controller.setColorMap('magma');
    controller.setWaveformAmplitudeLimit(2);
    expect(getSnapshot().display).toMatchObject({ colorMapDefinition: 'magma', waveformAmplitudeLimit: 2 });
    expect(getSnapshot().display.intensity?.options.mode).toBe('decibels');
    const beforeInvalid = getSnapshot();
    expect(() => controller.setViewportOptions({ frequencyScale: 'log' })).toThrow();
    expect(() => controller.setChannelIndex(2)).toThrow();
    expect(() =>
      controller.setIntensity({
        mode: 'decibels',
        sourceQuantity: 'magnitude',
        reference: 1,
        range: { min: -60, max: 0 },
      }),
    ).toThrow();
    expect(getSnapshot()).toBe(beforeInvalid);
    const firstColor: [number, number, number, number] = [1, 2, 3, 255];
    controller.setColorMap([
      { position: 0, color: firstColor },
      { position: 1, color: [255, 255, 255, 255] },
    ]);
    const customDisplay = getSnapshot().display;
    firstColor[0] = 100;
    expect(customDisplay.colorMap.sample(0)).toEqual([1, 2, 3, 255]);
    expect(Object.isFrozen(customDisplay.colorMapDefinition)).toBe(true);
    controller.setColorMap(customDisplay.colorMapDefinition);
    expect(getSnapshot().display).toBe(customDisplay);
    controller.resetViewport();
    expect(getSnapshot().viewport).toEqual(getSnapshot().viewportModel?.bounds);
    unsubscribe();
    const calls = listener.mock.calls.length;
    controller.setPlaying(true);
    expect(listener).toHaveBeenCalledTimes(calls);
  });

  it('replaces source, cancels and ignores late analysis while clearing source-specific state', async () => {
    const controller = createController();
    const source = pcm();
    const result = power(source);
    controller.setSource(source, sourceId);
    controller.setResult(result);
    controller.setCursor({ viewId: 'spectrum', timeSeconds: 0.5, frequencyHz: 2 });
    controller.setSelections([{ timeSeconds: { min: 0.1, max: 0.5 } }]);
    controller.setAnnotations([
      createAnnotation({ id: 'urn:test:marker', source: sourceId, region: { kind: 'time-point', timeSeconds: 0.2 } }),
    ]);
    controller.setPlayback({ timeSeconds: 0.3, playing: true });

    let finish!: (value: typeof result) => void;
    let report!: (fraction: number) => void;
    let signal!: AbortSignal;
    const pending = controller.analyze((request) => {
      expect(request.source).toBe(source);
      signal = request.signal;
      report = request.reportProgress;
      report(0.3);
      return new Promise<typeof result>((resolve) => {
        finish = resolve;
      });
    });
    expect(controller.getSnapshot().analysis).toEqual({ status: 'running', progress: 0.3 });
    expect(controller.getSnapshot().result).toBe(result);

    const replacement = pcm(16);
    const listener = vi.fn();
    controller.subscribe(listener);
    controller.setSource(replacement, 'urn:audio:replacement');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(signal.aborted).toBe(true);
    await expect(pending).resolves.toBeUndefined();
    const replaced = controller.getSnapshot();
    expect(replaced).toMatchObject({
      sourceId: 'urn:audio:replacement',
      result: undefined,
      cursor: undefined,
      selections: [],
      annotations: [],
      playback: { timeSeconds: 0, playing: false },
      timeRange: { min: 0, max: 2 },
      analysis: { status: 'idle' },
    });
    report(1);
    finish(result);
    await Promise.resolve();
    expect(controller.getSnapshot()).toBe(replaced);
  });

  it('retains the last good result on analysis failure and accepts valid empty or precomputed results', async () => {
    const controller = createController();
    const source = pcm();
    const result = power(source);
    controller.setSource(source);
    await expect(controller.analyze(() => result)).resolves.toBe(result);
    const failure = new Error('Analysis failed');
    await expect(controller.analyze(() => Promise.reject(failure))).rejects.toBe(failure);
    expect(controller.getSnapshot().analysis).toEqual({ status: 'error', error: failure });
    expect(controller.getSnapshot().result).toBe(result);

    const before = controller.getSnapshot();
    expect(() => controller.setResult(power(pcm(8, 16)))).toThrow();
    expect(controller.getSnapshot()).toBe(before);
    controller.setSource(undefined);
    controller.setIntensity({ mode: 'stored', range: { min: -100, max: 5 } });
    const empty = decibelSpectrogram(power(pcm(0)), { reference: 1, floorDb: -100 });
    controller.setResult(empty, 'urn:audio:empty');
    expect(controller.getSnapshot()).toMatchObject({
      sourceId: 'urn:audio:empty',
      result: empty,
      viewport: undefined,
      channelIndex: 0,
      analysis: { status: 'ready' },
    });
    expect(controller.getSnapshot().display.intensity?.options.range).toEqual({ min: -100, max: 5 });
    await expect(controller.analyze(() => result)).rejects.toThrow('source');
  });

  it('cancels work explicitly and keeps the last result and viewport', async () => {
    const controller = createController();
    const source = pcm();
    const result = power(source);
    controller.setSource(source, sourceId);
    controller.setResult(result);
    controller.zoom({ time: { factor: 2 } });
    const viewport = controller.getSnapshot().viewport;
    let signal!: AbortSignal;
    let reject!: (error: unknown) => void;
    const pending = controller.analyze((request) => {
      signal = request.signal;
      return new Promise<typeof result>((_resolve, fail) => {
        reject = fail;
      });
    });
    controller.cancel();
    await expect(pending).resolves.toBeUndefined();
    expect(signal.aborted).toBe(true);
    const snapshot = controller.getSnapshot();
    expect(snapshot.analysis.status).toBe('cancelled');
    expect(snapshot.result).toBe(result);
    expect(snapshot.viewport).toBe(viewport);
    reject(new Error('aborted provider'));
    await Promise.resolve();
    expect(controller.getSnapshot()).toBe(snapshot);
  });

  it('accepts a source provider with unknown duration, and stores shared selections and playback independently', () => {
    const source: AudioSource = {
      precision: 'float32',
      sampleUnit: null,
      channelCount: 1,
      frameCount: null,
      sampleRate: 16,
      seekable: false,
      read: vi.fn(),
    };
    const controller = createController();
    controller.setSource(source, 'urn:source:stream');
    expect(source.read).not.toHaveBeenCalled();
    expect(controller.getSnapshot().timeRange).toBeUndefined();
    controller.seek(42);
    expect(controller.getSnapshot().playback.timeSeconds).toBe(42);
    const selection = { timeSeconds: { min: 1, max: 2 }, frequencyHz: { min: 0, max: 5 } };
    controller.setSelections([selection]);
    controller.updateSelection({ type: 'preview', selection: { timeSeconds: { min: 3, max: 4 } } });
    const committed = controller.getSnapshot().selections;
    controller.updateSelection({ type: 'cancel' });
    expect(controller.getSnapshot().selections).toBe(committed);
    expect(controller.getSnapshot().selectionPreview).toBeUndefined();
    controller.updateSelection({ type: 'commit', selection: { timeSeconds: { min: 2, max: 3 } } });
    expect(controller.getSnapshot().selections).toEqual([{ timeSeconds: { min: 2, max: 3 } }]);
    controller.updateSelection({ type: 'clear' });
    expect(controller.getSnapshot().selections).toEqual([]);
    const note = createAnnotation({
      source: 'urn:source:stream',
      body: createTextualBody('test'),
      region: { kind: 'time-point', timeSeconds: 1 },
    });
    controller.setAnnotations([note]);
    expect(controller.getSnapshot().annotations[0]).toEqual(note);
    expect(Object.isFrozen(controller.getSnapshot().annotations[0].body)).toBe(true);
    expect(Object.isFrozen(note.body)).toBe(false);
    controller.setSource(pcm());
    controller.seek(42);
    expect(controller.getSnapshot().playback.timeSeconds).toBe(1);
  });

  it('disposes reentrantly and releases borrowed state and pending work', async () => {
    const errors: unknown[] = [];
    const controller = createController({ onSubscriberError: (error) => errors.push(error) });
    controller.setSource(pcm());
    const visited: string[] = [];
    controller.subscribe(() => {
      if (controller.getSnapshot().analysis.status === 'running') controller.dispose();
      throw new Error('listener failure');
    });
    controller.subscribe(() => {
      visited.push(controller.getSnapshot().disposed ? 'disposed' : 'active');
    });
    const execute = vi.fn(() => power(pcm()));
    await expect(controller.analyze(execute)).resolves.toBeUndefined();
    expect(execute).not.toHaveBeenCalled();
    expect(visited).toContain('disposed');
    expect(errors.length).toBeGreaterThan(0);
    const final = controller.getSnapshot();
    expect(final).toMatchObject({
      disposed: true,
      source: undefined,
      result: undefined,
      analysis: { status: 'cancelled' },
    });
    expect(() => controller.setPlaying(true)).toThrow('disposed');
    expect(() => controller.subscribe(() => {})).toThrow('disposed');
    controller.dispose();
    expect(controller.getSnapshot()).toBe(final);
  });
});
