/** Tests for controller controller behavior. */

import { describe, expect, it, vi } from 'vitest';
import { createAnnotation, createTextualBody } from '@spectrals/annotations';
import {
  decibelSpectrogram,
  powerSpectrogram,
  stft,
  type AudioSource,
  type PcmSignal,
} from '@spectrals/core';
import { createController } from '../src/index.js';

const sourceId = 'https://example.org/audio.wav';

function pcm(frameCount = 8, sampleRate = 8): PcmSignal {
  return {
    precision: 'float32',
    sampleRate,
    sampleUnit: 'V',
    frameCount,
    channels: [
      new Float32Array(frameCount).fill(0.5),
      new Float32Array(frameCount).fill(-0.25),
    ],
  };
}

function power(source: PcmSignal) {
  return powerSpectrogram(
    stft(source, {
      fftSize: 4,
      windowLength: 4,
      hopSize: 4,
      window: 'rectangular',
      precision: 'float32',
    }),
  );
}

describe('headless controller', () => {
  it('navigates a waveform timeline and reconciles it with results and source replacements', () => {
    const controller = createController();
    const source = pcm(10);
    controller.setSource(source, sourceId);
    controller.zoomTime({ factor: 2, anchor: 0 });
    expect(controller.getSnapshot().timeRange).toEqual({ min: 0, max: 0.625 });
    controller.panTime(1);
    expect(controller.getSnapshot().timeRange).toEqual({ min: 0.625, max: 1.25 });
    const before = controller.getSnapshot();
    expect(() => controller.setTimeRange({ min: -1, max: 1 })).toThrow();
    expect(() => controller.zoomTime({ factor: 0 })).toThrow();
    expect(controller.getSnapshot()).toBe(before);

    controller.setResult(power(source));
    expect(controller.getSnapshot().timeRange).toEqual({ min: 0.625, max: 1.25 });
    expect(controller.getSnapshot().timeRange).toBe(
      controller.getSnapshot().viewport?.timeSeconds,
    );
    controller.fitTime();
    expect(controller.getSnapshot().timeRange).toEqual(
      controller.getSnapshot().viewportModel?.bounds.timeSeconds,
    );
    expect(controller.getSnapshot().timeRange!.max).toBeGreaterThan(
      controller.getSnapshot().sourceDurationSeconds!,
    );

    controller.setTimeRange({ min: 0.75, max: 1.25 });
    controller.setSource(pcm(8), sourceId);
    expect(controller.getSnapshot().timeRange).toEqual({ min: 0.5, max: 1 });
    controller.zoom({ time: { factor: 2 } });
    controller.pan({ time: -1 });
    expect(controller.getSnapshot().timeRange).toEqual({ min: 0.375, max: 0.625 });
    controller.resetViewport();
    expect(controller.getSnapshot().timeRange).toEqual({ min: 0, max: 1 });
  });

  it('supports result-only navigation and unknown or empty timelines', () => {
    const controller = createController();
    expect(() => controller.setTimeRange({ min: 0, max: 1 })).toThrow('known timeline');
    controller.fitTime();
    controller.setSource(pcm(0));
    expect(controller.getSnapshot().timeRange).toBeUndefined();
    controller.setSource(undefined);
    controller.setResult(power(pcm(10)), sourceId);
    controller.setTimeRange({ min: 0.5, max: 1 });
    expect(controller.getSnapshot().viewport?.timeSeconds).toEqual({ min: 0.5, max: 1 });
    controller.panTime(1);
    expect(controller.getSnapshot().viewport?.timeSeconds).toEqual({ min: 1, max: 1.5 });
    controller.fitTime();
    expect(controller.getSnapshot().timeRange).toEqual({ min: 0, max: 1.5 });
  });

  it('fits a committed selection on both axes and preserves frequency for time-only selections', () => {
    const controller = createController();
    const source = pcm(16);
    controller.setSource(source);
    controller.setResult(power(source));
    const selected = {
      timeSeconds: { min: 0.5, max: 1 },
      frequencyHz: { min: 1, max: 3 },
    };
    controller.updateSelection({ type: 'commit', selection: selected });
    controller.fitSelection();
    expect(controller.getSnapshot().viewport).toEqual({
      timeSeconds: selected.timeSeconds,
      frequencyHz: selected.frequencyHz,
    });
    expect(controller.getSnapshot().selections).toEqual([selected]);

    controller.fitSelection({ timeSeconds: { min: 0.75, max: 3 } });
    expect(controller.getSnapshot().viewport).toEqual({
      timeSeconds: { min: 0.75, max: 2 },
      frequencyHz: selected.frequencyHz,
    });
    controller.fitSelection({
      timeSeconds: { min: 1, max: 3 },
      frequencyHz: { min: 2, max: 6 },
    });
    expect(controller.getSnapshot().viewport).toEqual({
      timeSeconds: { min: 1, max: 2 },
      frequencyHz: { min: 2, max: 4 },
    });

    const before = controller.getSnapshot();
    controller.fitSelection({
      timeSeconds: { min: 0, max: 1 },
      frequencyHz: { min: 5, max: 6 },
    });
    expect(controller.getSnapshot()).toBe(before);
    controller.setSource(source, 'waveform');
    controller.fitSelection({ timeSeconds: { min: 0.5, max: 1.5 } });
    expect(controller.getSnapshot().timeRange).toEqual({ min: 0.5, max: 1.5 });
    expect(controller.getSnapshot().viewport).toBeUndefined();
  });

  it('retains the latest waveform window when asynchronous analysis completes', async () => {
    const controller = createController();
    const input = pcm(16);
    const source: AudioSource = {
      precision: input.precision,
      sampleRate: input.sampleRate,
      sampleUnit: input.sampleUnit,
      frameCount: input.frameCount,
      channelCount: input.channels.length,
      seekable: true,
      read: async () => {
        throw new Error('not used');
      },
    };
    controller.setSource(source);
    let finish!: (value: ReturnType<typeof power>) => void;
    const pending = controller.analyze(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    controller.setTimeRange({ min: 0.5, max: 1 });
    finish(power(input));
    await pending;
    expect(controller.getSnapshot().timeRange).toEqual({ min: 0.5, max: 1 });
  });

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
    controller.setViewportOptions({
      frequencyScale: 'log',
      frequencyBounds: { min: 1, max: 4 },
    });
    expect(getSnapshot().viewport?.timeSeconds).toEqual({ min: 0.25, max: 0.75 });
    expect(getSnapshot().viewportModel?.frequencyScale).toBe('log');
    expect(getSnapshot().timeRange).toBe(getSnapshot().viewport?.timeSeconds);
    controller.setChannelIndex(1);
    controller.setIntensity({
      mode: 'decibels',
      sourceQuantity: 'power',
      reference: 1,
      range: { min: -60, max: 0 },
    });
    controller.setColorMap('magma');
    controller.setWaveformAmplitudeLimit(2);
    expect(getSnapshot().display).toMatchObject({
      colorMapDefinition: 'magma',
      waveformAmplitudeLimit: 2,
    });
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
      createAnnotation({
        id: 'urn:test:marker',
        source: sourceId,
        region: { kind: 'time-point', timeSeconds: 0.2 },
      }),
    ]);
    controller.setActiveAnnotation('urn:test:marker');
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
    expect(controller.getSnapshot().analysis).toEqual({
      status: 'running',
      progress: 0.3,
    });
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
      activeAnnotationId: undefined,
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
    expect(controller.getSnapshot().analysis).toEqual({
      status: 'error',
      error: failure,
    });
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
    expect(controller.getSnapshot().display.intensity?.options.range).toEqual({
      min: -100,
      max: 5,
    });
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
    const selection = {
      timeSeconds: { min: 1, max: 2 },
      frequencyHz: { min: 0, max: 5 },
    };
    controller.setSelections([selection]);
    controller.updateSelection({
      type: 'preview',
      selection: { timeSeconds: { min: 3, max: 4 } },
    });
    const committed = controller.getSnapshot().selections;
    controller.updateSelection({ type: 'cancel' });
    expect(controller.getSnapshot().selections).toBe(committed);
    expect(controller.getSnapshot().selectionPreview).toBeUndefined();
    controller.updateSelection({
      type: 'commit',
      selection: { timeSeconds: { min: 2, max: 3 } },
    });
    expect(controller.getSnapshot().selections).toEqual([
      { timeSeconds: { min: 2, max: 3 } },
    ]);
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

  it('adds, replaces, removes and activates annotations through immutable snapshots', () => {
    const controller = createController();
    controller.setSource(pcm(), sourceId);
    controller.setSelections([{ timeSeconds: { min: 0.1, max: 0.5 } }]);
    const selections = controller.getSnapshot().selections;
    const note = createAnnotation({
      id: 'urn:test:note',
      source: sourceId,
      body: createTextualBody('first'),
      region: { kind: 'time-range', timeSeconds: { min: 0.1, max: 0.5 } },
      color: '#c0ffee',
    });
    const second = createAnnotation({
      id: 'urn:test:second',
      source: sourceId,
      region: { kind: 'time-point', timeSeconds: 0.8 },
    });
    const listener = vi.fn();
    controller.subscribe(listener);
    controller.addAnnotation(note);
    controller.addAnnotation(second);
    controller.setActiveAnnotation(note.id);
    const before = controller.getSnapshot();
    expect(before.annotations).toEqual([note, second]);
    expect(before.annotations[0]).not.toBe(note);
    expect(Object.isFrozen(before.annotations)).toBe(true);
    expect(Object.isFrozen(before.annotations[0].region)).toBe(true);
    expect(Object.isFrozen(before.annotations[0].body)).toBe(true);
    expect(before.activeAnnotationId).toBe(note.id);
    expect(before.selections).toBe(selections);

    controller.setActiveAnnotation(note.id);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(() => controller.addAnnotation(note)).toThrow('Duplicate annotation ID');
    expect(() => controller.updateAnnotation({ ...note, id: 'urn:missing' })).toThrow();
    expect(() => controller.removeAnnotation('urn:missing')).toThrow();
    expect(() => controller.setActiveAnnotation('urn:missing')).toThrow();
    expect(() => controller.updateAnnotation({ ...note, color: 'red' })).toThrow();
    expect(controller.getSnapshot()).toBe(before);

    const replacement = createAnnotation({
      id: note.id,
      source: sourceId,
      region: { kind: 'time-point', timeSeconds: 0.3 },
      body: createTextualBody('edited'),
    });
    controller.updateAnnotation(replacement);
    expect(controller.getSnapshot().annotations).toEqual([replacement, second]);
    expect(controller.getSnapshot().activeAnnotationId).toBe(note.id);
    expect(before.annotations).toEqual([note, second]);
    controller.removeAnnotation(second.id);
    expect(controller.getSnapshot().activeAnnotationId).toBe(note.id);
    controller.setAnnotations([replacement, second]);
    expect(controller.getSnapshot().activeAnnotationId).toBe(note.id);
    controller.setAnnotations([second]);
    expect(controller.getSnapshot().activeAnnotationId).toBeUndefined();
    controller.setActiveAnnotation(second.id);
    controller.removeAnnotation(second.id);
    expect(controller.getSnapshot().annotations).toEqual([]);
    expect(controller.getSnapshot().activeAnnotationId).toBeUndefined();
    expect(controller.getSnapshot().selections).toBe(selections);
  });

  it('keeps annotation previews immutable and independent of committed collection and selection', () => {
    const controller = createController();
    controller.setSource(pcm(), sourceId);
    controller.setSelections([{ timeSeconds: { min: 0.1, max: 0.2 } }]);
    const annotation = createAnnotation({
      id: 'urn:test:preview',
      source: sourceId,
      region: { kind: 'time-range', timeSeconds: { min: 0.1, max: 0.3 } },
      body: createTextualBody('draft'),
    });
    const initial = controller.getSnapshot();
    controller.setAnnotationPreview(annotation);
    const draft = controller.getSnapshot();
    expect(draft.annotationPreview).toEqual(annotation);
    expect(draft.annotationPreview).not.toBe(annotation);
    expect(Object.isFrozen(draft.annotationPreview?.region)).toBe(true);
    expect(draft.annotations).toBe(initial.annotations);
    expect(draft.selections).toBe(initial.selections);
    expect(draft.activeAnnotationId).toBeUndefined();
    expect(() =>
      controller.setAnnotationPreview({ ...annotation, color: 'red' }),
    ).toThrow();
    expect(controller.getSnapshot()).toBe(draft);

    controller.addAnnotation(annotation);
    controller.setActiveAnnotation(annotation.id);
    controller.setAnnotationPreview({
      ...annotation,
      region: { kind: 'time-range', timeSeconds: { min: 0.2, max: 0.4 } },
    });
    expect(controller.getSnapshot().annotations).toEqual([annotation]);
    expect(controller.getSnapshot().annotationPreview?.region).toEqual({
      kind: 'time-range',
      timeSeconds: { min: 0.2, max: 0.4 },
    });
    expect(controller.getSnapshot().activeAnnotationId).toBe(annotation.id);
    controller.removeAnnotation(annotation.id);
    expect(controller.getSnapshot().annotationPreview).toBeUndefined();
    controller.setAnnotationPreview(annotation);
    controller.setSource(pcm(), 'urn:other:source');
    expect(controller.getSnapshot().annotationPreview).toBeUndefined();
    expect(draft.annotationPreview).toEqual(annotation);
  });

  it('disposes reentrantly and releases borrowed state and pending work', async () => {
    const errors: unknown[] = [];
    const controller = createController({
      onSubscriberError: (error) => errors.push(error),
    });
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

describe('tiled controller', () => {
  function tiledSource(): AudioSource {
    const input = pcm(32);
    return {
      precision: 'float32',
      sampleRate: input.sampleRate,
      sampleUnit: input.sampleUnit,
      frameCount: input.frameCount,
      channelCount: 2,
      seekable: true,
      read: vi.fn(),
    };
  }

  it('publishes the new viewport and its tile state together during reentrant navigation', async () => {
    const controller = createController();
    let loads = 0;
    const loadTile = ({
      startFrame,
      endFrame,
    }: {
      startFrame: number;
      endFrame: number;
    }) => {
      if (++loads > 1) return new Promise<ReturnType<typeof power>>(() => {});
      const result = power(pcm((endFrame - startFrame) * 4));
      return {
        ...result,
        axes: {
          ...result.axes,
          time: { ...result.axes.time, start: startFrame * result.axes.time.step },
        },
      };
    };
    controller.setSource(tiledSource());
    controller.startTiledAnalysis({
      provider: { describe: () => power(pcm(0)), loadTile },
      framesPerTile: 2,
      maxTiles: 1,
    });
    await vi.waitFor(() =>
      expect(controller.getSnapshot().analysis.status).toBe('limited'),
    );

    const observed: ReturnType<typeof controller.getSnapshot>[] = [];
    let redirected = false;
    controller.subscribe(() => {
      const snapshot = controller.getSnapshot();
      observed.push(snapshot);
      if (!redirected && snapshot.timeRange?.min === 0) {
        redirected = true;
        controller.setTimeRange({ min: 1, max: 1.5 });
      }
    });
    controller.setTimeRange({ min: 0, max: 0.5 });

    expect(redirected).toBe(true);
    for (const snapshot of observed) {
      expect(snapshot.tiled?.visibleFrames).toEqual(
        snapshot.viewportModel!.visibleRanges(snapshot.viewport!).frames,
      );
    }

    expect(controller.getSnapshot().timeRange).toEqual({ min: 1, max: 1.5 });
    controller.dispose();
  });

  it('updates tile coverage with viewport options before notifying subscribers', async () => {
    const controller = createController();
    const loadTile = ({
      startFrame,
      endFrame,
    }: {
      startFrame: number;
      endFrame: number;
    }) => {
      const result = power(pcm((endFrame - startFrame) * 4));
      return {
        ...result,
        axes: {
          ...result.axes,
          time: { ...result.axes.time, start: startFrame * result.axes.time.step },
        },
      };
    };
    controller.setSource(tiledSource());
    controller.startTiledAnalysis({
      provider: { describe: () => power(pcm(0)), loadTile },
      framesPerTile: 2,
      maxTiles: 1,
    });
    await vi.waitFor(() =>
      expect(controller.getSnapshot().analysis.status).toBe('limited'),
    );
    const observed: ReturnType<typeof controller.getSnapshot>[] = [];
    controller.subscribe(() => observed.push(controller.getSnapshot()));
    controller.setViewportOptions({
      frequencyScale: 'linear',
      timeBounds: { min: 0, max: 1 },
    });
    expect(observed.length).toBeGreaterThan(0);
    for (const snapshot of observed) {
      expect(snapshot.tiled?.visibleFrames).toEqual(
        snapshot.viewportModel!.visibleRanges(snapshot.viewport!).frames,
      );
    }

    controller.dispose();
  });

  it.each(['cancel', 'replace source'] as const)(
    'handles %s during a viewport notification',
    async (action) => {
      const controller = createController();
      let loads = 0;
      const loadTile = ({
        startFrame,
        endFrame,
      }: {
        startFrame: number;
        endFrame: number;
      }) => {
        if (++loads > 1) return new Promise<ReturnType<typeof power>>(() => {});
        const result = power(pcm((endFrame - startFrame) * 4));
        return {
          ...result,
          axes: {
            ...result.axes,
            time: { ...result.axes.time, start: startFrame * result.axes.time.step },
          },
        };
      };
      controller.setSource(tiledSource());
      controller.startTiledAnalysis({
        provider: { describe: () => power(pcm(0)), loadTile },
        framesPerTile: 2,
        maxTiles: 1,
      });
      await vi.waitFor(() =>
        expect(controller.getSnapshot().analysis.status).toBe('limited'),
      );

      const replacement = pcm(8);
      const observed: ReturnType<typeof controller.getSnapshot>[] = [];
      let acted = false;
      controller.subscribe(() => {
        const snapshot = controller.getSnapshot();
        observed.push(snapshot);
        if (!acted && snapshot.timeRange?.min === 0) {
          acted = true;
          if (action === 'cancel') controller.cancel();
          else controller.setSource(replacement);
        }
      });
      controller.setTimeRange({ min: 0, max: 0.5 });
      await Promise.resolve();
      for (const snapshot of observed) {
        if (snapshot.tiled) {
          expect(snapshot.tiled.visibleFrames).toEqual(
            snapshot.viewportModel!.visibleRanges(snapshot.viewport!).frames,
          );
        }
      }

      expect(acted).toBe(true);
      expect(controller.getSnapshot().analysis.status).toBe(
        action === 'cancel' ? 'cancelled' : 'idle',
      );
      if (action === 'replace source')
        expect(controller.getSnapshot().source).toBe(replacement);
      controller.dispose();
    },
  );

  it('preserves tile and viewport model identity for progress-only notifications', async () => {
    const controller = createController();
    let report!: (fraction: number) => void;
    const loadOverview = vi.fn(
      ({ reportProgress }: { reportProgress: (fraction: number) => void }) => {
        report = reportProgress;
        return new Promise<never>(() => {});
      },
    );
    controller.setSource(tiledSource());
    controller.startTiledAnalysis({
      provider: { describe: () => power(pcm(0)), loadTile: vi.fn(), loadOverview },
      framesPerTile: 2,
      maxTiles: 1,
    });
    await vi.waitFor(() => expect(loadOverview).toHaveBeenCalledOnce());
    const before = controller.getSnapshot();
    report(0.5);
    const after = controller.getSnapshot();
    expect(after.analysis).toEqual({ status: 'running', progress: 0.5 });
    expect(after.tiled?.model).toBe(before.tiled?.model);
    expect(after.viewportModel).toBe(before.viewportModel);
    expect(after.viewport).toBe(before.viewport);
    controller.dispose();
  });

  it('loads the viewport, retries after cancellation, and ignores replaced work', async () => {
    const controller = createController();
    const signal = pcm(32);
    const source: AudioSource = {
      precision: 'float32',
      sampleRate: signal.sampleRate,
      sampleUnit: signal.sampleUnit,
      frameCount: signal.frameCount,
      channelCount: 2,
      seekable: true,
      read: async () => {
        throw new Error('provider owns reads');
      },
    };
    const metadata = power(pcm(0));
    const pending: Array<{
      resolve: (value: ReturnType<typeof power>) => void;
      start: number;
      end: number;
      signal: AbortSignal;
    }> = [];
    const loadTile = vi.fn(
      ({
        startFrame,
        endFrame,
        signal,
      }: {
        startFrame: number;
        endFrame: number;
        signal: AbortSignal;
      }) =>
        new Promise<ReturnType<typeof power>>((resolve) =>
          pending.push({ resolve, start: startFrame, end: endFrame, signal }),
        ),
    );
    const tile = (start: number, end: number) => {
      const result = power(pcm((end - start) * 4));
      return {
        ...result,
        axes: {
          ...result.axes,
          time: { ...result.axes.time, start: start * result.axes.time.step },
        },
      };
    };
    controller.setSource(source);
    controller.startTiledAnalysis({
      provider: { describe: () => metadata, loadTile },
      framesPerTile: 2,
      maxTiles: 1,
    });
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    expect(controller.getSnapshot().result).toBeUndefined();
    expect(controller.getSnapshot().tiled?.limited).toBe(true);
    controller.cancel();
    expect(pending[0].signal.aborted).toBe(true);
    expect(controller.getSnapshot().analysis.status).toBe('cancelled');
    controller.refreshTiledAnalysis();
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    pending[0].resolve(tile(pending[0].start, pending[0].end));
    pending[1].resolve(tile(pending[1].start, pending[1].end));
    await vi.waitFor(() => expect(controller.getSnapshot().tiled?.cachedTiles).toBe(1));
    const calls = loadTile.mock.calls.length;
    controller.zoom({ frequency: { factor: 2 } });
    await Promise.resolve();
    expect(loadTile).toHaveBeenCalledTimes(calls);
    controller.setTimeRange({ min: 0, max: 0.5 });
    expect(controller.getSnapshot().tiled?.visibleFrames).toEqual({
      start: 0,
      endExclusive: 1,
    });
    await vi.waitFor(() => expect(loadTile.mock.calls.length).toBeGreaterThan(calls));
    controller.setResult(power(signal));
    expect(controller.getSnapshot().tiled).toBeUndefined();
    expect(controller.getSnapshot().result).toBeDefined();
    controller.startTiledAnalysis({
      provider: { describe: () => metadata, loadTile },
      framesPerTile: 2,
    });
    await vi.waitFor(() => expect(pending.length).toBeGreaterThan(2));
    const last = pending.at(-1)!;
    controller.setSource(undefined);
    expect(last.signal.aborted).toBe(true);
    last.resolve(tile(last.start, last.end));
    await Promise.resolve();
    expect(controller.getSnapshot().tiled).toBeUndefined();
  });

  it('respects cancellation by a subscriber during initial attachment and retries explicitly', async () => {
    const controller = createController();
    const input = pcm(32);
    const source: AudioSource = {
      precision: 'float32',
      sampleRate: input.sampleRate,
      sampleUnit: input.sampleUnit,
      frameCount: input.frameCount,
      channelCount: 2,
      seekable: true,
      read: vi.fn(),
    };
    const loadTile = vi.fn(
      ({ startFrame, endFrame }: { startFrame: number; endFrame: number }) => {
        const result = power(pcm((endFrame - startFrame) * 4));
        return {
          ...result,
          axes: {
            ...result.axes,
            time: { ...result.axes.time, start: startFrame * result.axes.time.step },
          },
        };
      },
    );
    controller.setSource(source);
    const unsubscribe = controller.subscribe(() => {
      if (controller.getSnapshot().analysis.status === 'running') controller.cancel();
    });
    controller.startTiledAnalysis({
      provider: { describe: () => power(pcm(0)), loadTile },
      framesPerTile: 2,
      maxTiles: 1,
    });
    await Promise.resolve();
    expect(controller.getSnapshot().analysis.status).toBe('cancelled');
    expect(loadTile).not.toHaveBeenCalled();
    unsubscribe();
    controller.refreshTiledAnalysis();
    await vi.waitFor(() =>
      expect(controller.getSnapshot().analysis.status).toBe('limited'),
    );
    expect(loadTile).toHaveBeenCalledOnce();
    controller.dispose();
  });

  it('does not replace a newer source when a provider describes reentrantly', () => {
    const controller = createController();
    const input = pcm(32);
    const source: AudioSource = {
      precision: 'float32',
      sampleRate: input.sampleRate,
      sampleUnit: input.sampleUnit,
      frameCount: input.frameCount,
      channelCount: 2,
      seekable: true,
      read: vi.fn(),
    };
    controller.setSource(source);
    controller.startTiledAnalysis({
      provider: {
        describe() {
          controller.setSource(input);
          return power(pcm(0));
        },
        loadTile: vi.fn(),
      },
    });
    expect(controller.getSnapshot().source).toBe(input);
    expect(controller.getSnapshot().tiled).toBeUndefined();
    expect(controller.getSnapshot().analysis.status).toBe('idle');
  });
});
