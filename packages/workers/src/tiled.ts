/** Adapts worker analysis and reduction to the tiled controller provider. */

import type {
  OverviewLoadRequest,
  TileLoadRequest,
  TiledAnalysisProvider,
} from '@spectrals/controller';
import { readStftBlocks, type AudioSource, type PcmSignal } from '@spectrals/core';
import { runReduction } from './reduction-client.js';
import { analyzeAudioSource, type ChunkedWorkerOptions } from './client.js';
import { executeAnalysis } from './execute.js';
import { defaultMaxInputBytes, defaultMaxOutputBytes } from './limits.js';
import type { SpectrogramAnalysisPlan } from './protocol.js';

/** Configure worker creation and bounded input for tiled analysis. */
export type WorkerTileProviderOptions = Pick<
  ChunkedWorkerOptions,
  'maxInputBytes' | 'maxReadFrames' | 'createWorker' | 'onPerformance'
>;

// A persistent reduction worker can process smaller blocks without paying worker startup per block.
const overviewFramesPerChunk = 512;

/** Create empty PCM with source metadata to describe analysis without reading samples. */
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
  if (
    plan?.output !== 'magnitude' &&
    plan?.output !== 'power' &&
    plan?.output !== 'mel'
  ) {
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
    async loadOverview({
      source,
      framesPerBucket,
      maxBytes,
      signal,
      reportProgress,
    }: OverviewLoadRequest) {
      signal.throwIfAborted();
      if (
        source.frameCount === null ||
        !Number.isSafeInteger(source.frameCount) ||
        source.frameCount < 0 ||
        !Number.isSafeInteger(framesPerBucket) ||
        framesPerBucket < 1 ||
        !Number.isSafeInteger(maxBytes) ||
        maxBytes < 0
      ) {
        throw new RangeError(
          'An overview requires a known source length and positive frame stride',
        );
      }

      const { hopSize, windowLength, fftSize, precision } = snapshot.stft;
      const totalFrames = Math.ceil(source.frameCount / hopSize);
      const stftBinCount = fftSize / 2 + 1;
      const binCount = snapshot.output === 'mel' ? snapshot.mel.bandCount : stftBinCount;
      const Samples = precision === 'float32' ? Float32Array : Float64Array;
      const length = Math.ceil(totalFrames / framesPerBucket) * binCount;
      const bytes = length * source.channelCount * Samples.BYTES_PER_ELEMENT;
      if (!Number.isSafeInteger(bytes) || bytes > maxBytes)
        throw new RangeError('Spectrogram overview exceeds its byte budget');

      const valuesPerComplexBin = 2;
      const outputFrameBytes =
        Math.max(stftBinCount * valuesPerComplexBin, binCount) *
        source.channelCount *
        Samples.BYTES_PER_ELEMENT;
      const outputBudget = snapshot.execution?.maxOutputBytes ?? defaultMaxOutputBytes;
      const InputSamples = source.precision === 'float32' ? Float32Array : Float64Array;
      const inputSamples = Math.floor(
        (settings.maxInputBytes ?? defaultMaxInputBytes) /
          (source.channelCount * InputSamples.BYTES_PER_ELEMENT),
      );
      const framesPerChunk = Math.max(
        1,
        Math.min(
          overviewFramesPerChunk,
          Math.floor(outputBudget / outputFrameBytes),
          1 + Math.floor((inputSamples - windowLength) / hopSize),
        ),
      );
      let completed = 0;
      return runReduction(
        {
          kind: 'spectrogram-overview',
          plan: snapshot,
          totalFrames,
          framesPerBucket,
          channelCount: source.channelCount,
          maxBytes,
        },
        readStftBlocks(source, snapshot.stft, {
          ...settings,
          framesPerChunk,
          signal,
          maxOutputBytes: outputBudget,
        }),
        {
          ...settings,
          signal,
          onBlock(block) {
            completed += block.frameCount;
            reportProgress(completed / totalFrames);
          },
        },
      );
    },
  };
}
