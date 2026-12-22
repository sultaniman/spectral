import type { NumericRange } from './ranges.js';
import type { CoordinateScale } from './scales.js';

export function assertRangeWithin(range: NumericRange, bounds: NumericRange): void {
  for (const { min, max } of [bounds, range]) {
    if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max || !Number.isFinite(max - min)) {
      throw new RangeError('Invalid or unrepresentable viewport range');
    }
  }

  if (range.min < bounds.min || range.max > bounds.max) {
    throw new RangeError('Viewport range is outside its bounds');
  }
}

export function normalizedViewportRange(range: NumericRange, fullScale: CoordinateScale): NumericRange {
  assertRangeWithin(range, fullScale.domain);
  if (fullScale.range.start !== 0 || fullScale.range.end !== 1) {
    throw new RangeError('Viewport scale must have a normalized range');
  }

  const min = fullScale.toPosition(range.min);
  const max = fullScale.toPosition(range.max);
  assertRangeWithin({ min, max }, { min: 0, max: 1 });
  return { min, max };
}

function fromNormalizedRange(
  normalized: NumericRange,
  previous: NumericRange,
  previousNormalized: NumericRange,
  fullScale: CoordinateScale,
): NumericRange {
  assertRangeWithin(normalized, { min: 0, max: 1 });
  const min = normalized.min === previousNormalized.min ? previous.min : fullScale.fromPosition(normalized.min);
  const max = normalized.max === previousNormalized.max ? previous.max : fullScale.fromPosition(normalized.max);
  const result = { min, max };
  normalizedViewportRange(result, fullScale);
  return result;
}

export function zoomRange(
  range: NumericRange,
  fullScale: CoordinateScale,
  factor: number,
  anchor: number,
): NumericRange {
  const current = normalizedViewportRange(range, fullScale);
  if (!Number.isFinite(factor) || factor <= 0 || !Number.isFinite(anchor) || anchor < 0 || anchor > 1) {
    throw new RangeError('Invalid zoom factor or anchor');
  }

  if (factor === 1) return { ...range };
  const span = current.max - current.min;
  if (factor <= span) return { ...fullScale.domain };

  const nextSpan = span / factor;
  const difference = span - nextSpan;
  let min = current.min + difference * anchor;
  let max = min + nextSpan;

  // Compute the other endpoint from the requested span to detect collapsed zooms.
  // Preserve the original high endpoint exactly when anchoring to it.
  if (anchor === 1) {
    max = current.max;
    min = max - nextSpan;
  }

  if (min < 0) {
    min = 0;
    max = nextSpan;
  } else if (max > 1) {
    min = 1 - nextSpan;
    max = 1;
  }

  return fromNormalizedRange({ min, max }, range, current, fullScale);
}

export function panRange(range: NumericRange, fullScale: CoordinateScale, fraction: number): NumericRange {
  const current = normalizedViewportRange(range, fullScale);
  if (!Number.isFinite(fraction)) throw new RangeError('Invalid pan fraction');

  if (fraction === 0 || (fraction < 0 && current.min === 0) || (fraction > 0 && current.max === 1)) {
    return { ...range };
  }

  const span = current.max - current.min;
  let min: number;
  let max: number;
  if (fraction <= -current.min / span) {
    min = 0;
    max = span;
  } else if (fraction >= (1 - current.max) / span) {
    min = 1 - span;
    max = 1;
  } else {
    const offset = fraction * span;
    min = current.min + offset;
    max = current.max + offset;
  }

  return fromNormalizedRange({ min, max }, range, current, fullScale);
}
