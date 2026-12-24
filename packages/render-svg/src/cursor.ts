/** Draws cursor overlays and binds shared pointer tracking. */

import {
  cursorFromPosition,
  type Cursor,
  type CursorProjection,
  type CursorScales,
  type PositionRange,
} from '@spectrals/visualization';
import { createSvgLine } from './svg.js';
import { plotPosition, validatePlots } from './plot-pointer.js';

/** Cursor projection and bounds for a dedicated SVG overlay. */
export interface DrawCursorOptions {
  readonly projection: CursorProjection | undefined;
  readonly time: PositionRange;
  readonly vertical: PositionRange;
}

/** Plot element and live coordinate scales for pointer tracking. */
export interface CursorPlot {
  readonly element: Element;
  readonly viewId: string;
  readonly getScales: () => CursorScales | undefined;
}

/**
 * Replace only the dedicated crosshair group's contents, leaving the data plot intact.
 * @see https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/pointer-events
 */
export function drawCursor(group: SVGGElement, options: DrawCursorOptions): void {
  const { projection, time, vertical } = options;
  if (!projection) {
    group.replaceChildren();
    return;
  }

  const inside = (value: number, range: PositionRange): boolean =>
    Number.isFinite(value) &&
    value >= Math.min(range.start, range.end) &&
    value <= Math.max(range.start, range.end);
  if (
    ![time.start, time.end, vertical.start, vertical.end].every(Number.isFinite) ||
    !inside(projection.x, time) ||
    (projection.y !== undefined && !inside(projection.y, vertical))
  ) {
    throw new RangeError('Invalid cursor geometry');
  }

  const document = group.ownerDocument;
  const fragment = document.createDocumentFragment();
  const timeLine = createSvgLine(
    document,
    projection.x,
    vertical.start,
    projection.x,
    vertical.end,
  );
  timeLine.setAttribute('pointer-events', 'none');
  fragment.append(timeLine);

  if (projection.y !== undefined) {
    const frequencyLine = createSvgLine(
      document,
      time.start,
      projection.y,
      time.end,
      projection.y,
    );
    frequencyLine.setAttribute('pointer-events', 'none');
    fragment.append(frequencyLine);
  }

  group.replaceChildren(fragment);
}

/**
 * Elements must cover the plot content rectangle. The caller receives the shared cursor
 * and owns its state. Dispose to remove listeners and clear any active cursor.
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/getBoundingClientRect
 * @see https://developer.mozilla.org/en-US/docs/Web/API/MouseEvent/clientX
 */
export function bindCursorInteraction(
  plots: readonly CursorPlot[],
  onChange: (cursor: Cursor | undefined) => void,
): () => void {
  validatePlots(plots);

  let owner: CursorPlot | undefined;
  const clear = (plot: CursorPlot): void => {
    if (owner === plot) {
      owner = undefined;
      onChange(undefined);
    }
  };
  const listeners = plots.map((plot) => {
    const move = (event: Event): void => {
      const pointer = event as PointerEvent;
      const scales = plot.getScales();
      const position = scales && plotPosition(plot.element, scales, pointer, false);
      if (!scales || !position) {
        clear(plot);
        return;
      }

      const cursor = cursorFromPosition(plot.viewId, scales, position);
      if (!cursor) {
        clear(plot);
        return;
      }

      owner = plot;
      onChange(cursor);
    };
    const leave = (): void => clear(plot);

    plot.element.addEventListener('pointermove', move);
    plot.element.addEventListener('pointerleave', leave);
    plot.element.addEventListener('pointercancel', leave);
    return { plot, move, leave };
  });

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;

    for (const { plot, move, leave } of listeners) {
      plot.element.removeEventListener('pointermove', move);
      plot.element.removeEventListener('pointerleave', leave);
      plot.element.removeEventListener('pointercancel', leave);
    }

    if (owner) clear(owner);
  };
}
