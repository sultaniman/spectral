/** Tests for viewer viewer layers behavior. */

import { describe, expect, it } from 'vitest';
import { createFrequencyScale, createLinearScale } from '@spectrals/visualization';
import type { PlotSnapshot } from '../src/plot.js';
import { createViewerLayers, type ViewerLayerElements } from '../src/viewer-layers.js';

class ElementStub {
  readonly attributes = new Map<string, string>();
  children: ElementStub[] = [];
  readonly style: Record<string, string> = {};
  textContent = '';
  constructor(readonly ownerDocument: DocumentStub) {}
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  append(...children: ElementStub[]) {
    this.children.push(...children);
  }
  replaceChildren(...children: ElementStub[]) {
    this.children = children;
  }
}
class DocumentStub {
  createElementNS() {
    return new ElementStub(this);
  }
  createDocumentFragment() {
    return new ElementStub(this);
  }
}

function fixture() {
  const doc = new DocumentStub();
  const group = () => new ElementStub(doc);
  let plotLeft = 52;
  const root = Object.assign(group(), {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 464, height: 134 }),
  });
  const plot = Object.assign(group(), {
    getBoundingClientRect: () => ({ left: plotLeft, top: 10 }),
  });
  const elements = {
    root,
    plot,
    overlay: group(),
    axes: group(),
    selections: group(),
    selectionBody: group(),
    preview: group(),
    selectionHandles: group(),
    cursor: group(),
    annotations: group(),
    annotationHandles: group(),
    playback: group(),
    timeAxis: group(),
    verticalAxis: group(),
  };
  const time = createLinearScale({ min: 0, max: 10 }, { start: 0, end: 400 });
  const amplitudeScale = createLinearScale({ min: -1, max: 1 }, { start: 100, end: 0 });
  const view = {
    viewId: 'view',
    width: 400,
    height: 100,
    scales: { time },
    amplitudeScale,
    channelIndex: 0,
    controller: {
      selectionPreview: undefined,
      selections: [{ timeSeconds: { min: 1, max: 2 } }],
      cursor: { viewId: 'view', timeSeconds: 3 },
      sourceId: 'source',
      annotations: [
        {
          id: 'annotation',
          source: 'source',
          region: { kind: 'time-point', timeSeconds: 4 },
        },
      ],
      playback: { timeSeconds: 1, playing: true },
      display: { viewportOptions: { frequencyScale: 'linear' } },
    },
  } as unknown as PlotSnapshot;
  const partNodes = {
    selection: [
      elements.selections,
      elements.preview,
      elements.selectionHandles,
      elements.selectionBody,
    ],
    cursor: [elements.cursor],
    annotations: [elements.annotations, elements.annotationHandles],
    playhead: [elements.playback],
    'time-axis': [elements.timeAxis],
    'vertical-axis': [elements.verticalAxis],
  };
  const layers = createViewerLayers({
    ...elements,
    partNodes,
  } as unknown as ViewerLayerElements);
  for (const part of [
    'selection',
    'cursor',
    'annotations',
    'playhead',
    'time-axis',
    'vertical-axis',
  ] as const) {
    layers.setActive(part, true);
  }

  return {
    elements,
    view,
    layers,
    movePlot: (left: number) => {
      plotLeft = left;
    },
  };
}

