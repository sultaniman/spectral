/** Public entry for worker-backed analysis, tiled providers, and waveform extraction. */

export {
  createWorkerAnalyzer,
  createWorkerAnalysisExecutor,
  analyzeAudioSource,
} from './client.js';
export type {
  WorkerAnalyzer,
  WorkerAnalyzerOptions,
  WorkerPerformanceSample,
  WorkerRunOptions,
  ChunkedAnalysisPlan,
  ChunkedWorkerOptions,
} from './client.js';
export type {
  WorkerAnalysisPlan,
  SpectrogramAnalysisPlan,
  WorkerResultFor,
  WorkerAnalysisResult,
} from './protocol.js';
export { createWorkerTiledAnalysisProvider } from './tiled.js';
export type { WorkerTileProviderOptions } from './tiled.js';
export { extractWaveformEnvelope } from './waveform.js';
export type { WaveformWorkerOptions } from './waveform.js';
