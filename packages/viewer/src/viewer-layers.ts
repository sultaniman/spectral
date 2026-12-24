/** Updates independently mountable axes and interaction overlays. */

import {
  drawAnnotations,
  drawAxis,
  drawCursor,
  drawSelection,
  drawSelectionHandles,
} from '@spectrals/render-svg';
import {
  annotationSelection,
  createAmplitudeTicks,
  createFrequencyTicks,
  createTimeTicks,
  projectAnnotation,
  projectCursor,
  projectSelection,
  projectSelectionHandles,
} from '@spectrals/visualization';
import type { PlotSnapshot } from './plot.js';
import type { ViewerPart } from './viewer-root.js';

/** Group the DOM elements used for axes and overlays. */
export interface ViewerLayerElements {
  readonly root: HTMLElement;
  readonly plot: HTMLElement;
  readonly overlay: SVGSVGElement;
  readonly axes: SVGSVGElement;
  readonly selections: SVGGElement;
  readonly selectionBody: SVGRectElement;
  readonly preview: SVGGElement;
  readonly selectionHandles: SVGGElement;
  readonly cursor: SVGGElement;
  readonly annotations: SVGGElement;
  readonly annotationHandles: SVGGElement;
  readonly playback: SVGGElement;
  readonly timeAxis: SVGGElement;
  readonly verticalAxis: SVGGElement;
  readonly partNodes: Record<ViewerLayerPart, readonly Element[]>;
}

/** Borrows existing layer elements; each layer is redrawn only when its inputs change. */
export type ViewerLayerPart = Exclude<ViewerPart, 'surface' | 'loading'>;

