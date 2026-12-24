/** Generates and positions readable ticks on continuous scales. */

import type { NumericRange } from './ranges.js';
import type { CoordinateScale } from './scales.js';

/** A physical coordinate, projected position, and display label. */
export interface AxisTick {
  readonly value: number;
  readonly position: number;
  readonly label: string;
}

/** Tick spacing and optional label formatting. */
export interface AxisTickOptions {
  /** Minimum distance between ticks in the scale's position units. */
  readonly minSpacing?: number;
  readonly format?: (value: number) => string;
}

const MAX_TICKS = 1000;
const DEFAULT_TIME_TICK_SPACING = 80;
export const DEFAULT_VERTICAL_TICK_SPACING = 36;
const TICK_LABEL_SIGNIFICANT_DIGITS = 15;

/** Validate the scale and enforce spacing and tick-count limits. */
export function getTickSpacing(
  scale: CoordinateScale,
  options: AxisTickOptions | undefined,
  defaultSpacing: number,
): number {
  const { min, max } = scale.domain;
  const { start, end } = scale.range;
  const span = end - start;
  if (
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    min >= max ||
    !Number.isFinite(max - min) ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    !Number.isFinite(span) ||
    span === 0
  ) {
    throw new RangeError('Invalid tick scale');
  }

  const spacing = options?.minSpacing ?? defaultSpacing;
  if (!Number.isFinite(spacing) || spacing <= 0)
    throw new RangeError('Invalid tick spacing');
  if (options?.format !== undefined && typeof options.format !== 'function') {
    throw new TypeError('Invalid tick formatter');
  }

  return Math.max(spacing, Math.abs(span) / (MAX_TICKS - 1));
}

/** Returns zero-anchored, ascending nice values within the domain. @see https://d3js.org/d3-array/ticks */
export function niceTickValues(domain: NumericRange, targetIntervals: number): number[] {
  const { min, max } = domain;
  const raw = (max - min) / Math.max(1, Math.min(MAX_TICKS - 1, targetIntervals));
  const exponent = Math.floor(Math.log10(raw));
  const power = 10 ** exponent;
  const fraction = raw / power;
  const factor = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  const step = factor * power;
  const divisor = exponent < 0 ? 10 ** -exponent / factor : undefined;
  const values: number[] = [];

  if (
    Number.isFinite(step) &&
    step > 0 &&
    (divisor === undefined || Number.isFinite(divisor))
  ) {
    // Include the index just below min, then compare the generated value in the original units.
    const first = Math.floor(divisor === undefined ? min / step : min * divisor);

    for (let i = 0; i < MAX_TICKS; i++) {
      const index = first + i;
      if (!Number.isSafeInteger(index)) break;

      // Fractional decimal steps use division to keep aligned bounds such as 0.3 exact.
      const value = divisor === undefined ? index * step : index / divisor;
      if (!Number.isFinite(value) || value > max) break;

      if (value >= min) values.push(value === 0 ? 0 : value);
    }
  }

  if (values.length === 0) values.push(min + (max - min) / 2 || 0);

  return values;
}

/** Format a tick value with bounded numerical precision. */
function formatTickValue(value: number): string {
  const rounded = Number(value.toPrecision(TICK_LABEL_SIGNIFICANT_DIGITS));
  return String(Number.isFinite(rounded) ? rounded : value);
}

/** Maps ascending candidates through the scale, retaining ticks separated in position space. */
export function placeTicks(
  scale: CoordinateScale,
  values: readonly number[],
  minSpacing: number,
  format: (value: number) => string,
): readonly AxisTick[] {
  const ticks: AxisTick[] = [];
  const low = Math.min(scale.range.start, scale.range.end);
  const high = Math.max(scale.range.start, scale.range.end);
  const tolerance = minSpacing * Number.EPSILON * 8;

  for (const candidate of values) {
    const value = candidate === 0 ? 0 : candidate;
    const previous = ticks[ticks.length - 1];
    if (
      !Number.isFinite(value) ||
      value < scale.domain.min ||
      value > scale.domain.max ||
      (previous && value <= previous.value)
    ) {
      continue;
    }

    const position = scale.toPosition(value);
    if (!Number.isFinite(position) || position < low || position > high) continue;

    if (
      previous &&
      (position === previous.position ||
        minSpacing - Math.abs(position - previous.position) > tolerance)
    ) {
      continue;
    }

    ticks.push({ value, position, label: format(value) });
    if (ticks.length === MAX_TICKS) break;
  }

  return ticks;
}

/** Place evenly spaced display ticks and keep default labels distinct. */
function createTicks(
  scale: CoordinateScale,
  options: AxisTickOptions | undefined,
  defaultSpacing: number,
  suffix: string,
): readonly AxisTick[] {
  const spacing = getTickSpacing(scale, options, defaultSpacing);
  const intervals = Math.max(1, Math.abs(scale.range.end - scale.range.start) / spacing);
  const format =
    options?.format ?? ((value: number) => `${formatTickValue(value)}${suffix}`);
  const ticks = placeTicks(
    scale,
    niceTickValues(scale.domain, intervals),
    spacing,
    format,
  );
  if (options?.format || new Set(ticks.map((tick) => tick.label)).size === ticks.length)
    return ticks;

  return ticks.map((tick) => ({ ...tick, label: `${tick.value}${suffix}` }));
}

/** Creates time ticks in seconds using the supplied scale. */
export function createTimeTicks(
  scale: CoordinateScale,
  options?: AxisTickOptions,
): readonly AxisTick[] {
  return createTicks(scale, options, DEFAULT_TIME_TICK_SPACING, ' s');
}

/** Creates unitless amplitude ticks using the supplied scale. */
export function createAmplitudeTicks(
  scale: CoordinateScale,
  options?: AxisTickOptions,
): readonly AxisTick[] {
  return createTicks(scale, options, DEFAULT_VERTICAL_TICK_SPACING, '');
}
