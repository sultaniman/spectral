import type { SpectralController } from '@spectral/controller';
import type { PlotKind } from './plot.js';

export type PlotDragMode = 'select' | 'pan';

/** Panning uses fractions of the current view, so linear and logarithmic axes move alike. */
export function bindPlotPan(
  plot: HTMLElement,
  controller: SpectralController,
  kind: PlotKind,
  getMode: () => PlotDragMode | undefined,
  canStart: () => boolean,
  onStart: () => void,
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
    if (plot.hasPointerCapture(active.pointerId)) plot.releasePointerCapture(active.pointerId);
  }

  function down(event: PointerEvent) {
    const primaryPan = event.button === 0 && mode === 'pan';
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
    onStart();
  }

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

  function up(event: PointerEvent) {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    move(event);
    finish(true);
  }

  function cancel(event: PointerEvent) {
    if (gesture?.pointerId === event.pointerId) finish(false);
  }

  function key(event: KeyboardEvent) {
    if (gesture && event.key === 'Escape') {
      event.preventDefault();
      finish(false);
    }
  }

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
