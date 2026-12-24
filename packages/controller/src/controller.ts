/** Coordinates source, analysis, display, and interaction state for linked views. */

import type { Annotation } from '@spectrals/annotations';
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
} from '@spectrals/visualization';
import { createAnalysisRunner } from './analysis.js';
import { createTiledAnalysisSession } from './tiled-analysis.js';
import type { TiledAnalysisOptions } from './tiled-analysis.js';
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
import {
  panTimeRange,
  reconcileTimeRange,
  snapshotTimeRange,
  zoomTimeRange,
} from './timeline.js';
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

/** Create the initial controller snapshot with an optional display configuration. */
function emptySnapshot(display = createDefaultDisplay()): ControllerSnapshot {
  return {
    source: undefined,
    sourceId: undefined,
    sourceDurationSeconds: undefined,
    analysis: IDLE,
    result: undefined,
    spectrogram: undefined,
    tiled: undefined,
    viewportModel: undefined,
    viewport: undefined,
    timeRange: undefined,
    channelIndex: undefined,
    display,
    cursor: undefined,
    selections: NO_SELECTIONS,
    selectionPreview: undefined,
    annotations: NO_ANNOTATIONS,
    activeAnnotationId: undefined,
    annotationPreview: undefined,
    playback: INITIAL_PLAYBACK,
    disposed: false,
  };
}

/** Intersect ranges when fitting shared navigation to its bounds. */
function intersectRange(
  range: NumericRange,
  bounds: NumericRange,
): NumericRange | undefined {
  const min = Math.max(range.min, bounds.min);
  const max = Math.min(range.max, bounds.max);
  return min < max ? { min, max } : undefined;
}

/** Compare optional interval endpoints so equivalent range objects need not be republished. */
function sameRange(
  left: NumericRange | undefined,
  right: NumericRange | undefined,
): boolean {
  return (
    left === right ||
    (left !== undefined &&
      right !== undefined &&
      left.min === right.min &&
      left.max === right.max)
  );
}

/** Compare viewport configuration to avoid redundant publications. */
function sameViewportOptions(left: ViewportOptions, right: ViewportOptions): boolean {
  const a = left.frequencyScale;
  const b = right.frequencyScale;
  const sameScale =
    a === b ||
    (typeof a === 'object' && typeof b === 'object' && a.convention === b.convention);
  return (
    sameScale &&
    sameRange(left.timeBounds, right.timeBounds) &&
    sameRange(left.frequencyBounds, right.frequencyBounds)
  );
}

/** Compare intensity options to avoid redundant publications. */
function sameIntensity(
  left: IntensityMapper | undefined,
  right: IntensityMapper | undefined,
): boolean {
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
    (b.mode === 'decibels' &&
      a.sourceQuantity === b.sourceQuantity &&
      a.reference === b.reference)
  );
}

