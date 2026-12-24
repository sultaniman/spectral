/** Tracks plot geometry, local display overrides, and scheduled draws. */

import type { ControllerSnapshot, SpectralController } from '@spectrals/controller';
import {
  createLinearScale,
  type ColorMap,
  type CoordinateScale,
  type CursorScales,
  type IntensityMapper,
  type NumericRange,
} from '@spectrals/visualization';

/** Distinguish waveform and spectrogram plots. */
export type PlotKind = 'waveform' | 'spectrogram';

/** Overrides are local to this plot. Omitted values follow the controller. */
export interface PlotDisplayOverrides {
  readonly channelIndex?: number;
  readonly waveformAmplitudeLimit?: number;
  /** Borrowed immutable mappings; replace their identity when their contents change. */
  readonly colorMap?: ColorMap;
  readonly intensity?: IntensityMapper;
}

/** Describe current geometry, display, and shared controller state for a plot. */
export interface PlotSnapshot {
  readonly viewId: string;
  readonly kind: PlotKind;
  readonly controller: ControllerSnapshot;
  readonly sourceId: string | undefined;
  readonly timeRange: NumericRange | undefined;
  readonly width: number;
  readonly height: number;
  readonly devicePixelRatio: number;
  readonly scales: CursorScales | undefined;
  /** Waveform amplitude mapped from bottom to top in plot pixels. */
  readonly amplitudeScale: CoordinateScale | undefined;
  /** Undefined when the locally selected channel is unavailable in the current source. */
  readonly channelIndex: number | undefined;
  readonly waveformAmplitudeLimit: number;
  readonly colorMap: ColorMap;
  readonly intensity: IntensityMapper | undefined;
}

/** Expose plot snapshots, display updates, draw scheduling, and disposal. */
export interface PlotHandle {
  readonly viewId: string;
  getSnapshot(): PlotSnapshot;
  subscribe(listener: () => void): () => void;
  setDisplay(overrides: PlotDisplayOverrides): void;
  requestDraw(): void;
  dispose(): void;
}

/** Configure plot identity, local display, and draw callback. */
export interface PlotHandleOptions {
  readonly viewId?: string;
  readonly display?: PlotDisplayOverrides;
  /** Runs at most once per animation frame, after geometry is refreshed. */
  readonly onDraw?: () => void;
}

let nextId = 0;

