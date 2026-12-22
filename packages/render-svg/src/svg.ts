export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

export function createSvgLine(document: Document, x1: number, y1: number, x2: number, y2: number): SVGLineElement {
  const element = document.createElementNS(SVG_NAMESPACE, 'line');
  for (const [name, value] of Object.entries({ x1, y1, x2, y2 })) {
    element.setAttribute(name, String(value));
  }

  element.setAttribute('stroke', 'currentColor');
  return element;
}