describe('viewer layers', () => {
  it('draws a playhead hit area at time zero when scrubbing is enabled', () => {
    const { elements, view, layers } = fixture();
    const pausedAtStart = {
      ...view,
      controller: { ...view.controller, playback: { timeSeconds: 0, playing: false } },
    };

    layers.draw(pausedAtStart, false);
    expect(elements.playback.children).toHaveLength(0);

    layers.draw(pausedAtStart, false, false, false, true);
    const [line, hitbox] = elements.playback.children;
    expect(line?.attributes.get('x1')).toBe('0');
    expect(hitbox?.attributes.get('data-spectral-part')).toBe('playhead-hitbox');
    expect(hitbox?.attributes.get('x')).toBe('0');
    expect(hitbox?.attributes.get('width')).toBe('7');

    layers.draw(pausedAtStart, false);
    expect(elements.playback.children).toHaveLength(0);
  });

  it('preserves unrelated nodes while playback changes', () => {
    const { elements, view, layers } = fixture();
    layers.draw(view, false);
    const names = [
      'selections',
      'preview',
      'selectionHandles',
      'cursor',
      'annotations',
      'timeAxis',
      'verticalAxis',
    ] as const;
    const children = names.map((name) => elements[name].children);
    const playhead = elements.playback.children[0];
    layers.draw(
      {
        ...view,
        controller: { ...view.controller, playback: { timeSeconds: 2, playing: true } },
      },
      false,
    );
    names.forEach((name, i) => expect(elements[name].children).toBe(children[i]));
    expect(elements.playback.children[0]).not.toBe(playhead);
    expect(elements.playback.children[0]?.attributes.get('x1')).toBe('80');
    layers.dispose();
    expect(elements.selections.children).toHaveLength(0);
  });

  it('updates axis offsets when plot geometry moves without changing its dimensions', () => {
    const { elements, view, layers, movePlot } = fixture();
    layers.draw(view, false);
    expect(elements.timeAxis.attributes.get('transform')).toBe('translate(52 10)');
    movePlot(12);
    layers.draw(view, false);
    expect(elements.timeAxis.attributes.get('transform')).toBe('translate(12 10)');
    expect(elements.verticalAxis.attributes.get('transform')).toBe('translate(12 10)');
  });

  it('updates annotation focus and color without invalidating unrelated overlays', () => {
    const { elements, view, layers } = fixture();
    layers.draw(view, false);
    const unchanged = [
      elements.selections,
      elements.cursor,
      elements.playback,
      elements.timeAxis,
    ];
    const children = unchanged.map((element) => element.children);
    const annotations = elements.annotations.children;
    const focused = {
      ...view,
      controller: { ...view.controller, activeAnnotationId: 'annotation' },
    };
    layers.draw(focused, false);
    expect(elements.annotations.children).not.toBe(annotations);
    const item = elements.annotations.children[0]?.children[0];
    expect(item?.attributes.has('data-active')).toBe(true);
    expect(item?.children[0]?.attributes.get('stroke-width')).toBe('3');
    unchanged.forEach((element, index) => expect(element.children).toBe(children[index]));

    layers.draw(
      {
        ...focused,
        controller: {
          ...focused.controller,
          annotations: [{ ...focused.controller.annotations[0], color: '#AA0000' }],
        },
      },
      false,
    );
    expect(
      elements.annotations.children[0]?.children[0]?.children[0]?.attributes.get(
        'stroke',
      ),
    ).toContain('light-dark(');
    unchanged.forEach((element, index) => expect(element.children).toBe(children[index]));
  });

  it('projects replacement and new drafts without redrawing committed playback selection', () => {
    const { elements, view, layers } = fixture();
    layers.draw(view, false);
    const selection = elements.selections.children;
    const initial = view.controller.annotations[0];
    const draft = {
      ...initial,
      region: { kind: 'time-range', timeSeconds: { min: 2, max: 6 } },
    } as const;
    const editing = {
      ...view,
      controller: { ...view.controller, annotationPreview: draft },
    };
    layers.draw(editing, false, true);
    const annotation = elements.annotations.children[0].children;
    expect(annotation).toHaveLength(1);
    expect(annotation[0].attributes.get('data-annotation-id')).toBe(initial.id);
    expect(annotation[0].attributes.has('data-active')).toBe(true);
    expect(annotation[0].children[0].attributes.get('width')).toBe('160');
    expect(annotation[0].children[0].attributes.get('pointer-events')).toBe('all');
    expect(elements.annotationHandles.attributes.get('data-annotation-id')).toBe(
      draft.id,
    );
    const hits = elements.annotationHandles.children[0].children.filter(
      (child) =>
        child.attributes.get('data-spectral-part') === 'annotation-handle-hitbox',
    );
    expect(hits.map((hit) => hit.attributes.get('data-spectral-handle'))).toEqual([
      'time-min',
      'time-max',
    ]);
    expect(elements.selections.children).toBe(selection);

    layers.draw(
      {
        ...editing,
        controller: { ...editing.controller, annotationPreview: { ...draft, id: 'new' } },
      },
      false,
      true,
    );
    expect(elements.annotations.children[0].children).toHaveLength(2);
    expect(elements.annotationHandles.attributes.get('data-annotation-id')).toBe('new');
    expect(elements.selections.children).toBe(selection);

    layers.draw(view, false);
    expect(elements.annotations.children[0].children).toHaveLength(1);
    expect(elements.annotationHandles.children).toHaveLength(0);
  });

  it('exposes frequency edges only for frequency-range annotations', () => {
    const { elements, view, layers } = fixture();
    const annotation = {
      ...view.controller.annotations[0],
      region: { kind: 'frequency-range', frequencyHz: { min: 20, max: 500 } },
    } as const;
    const focused = {
      ...view,
      scales: {
        time: view.scales!.time,
        frequency: createFrequencyScale(
          { min: 10, max: 1000 },
          { start: 100, end: 0 },
          'log',
        ),
      },
      controller: {
        ...view.controller,
        annotations: [annotation],
        activeAnnotationId: annotation.id,
      },
    };
    layers.draw(focused, false, true);
    const hits = elements.annotationHandles.children[0].children.filter(
      (child) =>
        child.attributes.get('data-spectral-part') === 'annotation-handle-hitbox',
    );
    expect(hits.map((hit) => hit.attributes.get('data-spectral-handle'))).toEqual([
      'frequency-min',
      'frequency-max',
    ]);
    layers.draw(focused, true, true);
    expect(elements.annotationHandles.children).toHaveLength(0);
    layers.draw(focused, false, true);
    expect(elements.annotationHandles.children[0].children).toHaveLength(4);
    layers.draw({ ...focused, scales: view.scales }, false, true);
    expect(elements.annotationHandles.children).toHaveLength(0);
  });
});
