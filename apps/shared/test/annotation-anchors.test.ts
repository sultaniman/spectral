/** Exercise viewport clipping and fallback placement without a mounted browser plot. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Annotation } from '@spectrals/annotations';
import type { PlotHandle } from '@spectrals/viewer';
import { createLinearScale } from '@spectrals/visualization';
import {
  createAnnotationAnchors,
  visibleAnnotationAnchor,
} from '../annotation-anchors.js';

class TestRect {
  constructor(
    readonly x: number,
    readonly y: number,
    readonly width: number,
    readonly height: number,
  ) {}

  get left() {
    return this.x;
  }
  get top() {
    return this.y;
  }
  get right() {
    return this.x + this.width;
  }
  get bottom() {
    return this.y + this.height;
  }
}

/** Supply only the DOM geometry and listeners the registry borrows. */
function element(
  rect: TestRect,
  viewport?: { offsetLeft: number; offsetTop: number; width: number; height: number },
) {
  const win = Object.assign(new EventTarget(), {
    innerWidth: 100,
    innerHeight: 100,
    visualViewport: viewport ? Object.assign(new EventTarget(), viewport) : undefined,
  });
  const root = Object.assign(new EventTarget(), {
    ownerDocument: { defaultView: win },
    isConnected: true,
    matches: () => true,
    getBoundingClientRect: () => rect,
  });
  return {
    root: root as unknown as HTMLElement,
    move(next: TestRect) {
      rect = next;
    },
  };
}

function plot(viewId: string): PlotHandle {
  return {
    viewId,
    getSnapshot: () => ({
      viewId,
      kind: 'waveform',
      sourceId: 'urn:test:source',
      channelIndex: 0,
      width: 100,
      height: 100,
      scales: { time: createLinearScale({ min: 0, max: 10 }, { start: 0, end: 100 }) },
    }),
    subscribe: () => () => {},
  } as unknown as PlotHandle;
}

const annotation: Annotation = {
  id: 'urn:test:annotation',
  source: 'urn:test:source',
  region: { kind: 'time-range', timeSeconds: { min: 2, max: 6 } },
};

beforeEach(() => vi.stubGlobal('DOMRect', TestRect));
afterEach(() => vi.unstubAllGlobals());

describe('annotation anchors', () => {
  it('clips partially visible plot regions and skips plots above the scrolled viewport', () => {
    const anchors = createAnnotationAnchors();
    const first = element(new TestRect(10, -30, 100, 100));
    const second = element(new TestRect(0, 60, 100, 100));
    const unregisterFirst = anchors.register(plot('first'), first.root);
    const unregisterSecond = anchors.register(plot('second'), second.root);

    expect(anchors.getRect(annotation, 'first')).toEqual(new TestRect(30, 0, 40, 70));
    first.move(new TestRect(10, -110, 100, 100));
    expect(anchors.getRect(annotation, 'first')).toEqual(new TestRect(20, 60, 40, 40));
    unregisterSecond();
    expect(anchors.getRect(annotation)).toBeNull();
    unregisterFirst();
  });

  it('returns null for an offscreen projection in a visible plot and retains a one pixel marker', () => {
    const anchors = createAnnotationAnchors();
    const first = element(new TestRect(-80, 10, 100, 50));
    const unregister = anchors.register(plot('first'), first.root);
    expect(anchors.getRect(annotation)).toBeNull();
    const marker: Annotation = {
      ...annotation,
      region: { kind: 'time-point', timeSeconds: 10 },
    };
    expect(anchors.getRect(marker)).toEqual(new TestRect(19, 10, 1, 50));
    unregister();
  });

  it('clips the fallback trigger to the visual viewport and ignores a scrolled-off trigger', () => {
    const trigger = element(new TestRect(20, 20, 30, 30), {
      offsetLeft: 30,
      offsetTop: 40,
      width: 60,
      height: 60,
    });
    expect(visibleAnnotationAnchor(trigger.root)).toEqual(new TestRect(30, 40, 20, 10));
    trigger.move(new TestRect(20, 0, 30, 20));
    expect(visibleAnnotationAnchor(trigger.root)).toBeNull();
    expect(visibleAnnotationAnchor(undefined)).toBeNull();
  });
});
