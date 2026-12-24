/** Maps client pointer positions to plot coordinates for SVG interactions. */

import type { CursorScales, PositionRange } from '@spectrals/visualization';
import type { CursorPlot } from './cursor.js';

/** Require distinct plot elements and nonempty, unique view identifiers. */
export function validatePlots(plots: readonly CursorPlot[]): void {
  const ids = new Set<string>();
  const elements = new Set<Element>();

  for (const plot of plots) {
    if (!plot.viewId.trim() || ids.has(plot.viewId) || elements.has(plot.element)) {
      throw new RangeError('Plots require unique elements and nonempty, unique view IDs');
    }

    ids.add(plot.viewId);
    elements.add(plot.element);
  }
}

/** Convert a client-rectangle fraction into an ordered plot position. */
function fractionToPosition(fraction: number, range: PositionRange): number {
  const min = Math.min(range.start, range.end);
  const max = Math.max(range.start, range.end);

  // Preserve the outer coordinates exactly when the pointer reaches a plot edge.
  if (fraction === 0) return min;
  if (fraction === 1) return max;

  return min + fraction * (max - min);
}

/** Map a client pointer through the element rectangle into plot position units. */
export function plotPosition(
  element: Element,
  scales: CursorScales,
  pointer: PointerEvent,
  allowOutside: boolean,
): { x: number; y: number } | undefined {
  const rect = element.getBoundingClientRect();
  if (
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    !Number.isFinite(pointer.clientX) ||
    !Number.isFinite(pointer.clientY)
  ) {
    return undefined;
  }

  // Normalize client coordinates before mapping them into the plot's possibly reversed ranges.
  const x = (pointer.clientX - rect.left) / rect.width;
  const y = (pointer.clientY - rect.top) / rect.height;
  if (!allowOutside && (x < 0 || x > 1 || y < 0 || y > 1)) return undefined;

  const time = scales.time.range;
  const frequency = scales.frequency?.range;
  return {
    x: fractionToPosition(x, time),
    y: frequency ? fractionToPosition(y, frequency) : y,
  };
}
