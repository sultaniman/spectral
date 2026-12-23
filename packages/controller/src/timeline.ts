import { createTimeNavigation } from '@spectral/visualization';
import type { AxisZoom, NumericRange } from '@spectral/visualization';

export function snapshotTimeRange(value: NumericRange, bounds: NumericRange): NumericRange {
  createTimeNavigation(bounds).validate(value);
  return Object.freeze({ min: value.min, max: value.max });
}

/** Shift a window into the new domain without changing its span where possible. */
export function reconcileTimeRange(value: NumericRange | undefined, bounds: NumericRange): NumericRange {
  if (!value || value.max - value.min >= bounds.max - bounds.min) return snapshotTimeRange(bounds, bounds);

  const span = value.max - value.min;
  if (value.min < bounds.min) {
    return snapshotTimeRange({ min: bounds.min, max: Math.min(bounds.max, bounds.min + span) }, bounds);
  }

  if (value.max > bounds.max) {
    return snapshotTimeRange({ min: Math.max(bounds.min, bounds.max - span), max: bounds.max }, bounds);
  }

  return snapshotTimeRange(value, bounds);
}

export function zoomTimeRange(value: NumericRange, bounds: NumericRange, options: AxisZoom): NumericRange {
  return createTimeNavigation(bounds).zoom(value, options);
}

export function panTimeRange(value: NumericRange, bounds: NumericRange, fraction: number): NumericRange {
  return createTimeNavigation(bounds).pan(value, fraction);
}
