/** Tests for viewer plot behavior. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ControllerSnapshot, SpectralController } from '@spectrals/controller';
import { createColorMap, createIntensityMapper } from '@spectrals/visualization';
import { createPlotHandle } from '../src/plot.js';

function fixture() {
  const frames = new Map<number, FrameRequestCallback>();
  let frameId = 0;
  const win = {
    devicePixelRatio: 2,
    requestAnimationFrame: (callback: FrameRequestCallback) => {
      frames.set(++frameId, callback);
      return frameId;
    },
    cancelAnimationFrame: (id: number) => frames.delete(id),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  let width = 400;
  const element = {
    ownerDocument: { defaultView: win },
    getBoundingClientRect: vi.fn(() => ({ width, height: 100 })),
  } as unknown as HTMLElement;
  const callbacks = new Set<() => void>();
  const defaultMap = createColorMap('viridis');
  let state = {
    disposed: false,
    source: { channels: [new Float32Array(2), new Float32Array(2)] },
    channelIndex: 0,
    timeRange: { min: 0, max: 10 },
    display: { waveformAmplitudeLimit: 1, colorMap: defaultMap },
  } as unknown as ControllerSnapshot;
  const controller = {
    getSnapshot: () => state,
    subscribe: (callback: () => void) => {
      callbacks.add(callback);
      return () => callbacks.delete(callback);
    },
  } as SpectralController;
  let resize: () => void = () => {};
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {
        disconnect();
      }
    },
  );
  return {
    element,
    controller,
    frames,
    callbacks,
    disconnect,
    defaultMap,
    resize: (next: number) => {
      width = next;
      resize();
    },
    update: (next: Partial<ControllerSnapshot>) => {
      state = { ...state, ...next };
      callbacks.forEach((callback) => callback());
    },
    flush: () => {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach((callback) => callback(0));
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('plot handle', () => {
  it('caches view snapshots, projects shared time at local dimensions, and coalesces draws', () => {
    const f = fixture();
    const draw = vi.fn();
    const handle = createPlotHandle(f.element, f.controller, 'waveform', {
      viewId: 'left',
      onDraw: draw,
    });
    const listener = vi.fn();
    const unsubscribe = handle.subscribe(listener);
    const first = handle.getSnapshot();
    expect(first).toBe(handle.getSnapshot());
    expect(first.viewId).toBe('left');
    expect(first.scales?.time.toPosition(5)).toBe(200);
    expect(first.devicePixelRatio).toBe(2);
    expect(first.amplitudeScale?.toPosition(1)).toBe(0);
    expect(Object.isFrozen(first)).toBe(true);
    f.resize(600);
    handle.requestDraw();
    expect(handle.getSnapshot().scales?.time.toPosition(5)).toBe(200);
    expect(listener).toHaveBeenCalledTimes(0);
    expect(f.frames.size).toBe(1);
    f.flush();
    expect(handle.getSnapshot().scales?.time.toPosition(5)).toBe(300);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(draw).toHaveBeenCalledTimes(1);
    unsubscribe();
    f.update({ timeRange: { min: 2, max: 8 } });
    expect(handle.getSnapshot().scales?.time.toPosition(5)).toBe(300);
    expect(listener).toHaveBeenCalledTimes(1);
    handle.dispose();
    handle.dispose();
    expect(f.callbacks.size).toBe(0);
    expect(f.frames.size).toBe(0);
    expect(f.disconnect).toHaveBeenCalledTimes(1);
    expect(() => handle.setDisplay({})).toThrow('disposed');
  });

  it('keeps display overrides local and marks unavailable channels without changing the controller', () => {
    const f = fixture();
    const left = createPlotHandle(f.element, f.controller, 'waveform');
    const right = createPlotHandle(f.element, f.controller, 'waveform');
    const map = createColorMap('magma');
    const intensity = createIntensityMapper({
      mode: 'stored',
      range: { min: -50, max: 0 },
    });
    right.setDisplay({
      channelIndex: 1,
      waveformAmplitudeLimit: 0.5,
      colorMap: map,
      intensity,
    });
    expect(right.getSnapshot()).toMatchObject({
      channelIndex: 1,
      waveformAmplitudeLimit: 0.5,
      colorMap: map,
      intensity,
    });
    expect(left.getSnapshot()).toMatchObject({
      channelIndex: 0,
      waveformAmplitudeLimit: 1,
      colorMap: f.defaultMap,
    });
    expect(right.getSnapshot().amplitudeScale?.toPosition(0.5)).toBe(0);
    expect(f.controller.getSnapshot().channelIndex).toBe(0);
    f.update({
      source: { channels: [new Float32Array(2)] } as ControllerSnapshot['source'],
    });
    expect(right.getSnapshot().channelIndex).toBeUndefined();
    right.setDisplay({});
    expect(right.getSnapshot().channelIndex).toBe(0);
    expect(() => right.setDisplay({ channelIndex: -1 })).toThrow(RangeError);
    expect(() => right.setDisplay({ waveformAmplitudeLimit: 0 })).toThrow(RangeError);
    left.dispose();
    right.dispose();
  });
  it('updates controller snapshots without measuring layout or recreating unchanged scales', () => {
    const f = fixture();
    const handle = createPlotHandle(f.element, f.controller, 'waveform');
    const initial = handle.getSnapshot();
    const readBounds = f.element.getBoundingClientRect as ReturnType<typeof vi.fn>;
    const reads = readBounds.mock.calls.length;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const listener = vi.fn();
    handle.subscribe(() => {
      throw new Error('subscriber');
    });
    handle.subscribe(listener);
    f.update({ playback: { timeSeconds: 0.1, playing: true } });
    f.update({ playback: { timeSeconds: 0.2, playing: true } });
    expect(readBounds).toHaveBeenCalledTimes(reads);
    expect(handle.getSnapshot().controller.playback.timeSeconds).toBe(0.2);
    expect(handle.getSnapshot().scales).toBe(initial.scales);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(f.frames.size).toBe(1);
    expect(errors).toHaveBeenCalledTimes(2);
    errors.mockRestore();
    handle.dispose();
  });

  it('uses the source channel count for waveform views when analysis has fewer channels', () => {
    const f = fixture();
    f.update({ spectrogram: { channelCount: 1 } as ControllerSnapshot['spectrogram'] });
    const handle = createPlotHandle(f.element, f.controller, 'waveform', {
      display: { channelIndex: 1 },
    });
    expect(handle.getSnapshot().channelIndex).toBe(1);
    handle.dispose();
  });
});
