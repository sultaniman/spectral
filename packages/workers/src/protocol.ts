/** Defines versioned analysis worker requests and result types. */

import type {
  PcmSignal,
  StftOptions,
  StftExecutionOptions,
  DecibelOptions,
  MelOptions,
  MfccOptions,
  RmsOptions,
  SpectralRolloffOptions,
  WaveformEnvelopeOptions,
  StftResult,
  SpectrogramResult,
  DecibelSpectrogramResult,
  MelSpectrogramResult,
  MelDecibelSpectrogramResult,
  MfccResult,
  RmsEnergyResult,
  SpectralCentroidResult,
  SpectralBandwidthResult,
  SpectralFluxResult,
  SpectralRolloffResult,
  WaveformEnvelopeResult,
} from '@spectrals/core';

type Execution = { readonly execution?: StftExecutionOptions };
/** Describe an analysis plan producing spectrogram data. */
export type SpectrogramAnalysisPlan = (
  | {
      readonly output: 'magnitude' | 'power';
      readonly stft: StftOptions;
      readonly decibels?: DecibelOptions;
    }
  | {
      readonly output: 'mel';
      readonly stft: StftOptions;
      readonly mel: MelOptions;
      readonly decibels?: DecibelOptions;
    }
) &
  Execution;
/** Describe an analysis operation supported by the worker. */
export type WorkerAnalysisPlan =
  | SpectrogramAnalysisPlan
  | ({ readonly output: 'stft'; readonly stft: StftOptions } & Execution)
  | ({
      readonly output: 'mfcc';
      readonly stft: StftOptions;
      readonly mel: MelOptions;
      readonly decibels: DecibelOptions;
      readonly mfcc: MfccOptions;
    } & Execution)
  | ({ readonly output: 'rms'; readonly rms: RmsOptions } & Execution)
  | {
      [O in 'spectral-centroid' | 'spectral-bandwidth' | 'spectral-flux']: {
        readonly output: O;
        readonly stft: StftOptions;
      } & Execution;
    }['spectral-centroid' | 'spectral-bandwidth' | 'spectral-flux']
  | ({
      readonly output: 'spectral-rolloff';
      readonly stft: StftOptions;
      readonly rolloff: SpectralRolloffOptions;
    } & Execution)
  | ({
      readonly output: 'waveform-envelope';
      readonly waveform: WaveformEnvelopeOptions;
    } & Execution);

type OptionalDecibelResult<P, Raw, Decibels> = P extends {
  readonly decibels: DecibelOptions;
}
  ? Decibels
  : 'decibels' extends keyof P
    ? Raw | Decibels
    : Raw;

/** Map an analysis plan to its corresponding result type. */
export type WorkerResultFor<P extends WorkerAnalysisPlan> = P extends unknown
  ? P['output'] extends 'stft'
    ? StftResult
    : P['output'] extends 'magnitude' | 'power'
      ? OptionalDecibelResult<
          P,
          SpectrogramResult<Extract<P['output'], 'magnitude' | 'power'>>,
          DecibelSpectrogramResult
        >
      : P['output'] extends 'mel'
        ? OptionalDecibelResult<P, MelSpectrogramResult, MelDecibelSpectrogramResult>
        : P['output'] extends 'mfcc'
          ? MfccResult
          : P['output'] extends 'rms'
            ? RmsEnergyResult
            : P['output'] extends 'spectral-centroid'
              ? SpectralCentroidResult
              : P['output'] extends 'spectral-bandwidth'
                ? SpectralBandwidthResult
                : P['output'] extends 'spectral-flux'
                  ? SpectralFluxResult
                  : P['output'] extends 'spectral-rolloff'
                    ? SpectralRolloffResult
                    : WaveformEnvelopeResult
  : never;
/** Represent any supported worker analysis result. */
export type WorkerAnalysisResult = WorkerResultFor<WorkerAnalysisPlan>;
/** Version the analysis request and response protocol. */
export const ANALYSIS_WORKER_PROTOCOL_VERSION = 2 as const;
/** Describe one versioned worker analysis request. */
export interface WorkerRequest {
  readonly version: typeof ANALYSIS_WORKER_PROTOCOL_VERSION;
  readonly type: 'run';
  readonly id: number;
  readonly pcm: PcmSignal;
  readonly plan: WorkerAnalysisPlan;
  readonly block?: { readonly startFrame: number; readonly frameCount: number };
}
/** Describe a versioned worker result, progress update, or error. */
export type WorkerResponse = {
  readonly version: typeof ANALYSIS_WORKER_PROTOCOL_VERSION;
  readonly id: number;
} & (
  | { readonly type: 'progress'; readonly fraction: number }
  | {
      readonly type: 'result';
      readonly result: WorkerAnalysisResult;
      readonly workerDurationMs?: number;
    }
  | {
      readonly type: 'error';
      readonly error: { readonly name: string; readonly message: string };
    }
);
