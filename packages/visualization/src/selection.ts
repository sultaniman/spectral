/** Builds, clips, and projects source-relative selections and handles. */

import type { CursorScales } from './cursor.js';
import type { NumericRange, PositionRange } from './ranges.js';
import type { SpectrogramReadModel } from './spectrogram.js';
import { visibleCellRange, type IndexRange } from './visible-cells.js';

/** A source-relative, half-open time interval and optional half-open frequency interval. */
export interface Selection {
  readonly timeSeconds: NumericRange;
  readonly frequencyHz?: NumericRange;
}

/** Select a time interval alone or a time-frequency region. */
export type SelectionMode = 'time' | 'time-frequency';

/** A point in source time and optional frequency coordinates. */
export interface SelectionPoint {
  readonly timeSeconds: number;
  readonly frequencyHz?: number;
}

/** Optional source-coordinate limits for selection gestures. */
export interface SelectionBounds {
  readonly timeSeconds?: NumericRange;
  readonly frequencyHz?: NumericRange;
}

/** A clipped selection rectangle in plot position units. */
export interface SelectionProjection {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Physical edges of a selection; a corner changes both axes. */
export interface SelectionResizeHandle {
  readonly time?: 'min' | 'max';
  readonly frequency?: 'min' | 'max';
}

/** A visible selection edge or corner and its plot position. */
export interface SelectionHandleProjection extends SelectionResizeHandle {
  readonly x: number;
  readonly y: number;
}

/** Require one of the supported time or time-frequency interaction modes. */
function validateMode(mode: SelectionMode): void {
  if (mode !== 'time' && mode !== 'time-frequency')
    throw new RangeError('Invalid selection mode');
}

/** Reject empty, nonfinite, or negative physical selection intervals. */
function validateRange(range: NumericRange): void {
  if (
    !range ||
    !Number.isFinite(range.min) ||
    !Number.isFinite(range.max) ||
    range.min < 0 ||
    range.min >= range.max
  ) {
    throw new RangeError('Invalid selection range');
  }
}

/** Validate both time and any optional frequency interval. */
function validateSelection(selection: Selection): void {
  if (!selection) throw new RangeError('Invalid selection');

  validateRange(selection.timeSeconds);
  if (selection.frequencyHz !== undefined) validateRange(selection.frequencyHz);
}

/** Return only a nonempty overlap between two half-open intervals. */
function intersect(a: NumericRange, b: NumericRange): NumericRange | undefined {
  const min = Math.max(a.min, b.min);
  const max = Math.min(a.max, b.max);
  return min < max ? { min, max } : undefined;
}

/** Clamp a coordinate to endpoints in either orientation. */
function clamp(value: number, a: number, b: number): number {
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), value));
}

/** Invert a clamped plot position, retaining the exact outer endpoints. */
export function selectionPointFromPosition(
  scales: CursorScales,
  point: { readonly x: number; readonly y: number },
  mode: SelectionMode,
): SelectionPoint | undefined {
  validateMode(mode);

  if (
    !Number.isFinite(point.x) ||
    (mode === 'time-frequency' && !Number.isFinite(point.y))
  ) {
    return undefined;
  }

  const timeSeconds = Math.max(
    0,
    scales.time.fromPosition(
      clamp(point.x, scales.time.range.start, scales.time.range.end),
    ),
  );
  if (mode === 'time') return { timeSeconds };

  const frequency = scales.frequency;
  if (!frequency) return undefined;

  const frequencyHz = Math.max(
    0,
    frequency.fromPosition(clamp(point.y, frequency.range.start, frequency.range.end)),
  );
  return { timeSeconds, frequencyHz };
}

/** Create a normalized selection, optionally intersecting physical source bounds. */
export function createSelection(
  anchor: SelectionPoint,
  focus: SelectionPoint,
  mode: SelectionMode,
  bounds?: SelectionBounds,
): Selection | undefined {
  validateMode(mode);
  if (bounds === null) throw new RangeError('Invalid selection bounds');
  if (bounds?.timeSeconds !== undefined) validateRange(bounds.timeSeconds);
  if (bounds?.frequencyHz !== undefined) validateRange(bounds.frequencyHz);

  const range = (
    a: number | undefined,
    b: number | undefined,
    bound?: NumericRange,
  ): NumericRange | undefined => {
    if (
      a === undefined ||
      b === undefined ||
      !Number.isFinite(a) ||
      !Number.isFinite(b) ||
      a < 0 ||
      b < 0 ||
      a === b
    ) {
      return undefined;
    }

    const result = { min: Math.min(a, b), max: Math.max(a, b) };
    return bound ? intersect(result, bound) : result;
  };

  if (!anchor || !focus) return undefined;

  const timeSeconds = range(anchor.timeSeconds, focus.timeSeconds, bounds?.timeSeconds);
  if (!timeSeconds) return undefined;
  if (mode === 'time') return { timeSeconds };

  const frequencyHz = range(anchor.frequencyHz, focus.frequencyHz, bounds?.frequencyHz);
  return frequencyHz ? { timeSeconds, frequencyHz } : undefined;
}

