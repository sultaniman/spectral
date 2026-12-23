/** Provides time-only navigation using shared viewport range math. */

import type { NumericRange } from './ranges.js';
import { createLinearScale } from './scales.js';
import type { AxisZoom } from './viewport.js';
import { normalizedViewportRange, panRange, zoomRange } from './viewport-range.js';

/** Time-only bounded range validation, zoom, and pan. */
export interface TimeNavigation {
  readonly bounds: NumericRange;
  validate(range: NumericRange): void;
  zoom(range: NumericRange, options: AxisZoom): NumericRange;
  pan(range: NumericRange, fraction: number): NumericRange;
}

/** Time-only navigation using the same normalized range math as a plot viewport. */
export function createTimeNavigation(bounds: NumericRange): TimeNavigation {
  const scale = createLinearScale(bounds, { start: 0, end: 1 });
  const domain = Object.freeze({ ...scale.domain });

  return {
    bounds: domain,
    validate(range) {
      normalizedViewportRange(range, scale);
    },
    zoom(range, options) {
      return zoomRange(
        range,
        scale,
        options.factor,
        options.anchor === undefined ? 0.5 : options.anchor,
      );
    },
    pan(range, fraction) {
      return panRange(range, scale, fraction);
    },
  };
}
