import { createPcmSource } from '@spectral/audio-file';
import type { SpectralController } from '@spectral/controller';
import { waveformEnvelope, type PcmSignal, type WaveformEnvelopeResult } from '@spectral/core';
import { createWorkerAnalysisExecutor, createWorkerTiledAnalysisProvider } from '@spectral/workers';
import { defaultSpectrogramPlan } from './demo-audio.js';

// Leave room for the decoded PCM, intermediate transforms, and the worker transfer buffers.
const maxDenseOutputBytes = 64 * 1024 * 1024;
const maxTileCacheBytes = 64 * 1024 * 1024;
const maxTiles = 16;
const preferredFramesPerTile = 256;
const overviewBuckets = 2048;

const plan = { ...defaultSpectrogramPlan, execution: { maxOutputBytes: maxDenseOutputBytes } };
const denseExecutor = createWorkerAnalysisExecutor(plan);
const tiledProvider = createWorkerTiledAnalysisProvider(plan);

/** Choose the dense or seekable tiled path using the decoded source and complex STFT allocation size. */
export function startPlaygroundAnalysis(
  controller: SpectralController,
  pcm: PcmSignal,
): WaveformEnvelopeResult | undefined {
  const { fftSize, hopSize } = plan.stft;
  const frames = Math.ceil(pcm.frameCount / hopSize);
  const bins = fftSize / 2 + 1;
  const scalarFrameBytes = bins * pcm.channels.length * Float32Array.BYTES_PER_ELEMENT;
  const complexFrameBytes = scalarFrameBytes * 2;

  if (frames * complexFrameBytes <= maxDenseOutputBytes) {
    controller.setSource(pcm);
    // The controller publishes analysis failures in its snapshot for the playground to display.
    void controller.analyze(denseExecutor).catch(() => {});
    return undefined;
  }

  const framesPerTile = Math.min(preferredFramesPerTile, Math.floor(maxDenseOutputBytes / complexFrameBytes));
  const tilesInCache = Math.min(maxTiles, Math.floor(maxTileCacheBytes / (framesPerTile * scalarFrameBytes)));
  if (framesPerTile < 1 || tilesInCache < 1) {
    throw new RangeError('A single analysis frame exceeds the playground memory budget');
  }

  // The range source borrows the decoded PCM. Keep a compact waveform overview for its SVG viewer.
  const source = createPcmSource(pcm);
  const envelope = waveformEnvelope(pcm, { bucketCount: overviewBuckets });
  controller.setSource(source);
  controller.startTiledAnalysis({ provider: tiledProvider, framesPerTile, maxTiles, maxBytes: maxTileCacheBytes });

  // Open the first cache-sized time window at the original transform resolution. Subsequent pans and
  // zooms request new tiles, while the full recording remains the controller's navigation domain.
  const { viewport, tiled } = controller.getSnapshot();
  if (viewport && tiled) {
    const endFrame = Math.min(tiled.model.time.count, framesPerTile * tilesInCache);
    if (endFrame > 0) {
      controller.setViewport({
        timeSeconds: { min: viewport.timeSeconds.min, max: tiled.model.time.cellBounds(endFrame - 1).max },
        frequencyHz: viewport.frequencyHz,
      });
    }
  }

  return envelope;
}
