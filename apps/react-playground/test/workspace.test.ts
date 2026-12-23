/** Verify shared workspace selectors and spectrum readout behavior. */
import { createController } from '@spectral/controller';
import { powerSpectrogram, stft } from '@spectral/core';
import { createTiledSpectrogramModel } from '@spectral/visualization';
import { describe, expect, it, vi } from 'vitest';
import { selectWorkspace, spectrumProfile } from '../../shared/workspace.js';

/** Build a small silent spectrogram with predictable frame positions. */
function spectrum(frameCount: number) {
  return powerSpectrogram(
    stft(
      {
        precision: 'float32',
        sampleRate: 8,
        sampleUnit: null,
        frameCount: frameCount * 2,
        channels: [new Float32Array(frameCount * 2)],
      },
      {
        fftSize: 4,
        windowLength: 4,
        hopSize: 2,
        window: 'rectangular',
        precision: 'float32',
      },
    ),
  );
}

/** Create a workspace snapshot with a small analyzed result. */
function workspace() {
  const controller = createController();
  controller.setResult(spectrum(2));
  const snapshot = selectWorkspace(controller.getSnapshot());
  controller.dispose();
  return snapshot;
}

describe('spectrum profile', () => {
  it('distinguishes an uncached frame from a cached silent frame', () => {
    const snapshot = workspace();
    const model = createTiledSpectrogramModel(spectrum(0), 4, [
      { startFrame: 0, result: spectrum(2) },
    ]);
    const tiled = {
      model,
      visibleFrames: { start: 0, endExclusive: 4 },
      requestedFrames: { start: 0, endExclusive: 4 },
      limited: false,
      detailCoverage: 'partial' as const,
      displayCoverage: 'partial' as const,
      refinement: 'loading' as const,
      cachedTiles: 1,
      cachedBytes: 0,
      cacheHits: 0,
      cacheMisses: 0,
      cacheEvictions: 0,
      overviewActive: false,
      overviewPending: false,
      overviewBytes: 0,
    };

    const cached = spectrumProfile({
      ...snapshot,
      tiled,
      cursor: { viewId: 'test', timeSeconds: 0 },
    });
    const missing = spectrumProfile({
      ...snapshot,
      tiled,
      cursor: { viewId: 'test', timeSeconds: 0.75 },
    });

    expect(cached.values).toEqual([0, 0, 0]);
    expect(missing).toMatchObject({ values: [], time: 0.75, frequencyMax: 4 });
  });

  it('reports an incomplete row as unavailable when a display frame accessor is absent', () => {
    const snapshot = workspace();
    const model = createTiledSpectrogramModel(spectrum(0), 4, []);
    const displayValueAt = vi.fn((_channel: number, _frame: number, bin: number) =>
      bin === 1 ? undefined : 1,
    );
    const tiled = {
      model: { ...model, displayFrameAt: undefined, displayValueAt },
      visibleFrames: { start: 0, endExclusive: 4 },
      requestedFrames: { start: 0, endExclusive: 4 },
      limited: false,
      detailCoverage: 'none' as const,
      displayCoverage: 'none' as const,
      refinement: 'loading' as const,
      cachedTiles: 0,
      cachedBytes: 0,
      cacheHits: 0,
      cacheMisses: 0,
      cacheEvictions: 0,
      overviewActive: false,
      overviewPending: false,
      overviewBytes: 0,
    };

    expect(spectrumProfile({ ...snapshot, tiled }).values).toEqual([]);
  });

  it('uses the available display row once, including a reduced overview row', () => {
    const snapshot = workspace();
    const model = createTiledSpectrogramModel(spectrum(0), 4, [], {
      overview: {
        framesPerBucket: 2,
        channels: [new Float32Array([0, 0.5, 1, 1, 0.25, 0])],
      },
      preferOverview: true,
    });
    const displayFrameAt = vi.fn(model.displayFrameAt!);
    const displayValueAt = vi.fn(model.displayValueAt);
    const tiled = {
      model: { ...model, displayFrameAt, displayValueAt },
      visibleFrames: { start: 0, endExclusive: 4 },
      requestedFrames: { start: 0, endExclusive: 4 },
      limited: true,
      detailCoverage: 'none' as const,
      displayCoverage: 'complete' as const,
      refinement: 'limited' as const,
      cachedTiles: 0,
      cachedBytes: 0,
      cacheHits: 0,
      cacheMisses: 0,
      cacheEvictions: 0,
      overviewActive: true,
      overviewPending: false,
      overviewBytes: 24,
    };

    const profile = spectrumProfile({
      ...snapshot,
      tiled,
      cursor: { viewId: 'test', timeSeconds: 0.75 },
    });
    expect(profile.values).toEqual([1, 0.25, 0]);
    expect(displayFrameAt).toHaveBeenCalledOnce();
    expect(displayFrameAt).toHaveBeenCalledWith(0, 3);
    expect(displayValueAt).not.toHaveBeenCalled();
  });
});
