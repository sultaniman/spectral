/** Selects frequency ticks for linear, logarithmic, and Mel scales. */

import { frequencyToMel, melToFrequency } from '@spectrals/core';
import {
  createFrequencyScale,
  type CoordinateScale,
  type FrequencyScale,
} from './scales.js';
import {
  DEFAULT_VERTICAL_TICK_SPACING,
  getTickSpacing,
  niceTickValues,
  placeTicks,
  type AxisTick,
  type AxisTickOptions,
} from './ticks.js';

const hertzPerKilohertz = 1000;

/** Format a frequency in Hz or kHz with four significant digits. */
function formatFrequency(value: number): string {
  const unit = value >= hertzPerKilohertz ? 'kHz' : 'Hz';
  const scaled = unit === 'kHz' ? value / hertzPerKilohertz : value;
  return `${Number(scaled.toPrecision(4))} ${unit}`;
}

/** Generate frequency labels in Hz using the supplied viewport projection. */
export function createFrequencyTicks(
  scale: CoordinateScale,
  frequencyScale: FrequencyScale,
  options?: AxisTickOptions,
): readonly AxisTick[] {
  // Validate the domain and scale convention using the same rules as the viewport.
  createFrequencyScale(scale.domain, scale.range, frequencyScale);
  const spacing = getTickSpacing(scale, options, DEFAULT_VERTICAL_TICK_SPACING);
  const intervals = Math.abs(scale.range.end - scale.range.start) / spacing;
  const { min, max } = scale.domain;
  let values: number[];

  if (frequencyScale === 'linear') {
    values = niceTickValues(scale.domain, intervals);
  } else if (frequencyScale === 'log') {
    const low = Math.log10(min);
    const high = Math.log10(max);
    const decades = high - low;

    if (decades < 1) {
      values = niceTickValues(scale.domain, intervals).filter((value) => value > 0);
    } else {
      values = [];
      // Include subdivisions only if the smallest gap in the 1–2–5 pattern still fits.
      const multipliers = (intervals * Math.log10(2)) / decades >= 1 ? [1, 2, 5] : [1];

      for (let exponent = Math.floor(low); exponent <= Math.ceil(high); exponent++) {
        for (const multiplier of multipliers) {
          const value = Number(`${multiplier}e${exponent}`);
          if (Number.isFinite(value) && value >= min && value <= max && value > 0)
            values.push(value);
        }
      }
    }
  } else {
    const convention = frequencyScale.convention;
    const melDomain = {
      min: frequencyToMel(min, convention),
      max: frequencyToMel(max, convention),
    };
    values = niceTickValues(melDomain, intervals).map((mel) => {
      if (mel === melDomain.min) return min;
      if (mel === melDomain.max) return max;

      const hz = melToFrequency(mel, convention);
      if (Math.abs(hz - min) <= Math.abs(min) * Number.EPSILON * 8) return min;
      if (Math.abs(hz - max) <= Math.abs(max) * Number.EPSILON * 8) return max;
      return hz;
    });
  }

  const ticks = placeTicks(scale, values, spacing, options?.format ?? formatFrequency);
  if (options?.format || new Set(ticks.map((tick) => tick.label)).size === ticks.length)
    return ticks;

  return ticks.map((tick) => ({ ...tick, label: `${tick.value} Hz` }));
}