/** Borrow the element and controller. Disposal removes observers and scheduled work, not the element. */
export function createPlotHandle(
  element: HTMLElement,
  controller: SpectralController,
  kind: PlotKind,
  options: PlotHandleOptions = {},
): PlotHandle {
  const win = element.ownerDocument.defaultView!;
  const viewId = options.viewId ?? `spectral-view-${++nextId}`;
  const listeners = new Set<() => void>();
  let display = validateDisplay(options.display ?? {});
  let stopped = false;
  let frame = 0;
  let snapshot: PlotSnapshot;
  let snapshotDisplay: PlotDisplayOverrides | undefined;
  let { width, height } = element.getBoundingClientRect();
  let devicePixelRatio = win.devicePixelRatio || 1;
  let scaleKey: readonly unknown[] = [];
  let scales: CursorScales | undefined;
  let amplitudeScale: CoordinateScale | undefined;

  const refresh = () => {
    const state = controller.getSnapshot();
    if (
      snapshot &&
      snapshot.controller === state &&
      snapshot.width === width &&
      snapshot.height === height &&
      snapshot.devicePixelRatio === devicePixelRatio &&
      snapshotDisplay === display
    )
      return false;

    const sourceCount = state.source
      ? 'channels' in state.source
        ? state.source.channels.length
        : state.source.channelCount
      : undefined;
    const spectralCount =
      state.tiled?.model.channelCount ?? state.spectrogram?.channelCount;
    const count =
      kind === 'waveform'
        ? (sourceCount ?? spectralCount)
        : (spectralCount ?? sourceCount);
    const requestedChannel = display.channelIndex ?? state.channelIndex;
    const channelIndex =
      requestedChannel !== undefined && count !== undefined && requestedChannel < count
        ? requestedChannel
        : undefined;
    const amplitudeLimit =
      display.waveformAmplitudeLimit ?? state.display.waveformAmplitudeLimit;
    const nextScaleKey = [
      state.disposed,
      state.timeRange?.min,
      state.timeRange?.max,
      kind === 'spectrogram' ? state.viewportModel : undefined,
      kind === 'spectrogram' ? state.viewport : undefined,
      width,
      height,
      kind === 'waveform' ? amplitudeLimit : undefined,
    ];
    if (nextScaleKey.some((value, index) => value !== scaleKey[index])) {
      scaleKey = nextScaleKey;
      scales = undefined;
      amplitudeScale = undefined;
      if (!state.disposed && state.timeRange && width > 0 && height > 0) {
        if (kind === 'spectrogram') {
          if (state.viewportModel && state.viewport) {
            scales = state.viewportModel.scales(state.viewport, {
              time: { start: 0, end: width },
              frequency: { start: height, end: 0 },
            });
          }
        } else {
          scales = { time: createLinearScale(state.timeRange, { start: 0, end: width }) };
          amplitudeScale = createLinearScale(
            { min: -amplitudeLimit, max: amplitudeLimit },
            { start: height, end: 0 },
          );
        }
      }
    }

    const intensity = display.intensity ?? state.display.intensity;
    const quantity = state.tiled?.model.metadata.quantity ?? state.result?.quantity;
    snapshot = Object.freeze({
      viewId,
      kind,
      controller: state,
      sourceId: state.sourceId,
      timeRange: state.timeRange,
      width,
      height,
      devicePixelRatio,
      scales,
      amplitudeScale,
      channelIndex,
      waveformAmplitudeLimit: amplitudeLimit,
      colorMap: display.colorMap ?? state.display.colorMap,
      intensity:
        intensity?.options.mode === 'decibels' &&
        quantity !== undefined &&
        intensity.options.sourceQuantity !== quantity
          ? undefined
          : intensity,
    });
    snapshotDisplay = display;
    return true;
  };
  const notify = () => {
    for (const listener of listeners) {
      try {
        listener();
      } catch (error) {
        if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
        else console.error(error);
      }
    }
  };
  const requestDraw = () => {
    if (!stopped && !frame)
      frame = win.requestAnimationFrame(() => {
        frame = 0;
        if (stopped) return;
        ({ width, height } = element.getBoundingClientRect());
        devicePixelRatio = win.devicePixelRatio || 1;
        if (refresh()) notify();
        options.onDraw?.();
      });
  };
  const changed = () => {
    if (stopped) return;
    if (refresh()) notify();
    requestDraw();
  };
  refresh();
  const unsubscribe = controller.getSnapshot().disposed
    ? () => {}
    : controller.subscribe(changed);
  const observer = new ResizeObserver(requestDraw);
  observer.observe(element);
  win.addEventListener('resize', requestDraw);
  requestDraw();

  return {
    viewId,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (stopped) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setDisplay(overrides) {
      if (stopped) throw new Error('Plot is disposed');
      display = validateDisplay(overrides);
      changed();
    },
    requestDraw,
    dispose() {
      if (stopped) return;
      stopped = true;
      unsubscribe();
      observer.disconnect();
      win.removeEventListener('resize', requestDraw);
      if (frame) win.cancelAnimationFrame(frame);
      listeners.clear();
    },
  };
}

/** Validate and snapshot local display overrides. */
export function validateDisplay(display: PlotDisplayOverrides): PlotDisplayOverrides {
  if (
    display.channelIndex !== undefined &&
    (!Number.isSafeInteger(display.channelIndex) || display.channelIndex < 0)
  ) {
    throw new RangeError('channelIndex must be a nonnegative integer');
  }

  if (
    display.waveformAmplitudeLimit !== undefined &&
    (!Number.isFinite(display.waveformAmplitudeLimit) ||
      display.waveformAmplitudeLimit <= 0)
  ) {
    throw new RangeError('waveformAmplitudeLimit must be positive and finite');
  }

  return { ...display };
}
