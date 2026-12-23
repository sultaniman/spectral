/** Draws projected annotation markers and regions as SVG overlays. */

import type { AnnotationProjection } from '@spectral/visualization';
import { createSvgLine, SVG_NAMESPACE } from './svg.js';

const ANNOTATION_FILL_OPACITY = 0.12;
const LABEL_INSET = 2;

/** Draw persistent annotation overlays in a dedicated, pointer-transparent SVG group. */
export function drawAnnotations(
  group: SVGGElement,
  annotations: readonly AnnotationProjection[],
): void {
  const document = group.ownerDocument;
  const fragment = document.createDocumentFragment();

  for (const annotation of annotations) {
    const item = document.createElementNS(SVG_NAMESPACE, 'g');
    item.setAttribute('data-annotation-id', annotation.id);
    item.setAttribute('pointer-events', 'none');

    let x: number;
    let y: number;

    if (annotation.kind === 'marker') {
      const { vertical } = annotation;
      x = annotation.x;
      y = Math.min(vertical.start, vertical.end);
      if (
        ![x, vertical.start, vertical.end].every(Number.isFinite) ||
        vertical.start === vertical.end
      ) {
        throw new RangeError('Invalid annotation marker geometry');
      }

      item.append(createSvgLine(document, x, vertical.start, x, vertical.end));
    } else {
      const { rect } = annotation;
      const { width, height } = rect;
      x = rect.x;
      y = rect.y;
      if (
        ![x, y, width, height, x + width, y + height].every(Number.isFinite) ||
        width <= 0 ||
        height <= 0
      ) {
        throw new RangeError('Invalid annotation region geometry');
      }

      const element = document.createElementNS(SVG_NAMESPACE, 'rect');
      for (const [name, value] of Object.entries({ x, y, width, height })) {
        element.setAttribute(name, String(value));
      }

      element.setAttribute('fill', 'currentColor');
      element.setAttribute('fill-opacity', String(ANNOTATION_FILL_OPACITY));
      element.setAttribute('stroke', 'currentColor');
      item.append(element);
    }

    if (annotation.label !== undefined) {
      const text = document.createElementNS(SVG_NAMESPACE, 'text');
      text.setAttribute('x', String(x + LABEL_INSET));
      text.setAttribute('y', String(y + LABEL_INSET));
      text.setAttribute('fill', 'currentColor');
      text.setAttribute('dominant-baseline', 'hanging');
      text.textContent = annotation.label;
      item.append(text);
    }

    fragment.append(item);
  }

  group.replaceChildren(fragment);
}
