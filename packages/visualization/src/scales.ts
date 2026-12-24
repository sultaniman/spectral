/** Maps physical coordinates to directed display positions and back. */

import { frequencyToMel, melToFrequency, type MelScale } from '@spectrals/core';
import type { NumericRange, PositionRange } from './ranges.js';

/** Frequency projection mode; Mel requires an explicit conversion convention. */
export type FrequencyScale =
  | 'linear'
  | 'log'
  | { readonly kind: 'mel'; readonly convention: MelScale };

/** Bidirectional mapping between a physical domain and a directed position range. */
export interface CoordinateScale {
  readonly domain: NumericRange;
  readonly range: PositionRange;
  toPosition(coordinate: number): number;
  fromPosition(position: number): number;
}

/** Build an invertible transformed scale while preserving exact endpoint mappings. */
function createScale(
  domain: NumericRange,
  range: PositionRange,
  forward: (value: number) => number,
  inverse: (value: number) => number,
  validateCoordinate: (value: number) => void,
): CoordinateScale {
  const { min, max } = domain;
  const { start, end } = range;
  const domainSpan = max - min;
  const rangeSpan = end - start;

  if (
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    min >= max ||
    !Number.isFinite(domainSpan) ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    !Number.isFinite(rangeSpan) ||
    rangeSpan === 0
  ) {
    throw new RangeError('Invalid or unrepresentable scale range');
  }

  validateCoordinate(min);
  validateCoordinate(max);
  const transformedMin = forward(min);
  const transformedMax = forward(max);
  const transformedSpan = transformedMax - transformedMin;
  if (
    !Number.isFinite(transformedMin) ||
    !Number.isFinite(transformedMax) ||
    !Number.isFinite(transformedSpan) ||
    transformedSpan <= 0
  ) {
    throw new RangeError('Invalid or unrepresentable transformed domain');
  }

  return {
    domain: { min, max },
    range: { start, end },
    toPosition(coordinate) {
      validateCoordinate(coordinate);
      if (coordinate === min) return start;
      if (coordinate === max) return end;

      const fraction = (forward(coordinate) - transformedMin) / transformedSpan;
      const position = start + fraction * rangeSpan;
      if (!Number.isFinite(fraction) || !Number.isFinite(position)) {
        throw new RangeError('Unrepresentable position');
      }

      return position;
    },
    fromPosition(position) {
      if (!Number.isFinite(position)) throw new RangeError('Invalid position');
      if (position === start) return min;
      if (position === end) return max;

      const fraction = (position - start) / rangeSpan;
      const transformed = transformedMin + fraction * transformedSpan;
      if (!Number.isFinite(fraction) || !Number.isFinite(transformed)) {
        throw new RangeError('Unrepresentable coordinate');
      }

      const coordinate = inverse(transformed);
      validateCoordinate(coordinate);
      return coordinate;
    },
  };
}

/** Reject unrepresentable scale coordinates before projection. */
function validateFinite(value: number): void {
  if (!Number.isFinite(value)) throw new RangeError('Coordinate must be finite');
}

/** Maps coordinates to positions without clamping; ranges may descend. */
export function createLinearScale(
  domain: NumericRange,
  range: PositionRange,
): CoordinateScale {
  return createScale(
    domain,
    range,
    (value) => value,
    (value) => value,
    validateFinite,
  );
}

/** Maps frequency in Hz using linear, logarithmic, or Mel coordinates. */
export function createFrequencyScale(
  domainHz: NumericRange,
  range: PositionRange,
  scale: FrequencyScale,
): CoordinateScale {
  if (scale === 'linear' || scale === 'log') {
    const validateFrequency = (value: number): void => {
      if (!Number.isFinite(value) || (scale === 'log' ? value <= 0 : value < 0)) {
        throw new RangeError('Invalid frequency');
      }
    };
    return createScale(
      domainHz,
      range,
      scale === 'log' ? Math.log : (value) => value,
      scale === 'log' ? Math.exp : (value) => value,
      validateFrequency,
    );
  }

  if (
    typeof scale !== 'object' ||
    scale === null ||
    scale.kind !== 'mel' ||
    (scale.convention !== 'htk' && scale.convention !== 'slaney')
  ) {
    throw new RangeError('Invalid frequency scale');
  }

  const convention = scale.convention;
  const validateFrequency = (value: number): void => {
    if (!Number.isFinite(value) || value < 0) throw new RangeError('Invalid frequency');
  };
  return createScale(
    domainHz,
    range,
    (value) => frequencyToMel(value, convention),
    (value) => melToFrequency(value, convention),
    validateFrequency,
  );
}