/** Draw active axes and overlays from plot snapshots. */
export function createViewerLayers(elements: ViewerLayerElements) {
  const {
    root,
    plot,
    overlay,
    axes,
    selections,
    selectionBody,
    preview,
    selectionHandles,
    cursor,
    annotations,
    annotationHandles,
    playback,
    timeAxis,
    verticalAxis,
  } = elements;
  const doc = root.ownerDocument;
  const keys = new Map<string, readonly unknown[]>();
  let disposed = false;
  const active = new Set<ViewerLayerPart>();
  const partForKey = (name: string): ViewerLayerPart =>
    (
      {
        selections: 'selection',
        preview: 'selection',
        handles: 'selection',
        'annotation-handles': 'annotations',
        playback: 'playhead',
      } as Record<string, ViewerLayerPart>
    )[name] ?? (name as ViewerLayerPart);
  const changed = (name: string, key: readonly unknown[]) => {
    if (name !== 'overlay' && name !== 'empty' && !active.has(partForKey(name)))
      return false;

    const previous = keys.get(name);
    if (
      previous &&
      key.length === previous.length &&
      key.every((value, i) => value === previous[i])
    )
      return false;

    keys.set(name, key);
    return true;
  };

  return {
    setActive(part: ViewerLayerPart, enabled: boolean) {
      if (enabled) active.add(part);
      else active.delete(part);

      for (const key of keys.keys()) if (partForKey(key) === part) keys.delete(key);

      if (!enabled)
        for (const element of elements.partNodes[part]) element.replaceChildren();
    },
    draw(
      view: PlotSnapshot,
      hideSelectionHandles: boolean,
      interactiveAnnotations = false,
      movableAnnotations = false,
      draggablePlayhead = false,
    ) {
      if (disposed) return;

      const s = view.controller;
      const current = view.scales;
      const { width, height } = view;
      if (changed('overlay', [width, height]))
        overlay.setAttribute('viewBox', `0 0 ${width} ${height}`);

      if (!current) {
        if (changed('empty', [current])) {
          selectionBody.style.display = 'none';
          for (const [part, element] of [
            ['selection', selections],
            ['selection', preview],
            ['selection', selectionHandles],
            ['cursor', cursor],
            ['annotations', annotations],
            ['annotations', annotationHandles],
            ['playhead', playback],
            ['time-axis', timeAxis],
            ['vertical-axis', verticalAxis],
          ] as const)
            if (active.has(part)) element.replaceChildren();

          annotationHandles.removeAttribute('data-annotation-id');
          for (const key of [
            'selections',
            'preview',
            'handles',
            'cursor',
            'annotations',
            'annotation-handles',
            'playback',
            'time-axis',
            'vertical-axis',
          ])
            keys.delete(key);
        }

        return;
      }

      keys.delete('empty');
      const vertical = { start: 0, end: height };
      if (changed('selections', [current, height, s.selections, !!s.selectionPreview])) {
        selections.replaceChildren();
        const committed = s.selectionPreview ? s.selections.slice(0, -1) : s.selections;
        for (const selection of committed) {
          const group = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
          drawSelection(group, projectSelection(selection, current, vertical));
          selections.append(group);
        }
      }

      if (changed('preview', [current, height, s.selectionPreview]))
        drawSelection(preview, projectSelection(s.selectionPreview, current, vertical));

      const activeSelection = s.selectionPreview ?? s.selections.at(-1);
      if (
        changed('handles', [
          current,
          height,
          activeSelection,
          hideSelectionHandles,
          !!s.selectionPreview,
        ])
      ) {
        const projection = hideSelectionHandles
          ? undefined
          : projectSelection(activeSelection, current, vertical);
        const hitbox = s.selectionPreview ? undefined : projection;
        selectionBody.style.display = hitbox ? '' : 'none';
        if (hitbox) {
          for (const [name, value] of Object.entries(hitbox)) {
            selectionBody.setAttribute(name, String(value));
          }
        }

        drawSelectionHandles(
          selectionHandles,
          projection,
          projection ? projectSelectionHandles(activeSelection, current, vertical) : [],
        );
      }

      if (changed('cursor', [current, width, height, s.cursor, view.viewId])) {
        drawCursor(cursor, {
          projection: projectCursor(s.cursor, view.viewId, current),
          time: { start: 0, end: width },
          vertical,
        });
      }

      const activeId = s.annotationPreview?.id ?? s.activeAnnotationId;
      const activeAnnotation =
        s.annotationPreview ??
        (interactiveAnnotations && activeId
          ? s.annotations.find(({ id }) => id === activeId)
          : undefined);
      const annotationView = s.sourceId
        ? {
            source: s.sourceId,
            channelIndex: view.channelIndex,
            activeAnnotationId: activeId,
            scales: current,
            vertical,
          }
        : undefined;
      if (
        changed('annotations', [
          current,
          height,
          s.sourceId,
          s.annotations,
          s.activeAnnotationId,
          s.annotationPreview,
          view.channelIndex,
          interactiveAnnotations,
          movableAnnotations,
        ])
      ) {
        const draft = s.annotationPreview;
        const records = draft
          ? [...s.annotations.filter(({ id }) => id !== draft.id), draft]
          : s.annotations;
        const projections = annotationView
          ? records.flatMap((annotation) => {
              const projected = projectAnnotation(annotation, annotationView);
              return projected ? [projected] : [];
            })
          : [];
        drawAnnotations(annotations, projections, {
          interactive: interactiveAnnotations,
          movable: movableAnnotations,
        });
      }

      if (
        changed('annotation-handles', [
          current,
          height,
          s.sourceId,
          activeAnnotation,
          view.channelIndex,
          interactiveAnnotations,
          hideSelectionHandles,
        ])
      ) {
        const selection =
          interactiveAnnotations &&
          !hideSelectionHandles &&
          activeAnnotation &&
          annotationView
            ? annotationSelection(activeAnnotation, annotationView)
            : undefined;
        const handles = projectSelectionHandles(selection, current, vertical).filter(
          (handle) => activeAnnotation?.region.kind !== 'frequency-range' || !handle.time,
        );
        if (activeAnnotation && handles.length)
          annotationHandles.setAttribute('data-annotation-id', activeAnnotation.id);
        else annotationHandles.removeAttribute('data-annotation-id');

        drawSelectionHandles(
          annotationHandles,
          projectSelection(selection, current, vertical),
          handles,
          'annotation',
        );
      }

      if (
        changed('playback', [
          current,
          width,
          height,
          s.playback.playing,
          s.playback.timeSeconds,
          draggablePlayhead,
        ])
      ) {
        playback.replaceChildren();
        if (
          (draggablePlayhead || s.playback.playing || s.playback.timeSeconds > 0) &&
          s.playback.timeSeconds >= current.time.domain.min &&
          s.playback.timeSeconds <= current.time.domain.max
        ) {
          const line = doc.createElementNS('http://www.w3.org/2000/svg', 'line');
          const x = current.time.toPosition(s.playback.timeSeconds);
          line.setAttribute('x1', String(x));
          line.setAttribute('x2', String(x));
          line.setAttribute('y1', '0');
          line.setAttribute('y2', String(height));
          line.setAttribute('stroke', 'currentColor');
          playback.append(line);
          if (draggablePlayhead) {
            const hitRadius = 7;
            const hitbox = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
            const left = Math.max(0, x - hitRadius);
            const right = Math.min(width, x + hitRadius);
            hitbox.setAttribute('data-spectral-part', 'playhead-hitbox');
            hitbox.setAttribute('x', String(left));
            hitbox.setAttribute('y', '0');
            hitbox.setAttribute('width', String(right - left));
            hitbox.setAttribute('height', String(height));
            hitbox.setAttribute('fill', 'transparent');
            hitbox.setAttribute('pointer-events', 'all');
            hitbox.style.cursor = 'ew-resize';
            playback.append(hitbox);
          }
        }
      }

      const bounds = root.getBoundingClientRect();
      const plotBounds = plot.getBoundingClientRect();
      const offsetX = plotBounds.left - bounds.left;
      const offsetY = plotBounds.top - bounds.top;
      const axisKey = [
        current,
        view.amplitudeScale,
        s.display.viewportOptions.frequencyScale,
        width,
        height,
        bounds.width,
        bounds.height,
        offsetX,
        offsetY,
      ];
      const drawTime = changed('time-axis', axisKey);
      const drawVertical = changed('vertical-axis', axisKey);
      if (drawTime || drawVertical) {
        const transform = `translate(${offsetX} ${offsetY})`;
        axes.setAttribute('viewBox', `0 0 ${bounds.width} ${bounds.height}`);
        if (drawTime) {
          timeAxis.setAttribute('transform', transform);
          drawAxis(timeAxis, {
            range: { start: 0, end: width },
            ticks: createTimeTicks(current.time),
            side: 'bottom',
            offset: height,
            tickLength: 4,
            labelGap: 3,
          });
        }

        if (drawVertical) {
          verticalAxis.setAttribute('transform', transform);
          const frequency = 'frequency' in current ? current.frequency : undefined;
          const axisScale = frequency ?? view.amplitudeScale!;
          const ticks = frequency
            ? createFrequencyTicks(frequency, s.display.viewportOptions.frequencyScale)
            : createAmplitudeTicks(axisScale);
          drawAxis(verticalAxis, {
            range: vertical,
            ticks,
            side: 'left',
            offset: 0,
            tickLength: 4,
            labelGap: 3,
          });
        }
      }
    },
    dispose() {
      if (disposed) return;

      disposed = true;
      keys.clear();
      for (const element of [
        selections,
        preview,
        selectionHandles,
        cursor,
        annotations,
        annotationHandles,
        playback,
        timeAxis,
        verticalAxis,
      ])
        element.replaceChildren();
    },
  };
}
