/** Tests for viewer viewer layers behavior. */

import { describe, expect, it } from 'vitest';
import { createLinearScale } from '@spectral/visualization';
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
    preview: group(),
    selectionHandles: group(),
    cursor: group(),
    annotations: group(),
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
    selection: [elements.selections, elements.preview, elements.selectionHandles],
    cursor: [elements.cursor],
    annotations: [elements.annotations],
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
});
