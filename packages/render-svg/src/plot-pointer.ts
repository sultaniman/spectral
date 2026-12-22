import type { CursorScales, PositionRange } from '@spectral/visualization';
import type { CursorPlot } from './cursor.js';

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

function fractionToPosition(fraction: number, range: PositionRange): number {
  const min = Math.min(range.start, range.end);
  const max = Math.max(range.start, range.end);

  // Preserve the outer coordinates exactly when the pointer reaches a plot edge.
  if (fraction === 0) return min;
  if (fraction === 1) return max;

  return min + fraction * (max - min);
}

export function plotPosition(
  element: Element,
  scales: CursorScales,
  pointer: PointerEvent,
  clamp: boolean,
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

  let x = (pointer.clientX - rect.left) / rect.width;
  let y = (pointer.clientY - rect.top) / rect.height;
  if (!clamp && (x < 0 || x > 1 || y < 0 || y > 1)) return undefined;

  x = Math.max(0, Math.min(1, x));
  y = Math.max(0, Math.min(1, y));

  const time = scales.time.range;
  const frequency = scales.frequency?.range;
  return {
    x: fractionToPosition(x, time),
    y: frequency ? fractionToPosition(y, frequency) : y,
  };
}
