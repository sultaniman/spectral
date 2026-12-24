/** Draws axis lines, tick marks, and labels into an SVG group. */

import type { AxisTick, PositionRange } from '@spectrals/visualization';
import { createSvgLine, SVG_NAMESPACE } from './svg.js';

/** Axis orientation, position range, ticks, and label geometry. */
export interface DrawAxisOptions {
  readonly range: PositionRange;
  readonly ticks: readonly AxisTick[];
  readonly side: 'top' | 'bottom' | 'left' | 'right';
  readonly offset: number;
  readonly tickLength?: number;
  readonly labelGap?: number;
}

/**
 * Replaces the children of a dedicated axis group without changing its parent SVG.
 * @see https://www.w3.org/TR/SVG2/text.html#TextAnchorProperty
 */
export function drawAxis(group: SVGGElement, options: DrawAxisOptions): void {
  const { range, ticks, side, offset, tickLength = 6, labelGap = 3 } = options;
  const horizontal = side === 'top' || side === 'bottom';
  const direction = side === 'top' || side === 'left' ? -1 : 1;
  const tickEnd = offset + direction * tickLength;
  const labelPosition = tickEnd + direction * labelGap;
  if (
    !['top', 'bottom', 'left', 'right'].includes(side) ||
    ![range.start, range.end, offset, tickLength, labelGap, tickEnd, labelPosition].every(
      Number.isFinite,
    ) ||
    tickLength < 0 ||
    labelGap < 0
  ) {
    throw new RangeError('Invalid axis geometry');
  }

  const min = Math.min(range.start, range.end);
  const max = Math.max(range.start, range.end);

  for (const tick of ticks) {
    if (
      !Number.isFinite(tick.value) ||
      !Number.isFinite(tick.position) ||
      tick.position < min ||
      tick.position > max ||
      typeof tick.label !== 'string'
    ) {
      throw new RangeError('Invalid axis tick');
    }
  }

  const document = group.ownerDocument;
  const fragment = document.createDocumentFragment();
  fragment.append(
    horizontal
      ? createSvgLine(document, range.start, offset, range.end, offset)
      : createSvgLine(document, offset, range.start, offset, range.end),
  );

  for (const tick of ticks) {
    fragment.append(
      horizontal
        ? createSvgLine(document, tick.position, offset, tick.position, tickEnd)
        : createSvgLine(document, offset, tick.position, tickEnd, tick.position),
    );

    const label = document.createElementNS(SVG_NAMESPACE, 'text');
    label.setAttribute('x', String(horizontal ? tick.position : labelPosition));
    label.setAttribute('y', String(horizontal ? labelPosition : tick.position));
    label.setAttribute('fill', 'currentColor');
    label.setAttribute(
      'text-anchor',
      horizontal
        ? tick.position === min
          ? 'start'
          : tick.position === max
            ? 'end'
            : 'middle'
        : side === 'left'
          ? 'end'
          : 'start',
    );
    label.setAttribute(
      'dominant-baseline',
      horizontal ? (side === 'top' ? 'auto' : 'hanging') : 'middle',
    );
    label.textContent = tick.label;
    fragment.append(label);
  }

  group.replaceChildren(fragment);
}
