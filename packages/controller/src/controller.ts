import type { Annotation } from '@spectral/annotations';
import {
  createColorMap,
  type BuiltinColorMapName,
  type ColorStop,
  type Cursor,
  type IntensityMapper,
  type IntensityMappingOptions,
  type NumericRange,
  type RgbaColor,
  type Selection,
  type SpectrogramData,
  type Viewport,
  type ViewportOptions,
} from '@spectral/visualization';
import { createAnalysisRunner } from './analysis.js';
import {
  createDefaultDisplay,
  prepareIntensity,
  prepareResultState,
  prepareViewport,
  snapshotViewport,
  snapshotViewportOptions,
  waveTimeRange,
} from './display.js';
import {
  sameCursor,
  samePlayback,
  sameSelection,
  snapshotAnnotations,
  snapshotCursor,
  snapshotPlayback,
  snapshotSelection,
  snapshotSelections,
} from './interaction.js';
import { sourceChannelCount, validateControllerSource } from './source.js';
import { createSnapshotStore } from './store.js';
import type {
  AnalysisExecutor,
  AnalysisState,
  ControllerDisplay,
  ControllerOptions,
  ControllerSnapshot,
  ControllerSource,
  PlaybackState,
  SelectionUpdate,
  SpectralController,
} from './types.js';

const IDLE: AnalysisState = Object.freeze({ status: 'idle' });
const READY: AnalysisState = Object.freeze({ status: 'ready' });
const CANCELLED: AnalysisState = Object.freeze({ status: 'cancelled' });
const INITIAL_PLAYBACK: PlaybackState = Object.freeze({ timeSeconds: 0, playing: false });
const NO_SELECTIONS: readonly Selection[] = Object.freeze([]);
const NO_ANNOTATIONS: readonly Annotation[] = Object.freeze([]);

function emptySnapshot(display = createDefaultDisplay()): ControllerSnapshot {
  return {
    source: undefined,
    sourceId: undefined,
    sourceDurationSeconds: undefined,
    analysis: IDLE,
    result: undefined,
    spectrogram: undefined,
    viewportModel: undefined,
    viewport: undefined,
    timeRange: undefined,
    channelIndex: undefined,
    display,
    cursor: undefined,
    selections: NO_SELECTIONS,
    selectionPreview: undefined,
    annotations: NO_ANNOTATIONS,
    playback: INITIAL_PLAYBACK,
    disposed: false,
  };
}

function sameRange(left: NumericRange | undefined, right: NumericRange | undefined): boolean {
  return (
    left === right || (left !== undefined && right !== undefined && left.min === right.min && left.max === right.max)
  );
}

function sameViewportOptions(left: ViewportOptions, right: ViewportOptions): boolean {
  const a = left.frequencyScale;
  const b = right.frequencyScale;
  const sameScale = a === b || (typeof a === 'object' && typeof b === 'object' && a.convention === b.convention);
  return (
    sameScale && sameRange(left.timeBounds, right.timeBounds) && sameRange(left.frequencyBounds, right.frequencyBounds)
  );
}

function sameIntensity(left: IntensityMapper | undefined, right: IntensityMapper | undefined): boolean {
  if (left === right) {
    return true;
  }

  if (!left || !right) {
    return false;
  }

  const a = left.options;
  const b = right.options;
  if (a.mode !== b.mode || !sameRange(a.range, b.range)) {
    return false;
  }

  return (
    a.mode === 'stored' ||
    (b.mode === 'decibels' && a.sourceQuantity === b.sourceQuantity && a.reference === b.reference)
  );
}

function sameColorMap(
  left: ControllerDisplay['colorMapDefinition'],
  right: ControllerDisplay['colorMapDefinition'],
): boolean {
  if (left === right) {
    return true;
  }

  if (typeof left === 'string' || typeof right === 'string' || left.length !== right.length) {
    return false;
  }

  return left.every(
    (stop, index) =>
      stop.position === right[index].position &&
      stop.color.every((value, channel) => value === right[index].color[channel]),
  );
}

