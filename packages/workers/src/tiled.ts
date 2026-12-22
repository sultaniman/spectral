import type { TileLoadRequest, TiledAnalysisProvider } from '@spectral/controller';
import type { AudioSource, PcmSignal } from '@spectral/core';
import { analyzeAudioSource, type ChunkedWorkerOptions } from './client.js';
import { executeAnalysis } from './execute.js';
import type { SpectrogramAnalysisPlan } from './protocol.js';

export type WorkerTileProviderOptions = Pick<ChunkedWorkerOptions, 'maxInputBytes' | 'maxReadFrames' | 'createWorker'>;

function emptyPcm(source: AudioSource): PcmSignal {
  const metadata = {
    sampleRate: source.sampleRate,
    sampleUnit: source.sampleUnit,
    channelLabels: source.channelLabels,
    frameCount: 0,
  };

  // Use the ordinary analysis pipeline to describe coordinates and configuration without source reads.
  if (source.precision === 'float32') {
    return {
      ...metadata,
      precision: 'float32',
      channels: Array.from({ length: source.channelCount }, () => new Float32Array(0)),
    };
  }

  return {
    ...metadata,
    precision: 'float64',
    channels: Array.from({ length: source.channelCount }, () => new Float64Array(0)),
  };
}

/** Describe a spectrogram and load aligned frame ranges through the existing chunked worker pipeline. */
export function createWorkerTiledAnalysisProvider(
  plan: SpectrogramAnalysisPlan,
  options: WorkerTileProviderOptions = {},
): TiledAnalysisProvider {
  if (plan?.output !== 'magnitude' && plan?.output !== 'power' && plan?.output !== 'mel') {
    throw new TypeError('Expected a spectrogram analysis plan');
  }

  const snapshot = structuredClone(plan);
  const settings = { ...options };

  return {
    describe(source) {
      return executeAnalysis(emptyPcm(source), snapshot);
    },
    async loadTile({ source, startFrame, endFrame, signal }: TileLoadRequest) {
      signal.throwIfAborted();
      const framesPerChunk = endFrame - startFrame;

      for await (const tile of analyzeAudioSource(source, snapshot, {
        ...settings,
        startFrame,
        endFrame,
        framesPerChunk,
        signal,
      })) {
        // Returning from the iterator disposes its execution adapter and retains just this result.
        return tile.result;
      }

      throw new RangeError('The requested tile has no frames');
    },
  };
}
