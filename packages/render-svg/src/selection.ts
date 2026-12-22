import type { SelectionProjection } from '@spectral/visualization';
import { SVG_NAMESPACE } from './svg.js';

const DEFAULT_SELECTION_OPACITY = 0.18;

/** Replace the dedicated selection group without changing the underlying plot. */
export function drawSelection(group: SVGGElement, projection: SelectionProjection | undefined): void {
  if (!projection) {
    group.replaceChildren();
    return;
  }

  const { x, y, width, height } = projection;
  if (![x, y, width, height, x + width, y + height].every(Number.isFinite) || width <= 0 || height <= 0) {
    throw new RangeError('Invalid selection geometry');
  }

  const rect = group.ownerDocument.createElementNS(SVG_NAMESPACE, 'rect');
  for (const [name, value] of Object.entries({ x, y, width, height })) {
    rect.setAttribute(name, String(value));
  }

  rect.setAttribute('fill', 'currentColor');
  rect.setAttribute('fill-opacity', String(DEFAULT_SELECTION_OPACITY));
  rect.setAttribute('pointer-events', 'none');
  group.replaceChildren(rect);
}
