/** Draws projected annotation markers and regions as SVG overlays. */

import type { AnnotationProjection } from '@spectrals/visualization';
import { createSvgLine, SVG_NAMESPACE } from './svg.js';

const ANNOTATION_FILL_OPACITY = 0.12;
const LABEL_PADDING = 3;

/** Darken or lighten a validated RGB color toward black or white. */
function shade(color: string, toward: number): string {
  const channels = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(color.slice(offset, offset + 2), 16);
    return Math.round(channel * 0.55 + toward * 0.45)
      .toString(16)
      .padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

/** Choose black or white by relative luminance to maximize text contrast. */
function contrastingText(color: string): string {
  const channels = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.179 ? '#000' : '#fff';
}

/** Theme-responsive visual roles, using only native six-digit colors. */
function annotationStyles(color: string | undefined) {
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
    return {
      fill: 'currentColor',
      border: 'currentColor',
      labelText: 'var(--spectral-annotation-default-label-color, light-dark(#fff, #000))',
    };
  }

  const lightBorder = shade(color, 0);
  const darkBorder = shade(color, 255);
  return {
    fill: color,
    border: `light-dark(${lightBorder}, ${darkBorder})`,
    labelText: `light-dark(${contrastingText(lightBorder)}, ${contrastingText(darkBorder)})`,
  };
}

/**
 * Replace a borrowed SVG group's contents with projected annotation overlays.
 * Interactive mode enables hit targets on labels, regions, and markers.
 * Throws RangeError for invalid projected geometry.
 */
export function drawAnnotations(
  group: SVGGElement,
  annotations: readonly AnnotationProjection[],
  options: { readonly interactive?: boolean; readonly movable?: boolean } = {},
): void {
  const document = group.ownerDocument;
  const fragment = document.createDocumentFragment();
  const cursor = options.movable ? 'move' : 'pointer';
  const labels: {
    backing: SVGRectElement;
    text: SVGTextElement;
    x: number;
    y: number;
  }[] = [];

  for (const annotation of annotations) {
    const item = document.createElementNS(SVG_NAMESPACE, 'g');
    item.setAttribute('data-annotation-id', annotation.id);
    item.setAttribute('pointer-events', 'none');
    if (annotation.active) item.setAttribute('data-active', '');

    const styles = annotationStyles(annotation.color);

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

      const line = createSvgLine(document, x, vertical.start, x, vertical.end);
      line.setAttribute('data-annotation-part', 'geometry');
      line.setAttribute('stroke', `var(--spectral-annotation-border, ${styles.border})`);
      line.setAttribute('stroke-width', annotation.active ? '3' : '1');
      item.append(line);
      if (options.interactive) {
        const hit = createSvgLine(document, x, vertical.start, x, vertical.end);
        hit.setAttribute('data-annotation-part', 'hitbox');
        hit.setAttribute('stroke', 'transparent');
        hit.setAttribute('stroke-width', '14');
        hit.setAttribute('pointer-events', 'stroke');
        hit.style.cursor = cursor;
        item.append(hit);
      }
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

      element.setAttribute('data-annotation-part', 'geometry');
      element.setAttribute('fill', `var(--spectral-annotation-fill, ${styles.fill})`);
      element.setAttribute(
        'fill-opacity',
        `var(--spectral-annotation-opacity, ${ANNOTATION_FILL_OPACITY})`,
      );
      element.setAttribute(
        'stroke',
        `var(--spectral-annotation-border, ${styles.border})`,
      );
      element.setAttribute('stroke-width', annotation.active ? '3' : '1');
      if (options.interactive) {
        element.setAttribute('pointer-events', 'all');
        element.style.cursor = cursor;
      }

      item.append(element);
    }

    if (annotation.label !== undefined) {
      const backing = document.createElementNS(SVG_NAMESPACE, 'rect');
      backing.setAttribute('data-annotation-part', 'label-background');
      backing.setAttribute('x', String(x));
      backing.setAttribute('y', String(y));
      backing.setAttribute(
        'fill',
        `var(--spectral-annotation-label-background, ${styles.border})`,
      );
      backing.setAttribute('fill-opacity', '1');
      if (options.interactive) {
        backing.setAttribute('pointer-events', 'all');
        backing.style.cursor = cursor;
      }

      const text = document.createElementNS(SVG_NAMESPACE, 'text');
      text.setAttribute('data-annotation-part', 'label');
      text.setAttribute('x', String(x + LABEL_PADDING));
      text.setAttribute('y', String(y + LABEL_PADDING));
      text.setAttribute(
        'fill',
        `var(--spectral-annotation-label-color, ${styles.labelText})`,
      );
      text.setAttribute('dominant-baseline', 'hanging');
      text.textContent = annotation.label;
      item.append(backing, text);
      labels.push({ backing, text, x, y });
    }

    fragment.append(item);
  }

  group.replaceChildren(fragment);

  // Measure the actual inherited font after attachment, before writing any backing geometry.
  const bounds = labels.map(({ text }) => text.getBBox());
  labels.forEach(({ backing, text, x, y }, index) => {
    const box = bounds[index];
    const textX = x + LABEL_PADDING;
    const textY = y + LABEL_PADDING;

    // Keep the backing flush with the annotation and compensate for the font's measured bounds.
    text.setAttribute('x', String(textX + (textX - box.x)));
    text.setAttribute('y', String(textY + (textY - box.y)));
    backing.setAttribute('width', String(box.width + LABEL_PADDING * 2));
    backing.setAttribute('height', String(box.height + LABEL_PADDING * 2));
  });
}
