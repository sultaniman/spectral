/** Draws selection overlays and interactive resize handle geometry. */

import type {
  SelectionHandleProjection,
  SelectionProjection,
} from '@spectrals/visualization';
import { SVG_NAMESPACE } from './svg.js';

const DEFAULT_SELECTION_OPACITY = 0.18;

/** Replace the dedicated selection group without changing the underlying plot. */
export function drawSelection(
  group: SVGGElement,
  projection: SelectionProjection | undefined,
): void {
  if (!projection) {
    group.replaceChildren();
    return;
  }

  const { x, y, width, height } = projection;
  if (
    ![x, y, width, height, x + width, y + height].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0
  ) {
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

/** Draw edge hit areas and visible handles separately from the selection fill. */
export function drawSelectionHandles(
  group: SVGGElement,
  projection: SelectionProjection | undefined,
  handles: readonly SelectionHandleProjection[],
  part: 'selection' | 'annotation' = 'selection',
): void {
  if (!projection) {
    group.replaceChildren();
    return;
  }

  const doc = group.ownerDocument;
  const fragment = doc.createDocumentFragment();
  const size = 8;
  const hitSize = 14;
  const hitRange = (position: number, center: number) => {
    const min =
      position < center
        ? position - hitSize / 2
        : Math.max(center, position - hitSize / 2);
    const max =
      position < center
        ? Math.min(center, position + hitSize / 2)
        : position + hitSize / 2;
    return { min, max };
  };
  for (const handle of handles) {
    const id = [
      handle.time && `time-${handle.time}`,
      handle.frequency && `frequency-${handle.frequency}`,
    ]
      .filter(Boolean)
      .join('-');
    const hit = doc.createElementNS(SVG_NAMESPACE, 'rect');
    hit.setAttribute('data-spectral-part', `${part}-handle-hitbox`);
    hit.setAttribute('data-spectral-handle', id);
    if (handle.time) hit.setAttribute('data-time-edge', handle.time);
    if (handle.frequency) hit.setAttribute('data-frequency-edge', handle.frequency);
    const x = handle.time
      ? hitRange(handle.x, projection.x + projection.width / 2)
      : { min: projection.x, max: projection.x + projection.width };
    const y = handle.frequency
      ? hitRange(handle.y, projection.y + projection.height / 2)
      : { min: projection.y, max: projection.y + projection.height };
    hit.setAttribute('x', String(x.min));
    hit.setAttribute('y', String(y.min));
    hit.setAttribute('width', String(x.max - x.min));
    hit.setAttribute('height', String(y.max - y.min));
    hit.setAttribute('fill', 'transparent');
    hit.setAttribute('pointer-events', 'all');
    hit.style.cursor =
      handle.time && handle.frequency
        ? handle.x < projection.x + projection.width / 2 ===
          handle.y < projection.y + projection.height / 2
          ? 'nwse-resize'
          : 'nesw-resize'
        : handle.time
          ? 'ew-resize'
          : 'ns-resize';

    const marker = doc.createElementNS(SVG_NAMESPACE, 'rect');
    marker.setAttribute('data-spectral-part', `${part}-handle`);
    marker.setAttribute('data-spectral-handle', id);
    marker.setAttribute('x', String(handle.x - size / 2));
    marker.setAttribute('y', String(handle.y - size / 2));
    marker.setAttribute('width', String(size));
    marker.setAttribute('height', String(size));
    marker.setAttribute('fill', 'currentColor');
    marker.setAttribute('pointer-events', 'none');
    fragment.append(hit, marker);
  }

  group.replaceChildren(fragment);
}
