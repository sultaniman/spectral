/** Translates captured pointer gestures into selection events. */

import {
  createSelection,
  resizeSelection,
  selectionPointFromPosition,
  type Selection,
  type SelectionBounds,
  type SelectionMode,
  type SelectionPoint,
  type SelectionResizeHandle,
} from '@spectrals/visualization';
import type { CursorPlot } from './cursor.js';
import { plotPosition, validatePlots } from './plot-pointer.js';

/** A cursor plot with selection mode, bounds, and optional resize hit testing. */
export interface SelectionPlot extends CursorPlot {
  /** Return undefined while another tool owns the primary pointer. */
  readonly getMode: () => SelectionMode | undefined;
  /** Source-coordinate limits, captured at the start of the drag. */
  readonly getBounds?: () => SelectionBounds | undefined;
  /** Resolve a resize handle under the primary pointer, when the plot supplies one. */
  readonly getResizeTarget?: (pointer: PointerEvent) => SelectionResizeTarget | undefined;
  /** Capture a custom drag action for the plot position under the primary pointer. */
  readonly getDragAction?: (
    pointer: PointerEvent,
    anchor: SelectionPoint,
  ) => ((event: SelectionDragEvent) => void) | undefined;
  /** Capture an action for a stationary primary-pointer tap without intercepting drag selection. */
  readonly getTapAction?: (pointer: PointerEvent) => (() => void) | undefined;
}

type SelectionDragEvent =
  | { readonly type: 'preview' | 'commit'; readonly focus: SelectionPoint }
  | { readonly type: 'cancel' };

/** Existing selection and the edge or corner being dragged. */
export interface SelectionResizeTarget {
  readonly selection: Selection;
  readonly handle: SelectionResizeHandle;
  readonly bounds?: SelectionBounds;
  /** Handle a resize independently of the plot's ordinary selection changes. */
  readonly onChange?: (event: SelectionInteractionEvent) => void;
  /** Complete a stationary handle tap without emitting a resize cancellation. */
  readonly onTap?: () => void;
}

/** Preview, commit, clear, or cancel event emitted by a pointer gesture. */
export type SelectionInteractionEvent =
  | {
      readonly type: 'preview';
      readonly viewId: string;
      readonly selection: Selection | undefined;
    }
  | {
      readonly type: 'commit';
      readonly viewId: string;
      readonly selection: Selection;
      readonly originalSelection?: Selection;
    }
  | { readonly type: 'clear' | 'cancel'; readonly viewId: string };

const DEFAULT_MIN_DRAG_DISTANCE = 3;

interface Gesture {
  readonly plot: SelectionPlot;
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly anchor: SelectionPoint;
  readonly mode: SelectionMode;
  readonly bounds: SelectionBounds | undefined;
  readonly resize?: SelectionResizeTarget & {
    readonly offsetX: number;
    readonly offsetY: number;
  };
  readonly drag?: (event: SelectionDragEvent) => void;
  readonly tap?: () => void;
  crossed: boolean;
}

/**
 * Bind a captured primary-pointer gesture. The caller owns preview and committed selection state.
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/lostpointercapture_event
 */
