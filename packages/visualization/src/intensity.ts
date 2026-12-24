/** Maps stored spectral values into bounded display intensities. */

import { createDecibelConverter, type DecibelSourceQuantity } from '@spectrals/core';
import type { NumericRange } from './ranges.js';

/** Stored-value or explicit decibel conversion and display range. */
export type IntensityMappingOptions =
  | { readonly mode: 'stored'; readonly range: NumericRange }
  | {
      readonly mode: 'decibels';
      readonly sourceQuantity: DecibelSourceQuantity;
      readonly reference: number;
      readonly range: NumericRange;
    };

/** Maps source values into a normalized, clamped intensity. */
export interface IntensityMapper {
  readonly options: IntensityMappingOptions;
  toIntensity(value: number): number;
}

/** Validate and freeze a representable nonempty intensity interval. */
function copyRange(range: NumericRange): NumericRange {
  if (typeof range !== 'object' || range === null) {
    throw new RangeError('Invalid intensity range');
  }

  const { min, max } = range;
  if (
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    min >= max ||
    !Number.isFinite(max - min)
  ) {
    throw new RangeError('Invalid or unrepresentable intensity range');
  }

  return Object.freeze({ min, max });
}

/** Map explicitly selected stored values or raw magnitude/power to display intensity. */
export function createIntensityMapper(options: IntensityMappingOptions): IntensityMapper {
  if (
    typeof options !== 'object' ||
    options === null ||
    (options.mode !== 'stored' && options.mode !== 'decibels')
  ) {
    throw new TypeError('Invalid intensity mapping mode');
  }

  const range = copyRange(options.range);
  const span = range.max - range.min;
  let snapshot: IntensityMappingOptions;
  let convert: (value: number) => number;

  if (options.mode === 'decibels') {
    const { sourceQuantity, reference } = options;
    if (sourceQuantity !== 'magnitude' && sourceQuantity !== 'power') {
      throw new TypeError('Invalid decibel source quantity');
    }

    convert = createDecibelConverter(sourceQuantity, {
      reference,
      floorDb: Math.min(0, range.min),
    });
    snapshot = Object.freeze({ mode: 'decibels', sourceQuantity, reference, range });
  } else {
    convert = (value) => {
      if (!Number.isFinite(value)) throw new RangeError('Stored value must be finite');
      return value;
    };
    snapshot = Object.freeze({ mode: 'stored', range });
  }

  return {
    options: snapshot,
    toIntensity(value) {
      const mapped = convert(value);
      if (mapped <= range.min) return 0;
      if (mapped >= range.max) return 1;

      return (mapped - range.min) / span;
    },
  };
}

/** Construct an explicit dB display window ending at maxDb. */
export function createDecibelRange(maxDb: number, dynamicRangeDb: number): NumericRange {
  if (
    !Number.isFinite(maxDb) ||
    !Number.isFinite(dynamicRangeDb) ||
    dynamicRangeDb <= 0
  ) {
    throw new RangeError('Invalid decibel range');
  }

  const min = maxDb - dynamicRangeDb;
  return copyRange({ min, max: maxDb });
}
