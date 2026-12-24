/** Binds pointer-driven plot panning to shared navigation. */

import type { SpectralController } from '@spectrals/controller';
import type { PlotKind } from './plot.js';

/** Choose primary-pointer selection (Ctrl or Meta temporarily pans) or panning. */
export type PlotDragMode = 'select' | 'pan';

/** Panning uses fractions of the current view, so linear and logarithmic axes move alike. */
export function bindPlotPan(
  plot: HTMLElement,
  controller: SpectralController,
  kind: PlotKind,
  getMode: () => PlotDragMode | undefined,
  canStart: () => boolean,
  onStart: (event: PointerEvent) => void,
) {
  const win = plot.ownerDocument.defaultView!;
  let mode = getMode();
  let gesture:
    | {
        pointerId: number;
        x: number;
        y: number;
        source: ReturnType<SpectralController['getSnapshot']>['source'];
        sourceId: string | undefined;
        result: ReturnType<SpectralController['getSnapshot']>['result'];
      }
    | undefined;
  let frame: number | undefined;
  let time = 0;
  let frequency = 0;

  /** Apply accumulated pan fractions if the gesture still targets the current source. */
  function flush() {
    frame = undefined;
    const snapshot = controller.getSnapshot();
    const changes = { time, ...(kind === 'spectrogram' ? { frequency } : {}) };
    time = 0;
    frequency = 0;
    if (
      !gesture ||
      snapshot.disposed ||
      snapshot.source !== gesture.source ||
      snapshot.sourceId !== gesture.sourceId ||
      (!snapshot.source && snapshot.result !== gesture.result)
    )
      return;
    if (changes.time !== 0 || changes.frequency) controller.pan(changes);
  }

  /** Finish a gesture, optionally applying pending movement, and release pointer capture. */
  function finish(commit: boolean) {
    const active = gesture;
    if (!active) return;
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    frame = undefined;
    if (commit) flush();
    gesture = undefined;
    time = 0;
    frequency = 0;
    delete plot.dataset.spectralPanning;
    if (plot.hasPointerCapture(active.pointerId))
      plot.releasePointerCapture(active.pointerId);
  }

  /** Start an eligible pan gesture and capture its pointer. */
  function down(event: PointerEvent) {
    const primaryPan =
      event.button === 0 &&
      (mode === 'pan' || (mode === 'select' && (event.ctrlKey || event.metaKey)));
    const middlePan = event.button === 1 && mode !== undefined;
    if (gesture || !event.isPrimary || (!primaryPan && !middlePan) || !canStart()) return;
    const snapshot = controller.getSnapshot();
    if (snapshot.disposed || !snapshot.timeRange || snapshot.selectionPreview) return;

    try {
      plot.setPointerCapture(event.pointerId);
    } catch {
      return;
    }

    event.preventDefault();
    gesture = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      source: snapshot.source,
      sourceId: snapshot.sourceId,
      result: snapshot.result,
    };
    plot.dataset.spectralPanning = 'true';
    onStart(event);
  }

  /** Accumulate pointer movement and schedule one pan update per frame. */
  function move(event: PointerEvent) {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const bounds = plot.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    time -= (event.clientX - gesture.x) / bounds.width;
    frequency += (event.clientY - gesture.y) / bounds.height;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    if (frame === undefined) frame = win.requestAnimationFrame(flush);
  }

  /** Apply final pointer movement and commit the pan. */
  function up(event: PointerEvent) {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    move(event);
    finish(true);
  }

  /** Discard pending movement when pointer capture or the gesture is cancelled. */
  function cancel(event: PointerEvent) {
    if (gesture?.pointerId === event.pointerId) finish(false);
  }

  /** Cancel an active pan when Escape is pressed. */
  function key(event: KeyboardEvent) {
    if (gesture && event.key === 'Escape') {
      event.preventDefault();
      finish(false);
    }
  }

  /** Suppress middle-click browser behavior while panning is enabled. */
  function auxclick(event: MouseEvent) {
    if (mode !== undefined && event.button === 1) event.preventDefault();
  }

  plot.dataset.spectralDragMode = mode ?? 'select';
  plot.addEventListener('pointerdown', down);
  plot.addEventListener('pointermove', move);
  plot.addEventListener('pointerup', up);
  plot.addEventListener('pointercancel', cancel);
  plot.addEventListener('lostpointercapture', cancel);
  plot.addEventListener('auxclick', auxclick);
  plot.ownerDocument.addEventListener('keydown', key);

  return {
    isDragging: () => gesture !== undefined,
    cancel: () => finish(false),
    updateMode() {
      const next = getMode();
      if (next === mode) return;
      finish(false);
      mode = next;
      plot.dataset.spectralDragMode = mode ?? 'select';
    },
    dispose() {
      finish(false);
      plot.removeEventListener('pointerdown', down);
      plot.removeEventListener('pointermove', move);
      plot.removeEventListener('pointerup', up);
      plot.removeEventListener('pointercancel', cancel);
      plot.removeEventListener('lostpointercapture', cancel);
      plot.removeEventListener('auxclick', auxclick);
      plot.ownerDocument.removeEventListener('keydown', key);
    },
  };
}
