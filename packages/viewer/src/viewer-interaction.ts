/** Connects plot pointer gestures to shared cursor and selection state. */

import type { ControllerSnapshot, SpectralController } from '@spectral/controller';
import { bindCursorInteraction, bindSelectionInteraction } from '@spectral/render-svg';
import type { AxisZoom, SelectionResizeHandle } from '@spectral/visualization';
import { bindPlotPan, type PlotDragMode } from './pan.js';
import type { PlotHandle, PlotKind } from './plot.js';
import { bindPlotTap } from './tap.js';

interface InteractionOptions {
  readonly dragMode?: PlotDragMode;
  readonly selectionMode?: 'time' | 'time-frequency';
  readonly wheelZoom?: boolean;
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
  selectionHandles: SVGGElement,
  controller: SpectralController,
  kind: PlotKind,
  handle: PlotHandle,
  getOptions: () => InteractionOptions,
) {
  const win = plot.ownerDocument.defaultView!;
  let stopped = false;
  let ownedPreview: ReturnType<SpectralController['getSnapshot']>['selectionPreview'];
  const id = handle.viewId;
  const scales = () => handle.getSnapshot().scales;
  const pan = bindPlotPan(
    plot,
    controller,
    kind,
    () => getOptions().dragMode,
    () => !!scales(),
    () => cancelWheel(),
  );
  const interaction = {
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
      tap.deferClear(() => {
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
