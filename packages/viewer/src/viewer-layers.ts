/** Updates independently mountable axes and interaction overlays. */

import {
  drawAnnotations,
  drawAxis,
  drawCursor,
  drawSelection,
  drawSelectionHandles,
} from '@spectral/render-svg';
import {
  createAmplitudeTicks,
  createFrequencyTicks,
  createTimeTicks,
  projectAnnotation,
  projectCursor,
  projectSelection,
  projectSelectionHandles,
} from '@spectral/visualization';
import type { PlotSnapshot } from './plot.js';

/** Group the DOM elements used for axes and overlays. */
export interface ViewerLayerElements {
  readonly root: HTMLElement;
  readonly plot: HTMLElement;
  readonly overlay: SVGSVGElement;
  readonly axes: SVGSVGElement;
  readonly selections: SVGGElement;
  readonly preview: SVGGElement;
  readonly selectionHandles: SVGGElement;
  readonly cursor: SVGGElement;
  readonly annotations: SVGGElement;
  readonly playback: SVGGElement;
  readonly timeAxis: SVGGElement;
  readonly verticalAxis: SVGGElement;
}

/** Borrows existing layer elements; each layer is redrawn only when its inputs change. */
export type ViewerLayerPart =
  | 'selection'
  | 'cursor'
  | 'annotations'
  | 'playhead'
  | 'time-axis'
  | 'vertical-axis';

/** Draw active axes and overlays from plot snapshots. */
export function createViewerLayers(
  elements: ViewerLayerElements,
  initiallyActive = true,
) {
  const {
    root,
    plot,
    overlay,
    axes,
    selections,
    preview,
    selectionHandles,
    cursor,
    annotations,
    playback,
    timeAxis,
    verticalAxis,
  } = elements;
  const doc = root.ownerDocument;
  const keys = new Map<string, readonly unknown[]>();
  let disposed = false;
  const active = new Set<ViewerLayerPart>(
    initiallyActive
      ? ['selection', 'cursor', 'annotations', 'playhead', 'time-axis', 'vertical-axis']
      : [],
  );
  const partForKey = (name: string): ViewerLayerPart =>
    (
      {
        selections: 'selection',
        preview: 'selection',
        handles: 'selection',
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
      for (const key of [...keys.keys()]) if (partForKey(key) === part) keys.delete(key);
      const owned =
        part === 'selection'
          ? [selections, preview, selectionHandles]
          : part === 'cursor'
            ? [cursor]
            : part === 'annotations'
              ? [annotations]
              : part === 'playhead'
                ? [playback]
                : part === 'time-axis'
                  ? [timeAxis]
                  : [verticalAxis];
      if (!enabled) for (const element of owned) element.replaceChildren();
    },
    draw(view: PlotSnapshot, hideSelectionHandles: boolean) {
      if (disposed) return;
      const s = view.controller;
      const current = view.scales;
      const { width, height } = view;
      if (changed('overlay', [width, height]))
        overlay.setAttribute('viewBox', `0 0 ${width} ${height}`);
      if (!current) {
        if (changed('empty', [current])) {
          for (const [part, element] of [
            ['selection', selections],
            ['selection', preview],
            ['selection', selectionHandles],
            ['cursor', cursor],
            ['annotations', annotations],
            ['playhead', playback],
            ['time-axis', timeAxis],
            ['vertical-axis', verticalAxis],
          ] as const)
            if (active.has(part)) element.replaceChildren();
          for (const key of [
            'selections',
            'preview',
            'handles',
            'cursor',
            'annotations',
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
      if (changed('handles', [current, height, activeSelection, hideSelectionHandles])) {
        if (hideSelectionHandles) selectionHandles.replaceChildren();
        else
          drawSelectionHandles(
            selectionHandles,
            projectSelection(activeSelection, current, vertical),
            projectSelectionHandles(activeSelection, current, vertical),
          );
      }
      if (changed('cursor', [current, width, height, s.cursor, view.viewId])) {
        drawCursor(cursor, {
          projection: projectCursor(s.cursor, view.viewId, current),
          time: { start: 0, end: width },
          vertical,
        });
      }
      if (
        changed('annotations', [
          current,
          height,
          s.sourceId,
          s.annotations,
          view.channelIndex,
        ])
      ) {
        const projections = s.sourceId
          ? s.annotations.flatMap((annotation) => {
              const projected = projectAnnotation(annotation, {
                source: s.sourceId!,
                channelIndex: view.channelIndex,
                scales: current,
                vertical,
              });
              return projected ? [projected] : [];
            })
          : [];
        drawAnnotations(annotations, projections);
      }
      if (
        changed('playback', [current, height, s.playback.playing, s.playback.timeSeconds])
      ) {
        playback.replaceChildren();
        if (
          (s.playback.playing || s.playback.timeSeconds > 0) &&
          s.playback.timeSeconds >= current.time.domain.min &&
          s.playback.timeSeconds <= current.time.domain.max
        ) {
          const line = doc.createElementNS('http://www.w3.org/2000/svg', 'line');
          const x = String(current.time.toPosition(s.playback.timeSeconds));
          line.setAttribute('x1', x);
          line.setAttribute('x2', x);
          line.setAttribute('y1', '0');
          line.setAttribute('y2', String(height));
          line.setAttribute('stroke', 'currentColor');
          playback.append(line);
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
        playback,
        timeAxis,
        verticalAxis,
      ])
        element.replaceChildren();
    },
  };
}
