/** Tests for viewer spectrogram surface behavior. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlotSnapshot } from '../src/plot.js';

const mocks = vi.hoisted(() => ({
  clear: vi.fn(),
  draw: vi.fn(),
  resize: vi.fn(),
  overview: vi.fn(() => ({ preview: true })),
}));
vi.mock('@spectrals/render-canvas', () => ({
  createSpectrogramRasterCache: () => ({ clear: mocks.clear, getSnapshot: () => ({}) }),
  drawSpectrogram: mocks.draw,
  resizeCanvas: mocks.resize,
}));
vi.mock('@spectrals/visualization', async (importOriginal) => ({
  ...(await importOriginal()),
  createTiledSpectrogramModel: mocks.overview,
}));
import { createSpectrogramSurface } from '../src/spectrogram-surface.js';

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('spectrogram surface', () => {
  it('does not redraw the raster when annotations or active focus change', () => {
    const canvas = {
      ownerDocument: { defaultView: { setTimeout, clearTimeout } },
      getContext: () => ({ clearRect: vi.fn() }),
    } as unknown as HTMLCanvasElement;
    const surface = createSpectrogramSurface(canvas, vi.fn());
    const view = {
      width: 100,
      height: 50,
      devicePixelRatio: 1,
      channelIndex: 0,
      intensity: {},
      colorMap: {},
      controller: { disposed: false, source: {}, spectrogram: {}, viewport: {} },
    } as unknown as PlotSnapshot;
    expect(surface.draw(view, false).contentDrawn).toBe(true);
    const annotation = {
      id: 'urn:annotation:one',
      source: 'urn:source:one',
      region: { kind: 'time-point', timeSeconds: 1 },
    } as const;
    expect(
      surface.draw(
        {
          ...view,
          controller: {
            ...view.controller,
            annotations: [annotation],
            activeAnnotationId: annotation.id,
          },
        },
        false,
      ).contentDrawn,
    ).toBe(false);
    expect(mocks.draw).toHaveBeenCalledOnce();
    surface.dispose();
  });

  it('retries failed draws and redraws an earlier view after a failed change', () => {
    const canvas = {
      ownerDocument: { defaultView: { setTimeout, clearTimeout } },
      getContext: () => ({ clearRect: vi.fn() }),
    } as unknown as HTMLCanvasElement;
    const surface = createSpectrogramSurface(canvas, vi.fn());
    const view = {
      width: 100,
      height: 50,
      devicePixelRatio: 1,
      channelIndex: 0,
      intensity: {},
      colorMap: {},
      controller: { disposed: false, source: {}, spectrogram: {}, viewport: {} },
    } as unknown as PlotSnapshot;
    const changed = { ...view, width: 200 };

    expect(surface.draw(view, false).contentDrawn).toBe(true);
    mocks.draw.mockImplementationOnce(() => {
      throw new Error('draw failed');
    });
    expect(() => surface.draw(changed, false)).toThrow('draw failed');
    expect(surface.draw(view, false).contentDrawn).toBe(true);
    mocks.draw.mockImplementationOnce(() => {
      throw new Error('draw failed');
    });
    expect(() => surface.draw(changed, false)).toThrow('draw failed');
    expect(surface.draw(changed, false).contentDrawn).toBe(true);
    expect(surface.draw(changed, false).contentDrawn).toBe(false);
    surface.dispose();
  });

  it('retries when a context is unavailable and remembers an intentional clear', () => {
    const clearRect = vi.fn();
    const getContext = vi.fn().mockReturnValueOnce(null).mockReturnValue({ clearRect });
    const canvas = {
      ownerDocument: { defaultView: { setTimeout, clearTimeout } },
      getContext,
    } as unknown as HTMLCanvasElement;
    const surface = createSpectrogramSurface(canvas, vi.fn());
    const view = {
      width: 100,
      height: 50,
      devicePixelRatio: 1,
      controller: { disposed: false },
    } as unknown as PlotSnapshot;

    expect(surface.draw(view, false)).toEqual({ hasData: false, contentDrawn: false });
    expect(surface.draw(view, false)).toEqual({ hasData: false, contentDrawn: false });
    expect(surface.draw(view, false)).toEqual({ hasData: false, contentDrawn: false });
    expect(getContext).toHaveBeenCalledTimes(2);
    expect(clearRect).toHaveBeenCalledOnce();
    surface.dispose();
  });

  it('reuses unchanged content and settles overview previews after navigation', () => {
    vi.useFakeTimers();
    const requestDraw = vi.fn();
    const canvas = {
      ownerDocument: { defaultView: { setTimeout, clearTimeout } },
      getContext: () => ({ clearRect: vi.fn() }),
    } as unknown as HTMLCanvasElement;
    const surface = createSpectrogramSurface(canvas, requestDraw);
    const model = {
      metadata: {},
      time: { count: 10 },
      overview: { framesPerBucket: 2, channels: [new Float32Array(2)] },
      overviewActive: false,
      tiles: [{ startFrame: 0, result: {} }],
    };
    const view = {
      width: 100,
      height: 50,
      devicePixelRatio: 1,
      channelIndex: 0,
      intensity: {},
      colorMap: {},
      controller: {
        disposed: false,
        source: {},
        tiled: { model },
        viewport: {},
        viewportModel: {},
      },
    } as unknown as PlotSnapshot;
    expect(surface.draw(view, true)).toEqual({ hasData: true, contentDrawn: true });
    expect(surface.draw(view, true)).toEqual({ hasData: true, contentDrawn: false });
    const navigated = { ...view, controller: { ...view.controller, viewport: {} } };
    surface.draw(navigated, true);
    expect(mocks.overview).toHaveBeenCalledTimes(1);
    expect(mocks.draw.mock.calls.at(-1)?.[1].model).toEqual({ preview: true });
    vi.advanceTimersByTime(99);
    expect(requestDraw).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(requestDraw).toHaveBeenCalledTimes(1);
    surface.draw(navigated, true);
    expect(mocks.draw.mock.calls.at(-1)?.[1].model).toBe(model);
    surface.dispose();
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it('cancels the pending preview when wheel zoom is disabled or the surface is disposed', () => {
    vi.useFakeTimers();
    const requestDraw = vi.fn();
    const canvas = {
      ownerDocument: { defaultView: { setTimeout, clearTimeout } },
      getContext: () => ({ clearRect: vi.fn() }),
    } as unknown as HTMLCanvasElement;
    const surface = createSpectrogramSurface(canvas, requestDraw);
    const model = {
      metadata: {},
      time: { count: 10 },
      overview: { framesPerBucket: 2, channels: [] },
      overviewActive: false,
      tiles: [{ startFrame: 0, result: {} }],
    };
    const view = {
      width: 100,
      height: 50,
      devicePixelRatio: 1,
      channelIndex: 0,
      intensity: {},
      colorMap: {},
      controller: {
        disposed: false,
        source: {},
        tiled: { model },
        viewport: {},
        viewportModel: {},
      },
    } as unknown as PlotSnapshot;
    surface.draw(view, true);
    const navigated = { ...view, controller: { ...view.controller, viewport: {} } };
    surface.draw(navigated, true);
    surface.draw(navigated, false);
    expect(mocks.draw.mock.calls.at(-1)?.[1].model).toBe(model);
    vi.advanceTimersByTime(100);
    expect(requestDraw).not.toHaveBeenCalled();
    surface.draw(
      { ...navigated, controller: { ...navigated.controller, viewport: {} } },
      true,
    );
    surface.dispose();
    vi.advanceTimersByTime(100);
    expect(requestDraw).not.toHaveBeenCalled();
  });
});
