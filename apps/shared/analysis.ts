import { createPcmSource } from '@spectral/audio-file';
import type { SpectralController } from '@spectral/controller';
import type { PcmSignal } from '@spectral/core';
import { createWorkerAnalysisExecutor, createWorkerTiledAnalysisProvider } from '@spectral/workers';
import { defaultSpectrogramPlan } from './demo-audio.js';

// Leave room for the decoded PCM, intermediate transforms, and the worker transfer buffers.
const maxDenseOutputBytes = 64 * 1024 * 1024;
const maxTileCacheBytes = 64 * 1024 * 1024;
const maxTiles = 16;
const preferredFramesPerTile = 256;

const plan = { ...defaultSpectrogramPlan, execution: { maxOutputBytes: maxDenseOutputBytes } };
const denseExecutor = createWorkerAnalysisExecutor(plan);
const tiledProvider = createWorkerTiledAnalysisProvider(plan);

/** Choose the dense or seekable tiled path using the decoded source and complex STFT allocation size. */
export function startPlaygroundAnalysis(
  controller: SpectralController,
  pcm: PcmSignal,
  viewportOptions?: Parameters<SpectralController['setViewportOptions']>[0],
): void {
  const { fftSize, hopSize } = plan.stft;
  const frames = Math.ceil(pcm.frameCount / hopSize);
  const bins = fftSize / 2 + 1;
  const scalarFrameBytes = bins * pcm.channels.length * Float32Array.BYTES_PER_ELEMENT;
  const complexFrameBytes = scalarFrameBytes * 2;

  if (frames * complexFrameBytes <= maxDenseOutputBytes) {
    controller.setSource(pcm);
    if (viewportOptions) controller.setViewportOptions(viewportOptions);
    // The controller publishes analysis failures in its snapshot for the playground to display.
    void controller.analyze(denseExecutor).catch(() => {});
    return;
  }

  const framesPerTile = Math.min(preferredFramesPerTile, Math.floor(maxDenseOutputBytes / complexFrameBytes));
  const tilesInCache = Math.min(maxTiles, Math.floor(maxTileCacheBytes / (framesPerTile * scalarFrameBytes)));
  if (framesPerTile < 1 || tilesInCache < 1) {
    throw new RangeError('A single analysis frame exceeds the playground memory budget');
  }

  // The range source borrows the decoded PCM.
  const source = createPcmSource(pcm);
  controller.setSource(source);
  if (viewportOptions) controller.setViewportOptions(viewportOptions);
  controller.startTiledAnalysis({
    provider: tiledProvider,
    framesPerTile,
    maxTiles,
    maxBytes: maxTileCacheBytes,
    overview: { prefetch: true },
  });
}
