/** Tests for waveform surface invalidation. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WaveformEnvelopeResult } from '@spectrals/core';
import type { PlotSnapshot } from '../src/plot.js';

const mocks = vi.hoisted(() => ({ draw: vi.fn() }));
vi.mock('@spectrals/render-svg', () => ({ drawWaveform: mocks.draw }));
import { createWaveformSurface } from '../src/waveform-surface.js';

afterEach(() => vi.clearAllMocks());

describe('waveform surface', () => {
  it('retries failed draws and redraws an earlier view after a failed change', () => {
    const svg = { replaceChildren: vi.fn() } as unknown as SVGSVGElement;
    const surface = createWaveformSurface(svg);
    const envelope = {} as WaveformEnvelopeResult;
    const view = {
      width: 100,
      height: 50,
      channelIndex: 0,
      waveformAmplitudeLimit: 1,
      controller: { disposed: false, source: {}, timeRange: { min: 0, max: 1 } },
    } as unknown as PlotSnapshot;
    const changed = { ...view, width: 200 };

    expect(surface.draw(view, envelope, undefined).contentDrawn).toBe(true);
    mocks.draw.mockImplementationOnce(() => {
      throw new Error('draw failed');
    });
    expect(() => surface.draw(changed, envelope, undefined)).toThrow('draw failed');
    expect(surface.draw(view, envelope, undefined).contentDrawn).toBe(true);
    mocks.draw.mockImplementationOnce(() => {
      throw new Error('draw failed');
    });
    expect(() => surface.draw(changed, envelope, undefined)).toThrow('draw failed');
    expect(surface.draw(changed, envelope, undefined).contentDrawn).toBe(true);
    expect(surface.draw(changed, envelope, undefined).contentDrawn).toBe(false);
    surface.dispose();
  });

  it('remembers an intentional clear without redrawing', () => {
    const replaceChildren = vi.fn();
    const surface = createWaveformSurface({
      replaceChildren,
    } as unknown as SVGSVGElement);
    const view = { controller: { disposed: false } } as unknown as PlotSnapshot;

    expect(surface.draw(view, undefined, undefined)).toEqual({
      hasData: false,
      contentDrawn: false,
    });
    expect(surface.draw(view, undefined, undefined)).toEqual({
      hasData: false,
      contentDrawn: false,
    });
    expect(replaceChildren).toHaveBeenCalledOnce();
    surface.dispose();
  });
});
