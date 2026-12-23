/** Converts shared cursor coordinates into plot positions and readouts. */

import type { CoordinateScale } from './scales.js';
import type {
  SpectralValue,
  SpectrogramData,
  SpectrogramReadModel,
} from './spectrogram.js';

/** Source coordinates shared between plots, identified by originating view. */
export interface Cursor {
  /** Identifies the plot that supplied the cursor coordinates. */
  readonly viewId: string;
  readonly timeSeconds: number;
  /** Only present when the originating plot has a frequency scale. */
  readonly frequencyHz?: number;
}

/** Time and optional frequency scales for a cursor view. */
export interface CursorScales {
  readonly time: CoordinateScale;
  readonly frequency?: CoordinateScale;
}

/** Projected time position and optional originating-view frequency position. */
export interface CursorProjection {
  readonly x: number;
  readonly y?: number;
}

/** Exact spectral cursor value together with quantity and unit. */
export interface SpectrogramCursorReadout extends SpectralValue {
  readonly quantity: SpectrogramData['quantity'];
  readonly valueUnit: string | null;
}

/** Test inclusive position bounds for either ascending or descending scales. */
function inRange(value: number, a: number, b: number): boolean {
  return Number.isFinite(value) && value >= Math.min(a, b) && value <= Math.max(a, b);
}

/** Test whether the coordinate lies in the half-open visible time interval. */
function visibleTime(value: number, scale: CoordinateScale): boolean {
  return Number.isFinite(value) && value >= scale.domain.min && value < scale.domain.max;
}

/** Invert a point in the plot's position units to continuous coordinates. */
export function cursorFromPosition(
  viewId: string,
  scales: CursorScales,
  point: { readonly x: number; readonly y: number },
): Cursor | undefined {
  if (!inRange(point.x, scales.time.range.start, scales.time.range.end)) return undefined;

  if (
    scales.frequency &&
    !inRange(point.y, scales.frequency.range.start, scales.frequency.range.end)
  )
    return undefined;

  const timeSeconds = scales.time.fromPosition(point.x);
  if (!visibleTime(timeSeconds, scales.time)) return undefined;

  if (!scales.frequency) return { viewId, timeSeconds };

  const frequencyHz = scales.frequency.fromPosition(point.y);
  if (!inRange(frequencyHz, scales.frequency.domain.min, scales.frequency.domain.max))
    return undefined;

  return { viewId, timeSeconds, frequencyHz };
}

/** Project visible shared time and, for the originating plot, a visible frequency. */
export function projectCursor(
  cursor: Cursor | undefined,
  viewId: string,
  scales: CursorScales,
): CursorProjection | undefined {
  if (!cursor || !visibleTime(cursor.timeSeconds, scales.time)) return undefined;

  const x = scales.time.toPosition(cursor.timeSeconds);
  if (!inRange(x, scales.time.range.start, scales.time.range.end)) return undefined;

  if (
    cursor.viewId !== viewId ||
    cursor.frequencyHz === undefined ||
    !scales.frequency ||
    !inRange(cursor.frequencyHz, scales.frequency.domain.min, scales.frequency.domain.max)
  ) {
    return { x };
  }

  const y = scales.frequency.toPosition(cursor.frequencyHz);
  return inRange(y, scales.frequency.range.start, scales.frequency.range.end)
    ? { x, y }
    : { x };
}

/** Read the stored spectral cell under the originating plot's cursor, including its quantity and unit. */
export function readSpectrogramCursor(
  model: SpectrogramReadModel,
  channelIndex: number,
  cursor: Cursor | undefined,
  viewId: string,
  scales: CursorScales,
): SpectrogramCursorReadout | undefined {
  if (
    !cursor ||
    cursor.viewId !== viewId ||
    cursor.frequencyHz === undefined ||
    !scales.frequency
  )
    return undefined;

  if (
    !visibleTime(cursor.timeSeconds, scales.time) ||
    !inRange(cursor.frequencyHz, scales.frequency.domain.min, scales.frequency.domain.max)
  ) {
    return undefined;
  }

  const value = model.query(channelIndex, cursor.timeSeconds, cursor.frequencyHz);
  if (!value) return undefined;

  // At a cropped frequency edge, a cell can be touched without any visible area.
  const bounds = model.frequency.cellBounds(value.binIndex);
  if (
    bounds.min >= scales.frequency.domain.max ||
    bounds.max <= scales.frequency.domain.min
  )
    return undefined;

  return { ...value, quantity: model.result.quantity, valueUnit: model.result.valueUnit };
}
