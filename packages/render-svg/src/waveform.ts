/** Renders projected waveform envelope bars as SVG rectangles. */

import type { WaveformEnvelopeResult } from '@spectrals/core';
import { createWaveformBars, type WaveformBarOptions } from '@spectrals/visualization';
import { SVG_NAMESPACE } from './svg.js';

/** Waveform envelope and projected bar geometry settings. */
export interface DrawWaveformOptions extends WaveformBarOptions {
  readonly envelope: WaveformEnvelopeResult;
}

/**
 * Replaces all children of svg. Style its bars using CSS and currentColor.
 * Zero dimensions clear the children and disable SVG rendering via the viewBox.
 * @see https://www.w3.org/TR/SVG/latest/shapes.html#RectElement
 * @see https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/viewBox
 */
export function drawWaveform(svg: SVGSVGElement, options: DrawWaveformOptions): void {
  const bars = createWaveformBars(options.envelope, options);
  const document = svg.ownerDocument;
  const fragment = document.createDocumentFragment();

  for (const bar of bars) {
    const rect = document.createElementNS(SVG_NAMESPACE, 'rect');
    rect.setAttribute('x', String(bar.x));
    rect.setAttribute('y', String(bar.y));
    rect.setAttribute('width', String(bar.width));
    rect.setAttribute('height', String(bar.height));
    rect.setAttribute('rx', String(bar.radius));
    rect.style.setProperty('--spectral-waveform-rendered-radius', `${bar.radius}px`);
    rect.setAttribute('fill', 'currentColor');
    rect.setAttribute('data-spectral-part', 'bar');
    fragment.append(rect);
  }

  svg.setAttribute('viewBox', `0 0 ${options.width} ${options.height}`);
  svg.replaceChildren(fragment);
}