/** Create a headless snapshot store. The controller borrows the caller's source and transform result buffers. */
export function createController(options: ControllerOptions = {}): SpectralController {
  if (options.onSubscriberError !== undefined && typeof options.onSubscriberError !== 'function') {
    throw new TypeError('Expected a subscriber error handler');
  }

  const store = createSnapshotStore(emptySnapshot(), options.onSubscriberError);

  const active = (): ControllerSnapshot => {
    const snapshot = store.getSnapshot();
    if (snapshot.disposed) {
      throw new Error('Controller is disposed');
    }

    return snapshot;
  };

  const patch = (changes: Partial<ControllerSnapshot>): void => {
    const previous = store.getSnapshot();
    const keys = Object.keys(changes) as (keyof ControllerSnapshot)[];
    if (keys.every((key) => previous[key] === changes[key])) {
      return;
    }

    store.publish({ ...previous, ...changes });
  };

  const runner = createAnalysisRunner({
    onState(analysis) {
      patch({ analysis: Object.freeze(analysis) });
    },
    prepareResult(result) {
      const prepared = prepareResultState(result, active());
      return () => patch({ ...prepared, analysis: READY });
    },
  });

  function setSource(source: ControllerSource | undefined, sourceId?: string): void {
    const previous = active();
    if (sourceId !== undefined && (source === undefined || typeof sourceId !== 'string' || sourceId.trim() === '')) {
      throw new TypeError('Expected a nonempty identifier for the source');
    }

    if (source !== undefined && source === previous.source && sourceId === previous.sourceId) {
      return;
    }

    const metadata = source === undefined ? undefined : validateControllerSource(source);
    const duration = metadata?.durationSeconds;
    const display =
      previous.display.intensity === undefined
        ? previous.display
        : Object.freeze({ ...previous.display, intensity: undefined });
    const next = {
      ...emptySnapshot(display),
      source,
      sourceId,
      sourceDurationSeconds: duration,
      timeRange: waveTimeRange(undefined, duration),
      channelIndex: metadata === undefined ? undefined : 0,
    };

    // Invalidate before publishing, then abort so reentrant listeners see the replacement source.
    const stop = runner.detach();
    try {
      store.publish(next);
    } finally {
      stop?.();
    }
  }

  function setResult(result: SpectrogramData | undefined, sourceId?: string): void {
    const previous = active();
    if (sourceId !== undefined && (result === undefined || typeof sourceId !== 'string' || sourceId.trim() === '')) {
      throw new TypeError('Expected a nonempty identifier for the result source');
    }

    if (
      previous.source &&
      previous.sourceId !== undefined &&
      sourceId !== undefined &&
      previous.sourceId !== sourceId
    ) {
      throw new RangeError('Result identifier does not match the attached source');
    }

    const identity = sourceId ?? previous.sourceId;
    if (
      result !== undefined &&
      result === previous.result &&
      previous.analysis.status === 'ready' &&
      identity === previous.sourceId
    ) {
      return;
    }

    // A precomputed result may replace a recording without attaching PCM or an AudioSource.
    const replacedSource =
      previous.source === undefined &&
      identity !== previous.sourceId &&
      (previous.sourceId !== undefined || (previous.result !== undefined && previous.result !== result));
    const base = replacedSource
      ? { ...emptySnapshot(Object.freeze({ ...previous.display, intensity: undefined })), sourceId: identity }
      : previous;

    const prepared = prepareResultState(result, base);
    const display =
      result === undefined && prepared.display.intensity !== undefined
        ? Object.freeze({ ...prepared.display, intensity: undefined })
        : prepared.display;
    const stop = runner.detach();

    try {
      patch({
        ...(replacedSource ? base : {}),
        ...prepared,
        sourceId: identity,
        display,
        analysis: result === undefined ? IDLE : READY,
      });
    } finally {
      stop?.();
    }
  }

  async function analyze(executor: AnalysisExecutor): Promise<SpectrogramData | undefined> {
    const { source } = active();
    if (!source) {
      throw new Error('An analysis source is required');
    }

    if (typeof executor !== 'function') {
      throw new TypeError('Expected an analysis executor');
    }

    return runner.run(source, executor);
  }

  function cancel(): void {
    active();
    const stop = runner.detach();
    if (!stop) {
      return;
    }

    try {
      patch({ analysis: CANCELLED });
    } finally {
      stop();
    }
  }

  function setViewportOptions(options: ViewportOptions): void {
    const previous = active();
    const viewportOptions = snapshotViewportOptions(options);
    if (sameViewportOptions(previous.display.viewportOptions, viewportOptions)) {
      return;
    }

    const prepared = prepareViewport(previous.spectrogram, viewportOptions, previous.viewport);
    patch({
      ...prepared,
      timeRange: waveTimeRange(prepared.viewport, previous.sourceDurationSeconds),
      display: Object.freeze({ ...previous.display, viewportOptions }),
    });
  }

  function setViewport(viewport: Viewport): void {
    const previous = active();
    if (!previous.viewportModel) {
      throw new Error('A spectrogram viewport is required');
    }

    const next = snapshotViewport(previous.viewportModel, viewport);
    if (
      sameRange(previous.viewport?.timeSeconds, next.timeSeconds) &&
      sameRange(previous.viewport?.frequencyHz, next.frequencyHz)
    ) {
      return;
    }

    patch({ viewport: next, timeRange: next.timeSeconds });
  }

  function setSelections(selections: readonly Selection[]): void {
    const previous = active();
    const next = snapshotSelections(selections);
    const same =
      previous.selections.length === next.length &&
      previous.selections.every((item, index) => sameSelection(item, next[index]));
    patch({ selections: same ? previous.selections : next, selectionPreview: undefined });
  }

  function updateSelection(update: SelectionUpdate): void {
    const previous = active();
    switch (update.type) {
      case 'preview': {
        const selectionPreview = update.selection === undefined ? undefined : snapshotSelection(update.selection);
        if (!sameSelection(previous.selectionPreview, selectionPreview)) patch({ selectionPreview });
        return;
      }
      case 'commit':
        setSelections([update.selection]);
        return;
      case 'clear':
        setSelections(NO_SELECTIONS);
        return;
      case 'cancel':
        patch({ selectionPreview: undefined });
        return;
      default:
        throw new TypeError('Invalid selection update');
    }
  }

  function setPlayback(playback: PlaybackState): void {
    const previous = active();
    const next = snapshotPlayback(playback, previous.sourceDurationSeconds);
    if (!samePlayback(previous.playback, next)) patch({ playback: next });
  }

  return {
    getSnapshot: store.getSnapshot,
    subscribe(listener) {
      active();
      if (typeof listener !== 'function') {
        throw new TypeError('Expected a subscriber');
      }

      return store.subscribe(listener);
    },
    setSource,
    setResult,
    analyze,
    cancel,
    setViewportOptions,
    setViewport,
    zoom(options) {
      const { viewportModel, viewport } = active();
      if (viewportModel && viewport) setViewport(viewportModel.zoom(viewport, options));
    },
    pan(options) {
      const { viewportModel, viewport } = active();
      if (viewportModel && viewport) setViewport(viewportModel.pan(viewport, options));
    },
    resetViewport() {
      const { viewportModel } = active();
      if (viewportModel) setViewport(viewportModel.bounds);
    },
    setChannelIndex(channelIndex) {
      const previous = active();
      const count = sourceChannelCount(previous.source) ?? previous.spectrogram?.channelCount ?? 0;
      if (!Number.isSafeInteger(channelIndex) || channelIndex < 0 || channelIndex >= count) {
        throw new RangeError('Channel index out of bounds');
      }

      patch({ channelIndex });
    },
    setIntensity(options: IntensityMappingOptions | undefined) {
      const previous = active();
      const intensity = prepareIntensity(options, previous.result);
      if (!sameIntensity(previous.display.intensity, intensity))
        patch({ display: Object.freeze({ ...previous.display, intensity }) });
    },
    setColorMap(stops: BuiltinColorMapName | readonly ColorStop[]) {
      const previous = active();
      const colorMap = Object.freeze(createColorMap(stops));
      if (sameColorMap(previous.display.colorMapDefinition, stops)) {
        return;
      }

      const colorMapDefinition =
        typeof stops === 'string'
          ? stops
          : Object.freeze(
              stops.map((stop) =>
                Object.freeze({ position: stop.position, color: Object.freeze([...stop.color]) as RgbaColor }),
              ),
            );
      patch({ display: Object.freeze({ ...previous.display, colorMapDefinition, colorMap }) });
    },
    setWaveformAmplitudeLimit(amplitudeLimit) {
      const previous = active();
      if (!Number.isFinite(amplitudeLimit) || amplitudeLimit <= 0) {
        throw new RangeError('Invalid waveform amplitude limit');
      }

      if (previous.display.waveformAmplitudeLimit === amplitudeLimit) {
        return;
      }

      patch({ display: Object.freeze({ ...previous.display, waveformAmplitudeLimit: amplitudeLimit }) });
    },
    setCursor(cursor: Cursor | undefined) {
      const previous = active();
      const next = snapshotCursor(cursor);
      if (!sameCursor(previous.cursor, next)) patch({ cursor: next });
    },
    setSelections,
    updateSelection,
    setAnnotations(annotations) {
      const previous = active();
      if (previous.annotations === annotations) {
        return;
      }

      patch({ annotations: snapshotAnnotations(annotations) });
    },
    setPlayback,
    seek(timeSeconds) {
      setPlayback({ ...active().playback, timeSeconds });
    },
    setPlaying(playing) {
      setPlayback({ ...active().playback, playing });
    },
    dispose() {
      if (store.getSnapshot().disposed) {
        return;
      }

      const stop = runner.detach();
      try {
        store.close({ ...emptySnapshot(), analysis: stop ? CANCELLED : IDLE, disposed: true });
      } finally {
        stop?.();
      }
    },
  };
}
