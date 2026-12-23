import type { SpectralController } from '@spectral/controller';
import { createPlotHandle, validateDisplay, type PlotDisplayOverrides, type PlotHandle } from './plot.js';
import { bindPlotPan, type PlotDragMode } from './pan.js';
import { bindPlotTap } from './tap.js';
export type { PlotDragMode } from './pan.js';
export { createPlotHandle } from './plot.js';
export type { PlotDisplayOverrides, PlotHandle, PlotHandleOptions, PlotKind, PlotSnapshot } from './plot.js';
import type { WaveformEnvelopeResult } from '@spectral/core';
import { extractWaveformEnvelope } from '@spectral/workers';
import {
  createSpectrogramRasterCache,
  drawSpectrogram,
  resizeCanvas,
  type SpectrogramRasterCacheSnapshot,
} from '@spectral/render-canvas';
import {
  bindCursorInteraction,
  bindSelectionInteraction,
  drawAnnotations,
  drawAxis,
  drawCursor,
  drawSelection,
  drawSelectionHandles,
  drawWaveform,
} from '@spectral/render-svg';
import {
  createAmplitudeTicks,
  createFrequencyTicks,
  createTimeTicks,
  createTiledSpectrogramModel,
  projectAnnotation,
  projectCursor,
  projectSelection,
  projectSelectionHandles,
  waveformFrameRange,
  type AxisZoom,
  type SelectionResizeHandle,
  type WaveformBarOptions,
} from '@spectral/visualization';

export interface ViewRenderSample {
  readonly kind: 'spectrogram' | 'waveform';
  /** JavaScript work in the scheduled draw callback, in milliseconds. */
  readonly durationMs: number;
  /** Content drawing time, in milliseconds. Zero when no content draw was performed. */
  readonly contentDurationMs: number;
  readonly contentDrawn: boolean;
  /** Whether a dense result, at least one tile, an overview, or a waveform envelope is available. */
  readonly hasData: boolean;
  /** Plot width and height in CSS pixels. */
  readonly width: number;
  readonly height: number;
  readonly devicePixelRatio: number;
  readonly rasterCache?: SpectrogramRasterCacheSnapshot;
}

/** Axis labels and ticks are visible by default. Hidden axes release their gutters. */
export interface PlotAxisVisibility {
  readonly time?: boolean;
  readonly vertical?: boolean;
  /** Retain both axis gutters to align plots with independently visible axes. */
  readonly reserveSpace?: boolean;
}

/** Local SVG waveform geometry. Bars have square corners by default. */
export type WaveformStyle = Pick<WaveformBarOptions, 'mode' | 'gapRatio' | 'minBarHeight' | 'borderRadius'>;

export interface SpectrogramViewerOptions {
  readonly viewId?: string;
  /** Local overrides; omitted values follow the shared controller. */
  readonly display?: PlotDisplayOverrides;
  readonly axes?: PlotAxisVisibility;
  readonly selectionMode?: 'time' | 'time-frequency';
  /** Select or pan with the primary pointer. Supplying a mode also enables middle-button panning. */
  readonly dragMode?: PlotDragMode;
  /** Zoom around the pointer with the wheel. Shift limits zoom to time, Alt to frequency. */
  readonly wheelZoom?: boolean;
  readonly onError?: (error: unknown) => void;
  readonly onRender?: (sample: ViewRenderSample) => void;
}
export interface WaveformViewerOptions {
  readonly viewId?: string;
  /** Local overrides; omitted values follow the shared controller. */
  readonly display?: PlotDisplayOverrides;
  readonly axes?: PlotAxisVisibility;
  readonly waveformStyle?: WaveformStyle;
  readonly selectionMode?: 'time';
  readonly dragMode?: PlotDragMode;
  /** Zoom the time axis around the pointer with the wheel. */
  readonly wheelZoom?: boolean;
  readonly onError?: (error: unknown) => void;
  readonly onRender?: (sample: ViewRenderSample) => void;
  readonly envelope?: WaveformEnvelopeResult;
  readonly loadEnvelope?: typeof extractWaveformEnvelope;
}
/**
 * Callable for backwards-compatible disposal. The plot is borrowed; call this function to dispose the viewer.
 * Viewer anatomy uses data-spectral-component="waveform-viewer" or "spectrogram-viewer", with parts
 * root, plot, surface, overlay, axes, time-axis, vertical-axis, selection, selection-preview, selection-handles,
 * cursor, playhead, annotations and loading. Existing classes and data-layer attributes are retained.
 */
