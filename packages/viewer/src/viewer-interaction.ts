/** Connects plot pointer gestures to shared cursor and selection state. */

import type { Annotation, AnnotationRegion } from '@spectrals/annotations';
import type { ControllerSnapshot, SpectralController } from '@spectrals/controller';
import {
  bindCursorInteraction,
  bindSelectionInteraction,
  type SelectionPlot,
  type SelectionResizeTarget,
} from '@spectrals/render-svg';
import {
  annotationSelection,
  cursorFromPosition,
  type AxisZoom,
  type Selection,
  type SelectionBounds,
  type SelectionResizeHandle,
} from '@spectrals/visualization';
import { bindPlotPan, type PlotDragMode } from './pan.js';
import type { PlotHandle, PlotKind } from './plot.js';
import { moveAnnotationRegion, moveSelection } from './region-move.js';
import { bindPlotTap } from './tap.js';

const wheelLineHeightPx = 16;
const wheelPixelsPerZoomExponent = 300;

/** A captured geometry edit for one annotation, independent of playback selections. */
export interface AnnotationRegionUpdate {
  /** Start, zero or more previews, then a terminal commit, cancel, or stationary tap. */
  readonly type: 'start' | 'preview' | 'commit' | 'cancel' | 'tap';
  readonly annotationId: string;
  readonly viewId: string;
  /** Physical annotation coordinates, preserving region kind and channel. */
  readonly region: AnnotationRegion;
}

/** Geometry updates from a resize gesture. */
export type AnnotationResizeUpdate = AnnotationRegionUpdate;

/** Opt in to selecting and editing annotations. The host owns annotation edits. */
export interface AnnotationInteractionOptions {
  /** Select the annotation hit by a stationary plot tap. */
  readonly onSelect: (id: string, viewId: string) => void;
  /** Preview an interval resize and let the host commit, cancel, or edit the resulting draft. */
  readonly onResize: (event: AnnotationResizeUpdate) => void;
  /** Preview a body drag and let the host commit or cancel the resulting draft. */
  readonly onMove?: (event: AnnotationRegionUpdate) => void;
}

/** Wheel zoom can require Ctrl or Meta so ordinary wheel input can scroll the page. */
export type PlotWheelZoom = boolean | 'modifier';

interface InteractionOptions {
  readonly dragMode?: PlotDragMode;
  readonly selectionMode?: 'time' | 'time-frequency';
  readonly wheelZoom?: PlotWheelZoom;
  readonly annotationInteraction?: AnnotationInteractionOptions;
  readonly onTimeTap?: (timeSeconds: number) => void;
  readonly onPlayheadScrub?: (timeSeconds: number) => void;
}

/** Translate a handle hit box into physical edges. */
function resizeHandle(hit: Element): SelectionResizeHandle {
  const time = hit.getAttribute('data-time-edge');
  const frequency = hit.getAttribute('data-frequency-edge');
  return {
    ...(time === 'min' || time === 'max' ? { time } : {}),
    ...(frequency === 'min' || frequency === 'max' ? { frequency } : {}),
  };
}

/** Keep the annotation kind and channel when converting a resized selection. */
function resizedRegion(region: AnnotationRegion, selection: Selection): AnnotationRegion {
  switch (region.kind) {
    case 'time-point':
      return region;
    case 'time-range':
      return { ...region, timeSeconds: selection.timeSeconds };
    case 'frequency-range':
      return { ...region, frequencyHz: selection.frequencyHz ?? region.frequencyHz };
    case 'time-frequency':
      return {
        ...region,
        timeSeconds: selection.timeSeconds,
        frequencyHz: selection.frequencyHz ?? region.frequencyHz,
      };
  }
}

/** Full physical source bounds for region gestures, independent of display scale. */
function sourceBounds(snapshot: ControllerSnapshot): SelectionBounds {
  const duration = snapshot.sourceDurationSeconds;
  const sampleRate = snapshot.source?.sampleRate;
  return {
    timeSeconds:
      duration !== undefined && duration > 0
        ? { min: 0, max: duration }
        : snapshot.viewportModel?.bounds.timeSeconds,
    frequencyHz:
      sampleRate !== undefined && sampleRate > 0
        ? { min: 0, max: sampleRate / 2 }
        : snapshot.viewportModel?.bounds.frequencyHz,
  };
}

/** Distinguish source replacements from ordinary controller updates, including result-only plots. */
function sameSource(a: ControllerSnapshot, b: ControllerSnapshot): boolean {
  return (
    a.source === b.source &&
    a.sourceId === b.sourceId &&
    (a.source !== undefined || a.result === b.result)
  );
}

