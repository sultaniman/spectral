# @spectral/workers

Browser worker adapters for analysis and bounded reductions. `createWorkerAnalyzer` runs
analysis plans on in-memory PCM; `createWorkerAnalysisExecutor` adapts spectrogram plans
to the controller. `analyzeAudioSource` yields chunked analysis,
`createWorkerTiledAnalysisProvider` supplies viewport tiles and overviews, and
`extractWaveformEnvelope` computes waveform extrema.

```ts
import { createWorkerAnalysisExecutor } from '@spectral/workers';
import { createController } from '@spectral/controller';
import type { SpectrogramAnalysisPlan } from '@spectral/workers';

function analyze(
  controller: ReturnType<typeof createController>,
  plan: SpectrogramAnalysisPlan,
) {
  return controller.analyze(createWorkerAnalysisExecutor(plan));
}
```

Worker requests copy PCM before transfer. The caller owns the original PCM and the
returned buffers. Abort signals and analyzer disposal cancel active jobs. Chunked analysis
and reductions bound reads and output allocations. Provide a worker factory to override
construction. Use `@spectral/workers/worker` for the worker entry.

See [web worker analysis](../../docs/adr/web-worker-analysis.md),
[worker reductions](../../docs/adr/worker-reductions.md), and
[chunked STFT](../../docs/adr/chunked-stft-and-incremental-analysis.md).