export interface MountedViewer<Options> {
  (): void;
  readonly plot: PlotHandle;
  /** Replace the options without remounting. The view ID is fixed for the mount's lifetime. */
  setOptions(options: Options): void;
}
const ns = 'http://www.w3.org/2000/svg';

function mount(
  host: HTMLElement,
  controller: SpectralController,
  kind: 'spectrogram' | 'waveform',
  initialOptions: SpectrogramViewerOptions & {
    readonly envelope?: WaveformEnvelopeResult;
    readonly loadEnvelope?: typeof extractWaveformEnvelope;
    readonly waveformStyle?: WaveformStyle;
  },
): MountedViewer<
  SpectrogramViewerOptions & {
    readonly envelope?: WaveformEnvelopeResult;
    readonly loadEnvelope?: typeof extractWaveformEnvelope;
    readonly waveformStyle?: WaveformStyle;
  }
> {
  validateDisplay(initialOptions.display ?? {});
  let options = initialOptions;
  const doc = host.ownerDocument;
  const win = doc.defaultView!;
  const root = doc.createElement('div');
  root.className = 'spectral-viewer';
  root.dataset.spectralComponent = `${kind}-viewer`;
  root.dataset.spectralPart = 'root';
  Object.assign(root.style, { position: 'relative', width: '100%', height: '100%' });
  const plot = doc.createElement('div');
  plot.className = 'spectral-plot';
  plot.dataset.spectralComponent = `${kind}-viewer`;
  plot.dataset.spectralPart = 'plot';
  Object.assign(plot.style, { position: 'absolute', touchAction: 'none' });
  const surface = kind === 'spectrogram' ? doc.createElement('canvas') : doc.createElementNS(ns, 'svg');
  surface.setAttribute('class', kind === 'spectrogram' ? 'spectral-spectrogram-canvas' : 'spectral-waveform-svg');
  surface.setAttribute('data-spectral-component', `${kind}-viewer`);
  surface.setAttribute('data-spectral-part', 'surface');
  surface.setAttribute('role', 'img');
  surface.setAttribute('aria-label', kind === 'spectrogram' ? 'Spectrogram' : 'Waveform');
  Object.assign(surface.style, { display: 'block', width: '100%', height: '100%' });
  const loading = doc.createElement('span');
  loading.dataset.spectralComponent = `${kind}-viewer`;
  loading.dataset.spectralPart = 'loading';
  loading.textContent = kind === 'waveform' ? 'Preparing waveform…' : 'Analyzing audio…';
  loading.hidden = true;
  loading.setAttribute('aria-hidden', 'true');
  Object.assign(loading.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
  const overlay = doc.createElementNS(ns, 'svg');
  overlay.setAttribute('class', 'spectral-overlay');
  overlay.setAttribute('data-spectral-component', `${kind}-viewer`);
  overlay.setAttribute('data-spectral-part', 'overlay');
  Object.assign(overlay.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  });
  const selections = doc.createElementNS(ns, 'g');
  selections.setAttribute('data-layer', 'selections');
  const preview = doc.createElementNS(ns, 'g');
  preview.setAttribute('data-layer', 'preview');
  const selectionHandles = doc.createElementNS(ns, 'g');
  selectionHandles.setAttribute('data-layer', 'selection-handles');
  const cursor = doc.createElementNS(ns, 'g');
  cursor.setAttribute('data-layer', 'cursor');
  const annotations = doc.createElementNS(ns, 'g');
  annotations.setAttribute('data-layer', 'annotations');
  const playback = doc.createElementNS(ns, 'g');
  playback.setAttribute('data-layer', 'playback');
  const timeAxis = doc.createElementNS(ns, 'g');
  timeAxis.setAttribute('data-layer', 'time-axis');
  timeAxis.setAttribute('font-size', '10');
  const verticalAxis = doc.createElementNS(ns, 'g');
  verticalAxis.setAttribute('data-layer', 'vertical-axis');
  verticalAxis.setAttribute('font-size', '10');
  const applyAxisVisibility = () => {
    const timeVisible = options.axes?.time !== false;
    const verticalVisible = options.axes?.vertical !== false;
    const reserveSpace = options.axes?.reserveSpace === true;
    timeAxis.style.display = timeVisible ? '' : 'none';
    verticalAxis.style.display = verticalVisible ? '' : 'none';

    const blockPadding = 'var(--spectral-plot-padding-block, 10px)';
    const inlinePadding = 'var(--spectral-plot-padding-inline, 12px)';
    const bottom = timeVisible || reserveSpace ? 'var(--spectral-time-axis-gutter, 24px)' : blockPadding;
    const left = verticalVisible || reserveSpace ? 'var(--spectral-vertical-axis-gutter, 52px)' : inlinePadding;
    plot.style.inset = `${blockPadding} ${inlinePadding} ${bottom} ${left}`;
  };
  applyAxisVisibility();
  const axes = doc.createElementNS(ns, 'svg');
  axes.setAttribute('class', 'spectral-axes');
  axes.setAttribute('data-spectral-component', `${kind}-viewer`);
  axes.setAttribute('data-spectral-part', 'axes');
  axes.setAttribute('aria-hidden', 'true');
  Object.assign(axes.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
  for (const [part, element] of [
    ['selection', selections],
    ['selection-preview', preview],
    ['selection-handles', selectionHandles],
    ['cursor', cursor],
    ['annotations', annotations],
    ['playhead', playback],
    ['time-axis', timeAxis],
    ['vertical-axis', verticalAxis],
  ] as const) {
    element.setAttribute('data-spectral-component', `${kind}-viewer`);
    element.setAttribute('data-spectral-part', part);
  }
  axes.append(timeAxis, verticalAxis);
  overlay.append(annotations, selections, preview, playback, cursor, selectionHandles);
  plot.append(surface, overlay, loading);
  root.append(plot, axes);
  host.append(root);
  let stopped = false;
  const setBusy = (busy: boolean, hasData = false) => {
    if (root.getAttribute('aria-busy') !== String(busy)) {
      root.toggleAttribute('data-spectral-busy', busy);
      root.setAttribute('aria-busy', String(busy));
    }
    const hideLoading = !busy || hasData;
    if (loading.hidden !== hideLoading) loading.hidden = hideLoading;
  };
  let previous: readonly unknown[] = [];
  let envelopeKey: readonly unknown[] = [];
  let cachedEnvelope: WaveformEnvelopeResult | undefined;
  let overviewEnvelope: WaveformEnvelopeResult | undefined;
  let envelopeAbort: AbortController | undefined;
  let envelopeTimer: number | undefined;
  const cancelEnvelope = () => {
    if (envelopeTimer !== undefined) win.clearTimeout(envelopeTimer);
    envelopeTimer = undefined;
    envelopeAbort?.abort();
    envelopeAbort = undefined;
  };
  const rasterCache = kind === 'spectrogram' ? createSpectrogramRasterCache() : undefined;
  let rasterSource: unknown;
  let rasterAnalysis: unknown;
  let rasterViewport: ReturnType<SpectralController['getSnapshot']>['viewport'];
  let previewTimer: number | undefined;
  let overviewPreview = false;
  const cancelPreview = () => {
    if (previewTimer !== undefined) win.clearTimeout(previewTimer);
    previewTimer = undefined;
    overviewPreview = false;
  };
  let axisKey: readonly unknown[] = [];
  let ownedPreview: ReturnType<SpectralController['getSnapshot']>['selectionPreview'];
  const handle = createPlotHandle(plot, controller, kind, {
    viewId: options.viewId,
    display: options.display,
    onDraw: () => draw(),
  });
  const id = handle.viewId;
  const scales = () => handle.getSnapshot().scales;
  const schedule = () => handle.requestDraw();
  const pan = bindPlotPan(
    plot,
    controller,
    kind,
    () => options.dragMode,
    () => !!scales(),
    () => cancelWheel(),
  );
  const interaction = {
    element: plot,
    viewId: id,
    getScales: () => (pan.isDragging() ? undefined : scales()),
    getMode: () =>
      options.dragMode === 'pan' || pan.isDragging()
        ? undefined
        : (options.selectionMode ?? (kind === 'spectrogram' ? ('time-frequency' as const) : ('time' as const))),
    getResizeTarget: (pointer: PointerEvent) => {
      const target = pointer.target as Element | null;
      const hit = target?.closest?.('[data-spectral-part="selection-handle-hitbox"]');
      const selection = controller.getSnapshot().selections.at(-1);
      if (!hit || !selectionHandles.contains(hit) || !selection) return undefined;
      const time = hit.getAttribute('data-time-edge');
      const frequency = hit.getAttribute('data-frequency-edge');
      const handle: SelectionResizeHandle = {
        ...(time === 'min' || time === 'max' ? { time } : {}),
        ...(frequency === 'min' || frequency === 'max' ? { frequency } : {}),
      };
      return { selection, handle };
    },
  };
  const uncursor = bindCursorInteraction([interaction], (value) => {
    const s = controller.getSnapshot();
    if (!s.disposed && (value || s.cursor?.viewId === id)) controller.setCursor(value);
  });
  const unselection = bindSelectionInteraction([interaction], (event) => {
    const snapshot = controller.getSnapshot();
    if (snapshot.disposed || stopped) return;
    if (event.type === 'cancel' && (ownedPreview === undefined || snapshot.selectionPreview !== ownedPreview)) {
      ownedPreview = undefined;
      return;
    }
    if (event.type === 'commit' && event.originalSelection) {
      const index = snapshot.selections.indexOf(event.originalSelection);
      if (index >= 0) {
        controller.setSelections(
          snapshot.selections.map((selection, i) => (i === index ? event.selection : selection)),
        );
      } else if (snapshot.selectionPreview === ownedPreview) {
        controller.updateSelection({ type: 'cancel' });
      }
    } else if (event.type === 'clear' && snapshot.selections.length) {
      // Wait for a possible second tap before clearing the existing selection.
      tap.deferClear(() => {
        const current = controller.getSnapshot();
        if (!current.disposed && current.selections === snapshot.selections && !current.selectionPreview) {
          controller.updateSelection(event);
        }
      });
    } else controller.updateSelection(event);
    ownedPreview = event.type === 'preview' ? controller.getSnapshot().selectionPreview : undefined;
  });

  let wheelFrame: number | undefined;
  let wheelTime: AxisZoom | undefined;
  let wheelFrequency: AxisZoom | undefined;
  const cancelWheel = () => {
    if (wheelFrame !== undefined) win.cancelAnimationFrame(wheelFrame);
    wheelFrame = undefined;
    wheelTime = undefined;
    wheelFrequency = undefined;
  };
  const tap = bindPlotTap(plot, () => {
    const snapshot = controller.getSnapshot();
    if (snapshot.disposed || !scales()) return;

    cancelWheel();
    if (kind === 'waveform') controller.fitTime();
    else controller.resetViewport();
  });
  const accumulateZoom = (previous: AxisZoom | undefined, next: AxisZoom): AxisZoom => ({
    factor: Math.max(Math.exp(-2), Math.min(Math.exp(2), (previous?.factor ?? 1) * next.factor)),
    anchor: next.anchor,
  });
  const flushWheel = () => {
    wheelFrame = undefined;
    const time = wheelTime;
    const frequency = wheelFrequency;
    wheelTime = undefined;
    wheelFrequency = undefined;
    const snapshot = controller.getSnapshot();
    if (stopped || snapshot.disposed || snapshot.selectionPreview) return;

    try {
      controller.zoom({ time, frequency });
    } catch (error) {
      // Repeated zooming eventually reaches an unrepresentable viewport span.
      if (!(error instanceof RangeError)) throw error;
    }
  };
  const onWheel = (event: WheelEvent) => {
    const snapshot = controller.getSnapshot();
    if (
      snapshot.disposed ||
      snapshot.selectionPreview ||
      event.buttons !== 0 ||
      !scales() ||
      event.deltaY === 0 ||
      !Number.isFinite(event.deltaY)
    )
      return;

    const bounds = plot.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const units =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? bounds.height
          : 1;
    const factor = Math.exp(Math.max(-1, Math.min(1, (-event.deltaY * units) / 300)));
    const time = { factor, anchor: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) };
    const frequency = { factor, anchor: Math.max(0, Math.min(1, (bounds.bottom - event.clientY) / bounds.height)) };

    event.preventDefault();
    if (kind === 'waveform' || event.shiftKey || !event.altKey) wheelTime = accumulateZoom(wheelTime, time);
    if (kind === 'spectrogram' && !event.shiftKey) wheelFrequency = accumulateZoom(wheelFrequency, frequency);
    if (wheelFrame === undefined) wheelFrame = win.requestAnimationFrame(flushWheel);
  };
  const applyWheelZoom = () => {
    if (options.wheelZoom) plot.addEventListener('wheel', onWheel, { passive: false });
    else {
      plot.removeEventListener('wheel', onWheel);
      cancelWheel();
    }
  };
  applyWheelZoom();

  const draw = () => {
    if (stopped) return;
    const onRender = options.onRender;
    const start = onRender ? win.performance.now() : 0;
    let contentDurationMs = 0;
    let contentDrawn = false;
    let hasData = false;
    let width = 0;
    let height = 0;
    let ratio = 1;
    try {
      const view = handle.getSnapshot();
      const s = view.controller;
      ({ width, height, devicePixelRatio: ratio } = view);
      const tiledModel = s.tiled?.model;
      const spectrogram = tiledModel ?? s.spectrogram;
      if (rasterCache) {
        const analysis = tiledModel?.metadata ?? s.spectrogram;
        if (rasterSource !== s.source || rasterAnalysis !== analysis) {
          rasterCache.clear();
          rasterSource = s.source;
          rasterAnalysis = analysis;
          rasterViewport = undefined;
          cancelPreview();
        }
        if (options.wheelZoom && tiledModel?.overview && rasterViewport && s.viewport !== rasterViewport) {
          cancelPreview();
          overviewPreview = true;
          previewTimer = win.setTimeout(() => {
            cancelPreview();
            schedule();
          }, 100);
        }
        rasterViewport = s.viewport;
      }
      const useOverviewPreview = overviewPreview && !!tiledModel?.overview && !tiledModel.overviewActive;
      const displayOverview = tiledModel?.overviewActive || useOverviewPreview;
      hasData =
        !s.disposed &&
        (kind === 'spectrogram'
          ? s.tiled
            ? s.tiled.model.tiles.length > 0 || !!s.tiled.model.overview
            : !!s.spectrogram
          : !!s.timeRange && view.channelIndex !== undefined && !!cachedEnvelope);
      const key =
        kind === 'spectrogram'
          ? [
              s.disposed,
              s.source,
              tiledModel?.metadata ?? s.spectrogram,
              displayOverview,
              tiledModel?.overview?.framesPerBucket,
              ...(tiledModel?.overview?.channels ?? []),
              // Progress snapshots recreate tile wrappers even when the displayed buffers are unchanged.
              ...(tiledModel && !displayOverview
                ? tiledModel.tiles.flatMap((tile) => [tile.startFrame, tile.result])
                : []),
              s.viewportModel,
              s.viewport,
              view.channelIndex,
              view.intensity,
              view.colorMap,
              width,
              height,
              ratio,
            ]
          : [
              s.disposed,
              s.source,
              s.timeRange?.min,
              s.timeRange?.max,
              view.channelIndex,
              view.waveformAmplitudeLimit,
              options.waveformStyle?.mode,
              options.waveformStyle?.gapRatio,
              options.waveformStyle?.minBarHeight,
              options.waveformStyle?.borderRadius,
              options.envelope,
              options.loadEnvelope,
              cachedEnvelope,
              overviewEnvelope,
              width,
              height,
            ];
      if (key.length !== previous.length || key.some((value, i) => value !== previous[i])) {
        previous = key;
        const contentStart = onRender ? win.performance.now() : 0;
        if (kind === 'spectrogram') {
          const canvas = surface as HTMLCanvasElement;
          resizeCanvas(canvas, { cssWidth: width, cssHeight: height, devicePixelRatio: ratio });
          const context = canvas.getContext('2d');
          if (context) {
            if (hasData && spectrogram && view.intensity && view.channelIndex !== undefined) {
              const model =
                useOverviewPreview && tiledModel
                  ? createTiledSpectrogramModel(tiledModel.metadata, tiledModel.time.count, [], {
                      overview: tiledModel.overview,
                      preferOverview: true,
                    })
                  : spectrogram;
              drawSpectrogram(context, {
                model,
                viewportModel: s.viewportModel,
                viewport: s.viewport,
                channelIndex: view.channelIndex,
                intensity: view.intensity,
                colorMap: view.colorMap,
                rasterCache,
              });
              contentDrawn = true;
            } else {
              context.clearRect(0, 0, canvas.width, canvas.height);
            }
          }
        } else {
          const svg = surface as SVGSVGElement;
          if (s.disposed || !s.source || !s.timeRange || view.channelIndex === undefined || width <= 0 || height <= 0) {
            cancelEnvelope();
            envelopeKey = [];
            cachedEnvelope = undefined;
            overviewEnvelope = undefined;
            svg.replaceChildren();
          }
          if (!s.disposed && s.timeRange && view.channelIndex !== undefined && width > 0 && height > 0) {
            const source = s.source;
            const range = source && 'channels' in source ? waveformFrameRange(source, s.timeRange) : undefined;
            const count = range ? Math.max(1, Math.floor(width / 4)) : 2048;
            const nextKey = [source, range?.startFrame, range?.endFrame, count, options.envelope, options.loadEnvelope];
            if (nextKey.some((value, i) => value !== envelopeKey[i])) {
              cancelEnvelope();
              const sameInput =
                source === envelopeKey[0] &&
                options.envelope === envelopeKey[4] &&
                options.loadEnvelope === envelopeKey[5];
              envelopeKey = nextKey;
              if (!sameInput) {
                cachedEnvelope = options.envelope;
                overviewEnvelope = undefined;
              }
              // Sequential sources may already be consumed by an analysis job. The default
              // waveform loader requires a separate range-readable source or in-memory PCM.
              if (
                !options.envelope &&
                source &&
                (options.loadEnvelope || 'channels' in source || (source.seekable && source.frameCount !== null))
              ) {
                const request = () => {
                  envelopeTimer = undefined;
                  if (stopped || envelopeKey !== nextKey) return;
                  const abort = new AbortController();
                  envelopeAbort = abort;
                  const isCurrent = () => {
                    const current = controller.getSnapshot();
                    const bounds = plot.getBoundingClientRect();
                    if (
                      stopped ||
                      envelopeKey !== nextKey ||
                      abort.signal.aborted ||
                      current.disposed ||
                      current.source !== source ||
                      !current.timeRange ||
                      bounds.width <= 0 ||
                      bounds.height <= 0
                    )
                      return false;
                    const currentRange =
                      'channels' in source ? waveformFrameRange(source, current.timeRange) : undefined;
                    return (
                      currentRange?.startFrame === range?.startFrame &&
                      currentRange?.endFrame === range?.endFrame &&
                      (!range || Math.max(1, Math.floor(bounds.width / 4)) === count)
                    );
                  };
                  void (options.loadEnvelope ?? extractWaveformEnvelope)(
                    source,
                    { ...range, bucketCount: count },
                    { signal: abort.signal },
                  )
                    .then((result) => {
                      if (!isCurrent()) return;
                      cachedEnvelope = result;
                      if (result.startFrame === 0 && result.endFrame === result.sourceFrameCount)
                        overviewEnvelope = result;
                    })
                    .catch((error: unknown) => {
                      if (!isCurrent()) return;
                      if (options.onError) options.onError(error);
                      else if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
                      else console.error(error);
                    })
                    .finally(() => {
                      if (envelopeAbort !== abort) return;
                      envelopeAbort = undefined;
                      schedule();
                    });
                };
                // Reproject available data immediately and refine only when navigation settles.
                if (cachedEnvelope || overviewEnvelope) envelopeTimer = win.setTimeout(request, 80);
                else request();
              }
            }
            const covers = (envelope: WaveformEnvelopeResult) =>
              envelope.startFrame / envelope.sampleRate <= s.timeRange!.min &&
              envelope.endFrame / envelope.sampleRate >=
                Math.min(s.timeRange!.max, envelope.sourceFrameCount / envelope.sampleRate);
            const envelope =
              cachedEnvelope && covers(cachedEnvelope) ? cachedEnvelope : (overviewEnvelope ?? cachedEnvelope);
            hasData = !!envelope;
            if (envelope) {
              drawWaveform(svg, {
                ...options.waveformStyle,
                borderRadius: options.waveformStyle?.borderRadius ?? 0,
                envelope,
                timeSeconds: s.timeRange,
                width,
                height,
                channelIndex: view.channelIndex,
                amplitudeLimit: view.waveformAmplitudeLimit,
              });
              contentDrawn = true;
            } else svg.replaceChildren();
          }
        }
        if (onRender && contentDrawn) contentDurationMs = win.performance.now() - contentStart;
      }
      setBusy(
        !s.disposed &&
          (kind === 'spectrogram'
            ? s.analysis.status === 'running'
            : envelopeAbort !== undefined || envelopeTimer !== undefined),
        hasData,
      );
      overlay.setAttribute('viewBox', `0 0 ${width} ${height}`);
      const current = scales();
      selections.replaceChildren();
      if (!current) {
        preview.replaceChildren();
        selectionHandles.replaceChildren();
        cursor.replaceChildren();
        annotations.replaceChildren();
        playback.replaceChildren();
        timeAxis.replaceChildren();
        verticalAxis.replaceChildren();
        axisKey = [];
        return;
      }
      const vertical = { start: 0, end: height };
      const committed = s.selectionPreview ? s.selections.slice(0, -1) : s.selections;
      for (const selection of committed) {
        const g = doc.createElementNS(ns, 'g');
        drawSelection(g, projectSelection(selection, current, vertical));
        selections.append(g);
      }
      drawSelection(preview, projectSelection(s.selectionPreview, current, vertical));
      const activeSelection = s.selectionPreview ?? s.selections.at(-1);
      if (options.dragMode === 'pan' || pan.isDragging()) selectionHandles.replaceChildren();
      else
        drawSelectionHandles(
          selectionHandles,
          projectSelection(activeSelection, current, vertical),
          projectSelectionHandles(activeSelection, current, vertical),
        );
      drawCursor(cursor, {
        projection: projectCursor(s.cursor, id, current),
        time: { start: 0, end: width },
        vertical,
      });
      const projections = s.sourceId
        ? s.annotations.flatMap((annotation) => {
            const projected = projectAnnotation(annotation, {
              source: s.sourceId!,
              channelIndex: view.channelIndex,
              scales: current,
              vertical,
            });
            return projected ? [projected] : [];
          })
        : [];
      drawAnnotations(annotations, projections);
      playback.replaceChildren();
      if (
        (s.playback.playing || s.playback.timeSeconds > 0) &&
        s.playback.timeSeconds >= current.time.domain.min &&
        s.playback.timeSeconds <= current.time.domain.max
      ) {
        const line = doc.createElementNS(ns, 'line');
        const x = String(current.time.toPosition(s.playback.timeSeconds));
        line.setAttribute('x1', x);
        line.setAttribute('x2', x);
        line.setAttribute('y1', '0');
        line.setAttribute('y2', String(height));
        line.setAttribute('stroke', 'currentColor');
        playback.append(line);
      }
      const nextAxisKey = [
        width,
        height,
        s.viewportModel,
        s.viewport,
        s.timeRange?.min,
        s.timeRange?.max,
        view.waveformAmplitudeLimit,
        s.display.viewportOptions.frequencyScale,
      ];
      if (nextAxisKey.some((value, i) => value !== axisKey[i])) {
        axisKey = nextAxisKey;
        const bounds = root.getBoundingClientRect();
        const plotBounds = plot.getBoundingClientRect();
        const transform = `translate(${plotBounds.left - bounds.left} ${plotBounds.top - bounds.top})`;
        axes.setAttribute('viewBox', `0 0 ${bounds.width} ${bounds.height}`);
        timeAxis.setAttribute('transform', transform);
        verticalAxis.setAttribute('transform', transform);
        drawAxis(timeAxis, {
          range: { start: 0, end: width },
          ticks: createTimeTicks(current.time),
          side: 'bottom',
          offset: height,
          tickLength: 4,
          labelGap: 3,
        });
        const frequency = 'frequency' in current ? current.frequency : undefined;
        const axisScale = frequency ?? view.amplitudeScale!;
        const ticks = frequency
          ? createFrequencyTicks(frequency, s.display.viewportOptions.frequencyScale)
          : createAmplitudeTicks(axisScale);
        drawAxis(verticalAxis, { range: vertical, ticks, side: 'left', offset: 0, tickLength: 4, labelGap: 3 });
      }
    } catch (error) {
      setBusy(false);
      if (options.onError) options.onError(error);
      else if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
      else console.error(error);
    } finally {
      if (onRender) {
        const durationMs = win.performance.now() - start;
        try {
          onRender({
            kind,
            durationMs,
            contentDurationMs,
            contentDrawn,
            hasData,
            width,
            height,
            devicePixelRatio: ratio,
            rasterCache: rasterCache?.getSnapshot(),
          });
        } catch {
          // Observers must not interfere with rendering.
        }
      }
    }
  };
  const dispose = () => {
    if (stopped) return;
    const snapshot = controller.getSnapshot();
    if (!snapshot.disposed && ownedPreview !== undefined && snapshot.selectionPreview === ownedPreview) {
      controller.updateSelection({ type: 'cancel' });
    }
    stopped = true;
    rasterCache?.clear();
    cancelPreview();
    cancelEnvelope();
    uncursor();
    unselection();
    pan.dispose();
    tap.dispose();
    plot.removeEventListener('wheel', onWheel);
    cancelWheel();
    handle.dispose();
    root.remove();
  };
  return Object.assign(dispose, {
    plot: handle,
    setOptions(next: typeof options) {
      if (stopped) throw new Error('Viewer is disposed');
      if (next.viewId !== undefined && next.viewId !== id) throw new Error('A mounted view ID cannot change');
      validateDisplay(next.display ?? {});
      if (options.envelope !== next.envelope || options.loadEnvelope !== next.loadEnvelope) {
        cancelEnvelope();
        envelopeKey = [];
        cachedEnvelope = undefined;
        overviewEnvelope = undefined;
      }
      options = next;
      pan.updateMode();
      applyAxisVisibility();
      applyWheelZoom();
      if (!options.wheelZoom) cancelPreview();
      handle.setDisplay(options.display ?? {});
      schedule();
    },
  });
}
export function mountSpectrogram(
  host: HTMLElement,
  controller: SpectralController,
  options: SpectrogramViewerOptions = {},
): MountedViewer<SpectrogramViewerOptions> {
  return mount(host, controller, 'spectrogram', options);
}
export function mountWaveform(
  host: HTMLElement,
  controller: SpectralController,
  options: WaveformViewerOptions = {},
): MountedViewer<WaveformViewerOptions> {
  return mount(host, controller, 'waveform', options);
}