/** Compare color map definitions to avoid redundant publications. */
function sameColorMap(
  left: ControllerDisplay['colorMapDefinition'],
  right: ControllerDisplay['colorMapDefinition'],
): boolean {
  if (left === right) {
    return true;
  }

  if (
    typeof left === 'string' ||
    typeof right === 'string' ||
    left.length !== right.length
  ) {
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
  if (
    options.onSubscriberError !== undefined &&
    typeof options.onSubscriberError !== 'function'
  ) {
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

  let tiledSession: ReturnType<typeof createTiledAnalysisSession> | undefined;
  let analysisRevision = 0;
  let pendingTiledUpdate:
    | {
        session: ReturnType<typeof createTiledAnalysisSession>;
        changes: Partial<ControllerSnapshot>;
        published: boolean;
      }
    | undefined;

  /** Detach the tiled session before returning an action that disposes it. */
  function detachTiled(): (() => void) | undefined {
    const old = tiledSession;
    tiledSession = undefined;
    return old ? () => old.dispose() : undefined;
  }

  /** Request tile coverage for the current visible viewport. */
  function requestTiled(): void {
    const snapshot = store.getSnapshot();
    if (tiledSession && snapshot.viewport && snapshot.viewportModel) {
      tiledSession.request(
        snapshot.viewportModel.visibleRanges(snapshot.viewport).frames,
      );
    }
  }

  /** Publish viewport changes together with synchronous tile updates, including reentrant navigation. */
  function updateWithTiledRequest(changes: Partial<ControllerSnapshot>): void {
    const previous = store.getSnapshot();
    const session = tiledSession;
    const next = { ...previous, ...changes };
    if (!session || !next.viewport || !next.viewportModel) {
      patch(changes);
      return;
    }

    const update = { session, changes, published: false };
    pendingTiledUpdate = update;
    try {
      session.request(next.viewportModel.visibleRanges(next.viewport).frames);
      // An unchanged frame range does not emit a tile notification.
      if (
        !update.published &&
        tiledSession === session &&
        store.getSnapshot() === previous
      ) {
        pendingTiledUpdate = undefined;
        patch(changes);
      }
    } finally {
      if (pendingTiledUpdate === update) pendingTiledUpdate = undefined;
    }
  }

  const runner = createAnalysisRunner({
    onState(analysis) {
      patch({ analysis: Object.freeze(analysis) });
    },
    prepareResult(result) {
      const prepared = prepareResultState(result, active());
      return () => patch({ ...prepared, analysis: READY });
    },
  });

  /** Replace the borrowed source, reset dependent state, and cancel prior analysis. */
  function setSource(source: ControllerSource | undefined, sourceId?: string): void {
    const previous = active();
    if (
      sourceId !== undefined &&
      (source === undefined || typeof sourceId !== 'string' || sourceId.trim() === '')
    ) {
      throw new TypeError('Expected a nonempty identifier for the source');
    }

    if (
      source !== undefined &&
      source === previous.source &&
      sourceId === previous.sourceId
    ) {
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
      timeRange: (() => {
        const bounds = waveTimeRange(undefined, duration);
        return bounds && previous.sourceId !== undefined && sourceId === previous.sourceId
          ? reconcileTimeRange(previous.timeRange, bounds)
          : bounds;
      })(),
      channelIndex: metadata === undefined ? undefined : 0,
    };

    // Invalidate before publishing, then abort so reentrant listeners see the replacement source.
    analysisRevision++;
    const stop = runner.detach();
    const stopTiled = detachTiled();
    try {
      store.publish(next);
    } finally {
      stopTiled?.();
      stop?.();
    }
  }

  /** Attach or clear a borrowed result and reconcile its source and display state. */
  function setResult(result: SpectrogramData | undefined, sourceId?: string): void {
    const previous = active();
    if (
      sourceId !== undefined &&
      (result === undefined || typeof sourceId !== 'string' || sourceId.trim() === '')
    ) {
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
      (previous.sourceId !== undefined ||
        (previous.result !== undefined && previous.result !== result));
    const base = replacedSource
      ? {
          ...emptySnapshot(Object.freeze({ ...previous.display, intensity: undefined })),
          sourceId: identity,
        }
      : previous;

    const prepared = prepareResultState(result, base);
    const display =
      result === undefined && prepared.display.intensity !== undefined
        ? Object.freeze({ ...prepared.display, intensity: undefined })
        : prepared.display;
    analysisRevision++;
    const stop = runner.detach();
    const stopTiled = detachTiled();

    try {
      patch({
        tiled: undefined,
        ...(replacedSource ? base : {}),
        ...prepared,
        sourceId: identity,
        display,
        analysis: result === undefined ? IDLE : READY,
      });
    } finally {
      stopTiled?.();
      stop?.();
    }
  }

  /** Replace tiled work with a dense analysis of the current source. */
  async function analyze(
    executor: AnalysisExecutor,
  ): Promise<SpectrogramData | undefined> {
    const { source } = active();
    if (!source) {
      throw new Error('An analysis source is required');
    }

    if (typeof executor !== 'function') {
      throw new TypeError('Expected an analysis executor');
    }

    const revision = ++analysisRevision;
    if (tiledSession) {
      const stopTiled = detachTiled();
      try {
        const cleared = prepareResultState(undefined, active());
        patch({
          tiled: undefined,
          ...cleared,
          display: Object.freeze({ ...cleared.display, intensity: undefined }),
          analysis: IDLE,
        });
      } finally {
        stopTiled?.();
      }

      if (
        analysisRevision !== revision ||
        store.getSnapshot().source !== source ||
        tiledSession ||
        store.getSnapshot().disposed
      )
        return undefined;
    }

    return runner.run(source, executor);
  }

  /** Start viewport-driven analysis for a known-length seekable source. */
  function startTiledAnalysis(options: TiledAnalysisOptions): void {
    const source = active().source;
    if (
      !source ||
      !('read' in source) ||
      !source.seekable ||
      source.frameCount === null
    ) {
      throw new Error('A known-length seekable audio source is required');
    }

    const revision = ++analysisRevision;
    const session = createTiledAnalysisSession(source, options, (tiled, analysis) => {
      if (tiledSession !== session) return;

      const update =
        pendingTiledUpdate?.session === session ? pendingTiledUpdate : undefined;
      if (update) {
        pendingTiledUpdate = undefined;
        update.published = true;
      }

      patch({ ...update?.changes, tiled, analysis: Object.freeze(analysis) });
    });
    const previous = store.getSnapshot();
    if (
      analysisRevision !== revision ||
      previous.source !== source ||
      previous.disposed
    ) {
      session.dispose();
      return;
    }

    const tiled = session.getSnapshot();
    let viewportOptions = previous.display.viewportOptions;
    let prepared: ReturnType<typeof prepareViewport>;
    try {
      const sourceBounds = waveTimeRange(undefined, previous.sourceDurationSeconds);
      const fullSource = sourceBounds && sameRange(previous.timeRange, sourceBounds);
      prepared = prepareViewport(
        tiled.model,
        viewportOptions,
        previous.viewport,
        fullSource ? undefined : previous.timeRange,
      );
    } catch {
      viewportOptions = snapshotViewportOptions({ frequencyScale: 'linear' });
      prepared = prepareViewport(
        tiled.model,
        viewportOptions,
        undefined,
        previous.timeRange,
      );
    }

    const previousQuantity =
      previous.tiled?.model.metadata.quantity ?? previous.result?.quantity;
    const existingIntensity = previous.display.intensity;
    const quantity = tiled.model.metadata.quantity;
    const intensity =
      existingIntensity &&
      (previousQuantity === undefined || previousQuantity === quantity) &&
      (existingIntensity.options.mode !== 'decibels' ||
        existingIntensity.options.sourceQuantity === quantity)
        ? existingIntensity
        : prepareIntensity(undefined, tiled.model.metadata);
    const stop = runner.detach();
    const stopTiled = detachTiled();
    tiledSession = session;
    try {
      updateWithTiledRequest({
        tiled,
        result: undefined,
        spectrogram: undefined,
        ...prepared,
        timeRange: prepared.viewport?.timeSeconds ?? previous.timeRange,
        display: Object.freeze({ ...previous.display, viewportOptions, intensity }),
        analysis: prepared.viewport
          ? Object.freeze({ status: 'running', progress: 0 })
          : READY,
      });
    } finally {
      stopTiled?.();
      stop?.();
    }
  }

  /** Cancel active analysis while retaining available results. */
  function cancel(): void {
    active();
    analysisRevision++;
    const stop = runner.detach();
    if (tiledSession) {
      tiledSession.cancel();
    }

    if (!stop) {
      return;
    }

    try {
      patch({ analysis: CANCELLED });
    } finally {
      stop();
    }
  }

  /** Validate display options and reconcile the viewport and tile requests. */
  function setViewportOptions(options: ViewportOptions): void {
    const previous = active();
    const viewportOptions = snapshotViewportOptions(options);
    if (sameViewportOptions(previous.display.viewportOptions, viewportOptions)) {
      return;
    }

    const prepared = prepareViewport(
      previous.tiled?.model ?? previous.spectrogram,
      viewportOptions,
      previous.viewport,
    );
    updateWithTiledRequest({
      ...prepared,
      timeRange: prepared.viewport?.timeSeconds ?? previous.timeRange,
      display: Object.freeze({ ...previous.display, viewportOptions }),
    });
  }

  /** Validate a viewport and update its time range and tile coverage. */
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

    updateWithTiledRequest({ viewport: next, timeRange: next.timeSeconds });
  }

  /** Resolve the available timeline bounds from the viewport or source duration. */
  function timeBounds(snapshot: ControllerSnapshot): NumericRange | undefined {
    return (
      snapshot.viewportModel?.bounds.timeSeconds ??
      waveTimeRange(undefined, snapshot.sourceDurationSeconds)
    );
  }

  /** Update the shared timeline and synchronize the viewport when present. */
  function setTimeRange(value: NumericRange): void {
    const previous = active();
    const bounds = timeBounds(previous);
    if (!bounds) throw new Error('A known timeline range is required');

    const next = snapshotTimeRange(value, bounds);
    if (sameRange(previous.timeRange, next)) return;

    if (previous.viewport) {
      setViewport({ ...previous.viewport, timeSeconds: next });
    } else {
      patch({ timeRange: next });
    }
  }

  /** Validate and publish a new committed selection collection. */
  function setSelections(selections: readonly Selection[]): void {
    const previous = active();
    const next = snapshotSelections(selections);
    const same =
      previous.selections.length === next.length &&
      previous.selections.every((item, index) => sameSelection(item, next[index]));
    patch({ selections: same ? previous.selections : next, selectionPreview: undefined });
  }

  /** Apply a selection preview, commit, clear, or cancellation. */
  function updateSelection(update: SelectionUpdate): void {
    const previous = active();
    switch (update.type) {
      case 'preview': {
        const selectionPreview =
          update.selection === undefined
            ? undefined
            : snapshotSelection(update.selection);
        if (!sameSelection(previous.selectionPreview, selectionPreview))
          patch({ selectionPreview });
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

  /** Validate and publish annotations, retaining focus only while its record exists. */
  function setAnnotations(annotations: readonly Annotation[]): void {
    const previous = active();
    if (previous.annotations === annotations) {
      return;
    }

    const next = snapshotAnnotations(annotations);
    const activeAnnotationId = next.some(
      (item) => item.id === previous.activeAnnotationId,
    )
      ? previous.activeAnnotationId
      : undefined;
    const preview = previous.annotationPreview;
    const annotationPreview =
      preview &&
      previous.annotations.some((item) => item.id === preview.id) &&
      !next.some((item) => item.id === preview.id)
        ? undefined
        : preview;
    patch({ annotations: next, activeAnnotationId, annotationPreview });
  }

  /** Find the record required by a single-annotation action. */
  function annotationIndex(annotations: readonly Annotation[], id: string): number {
    if (typeof id !== 'string') {
      throw new TypeError('Annotation requires an ID');
    }

    const index = annotations.findIndex((annotation) => annotation.id === id);
    if (index < 0) {
      throw new RangeError('Unknown annotation ID');
    }

    return index;
  }

  /** Validate and publish shared playback state within source bounds. */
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
    startTiledAnalysis,
    refreshTiledAnalysis() {
      active();
      requestTiled();
    },
    cancel,
    setTimeRange,
    zoomTime(options) {
      const snapshot = active();
      const bounds = timeBounds(snapshot);
      if (bounds && snapshot.timeRange)
        setTimeRange(zoomTimeRange(snapshot.timeRange, bounds, options));
    },
    panTime(fraction) {
      const snapshot = active();
      const bounds = timeBounds(snapshot);
      if (bounds && snapshot.timeRange)
        setTimeRange(panTimeRange(snapshot.timeRange, bounds, fraction));
    },
    fitTime() {
      const bounds = timeBounds(active());
      if (bounds) setTimeRange(bounds);
    },
    fitSelection(selection) {
      const snapshot = active();
      const selected = selection ?? snapshot.selections.at(-1);
      const bounds = timeBounds(snapshot);
      if (!selected || !bounds) return;

      const region = snapshotSelection(selected);
      const time = intersectRange(region.timeSeconds, bounds);
      if (!time) return;

      const { viewport, viewportModel } = snapshot;
      if (region.frequencyHz && viewport && viewportModel) {
        const frequency = intersectRange(
          region.frequencyHz,
          viewportModel.bounds.frequencyHz,
        );
        if (frequency) setViewport({ timeSeconds: time, frequencyHz: frequency });
      } else {
        setTimeRange(time);
      }
    },
    setViewportOptions,
    setViewport,
    zoom(options) {
      const { viewportModel, viewport } = active();
      if (viewportModel && viewport) {
        setViewport(viewportModel.zoom(viewport, options));
      } else if (options?.time) {
        const snapshot = active();
        const bounds = timeBounds(snapshot);
        if (bounds && snapshot.timeRange)
          setTimeRange(zoomTimeRange(snapshot.timeRange, bounds, options.time));
      }
    },
    pan(options) {
      const { viewportModel, viewport } = active();
      if (viewportModel && viewport) {
        setViewport(viewportModel.pan(viewport, options));
      } else if (options?.time !== undefined) {
        const snapshot = active();
        const bounds = timeBounds(snapshot);
        if (bounds && snapshot.timeRange)
          setTimeRange(panTimeRange(snapshot.timeRange, bounds, options.time));
      }
    },
    resetViewport() {
      const snapshot = active();
      const { viewportModel } = snapshot;
      if (viewportModel) setViewport(viewportModel.bounds);
      else {
        const bounds = timeBounds(snapshot);
        if (bounds) setTimeRange(bounds);
      }
    },
    setChannelIndex(channelIndex) {
      const previous = active();
      const count =
        sourceChannelCount(previous.source) ?? previous.spectrogram?.channelCount ?? 0;
      if (
        !Number.isSafeInteger(channelIndex) ||
        channelIndex < 0 ||
        channelIndex >= count
      ) {
        throw new RangeError('Channel index out of bounds');
      }

      patch({ channelIndex });
    },
    setIntensity(options: IntensityMappingOptions | undefined) {
      const previous = active();
      const intensity = prepareIntensity(
        options,
        previous.tiled?.model.metadata ?? previous.result,
      );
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
                Object.freeze({
                  position: stop.position,
                  color: Object.freeze([...stop.color]) as RgbaColor,
                }),
              ),
            );
      patch({
        display: Object.freeze({ ...previous.display, colorMapDefinition, colorMap }),
      });
    },
    setWaveformAmplitudeLimit(amplitudeLimit) {
      const previous = active();
      if (!Number.isFinite(amplitudeLimit) || amplitudeLimit <= 0) {
        throw new RangeError('Invalid waveform amplitude limit');
      }

      if (previous.display.waveformAmplitudeLimit === amplitudeLimit) {
        return;
      }

      patch({
        display: Object.freeze({
          ...previous.display,
          waveformAmplitudeLimit: amplitudeLimit,
        }),
      });
    },
    setCursor(cursor: Cursor | undefined) {
      const previous = active();
      const next = snapshotCursor(cursor);
      if (!sameCursor(previous.cursor, next)) patch({ cursor: next });
    },
    setSelections,
    updateSelection,
    setAnnotations,
    addAnnotation(annotation) {
      setAnnotations([...active().annotations, annotation]);
    },
    updateAnnotation(annotation) {
      const { annotations } = active();
      const index = annotationIndex(annotations, annotation?.id);
      const next = annotations.slice();
      next[index] = annotation;
      setAnnotations(next);
    },
    removeAnnotation(id) {
      const { annotations } = active();
      const index = annotationIndex(annotations, id);
      const next = annotations.slice();
      next.splice(index, 1);
      setAnnotations(next);
    },
    setActiveAnnotation(id) {
      const { annotations } = active();
      if (id !== undefined) annotationIndex(annotations, id);
      patch({ activeAnnotationId: id });
    },
    setAnnotationPreview(annotation) {
      const previous = active();
      if (previous.annotationPreview === annotation) return;

      const annotationPreview =
        annotation === undefined ? undefined : snapshotAnnotations([annotation])[0];
      patch({ annotationPreview });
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

      analysisRevision++;
      const runningTiled =
        tiledSession !== undefined && store.getSnapshot().analysis.status === 'running';
      const stop = runner.detach();
      const stopTiled = detachTiled();
      try {
        store.close({
          ...emptySnapshot(),
          analysis: stop || runningTiled ? CANCELLED : IDLE,
          disposed: true,
        });
      } finally {
        stopTiled?.();
        stop?.();
      }
    },
  };
}