/** Bind selection, cursor, and navigation gestures to a plot. */
export function createViewerInteraction(
  plot: HTMLElement,
  selectionBody: SVGRectElement,
  selectionHandles: SVGGElement,
  annotationHandles: SVGGElement,
  controller: SpectralController,
  kind: PlotKind,
  handle: PlotHandle,
  getOptions: () => InteractionOptions,
) {
  const win = plot.ownerDocument.defaultView!;
  let stopped = false;
  let editingAnnotation = false;
  let ownedPreview: ReturnType<SpectralController['getSnapshot']>['selectionPreview'];
  const id = handle.viewId;
  const scales = () => handle.getSnapshot().scales;
  const pan = bindPlotPan(
    plot,
    controller,
    kind,
    () => getOptions().dragMode,
    () => !!scales(),
    (event) => {
      cancelWheel();
      if (event.ctrlKey || event.metaKey) tap.reset();
    },
  );
  const annotationFor = (target: Element | null): Annotation | undefined => {
    const item = target?.closest('[data-annotation-id]');
    const annotationId = item?.getAttribute('data-annotation-id');
    if (!item || !plot.contains(item) || !annotationId) return undefined;

    const snapshot = controller.getSnapshot();
    return snapshot.annotationPreview?.id === annotationId
      ? snapshot.annotationPreview
      : snapshot.annotations.find((annotation) => annotation.id === annotationId);
  };
  const annotationResizeTarget = (
    pointer: PointerEvent,
  ): SelectionResizeTarget | undefined => {
    const options = getOptions().annotationInteraction;
    const hit = (pointer.target as Element | null)?.closest?.(
      '[data-spectral-part="annotation-handle-hitbox"]',
    );
    if (!options || !hit || !annotationHandles.contains(hit)) return undefined;

    const annotation = annotationFor(hit);
    const view = handle.getSnapshot();
    if (!annotation || !view.scales || !view.sourceId) return undefined;

    const selection = annotationSelection(annotation, {
      source: view.sourceId,
      channelIndex: view.channelIndex,
      scales: view.scales,
      vertical: { start: 0, end: view.height },
    });
    if (!selection) return undefined;

    const region = annotation.region;
    let started = false;
    return {
      selection,
      handle: resizeHandle(hit),
      bounds: sourceBounds(view.controller),
      onTap() {
        editingAnnotation = false;
        options.onResize({
          type: 'tap',
          annotationId: annotation.id,
          viewId: id,
          region,
        });
      },
      onChange(event) {
        if (!started) {
          started = true;
          editingAnnotation = true;
          cancelWheel();
          tap.reset();
          options.onResize({
            type: 'start',
            annotationId: annotation.id,
            viewId: id,
            region,
          });
        } else if (event.type === 'preview') {
          options.onResize({
            type: 'preview',
            annotationId: annotation.id,
            viewId: id,
            region: event.selection ? resizedRegion(region, event.selection) : region,
          });
        } else {
          editingAnnotation = false;
          const commit = event.type === 'commit';
          options.onResize({
            type: commit ? 'commit' : 'cancel',
            annotationId: annotation.id,
            viewId: id,
            region: commit ? resizedRegion(region, event.selection) : region,
          });
        }
      },
    };
  };
  const annotationDragAction: NonNullable<SelectionPlot['getDragAction']> = (
    pointer,
    anchor,
  ) => {
    const onMove = getOptions().annotationInteraction?.onMove;
    if (!onMove) return undefined;

    const annotation = annotationFor(pointer.target as Element | null);
    const snapshot = controller.getSnapshot();
    if (!annotation || annotation.source !== snapshot.sourceId) return undefined;

    const { id: annotationId, region } = annotation;
    const bounds = sourceBounds(snapshot);
    let started = false;
    return (event) => {
      if (event.type === 'cancel') {
        if (started) {
          editingAnnotation = false;
          onMove({ type: 'cancel', annotationId, viewId: id, region });
        }

        return;
      }

      if (!started) {
        started = true;
        editingAnnotation = true;
        cancelWheel();
        tap.reset();
        onMove({ type: 'start', annotationId, viewId: id, region });
      }

      if (event.type === 'commit') editingAnnotation = false;

      onMove({
        type: event.type,
        annotationId,
        viewId: id,
        region: moveAnnotationRegion(region, anchor, event.focus, bounds),
      });
    };
  };
  const playheadDragAction: NonNullable<SelectionPlot['getDragAction']> = () => {
    let frame: number | undefined;
    let target: number | undefined;
    const seek = () => {
      frame = undefined;
      if (target !== undefined) getOptions().onPlayheadScrub?.(target);
    };

    return (event) => {
      if (event.type !== 'preview' && frame !== undefined) {
        win.cancelAnimationFrame(frame);
        frame = undefined;
      }
      if (event.type === 'cancel') return;

      if (target === undefined) {
        cancelWheel();
        tap.reset();
      }

      target = event.focus.timeSeconds;
      if (event.type === 'commit') seek();
      else if (frame === undefined) frame = win.requestAnimationFrame(seek);
    };
  };
  const interaction: SelectionPlot = {
    element: plot,
    viewId: id,
    getScales: () => (pan.isDragging() ? undefined : scales()),
    getMode: () =>
      getOptions().dragMode === 'pan' || pan.isDragging()
        ? undefined
        : (getOptions().selectionMode ??
          (kind === 'spectrogram' ? ('time-frequency' as const) : ('time' as const))),
    getBounds: () => {
      const duration = controller.getSnapshot().sourceDurationSeconds;
      return duration !== undefined && duration > 0
        ? { timeSeconds: { min: 0, max: duration } }
        : undefined;
    },
    getResizeTarget: (pointer: PointerEvent) => {
      const annotationTarget = annotationResizeTarget(pointer);
      if (annotationTarget) return annotationTarget;

      const target = pointer.target as Element | null;
      const hit = target?.closest?.('[data-spectral-part="selection-handle-hitbox"]');
      const selection = controller.getSnapshot().selections.at(-1);
      if (!hit || !selectionHandles.contains(hit) || !selection) return undefined;

      return { selection, handle: resizeHandle(hit) };
    },
    getDragAction(pointer, anchor) {
      const target = pointer.target as Element | null;
      if (
        getOptions().onPlayheadScrub &&
        target?.getAttribute('data-spectral-part') === 'playhead-hitbox'
      ) {
        return playheadDragAction(pointer, anchor);
      }
      if (pointer.target !== selectionBody) return annotationDragAction(pointer, anchor);

      const snapshot = controller.getSnapshot();
      const selection = snapshot.selections.at(-1);
      if (!selection || snapshot.selectionPreview) return undefined;

      const bounds = sourceBounds(snapshot);
      let started = false;
      return (event) => {
        const current = controller.getSnapshot();
        if (event.type === 'cancel' || !current.selections.includes(selection)) {
          onSelection({ type: 'cancel', viewId: id });
          return;
        }

        if (current.selectionPreview && current.selectionPreview !== ownedPreview) return;

        if (!started) {
          started = true;
          cancelWheel();
          tap.reset();
        }

        const moved = moveSelection(selection, anchor, event.focus, bounds);
        onSelection(
          event.type === 'commit'
            ? {
                type: 'commit',
                viewId: id,
                selection: moved,
                originalSelection: selection,
              }
            : { type: 'preview', viewId: id, selection: moved },
        );
      };
    },
    getTapAction: (pointer: PointerEvent) => {
      const { annotationInteraction, onTimeTap } = getOptions();
      const annotation =
        annotationInteraction && annotationFor(pointer.target as Element | null);
      if (annotationInteraction && annotation) {
        return () => {
          tap.reset();
          annotationInteraction.onSelect(annotation.id, id);
        };
      }

      if (
        kind !== 'waveform' ||
        !onTimeTap ||
        pointer.ctrlKey ||
        pointer.metaKey ||
        pointer.shiftKey ||
        pointer.altKey
      ) {
        return undefined;
      }

      const { width, scales: viewScales } = handle.getSnapshot();
      const bounds = plot.getBoundingClientRect();
      if (!viewScales || bounds.width <= 0) return undefined;

      const x = ((pointer.clientX - bounds.left) / bounds.width) * width;
      const cursor = cursorFromPosition(id, viewScales, { x, y: 0 });
      if (!cursor) return undefined;

      return () => {
        const { selections } = controller.getSnapshot();
        tap.deferSingleTap(() => {
          const current = controller.getSnapshot();
          if (current.selections === selections && !current.selectionPreview) {
            getOptions().onTimeTap?.(cursor.timeSeconds);
          }
        });
      };
    },
  };
  const uncursor = bindCursorInteraction([interaction], (value) => {
    const s = controller.getSnapshot();
    if (!s.disposed && (value || s.cursor?.viewId === id)) controller.setCursor(value);
  });
  const onSelection: Parameters<typeof bindSelectionInteraction>[1] = (event) => {
    const snapshot = controller.getSnapshot();
    if (snapshot.disposed || stopped) return;

    if (
      event.type === 'cancel' &&
      (ownedPreview === undefined || snapshot.selectionPreview !== ownedPreview)
    ) {
      ownedPreview = undefined;
      return;
    }

    if (event.type === 'commit' && event.originalSelection) {
      const index = snapshot.selections.indexOf(event.originalSelection);
      if (index >= 0) {
        controller.setSelections(
          snapshot.selections.map((selection, i) =>
            i === index ? event.selection : selection,
          ),
        );
      } else if (snapshot.selectionPreview === ownedPreview) {
        controller.updateSelection({ type: 'cancel' });
      }
    } else if (event.type === 'clear' && snapshot.selections.length) {
      // Wait for a possible second tap before clearing the existing selection.
      tap.deferSingleTap(() => {
        const current = controller.getSnapshot();
        if (
          !current.disposed &&
          sameSource(current, snapshot) &&
          current.selections === snapshot.selections &&
          !current.selectionPreview
        ) {
          controller.updateSelection(event);
        }
      });
    } else controller.updateSelection(event);

    ownedPreview =
      event.type === 'preview' ? controller.getSnapshot().selectionPreview : undefined;
  };

  let unselection = bindSelectionInteraction([interaction], onSelection);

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
    factor: Math.max(
      Math.exp(-2),
      Math.min(Math.exp(2), (previous?.factor ?? 1) * next.factor),
    ),
    anchor: next.anchor,
  });
  const flushWheel = () => {
    wheelFrame = undefined;

    const time = wheelTime;
    const frequency = wheelFrequency;

    wheelTime = undefined;
    wheelFrequency = undefined;

    const snapshot = controller.getSnapshot();
    if (stopped || snapshot.disposed || snapshot.selectionPreview || editingAnnotation)
      return;

    try {
      controller.zoom({ time, frequency });
    } catch (error) {
      // Repeated zooming eventually reaches an unrepresentable viewport span.
      if (!(error instanceof RangeError)) throw error;
    }
  };

  const onWheel = (event: WheelEvent) => {
    if (getOptions().wheelZoom === 'modifier' && !event.ctrlKey && !event.metaKey) return;

    const snapshot = controller.getSnapshot();
    if (
      snapshot.disposed ||
      snapshot.selectionPreview ||
      editingAnnotation ||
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
        ? wheelLineHeightPx
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? bounds.height
          : 1;

    const exponent = (-event.deltaY * units) / wheelPixelsPerZoomExponent;
    const factor = Math.exp(Math.max(-1, Math.min(1, exponent)));

    const time = {
      factor,
      anchor: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
    };

    const frequency = {
      factor,
      anchor: Math.max(0, Math.min(1, (bounds.bottom - event.clientY) / bounds.height)),
    };

    event.preventDefault();

    if (kind === 'waveform' || event.shiftKey || !event.altKey)
      wheelTime = accumulateZoom(wheelTime, time);

    if (kind === 'spectrogram' && !event.shiftKey)
      wheelFrequency = accumulateZoom(wheelFrequency, frequency);

    if (wheelFrame === undefined) wheelFrame = win.requestAnimationFrame(flushWheel);
  };

  const applyWheelZoom = () => {
    if (getOptions().wheelZoom)
      plot.addEventListener('wheel', onWheel, { passive: false });
    else {
      plot.removeEventListener('wheel', onWheel);
      cancelWheel();
    }
  };

  applyWheelZoom();

  let sourceSnapshot = controller.getSnapshot();
  const onControllerChange = () => {
    const current = controller.getSnapshot();
    if (!sameSource(sourceSnapshot, current) || current.disposed) {
      sourceSnapshot = current;
      cancelWheel();
      pan.cancel();
      tap.reset();
      unselection();

      if (!current.disposed && !stopped)
        unselection = bindSelectionInteraction([interaction], onSelection);
    }
  };

  const unsubscribe = sourceSnapshot.disposed
    ? () => {}
    : controller.subscribe(onControllerChange);

  return {
    isDragging: pan.isDragging,
    updateOptions() {
      pan.updateMode();
      if (
        editingAnnotation &&
        (!getOptions().annotationInteraction || getOptions().dragMode === 'pan')
      ) {
        unselection();
        unselection = bindSelectionInteraction([interaction], onSelection);
      }

      applyWheelZoom();
    },
    dispose() {
      if (stopped) return;

      const snapshot = controller.getSnapshot();
      if (
        !snapshot.disposed &&
        ownedPreview !== undefined &&
        snapshot.selectionPreview === ownedPreview
      ) {
        controller.updateSelection({ type: 'cancel' });
      }

      stopped = true;

      unsubscribe();
      uncursor();
      unselection();
      pan.dispose();
      tap.dispose();
      plot.removeEventListener('wheel', onWheel);
      cancelWheel();
    },
  };
}
