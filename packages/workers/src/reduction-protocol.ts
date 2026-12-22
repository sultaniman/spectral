import type { PcmSignal, PcmSamples, Precision, WaveformEnvelopeResult } from '@spectral/core';
import type { ANALYSIS_WORKER_PROTOCOL_VERSION, SpectrogramAnalysisPlan } from './protocol.js';

export interface OverviewReductionSpec {
  readonly kind: 'spectrogram-overview';
  readonly plan: SpectrogramAnalysisPlan;
  readonly totalFrames: number;
  readonly framesPerBucket: number;
  readonly channelCount: number;
  readonly maxBytes: number;
}
export interface WaveformReductionSpec {
  readonly kind: 'waveform-envelope';
  readonly sourceFrameCount: number;
  readonly startFrame: number;
  readonly endFrame: number;
  readonly bucketCount: number;
  readonly sampleRate: number;
  readonly sampleUnit: string | null;
  readonly channelCount: number;
  readonly precision: Precision;
  readonly channelLabels?: readonly string[];
  readonly maxBytes: number;
}
export type ReductionSpec = OverviewReductionSpec | WaveformReductionSpec;
export interface ReductionBlock {
  readonly startFrame: number;
  readonly frameCount: number;
  readonly pcm: PcmSignal;
}
export type ReductionResultFor<S extends ReductionSpec> = S extends OverviewReductionSpec
  ? { readonly framesPerBucket: number; readonly channels: readonly PcmSamples[] }
  : WaveformEnvelopeResult;
type ReductionMessage = {
  readonly version: typeof ANALYSIS_WORKER_PROTOCOL_VERSION;
  readonly id: number;
  readonly sequence: number;
};
export type ReductionRequest = ReductionMessage &
  (
    | { readonly type: 'reduction-start'; readonly spec: ReductionSpec }
    | { readonly type: 'reduction-block'; readonly block: ReductionBlock }
    | { readonly type: 'reduction-finish' }
  );
export type ReductionResponse = ReductionMessage &
  (
    | { readonly type: 'reduction-ack'; readonly workerDurationMs: number }
    | {
        readonly type: 'reduction-result';
        readonly result: ReductionResultFor<ReductionSpec>;
        readonly workerDurationMs: number;
      }
    | { readonly type: 'reduction-error'; readonly error: { readonly name: string; readonly message: string } }
  );
