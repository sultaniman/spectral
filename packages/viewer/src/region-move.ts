/** Translates selections and annotation regions without changing their spans. */
import type { AnnotationRegion } from '@spectrals/annotations';
import type {
  NumericRange,
  Selection,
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

function frequencyDelta(anchor: SelectionPoint, focus: SelectionPoint): number {
  return anchor.frequencyHz !== undefined && focus.frequencyHz !== undefined
    ? focus.frequencyHz - anchor.frequencyHz
    : 0;
}

/** Translate a committed selection by the pointer's movement in source coordinates. */
export function moveSelection(
  selection: Selection,
  anchor: SelectionPoint,
  focus: SelectionPoint,
  bounds: SelectionBounds,
): Selection {
  const timeSeconds = moveRange(
    selection.timeSeconds,
    focus.timeSeconds - anchor.timeSeconds,
    bounds.timeSeconds,
  );
  const frequencyHz =
    selection.frequencyHz &&
    moveRange(selection.frequencyHz, frequencyDelta(anchor, focus), bounds.frequencyHz);

  return frequencyHz ? { timeSeconds, frequencyHz } : { timeSeconds };
}

/** Move only the axes the annotation describes and the originating view exposes. */
export function moveAnnotationRegion(
  region: AnnotationRegion,
  anchor: SelectionPoint,
  focus: SelectionPoint,
  bounds: SelectionBounds,
): AnnotationRegion {
  switch (region.kind) {
    case 'time-point': {
      const { min = 0, max = Infinity } = bounds.timeSeconds ?? {};
      const timeDelta = focus.timeSeconds - anchor.timeSeconds;
      const timeSeconds = Math.min(max, Math.max(min, region.timeSeconds + timeDelta));
      return { ...region, timeSeconds };
    }
    case 'time-range':
    case 'time-frequency':
      return { ...region, ...moveSelection(region, anchor, focus, bounds) };
    case 'frequency-range':
      return {
        ...region,
        frequencyHz: moveRange(
          region.frequencyHz,
          frequencyDelta(anchor, focus),
          bounds.frequencyHz,
        ),
      };
  }
}