/** Clip before mapping, so nonlinear frequency scales never extrapolate through DC. */
export function projectSelection(
  selection: Selection | undefined,
  scales: CursorScales,
  vertical: PositionRange,
): SelectionProjection | undefined {
  if (!selection) return undefined;

  validateSelection(selection);

  const time = intersect(selection.timeSeconds, scales.time.domain);
  if (!time) return undefined;

  const x1 = scales.time.toPosition(time.min);
  const x2 = scales.time.toPosition(time.max);
  let y1 = vertical.start;
  let y2 = vertical.end;

  if (selection.frequencyHz && scales.frequency) {
    const frequency = intersect(selection.frequencyHz, scales.frequency.domain);
    if (!frequency) return undefined;

    y1 = scales.frequency.toPosition(frequency.min);
    y2 = scales.frequency.toPosition(frequency.max);
  }

  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
    return undefined;

  return { x: Math.min(x1, x2), y: Math.min(y1, y2), width, height };
}

/** Locate handles only on real selection edges visible in the current viewport. */
export function projectSelectionHandles(
  selection: Selection | undefined,
  scales: CursorScales,
  vertical: PositionRange,
): readonly SelectionHandleProjection[] {
  const projection = projectSelection(selection, scales, vertical);
  if (!selection || !projection) return [];

  const centerX = projection.x + projection.width / 2;
  const centerY = projection.y + projection.height / 2;
  const visible = (value: number, domain: NumericRange) =>
    value >= domain.min && value <= domain.max;
  const timeHandles: SelectionHandleProjection[] = [];
  const frequencyHandles: SelectionHandleProjection[] = [];

  for (const edge of ['min', 'max'] as const) {
    const time = selection.timeSeconds[edge];
    if (visible(time, scales.time.domain)) {
      timeHandles.push({ time: edge, x: scales.time.toPosition(time), y: centerY });
    }

    const frequency = selection.frequencyHz?.[edge];
    if (
      frequency !== undefined &&
      scales.frequency &&
      visible(frequency, scales.frequency.domain)
    ) {
      frequencyHandles.push({
        frequency: edge,
        x: centerX,
        y: scales.frequency.toPosition(frequency),
      });
    }
  }

  const corners = timeHandles.flatMap((time) =>
    frequencyHandles.map((frequency) => ({
      time: time.time,
      frequency: frequency.frequency,
      x: time.x,
      y: frequency.y,
    })),
  );
  return [...timeHandles, ...frequencyHandles, ...corners];
}

/** Move the selected edges while keeping the opposite edges and unused axis fixed. */
export function resizeSelection(
  selection: Selection,
  handle: SelectionResizeHandle,
  focus: SelectionPoint,
  bounds?: SelectionBounds,
): Selection | undefined {
  validateSelection(selection);
  if (bounds?.timeSeconds) validateRange(bounds.timeSeconds);
  if (bounds?.frequencyHz) validateRange(bounds.frequencyHz);
  const resizeRange = (
    range: NumericRange,
    edge: 'min' | 'max' | undefined,
    coordinate: number | undefined,
    bound?: NumericRange,
  ): NumericRange | undefined => {
    if (!edge) return range;
    if (coordinate === undefined || !Number.isFinite(coordinate) || coordinate < 0)
      return undefined;
    const fixed = range[edge === 'min' ? 'max' : 'min'];
    const moving = bound ? clamp(coordinate, bound.min, bound.max) : coordinate;
    if (fixed === moving) return undefined;
    const next = { min: Math.min(fixed, moving), max: Math.max(fixed, moving) };
    return bound ? intersect(next, bound) : next;
  };

  const timeSeconds = resizeRange(
    selection.timeSeconds,
    handle.time,
    focus.timeSeconds,
    bounds?.timeSeconds,
  );
  if (!timeSeconds) return undefined;
  if (!selection.frequencyHz) return { timeSeconds };

  const frequencyHz = resizeRange(
    selection.frequencyHz,
    handle.frequency,
    focus.frequencyHz,
    bounds?.frequencyHz,
  );
  return frequencyHz ? { timeSeconds, frequencyHz } : undefined;
}

/** Return all cells with positive intersection with the selection. */
export function selectedSpectrogramCells(
  model: SpectrogramReadModel,
  selection: Selection,
): { readonly frames: IndexRange; readonly bins: IndexRange } {
  validateSelection(selection);
  return {
    frames: visibleCellRange(model.time, selection.timeSeconds),
    bins: selection.frequencyHz
      ? visibleCellRange(model.frequency, selection.frequencyHz)
      : { start: 0, endExclusive: model.frequency.count },
  };
}
