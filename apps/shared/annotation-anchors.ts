/** Locate annotation geometry in registered playground plots for virtual popover anchors. */
import type { Annotation } from '@spectrals/annotations';
import type { PlotHandle } from '@spectrals/viewer';
import { projectAnnotation } from '@spectrals/visualization';

export type AnnotationAnchors = ReturnType<typeof createAnnotationAnchors>;

type RectEdges = Pick<DOMRectReadOnly, 'left' | 'top' | 'right' | 'bottom'>;

/** Intersect two rectangles in viewport-relative CSS coordinates. */
function intersectRect(rect: RectEdges, bounds: RectEdges): DOMRect | null {
  const left = Math.max(rect.left, bounds.left);
  const top = Math.max(rect.top, bounds.top);
  const right = Math.min(rect.right, bounds.right);
  const bottom = Math.min(rect.bottom, bounds.bottom);
  return left < right && top < bottom
    ? new DOMRect(left, top, right - left, bottom - top)
    : null;
}

function visibleRect(element: Element, rect: DOMRectReadOnly): DOMRect | null {
  const win = element.ownerDocument.defaultView;
  if (!win || !element.isConnected) return null;

  const viewport = win.visualViewport;
  const left = viewport?.offsetLeft ?? 0;
  const top = viewport?.offsetTop ?? 0;
  return intersectRect(rect, {
    left,
    top,
    right: left + (viewport?.width ?? win.innerWidth),
    bottom: top + (viewport?.height ?? win.innerHeight),
  });
}

/** Return the visible portion of a fallback trigger, or null when it has left the viewport. */
export function visibleAnnotationAnchor(
  element: Element | null | undefined,
): DOMRect | null {
  return element ? visibleRect(element, element.getBoundingClientRect()) : null;
}

/** A registry borrows mounted plot handles and root elements until unregistered. */
export function createAnnotationAnchors() {
  const entries = new Set<{ plot: PlotHandle; root: HTMLElement }>();
  const listeners = new Set<() => void>();
  let pointer: { plot: PlotHandle; id: number } | undefined;
  let preferred: { viewId: string; channelIndex?: number } | undefined;

  function notify(): void {
    for (const listener of Array.from(listeners)) listener();
  }

  return {
    register(plot: PlotHandle, root: HTMLElement): () => void {
      const entry = { plot, root };
      entries.add(entry);
      let previous = plot.getSnapshot();
      const unsubscribe = plot.subscribe(() => {
        const next = plot.getSnapshot();
        if (next.controller.source !== previous.controller.source) preferred = undefined;

        if (next.controller.selections !== previous.controller.selections) {
          if (pointer?.plot === plot && next.controller.selections.length > 0) {
            preferred = { viewId: next.viewId, channelIndex: next.channelIndex };
          } else if (!pointer || next.controller.selections.length === 0) {
            preferred = undefined;
          }
        }

        const changed =
          next.scales !== previous.scales ||
          next.sourceId !== previous.sourceId ||
          next.channelIndex !== previous.channelIndex ||
          next.width !== previous.width ||
          next.height !== previous.height;
        previous = next;
        if (changed) notify();
      });
      const win = root.ownerDocument.defaultView;
      const observer =
        typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(notify);
      observer?.observe(root);
      const element = root.matches('[data-spectral-part="plot"]')
        ? root
        : root.querySelector('[data-spectral-part="plot"]');
      if (element && element !== root) observer?.observe(element);

      const onPointerDown = (event: PointerEvent) => {
        if (event.isPrimary && event.button === 0)
          pointer = { plot, id: event.pointerId };
      };
      const onPointerEnd = (event: PointerEvent) => {
        const ending = pointer;
        if (ending?.id === event.pointerId)
          setTimeout(() => {
            if (pointer === ending) pointer = undefined;
          }, 0);
      };
      const reposition = () => notify();
      element?.addEventListener('pointerdown', onPointerDown as EventListener, true);
      win?.addEventListener('pointerup', onPointerEnd, true);
      win?.addEventListener('pointercancel', onPointerEnd, true);
      win?.addEventListener('resize', reposition);
      win?.addEventListener('scroll', reposition, true);
      win?.visualViewport?.addEventListener('resize', reposition);
      win?.visualViewport?.addEventListener('scroll', reposition);
      notify();
      return () => {
        unsubscribe();
        observer?.disconnect();
        element?.removeEventListener('pointerdown', onPointerDown as EventListener, true);
        win?.removeEventListener('pointerup', onPointerEnd, true);
        win?.removeEventListener('pointercancel', onPointerEnd, true);
        win?.removeEventListener('resize', reposition);
        win?.removeEventListener('scroll', reposition, true);
        win?.visualViewport?.removeEventListener('resize', reposition);
        win?.visualViewport?.removeEventListener('scroll', reposition);
        if (pointer?.plot === plot) pointer = undefined;
        if (preferred?.viewId === plot.viewId) preferred = undefined;

        entries.delete(entry);
        notify();
      };
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getPreferredView() {
      return preferred;
    },
    getRect(
      annotation: Annotation | undefined,
      preferredViewId?: string,
    ): DOMRect | null {
      if (!annotation) return null;

      const frequency = 'frequencyHz' in annotation.region;
      const priority = (plot: PlotHandle) =>
        plot.viewId === preferredViewId
          ? 0
          : plot.getSnapshot().kind === (frequency ? 'spectrogram' : 'waveform')
            ? 1
            : 2;
      const candidates = [...entries].sort((a, b) => priority(a.plot) - priority(b.plot));
      // A frequency annotation should use its full geometry when a spectral view is available.
      const hasFrequency = candidates.some(
        ({ plot }) => plot.getSnapshot().scales?.frequency !== undefined,
      );
      for (const { plot, root } of candidates) {
        const { sourceId, channelIndex, scales, width, height } = plot.getSnapshot();
        if (!scales || !sourceId || (frequency && hasFrequency && !scales.frequency))
          continue;

        const projection = projectAnnotation(annotation, {
          source: sourceId,
          channelIndex,
          scales,
          vertical: { start: 0, end: height },
        });
        if (!projection) continue;

        const element = root.matches('[data-spectral-part="plot"]')
          ? root
          : root.querySelector('[data-spectral-part="plot"]');
        if (!element || !element.isConnected || width <= 0 || height <= 0) continue;

        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;

        const visible = visibleRect(element, rect);
        if (!visible) continue;

        const region =
          projection.kind === 'marker'
            ? {
                x: projection.x,
                y: Math.min(projection.vertical.start, projection.vertical.end),
                width: 1,
                height: Math.abs(projection.vertical.end - projection.vertical.start),
              }
            : projection.rect;
        const scaleX = rect.width / width;
        const scaleY = rect.height / height;
        const regionWidth =
          projection.kind === 'marker'
            ? Math.min(rect.width, Math.max(1, scaleX))
            : region.width * scaleX;
        const x = Math.min(rect.right - regionWidth, rect.left + region.x * scaleX);
        const clipped = intersectRect(
          new DOMRect(
            x,
            rect.top + region.y * scaleY,
            regionWidth,
            region.height * scaleY,
          ),
          visible,
        );
        if (!clipped) continue;

        if (projection.kind === 'marker' && clipped.width < 1) {
          if (visible.width < 1) continue;

          return new DOMRect(
            Math.min(clipped.x, visible.right - 1),
            clipped.y,
            1,
            clipped.height,
          );
        }

        return clipped;
      }

      return null;
    },
  };
}