export function bindSelectionInteraction(
  plots: readonly SelectionPlot[],
  onChange: (event: SelectionInteractionEvent) => void,
  options?: { readonly minDragDistance?: number },
): () => void {
  validatePlots(plots);

  const threshold = options?.minDragDistance ?? DEFAULT_MIN_DRAG_DISTANCE;
  if (!Number.isFinite(threshold) || threshold < 0)
    throw new RangeError('Invalid minimum drag distance');

  let gesture: Gesture | undefined;
  const finish = (event?: SelectionInteractionEvent): void => {
    const current = gesture;
    if (!current) return;

    gesture = undefined;
    current.plot.element.removeAttribute('data-spectral-resize-active');
    if (current.plot.element.hasPointerCapture(current.pointerId)) {
      current.plot.element.releasePointerCapture(current.pointerId);
    }

    if (event) {
      if (current.drag) current.drag({ type: 'cancel' });
      else (current.resize?.onChange ?? onChange)(event);
    }
  };
  const listeners = plots.map((plot) => {
    const down = (event: Event): void => {
      const pointer = event as PointerEvent;
      if (gesture || !pointer.isPrimary || pointer.button !== 0) return;

      const mode = plot.getMode();
      const scales = plot.getScales();
      if (
        (mode !== 'time' && mode !== 'time-frequency') ||
        !scales ||
        (mode === 'time-frequency' && !scales.frequency)
      ) {
        return;
      }

      const position = plotPosition(plot.element, scales, pointer, false);
      const anchor = position && selectionPointFromPosition(scales, position, mode);
      if (!anchor || !position) return;

      // Preserve the grab offset so a handle does not jump to the pointer on drag.
      const target = plot.getResizeTarget?.(pointer);
      const resize = target && {
        ...target,
        offsetX: target.handle.time
          ? scales.time.toPosition(target.selection.timeSeconds[target.handle.time]) -
            position.x
          : 0,
        offsetY:
          target.handle.frequency && target.selection.frequencyHz && scales.frequency
            ? scales.frequency.toPosition(
                target.selection.frequencyHz[target.handle.frequency],
              ) - position.y
            : 0,
      };

      const sourceBounds = target?.bounds ?? plot.getBounds?.();
      const bounds = sourceBounds && {
        ...(sourceBounds.timeSeconds !== undefined && {
          timeSeconds: { ...sourceBounds.timeSeconds },
        }),
        ...(sourceBounds.frequencyHz !== undefined && {
          frequencyHz: { ...sourceBounds.frequencyHz },
        }),
      };

      try {
        // Validate the captured bounds before acquiring the pointer; this initial range is empty.
        createSelection(anchor, anchor, mode, bounds);
      } catch (error) {
        if (error instanceof RangeError) return;

        throw error;
      }

      try {
        plot.element.setPointerCapture(pointer.pointerId);
      } catch {
        return;
      }

      const drag = resize ? undefined : plot.getDragAction?.(pointer, anchor);
      pointer.preventDefault();
      gesture = {
        plot,
        pointerId: pointer.pointerId,
        startX: pointer.clientX,
        startY: pointer.clientY,
        anchor,
        mode,
        bounds,
        resize,
        drag,
        tap: resize ? undefined : plot.getTapAction?.(pointer),
        crossed: false,
      };
      if (resize) {
        const { time, frequency } = resize.handle;
        const cursor =
          time && frequency
            ? time === frequency
              ? 'nesw-resize'
              : 'nwse-resize'
            : time
              ? 'ew-resize'
              : 'ns-resize';
        plot.element.setAttribute('data-spectral-resize-active', cursor);
      }

      if (!drag) {
        (resize?.onChange ?? onChange)({
          type: 'preview',
          viewId: plot.viewId,
          selection: undefined,
        });
      }
    };
    const update = (event: Event, final: boolean): void => {
      const pointer = event as PointerEvent;
      const current = gesture;
      if (!current || current.plot !== plot || current.pointerId !== pointer.pointerId)
        return;

      const scales = plot.getScales();
      const focusMode = current.resize
        ? current.resize.handle.frequency
          ? 'time-frequency'
          : 'time'
        : current.mode;
      if (
        !scales ||
        (focusMode === 'time-frequency' && !scales.frequency) ||
        plot.getMode() !== current.mode
      ) {
        finish({ type: 'cancel', viewId: plot.viewId });
        return;
      }

      const position = plotPosition(plot.element, scales, pointer, true);
      const focus =
        position &&
        selectionPointFromPosition(
          scales,
          {
            x: position.x + (current.resize?.offsetX ?? 0),
            y: position.y + (current.resize?.offsetY ?? 0),
          },
          focusMode,
        );
      if (!focus) {
        finish({ type: 'cancel', viewId: plot.viewId });
        return;
      }

      // Measure the threshold in client pixels even when plot coordinates are scaled.
      current.crossed ||=
        Math.hypot(pointer.clientX - current.startX, pointer.clientY - current.startY) >
        threshold;
      if (!current.crossed) {
        if (final) {
          if (current.resize?.onTap) {
            finish();
            current.resize.onTap();
          } else {
            const event = {
              type: current.resize || current.tap ? 'cancel' : 'clear',
              viewId: plot.viewId,
            } as const;
            finish(current.drag ? undefined : event);
            if (current.drag && !current.tap) onChange(event);

            current.tap?.();
          }
        }

        return;
      }

      if (current.drag) {
        if (final) finish();

        current.drag({ type: final ? 'commit' : 'preview', focus });
        return;
      }

      const selection = current.resize
        ? resizeSelection(
            current.resize.selection,
            current.resize.handle,
            focus,
            current.bounds,
          )
        : createSelection(current.anchor, focus, current.mode, current.bounds);
      if (final) {
        finish(
          selection
            ? {
                type: 'commit',
                viewId: plot.viewId,
                selection,
                ...(current.resize && { originalSelection: current.resize.selection }),
              }
            : { type: 'cancel', viewId: plot.viewId },
        );
      } else {
        (current.resize?.onChange ?? onChange)({
          type: 'preview',
          viewId: plot.viewId,
          selection,
        });
      }
    };
    const move = (event: Event): void => update(event, false);
    const up = (event: Event): void => update(event, true);
    const cancel = (event: Event): void => {
      if (
        gesture?.plot === plot &&
        gesture.pointerId === (event as PointerEvent).pointerId
      ) {
        finish({ type: 'cancel', viewId: plot.viewId });
      }
    };
    const key = (event: Event): void => {
      if ((event as KeyboardEvent).key === 'Escape' && gesture?.plot === plot) {
        event.preventDefault();
        // A custom drag or resize owns Escape until its pointer has been released.
        if (gesture.drag || gesture.resize?.onChange) event.stopImmediatePropagation();

        finish({ type: 'cancel', viewId: plot.viewId });
      }
    };
    const document = plot.element.ownerDocument;

    plot.element.addEventListener('pointerdown', down);
    plot.element.addEventListener('pointermove', move);
    plot.element.addEventListener('pointerup', up);
    plot.element.addEventListener('pointercancel', cancel);
    plot.element.addEventListener('lostpointercapture', cancel);
    document.addEventListener('keydown', key, true);
    return { plot, document, down, move, up, cancel, key };
  });

  let disposed = false;
  return () => {
    if (disposed) return;

    disposed = true;

    for (const { plot, document, down, move, up, cancel, key } of listeners) {
      plot.element.removeEventListener('pointerdown', down);
      plot.element.removeEventListener('pointermove', move);
      plot.element.removeEventListener('pointerup', up);
      plot.element.removeEventListener('pointercancel', cancel);
      plot.element.removeEventListener('lostpointercapture', cancel);
      document.removeEventListener('keydown', key, true);
    }

    if (gesture) finish({ type: 'cancel', viewId: gesture.plot.viewId });
  };
}
