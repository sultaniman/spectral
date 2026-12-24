/** Select the worker analysis strategy for a decoded playground recording. */
import { createPcmSource } from '@spectrals/audio-file';
import type { ControllerSource, SpectralController } from '@spectrals/controller';
import type { PcmSignal } from '@spectrals/core';
import {
  createWorkerAnalysisExecutor,
  createWorkerTiledAnalysisProvider,
} from '@spectrals/workers';
import { defaultSpectrogramPlan } from './demo-audio.js';

// Leave room for the decoded PCM, intermediate transforms, and the worker transfer buffers.
const bytesPerMiB = 1024 ** 2;
const maxDenseOutputBytes = 64 * bytesPerMiB;
const maxTileCacheBytes = 64 * bytesPerMiB;
const maxTiles = 16;
const preferredFramesPerTile = 256;

const plan = {
  ...defaultSpectrogramPlan,
  execution: { maxOutputBytes: maxDenseOutputBytes },
};

/** Install the source and viewport while synchronous listeners may replace either. */
export function installSourceAndViewport(
  controller: SpectralController,
  source: ControllerSource,
  sourceId: string | undefined,
  getViewportOptions: () =>
    | Parameters<SpectralController['setViewportOptions']>[0]
    | undefined,
  isSessionActive: () => boolean = () => true,
): boolean {
  controller.setSource(source, sourceId);
  const isCurrent = () => {
    const snapshot = controller.getSnapshot();
    return (
      !snapshot.disposed &&
      isSessionActive() &&
      snapshot.source === source &&
      snapshot.sourceId === sourceId
    );
  };
  if (!isCurrent()) return false;

  const viewportOptions = getViewportOptions();
  if (viewportOptions && isCurrent()) controller.setViewportOptions(viewportOptions);

  return isCurrent();
}

/** Choose the dense or seekable tiled path using the decoded source and complex STFT allocation size. */
export function startPlaygroundAnalysis(
  controller: SpectralController,
  pcm: PcmSignal,
  viewportOptions?: Parameters<SpectralController['setViewportOptions']>[0],
  sourceId?: string,
): void {
  const { fftSize, hopSize } = plan.stft;
  const frames = Math.ceil(pcm.frameCount / hopSize);
  const bins = fftSize / 2 + 1;
  const scalarFrameBytes = bins * pcm.channels.length * Float32Array.BYTES_PER_ELEMENT;
  const complexFrameBytes = scalarFrameBytes * 2;

  // Estimate the full complex STFT before choosing a bounded tiled path.
  if (frames * complexFrameBytes <= maxDenseOutputBytes) {
    if (!installSourceAndViewport(controller, pcm, sourceId, () => viewportOptions))
      return;
    // The controller publishes analysis failures in its snapshot for the playground to display.
    void controller.analyze(createWorkerAnalysisExecutor(plan)).catch(() => {});
    return;
  }

  const framesPerTile = Math.min(
    preferredFramesPerTile,
    Math.floor(maxDenseOutputBytes / complexFrameBytes),
  );
  const tilesInCache = Math.min(
    maxTiles,
    Math.floor(maxTileCacheBytes / (framesPerTile * scalarFrameBytes)),
  );
  if (framesPerTile < 1 || tilesInCache < 1) {
    throw new RangeError('A single analysis frame exceeds the playground memory budget');
  }

  // The range source borrows the decoded PCM.
  const source = createPcmSource(pcm);
  if (!installSourceAndViewport(controller, source, sourceId, () => viewportOptions))
    return;

  controller.startTiledAnalysis({
    provider: createWorkerTiledAnalysisProvider(plan),
    framesPerTile,
    maxTiles,
    maxBytes: maxTileCacheBytes,
    overview: { prefetch: true },
  });
}
