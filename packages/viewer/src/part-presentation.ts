/** Apply framework-normalized presentation overrides to a viewer-owned part. */
export function applyPartPresentation(
  target: Element,
  options: {
    readonly className?: string;
    readonly label?: string;
    readonly styles: readonly {
      readonly property: string;
      readonly value?: string;
      readonly priority?: string;
    }[];
  },
): () => void {
  const oldClass = target.getAttribute('class');
  const oldLabel = target.getAttribute('aria-label');
  if (options.className)
    target.setAttribute('class', [oldClass, options.className].filter(Boolean).join(' '));

  const style = (target as HTMLElement | SVGElement).style;
  const saved = options.styles.map(({ property, value, priority }) => {
    const previous = [
      property,
      style.getPropertyValue(property),
      style.getPropertyPriority(property),
    ] as const;
    if (value !== undefined) style.setProperty(property, value, priority);
    return previous;
  });
  if (options.label !== undefined) target.setAttribute('aria-label', options.label);

  return () => {
    for (const [property, value, priority] of saved) {
      if (value) style.setProperty(property, value, priority);
      else style.removeProperty(property);
    }

    for (const [attribute, value] of [
      ['class', oldClass],
      ['aria-label', oldLabel],
    ] as const) {
      if (value === null) target.removeAttribute(attribute);
      else target.setAttribute(attribute, value);
    }
  };
}
