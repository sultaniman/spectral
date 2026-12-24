# @spectrals/workers

Install with `pnpm add @spectrals/workers`.

Run analysis in a browser worker. Use an executor for a controller, or use a standalone
analyzer for results such as STFT, MFCC, acoustic features, or waveforms.

## Analyze decoded samples

Add `@spectrals/controller`, `@spectrals/core`, and `@spectrals/workers` as workspace
dependencies for this example. Call `analyzeRecording` with decoded PCM and the
recording's source ID. The controller returned immediately can drive your views while
analysis runs.

```ts
import { createController } from '@spectrals/controller';
import type { PcmSignal } from '@spectrals/core';
import {
  createWorkerAnalysisExecutor,
  type SpectrogramAnalysisPlan,
} from '@spectrals/workers';

const plan = {
  output: 'power',
  stft: {
    fftSize: 1024,
    windowLength: 1024,
    hopSize: 256,
    window: 'hann-periodic',
    precision: 'float32',
  },
  decibels: { reference: 1, floorDb: -80 },
} satisfies SpectrogramAnalysisPlan;

export function analyzeRecording(pcm: PcmSignal, sourceId: string) {
  const controller = createController();
  controller.setSource(pcm, sourceId);
  const result = controller.analyze(createWorkerAnalysisExecutor(plan));
  return { controller, result };
}
```

Read progress from `controller.getSnapshot().analysis`. Await `result` to get the
spectrogram or handle an analysis error. Cancellation resolves it with `undefined`. Use
`controller.cancel()` to stop work or `controller.dispose()` when the caller finishes with
the controller.

For results that aren't spectrograms, call `createWorkerAnalyzer()` and then
`analyzer.analyze(pcm, plan, { signal, reportProgress })`. An analyzer runs one job at a
time. Dispose it when finished. Worker requests copy samples before transfer, so the
original PCM stays usable. The returned result buffers belong to the caller.
[Worker lifecycle](https://github.com/sultaniman/spectral/blob/main/docs/adr/web-worker-analysis.md)

## Analyze a source in chunks

Use `analyzeAudioSource` when an `AudioSource` can read PCM by range. The example uses the
`plan` above and yields scalar spectrograms with their absolute frame start.

```ts
import type { AudioSource } from '@spectrals/core';
import { analyzeAudioSource } from '@spectrals/workers';

export function analyzeChunks(source: AudioSource, signal: AbortSignal) {
  return analyzeAudioSource(source, plan, {
    framesPerChunk: 128,
    maxReadFrames: 16_384,
    signal,
  });
}
```

Consume the blocks with `for await...of`. To analyze only a known interval on a seekable
source, set `startFrame` and `endFrame` in analysis frames. The end is exclusive. Keep
only the blocks you need. A source wrapped around in-memory PCM still retains that PCM.
[Chunking and memory bounds](https://github.com/sultaniman/spectral/blob/main/docs/adr/chunked-stft-and-incremental-analysis.md)

## Compute spectrogram tiles as the view moves

For a known-length, seekable source, install the source on the controller and start tiled
analysis with the same plan.

```ts
import { createWorkerTiledAnalysisProvider } from '@spectrals/workers';

controller.setSource(source, sourceId);
controller.startTiledAnalysis({
  provider: createWorkerTiledAnalysisProvider(plan),
  framesPerTile: 128,
  maxTiles: 16,
  maxBytes: 64 * 1024 * 1024,
  overview: { prefetch: true },
});
```

The controller requests detail as the viewport changes. Read `snapshot.tiled.model` for
cached tiles and the optional overview. `query` and `valueAt` return exact values, or
`undefined` if the data is missing. Use `displayValueAt` in an overview-aware renderer.
Use `refreshTiledAnalysis()` to retry the current viewport.
[Tile cache](https://github.com/sultaniman/spectral/blob/main/docs/adr/viewport-driven-tile-cache.md)

## Build a waveform envelope

Call `extractWaveformEnvelope(source, { bucketCount: 2_048 }, { signal })` with PCM or a
known-length source. Each bucket contains the channel minimum and maximum. The built-in
waveform uses this worker unless you supply an envelope or loader.
[Worker reductions](https://github.com/sultaniman/spectral/blob/main/docs/adr/worker-reductions.md)

Worker adapters accept `onPerformance` for job time and transfer sizes. For render and
cache measurements, see the
[browser benchmark](https://github.com/sultaniman/spectral/blob/main/apps/benchmarks/README.md).
