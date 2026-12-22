import type { SpectralController } from '@spectral/controller';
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
  drawWaveform,
} from '@spectral/render-svg';
import {
  createAmplitudeTicks,
  createFrequencyTicks,
  createLinearScale,
  createTimeTicks,
  projectAnnotation,
  projectCursor,
  projectSelection,
  waveformFrameRange,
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

export interface SpectrogramViewerOptions {
  readonly viewId?: string;
  readonly selectionMode?: 'time' | 'time-frequency';
  readonly onError?: (error: unknown) => void;
  readonly onRender?: (sample: ViewRenderSample) => void;
}
export interface WaveformViewerOptions {
  readonly viewId?: string;
  readonly selectionMode?: 'time';
  readonly onError?: (error: unknown) => void;
  readonly onRender?: (sample: ViewRenderSample) => void;
  readonly envelope?: WaveformEnvelopeResult;
  readonly loadEnvelope?: typeof extractWaveformEnvelope;
}
let nextId = 0;
const ns = 'http://www.w3.org/2000/svg';

function mount(
  host: HTMLElement,
  controller: SpectralController,
  kind: 'spectrogram' | 'waveform',
  options: SpectrogramViewerOptions & {
    readonly envelope?: WaveformEnvelopeResult;
    readonly loadEnvelope?: typeof extractWaveformEnvelope;
  },
): () => void {
  const doc = host.ownerDocument;
  const win = doc.defaultView!;
  const id = options.viewId ?? `spectral-view-${++nextId}`;
  const root = doc.createElement('div');
  root.className = 'spectral-viewer';
  Object.assign(root.style, { position: 'relative', width: '100%', height: '100%' });
  const plot = doc.createElement('div');
  plot.className = 'spectral-plot';
  // Keep tick labels outside the interactive data rectangle. Both viewers use the same margins.
  Object.assign(plot.style, { position: 'absolute', inset: '10px 12px 24px 52px', touchAction: 'none' });
  const surface = kind === 'spectrogram' ? doc.createElement('canvas') : doc.createElementNS(ns, 'svg');
  surface.setAttribute('class', kind === 'spectrogram' ? 'spectral-spectrogram-canvas' : 'spectral-waveform-svg');
  surface.setAttribute('role', 'img');
  surface.setAttribute('aria-label', kind === 'spectrogram' ? 'Spectrogram' : 'Waveform');
  Object.assign(surface.style, { display: 'block', width: '100%', height: '100%' });
  const overlay = doc.createElementNS(ns, 'svg');
  overlay.setAttribute('class', 'spectral-overlay');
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
  const axes = doc.createElementNS(ns, 'svg');
  axes.setAttribute('class', 'spectral-axes');
  axes.setAttribute('aria-hidden', 'true');
  Object.assign(axes.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
  axes.append(timeAxis, verticalAxis);
  overlay.append(annotations, selections, preview, playback, cursor);
  plot.append(surface, overlay);
  root.append(plot, axes);
  host.append(root);
  let stopped = false;
  let frame = 0;
  let previous: readonly unknown[] = [];
  let envelopeKey: readonly unknown[] = [];
  let cachedEnvelope: WaveformEnvelopeResult | undefined;
  let envelopeAbort: AbortController | undefined;
  const rasterCache = kind === 'spectrogram' ? createSpectrogramRasterCache() : undefined;
  let rasterSource: unknown;
  let rasterAnalysis: unknown;
  let axisKey: readonly unknown[] = [];
  let ownedPreview: ReturnType<SpectralController['getSnapshot']>['selectionPreview'];
  const scales = () => {
    const s = controller.getSnapshot();
    const { width, height } = plot.getBoundingClientRect();
    if (s.disposed || !s.timeRange || width <= 0 || height <= 0) return undefined;
    if (kind === 'spectrogram') {
      if (!s.viewportModel || !s.viewport) return undefined;
      return s.viewportModel.scales(s.viewport, {
        time: { start: 0, end: width },
        frequency: { start: height, end: 0 },
      });
    }
    return { time: createLinearScale(s.timeRange, { start: 0, end: width }) };
  };
  const interaction = {
    element: plot,
    viewId: id,
    getScales: scales,
    getMode: () => options.selectionMode ?? (kind === 'spectrogram' ? ('time-frequency' as const) : ('time' as const)),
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
    controller.updateSelection(event);
    ownedPreview = event.type === 'preview' ? controller.getSnapshot().selectionPreview : undefined;
  });
  const draw = () => {
    frame = 0;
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
      const s = controller.getSnapshot();
      ({ width, height } = plot.getBoundingClientRect());
      ratio = win.devicePixelRatio || 1;
      const tiledModel = s.tiled?.model;
      const spectrogram = tiledModel ?? s.spectrogram;
      if (rasterCache) {
        const analysis = tiledModel?.metadata ?? s.spectrogram;
        if (rasterSource !== s.source || rasterAnalysis !== analysis) {
          rasterCache.clear();
          rasterSource = s.source;
          rasterAnalysis = analysis;
        }
      }
      hasData =
        !s.disposed &&
        (kind === 'spectrogram'
          ? s.tiled
            ? s.tiled.model.tiles.length > 0 || !!s.tiled.model.overview
            : !!s.spectrogram
          : !!s.timeRange && s.channelIndex !== undefined && !!cachedEnvelope);
      const key =
        kind === 'spectrogram'
          ? [
              s.disposed,
              s.source,
              tiledModel?.metadata ?? s.spectrogram,
              tiledModel?.overviewActive,
              tiledModel?.overview?.framesPerBucket,
              ...(tiledModel?.overview?.channels ?? []),
              // Progress snapshots recreate tile wrappers even when the displayed buffers are unchanged.
              ...(tiledModel && !tiledModel.overviewActive
                ? tiledModel.tiles.flatMap((tile) => [tile.startFrame, tile.result])
                : []),
              s.viewportModel,
              s.viewport,
              s.channelIndex,
              s.display.intensity,
              s.display.colorMap,
              width,
              height,
              ratio,
            ]
          : [
              s.disposed,
              s.source,
              s.timeRange?.min,
              s.timeRange?.max,
              s.channelIndex,
              s.display.waveformAmplitudeLimit,
              options.envelope,
              cachedEnvelope,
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
            if (hasData && spectrogram && s.display.intensity && s.channelIndex !== undefined) {
              drawSpectrogram(context, {
                model: spectrogram,
                viewportModel: s.viewportModel,
                viewport: s.viewport,
                channelIndex: s.channelIndex,
                intensity: s.display.intensity,
                colorMap: s.display.colorMap,
                rasterCache,
              });
              contentDrawn = true;
            } else {
              context.clearRect(0, 0, canvas.width, canvas.height);
            }
          }
        } else {
          const svg = surface as SVGSVGElement;
          svg.replaceChildren();
          if (s.disposed || !s.source || !s.timeRange || s.channelIndex === undefined || width <= 0 || height <= 0) {
            envelopeAbort?.abort();
            envelopeAbort = undefined;
            envelopeKey = [];
            cachedEnvelope = undefined;
          }
          if (!s.disposed && s.timeRange && s.channelIndex !== undefined && width > 0 && height > 0) {
            const source = s.source;
            const range = source && 'channels' in source ? waveformFrameRange(source, s.timeRange) : undefined;
            const count = range ? Math.max(1, Math.floor(width / 4)) : 2048;
            const nextKey = [source, range?.startFrame, range?.endFrame, count, options.envelope];
            if (nextKey.some((value, i) => value !== envelopeKey[i])) {
              envelopeAbort?.abort();
              envelopeAbort = undefined;
              envelopeKey = nextKey;
              cachedEnvelope = options.envelope;
              // Sequential sources may already be consumed by an analysis job. The default
              // waveform loader requires a separate range-readable source or in-memory PCM.
              if (
                !options.envelope &&
                source &&
                (options.loadEnvelope || 'channels' in source || (source.seekable && source.frameCount !== null))
              ) {
                const abort = new AbortController();
                envelopeAbort = abort;
                const isCurrent = () => {
                  const current = controller.getSnapshot();
                  const bounds = plot.getBoundingClientRect();
                  if (
                    stopped ||
                    abort.signal.aborted ||
                    current.disposed ||
                    current.source !== source ||
                    !current.timeRange ||
                    bounds.width <= 0 ||
                    bounds.height <= 0
                  )
                    return false;
                  const currentRange = 'channels' in source ? waveformFrameRange(source, current.timeRange) : undefined;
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
                    schedule();
                  })
                  .catch((error: unknown) => {
                    if (!isCurrent()) return;
                    if (options.onError) options.onError(error);
                    else if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
                    else console.error(error);
                  });
              }
            }
            const envelope = cachedEnvelope;
            hasData = !!envelope;
            if (envelope) {
              drawWaveform(svg, {
                envelope,
                timeSeconds: s.timeRange,
                width,
                height,
                channelIndex: s.channelIndex,
                amplitudeLimit: s.display.waveformAmplitudeLimit,
              });
              contentDrawn = true;
            }
          }
        }
        if (onRender && contentDrawn) contentDurationMs = win.performance.now() - contentStart;
      }
      overlay.setAttribute('viewBox', `0 0 ${width} ${height}`);
      const current = scales();
      selections.replaceChildren();
      if (!current) {
        preview.replaceChildren();
        cursor.replaceChildren();
        annotations.replaceChildren();
        playback.replaceChildren();
        timeAxis.replaceChildren();
        verticalAxis.replaceChildren();
        axisKey = [];
        return;
      }
      const vertical = { start: 0, end: height };
      for (const selection of s.selections) {
        const g = doc.createElementNS(ns, 'g');
        drawSelection(g, projectSelection(selection, current, vertical));
        selections.append(g);
      }
      drawSelection(preview, projectSelection(s.selectionPreview, current, vertical));
      drawCursor(cursor, {
        projection: projectCursor(s.cursor, id, current),
        time: { start: 0, end: width },
        vertical,
      });
      const projections = s.sourceId
        ? s.annotations.flatMap((annotation) => {
            const projected = projectAnnotation(annotation, {
              source: s.sourceId!,
              channelIndex: s.channelIndex,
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
        s.display.waveformAmplitudeLimit,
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
        const axisScale =
          frequency ??
          createLinearScale(
            { min: -s.display.waveformAmplitudeLimit, max: s.display.waveformAmplitudeLimit },
            { start: height, end: 0 },
          );
        const ticks = frequency
          ? createFrequencyTicks(frequency, s.display.viewportOptions.frequencyScale)
          : createAmplitudeTicks(axisScale);
        drawAxis(verticalAxis, { range: vertical, ticks, side: 'left', offset: 0, tickLength: 4, labelGap: 3 });
      }
    } catch (error) {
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
  const schedule = () => {
    if (!stopped && !frame) frame = win.requestAnimationFrame(draw);
  };
  const unsubscribe = controller.getSnapshot().disposed ? () => {} : controller.subscribe(schedule);
  const observer = new ResizeObserver(schedule);
  observer.observe(plot);
  win.addEventListener('resize', schedule);
  schedule();
  return () => {
    if (stopped) return;
    const snapshot = controller.getSnapshot();
    if (!snapshot.disposed && ownedPreview !== undefined && snapshot.selectionPreview === ownedPreview) {
      controller.updateSelection({ type: 'cancel' });
    }
    stopped = true;
    rasterCache?.clear();
    envelopeAbort?.abort();
    uncursor();
    unselection();
    unsubscribe();
    observer.disconnect();
    win.removeEventListener('resize', schedule);
    if (frame) win.cancelAnimationFrame(frame);
    root.remove();
  };
}
export function mountSpectrogram(
  host: HTMLElement,
  controller: SpectralController,
  options: SpectrogramViewerOptions = {},
): () => void {
  return mount(host, controller, 'spectrogram', options);
}
export function mountWaveform(
  host: HTMLElement,
  controller: SpectralController,
  options: WaveformViewerOptions = {},
): () => void {
  return mount(host, controller, 'waveform', options);
}
