/** Translates annotation regions in source coordinates without changing their span. */
import type { AnnotationRegion } from '@spectrals/annotations';
import type {
  NumericRange,
  SelectionBounds,
  SelectionPoint,
} from '@spectrals/visualization';

/** Limit the translation so both edges stay within the source bounds. */
function moveRange(
  range: NumericRange,
  delta: number,
  bounds?: NumericRange,
): NumericRange {
  if (delta === 0) return range;

  const minDelta = (bounds?.min ?? 0) - range.min;
  const maxDelta = (bounds?.max ?? Infinity) - range.max;
  if (minDelta > maxDelta) return range;

  const shift = Math.min(maxDelta, Math.max(minDelta, delta));
  return {
    min: shift === minDelta ? (bounds?.min ?? 0) : range.min + shift,
    max: bounds && shift === maxDelta ? bounds.max : range.max + shift,
  };
}

/** Move only the axes the annotation describes and the originating view exposes. */
export function moveAnnotationRegion(
  region: AnnotationRegion,
  anchor: SelectionPoint,
  focus: SelectionPoint,
  bounds: SelectionBounds,
): AnnotationRegion {
  const timeDelta = focus.timeSeconds - anchor.timeSeconds;
  const frequencyDelta =
    anchor.frequencyHz !== undefined && focus.frequencyHz !== undefined
      ? focus.frequencyHz - anchor.frequencyHz
      : 0;

  switch (region.kind) {
    case 'time-point': {
      const { min = 0, max = Infinity } = bounds.timeSeconds ?? {};
      const timeSeconds = Math.min(max, Math.max(min, region.timeSeconds + timeDelta));
      return { ...region, timeSeconds };
    }
    case 'time-range':
      return {
        ...region,
        timeSeconds: moveRange(region.timeSeconds, timeDelta, bounds.timeSeconds),
      };
    case 'frequency-range':
      return {
        ...region,
        frequencyHz: moveRange(region.frequencyHz, frequencyDelta, bounds.frequencyHz),
      };
    case 'time-frequency':
      return {
        ...region,
        timeSeconds: moveRange(region.timeSeconds, timeDelta, bounds.timeSeconds),
        frequencyHz: moveRange(region.frequencyHz, frequencyDelta, bounds.frequencyHz),
      };
  }
}
