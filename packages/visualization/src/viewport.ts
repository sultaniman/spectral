import type { AxisModel } from './axes.js';
import type { NumericRange, PositionRange } from './ranges.js';
import { createFrequencyScale, createLinearScale, type CoordinateScale, type FrequencyScale } from './scales.js';
import { assertRangeWithin, normalizedViewportRange, panRange, zoomRange } from './viewport-range.js';
import { visibleCellRange, type IndexRange } from './visible-cells.js';

export interface Viewport {
  readonly timeSeconds: NumericRange;
  readonly frequencyHz: NumericRange;
}

export interface ViewportAxes {
  readonly time: AxisModel<'seconds'>;
  readonly frequency: AxisModel<'hertz'>;
}

export interface ViewportOptions {
  readonly frequencyScale: FrequencyScale;
  readonly timeBounds?: NumericRange;
  readonly frequencyBounds?: NumericRange;
}

export interface AxisZoom {
  readonly factor: number;
  readonly anchor?: number;
}

export interface ViewportZoomOptions {
  readonly time?: AxisZoom;
  readonly frequency?: AxisZoom;
}

export interface ViewportPanOptions {
  readonly time?: number;
  readonly frequency?: number;
}

export interface ViewportPositions {
  readonly time: PositionRange;
  readonly frequency: PositionRange;
}

export interface ViewportScales {
  readonly time: CoordinateScale;
  readonly frequency: CoordinateScale;
}

export interface ViewportVisibleRanges {
  readonly frames: IndexRange;
  readonly bins: IndexRange;
}

export interface ViewportModel {
  readonly bounds: Viewport;
  readonly frequencyScale: FrequencyScale;
  zoom(viewport: Viewport, options: ViewportZoomOptions): Viewport;
  pan(viewport: Viewport, options: ViewportPanOptions): Viewport;
  scales(viewport: Viewport, positions: ViewportPositions): ViewportScales;
  visibleRanges(viewport: Viewport): ViewportVisibleRanges;
}

function copyRange(range: NumericRange): NumericRange {
  return { min: range.min, max: range.max };
}

/** A stateless viewport constrained to the axis extents or explicit crops. */
export function createViewportModel(axes: ViewportAxes, options: ViewportOptions): ViewportModel | undefined {
  if (axes.time.extent === null || axes.frequency.extent === null) return undefined;

  const timeBounds = options.timeBounds === undefined ? axes.time.extent : options.timeBounds;
  const frequencyBounds = options.frequencyBounds === undefined ? axes.frequency.extent : options.frequencyBounds;
  assertRangeWithin(timeBounds, axes.time.extent);
  assertRangeWithin(frequencyBounds, axes.frequency.extent);

  const timeDomain = copyRange(timeBounds);
  const frequencyDomain = copyRange(frequencyBounds);
  const suppliedScale = options.frequencyScale;
  // Validate the scale before copying its configuration.
  const frequencyFullScale = createFrequencyScale(frequencyDomain, { start: 0, end: 1 }, suppliedScale);
  const frequencyScale = typeof suppliedScale === 'object' ? { ...suppliedScale } : suppliedScale;
  const timeFullScale = createLinearScale(timeDomain, { start: 0, end: 1 });

  function validateViewport(viewport: Viewport): void {
    normalizedViewportRange(viewport.timeSeconds, timeFullScale);
    normalizedViewportRange(viewport.frequencyHz, frequencyFullScale);
  }

  return {
    bounds: { timeSeconds: copyRange(timeDomain), frequencyHz: copyRange(frequencyDomain) },
    frequencyScale: typeof frequencyScale === 'object' ? { ...frequencyScale } : frequencyScale,
    zoom(viewport, changes) {
      validateViewport(viewport);
      if (!changes || changes.time === null || changes.frequency === null) throw new TypeError('Invalid zoom options');

      return {
        timeSeconds:
          changes.time === undefined
            ? copyRange(viewport.timeSeconds)
            : zoomRange(
                viewport.timeSeconds,
                timeFullScale,
                changes.time.factor,
                changes.time.anchor === undefined ? 0.5 : changes.time.anchor,
              ),
        frequencyHz:
          changes.frequency === undefined
            ? copyRange(viewport.frequencyHz)
            : zoomRange(
                viewport.frequencyHz,
                frequencyFullScale,
                changes.frequency.factor,
                changes.frequency.anchor === undefined ? 0.5 : changes.frequency.anchor,
              ),
      };
    },
    pan(viewport, changes) {
      validateViewport(viewport);
      if (!changes) throw new TypeError('Invalid pan options');

      return {
        timeSeconds:
          changes.time === undefined
            ? copyRange(viewport.timeSeconds)
            : panRange(viewport.timeSeconds, timeFullScale, changes.time),
        frequencyHz:
          changes.frequency === undefined
            ? copyRange(viewport.frequencyHz)
            : panRange(viewport.frequencyHz, frequencyFullScale, changes.frequency),
      };
    },
    scales(viewport, positions) {
      validateViewport(viewport);
      return {
        time: createLinearScale(viewport.timeSeconds, positions.time),
        frequency: createFrequencyScale(viewport.frequencyHz, positions.frequency, frequencyScale),
      };
    },
    visibleRanges(viewport) {
      validateViewport(viewport);
      return {
        frames: visibleCellRange(axes.time, viewport.timeSeconds),
        bins: visibleCellRange(axes.frequency, viewport.frequencyHz),
      };
    },
  };
}
