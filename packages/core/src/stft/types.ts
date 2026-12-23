/** @file STFT settings, coordinate metadata, and buffer contracts. */

import type { PcmSamples, PcmSignal, Precision } from '../pcm.js';
import type { StftWindow } from '../dsp/window.js';

/** Settings for left-aligned, one-sided STFT analysis. */
export interface StftOptions {
  /** Transform length, including any padding beyond the window. */
  readonly fftSize: number;
  /** Number of samples to weight before padding to `fftSize`. */
  readonly windowLength: number;
  /** Distance in sample frames between adjacent window starts. */
  readonly hopSize: number;
  readonly window: StftWindow;
  /** Output buffer precision. The transform computes in Float64. */
  readonly precision: Precision;
}

/** Resource limits for analysis result allocation. */
export interface StftExecutionOptions {
  /** Limit on result value buffers in bytes. Default: 128 MiB. */
  readonly maxOutputBytes?: number;
}

/** Split complex buffers indexed by `frameIndex * binCount + binIndex`. */
export interface StftChannelData<T extends PcmSamples> {
  readonly real: T;
  readonly imaginary: T;
}

type AxisUnit = 'seconds' | 'hertz';

/** Coordinates follow `start + index * step`. The corresponding shape dimension gives the count. */
export interface UniformAxis<Unit extends AxisUnit> {
  readonly start: number;
  readonly step: number;
  readonly unit: Unit;
}

/** Coordinates and conventions shared by both STFT precisions. */
export interface StftResultMetadata {
  readonly transform: 'stft';
  readonly quantity: 'complex-coefficient';
  readonly layout: 'frame-major';
  readonly sampleRate: number;
  readonly valueUnit: string | null;
  readonly channelLabels?: readonly string[];
  readonly shape: { readonly frameCount: number; readonly binCount: number };
  readonly axes: {
    /** Left-aligned window start times. */
    readonly time: UniformAxis<'seconds'>;
    /** FFT bin centers from DC through Nyquist. */
    readonly frequency: UniformAxis<'hertz'>;
  };
  readonly configuration: Omit<StftOptions, 'precision'> & {
    readonly frameAnchor: 'left';
    readonly tail: 'zero-pad';
    readonly sidedness: 'one-sided';
    readonly fftNormalization: 'none';
    readonly windowNormalization: 'none';
    readonly oneSidedScaling: 'none';
  };
}

/** STFT coefficients stored in Float32 channel buffers. */
export interface Float32StftResult extends StftResultMetadata {
  readonly precision: 'float32';
  readonly channels: readonly StftChannelData<Float32Array>[];
}

/** STFT coefficients stored in Float64 channel buffers. */
export interface Float64StftResult extends StftResultMetadata {
  readonly precision: 'float64';
  readonly channels: readonly StftChannelData<Float64Array>[];
}

/** Raw one-sided coefficients with coordinates and the effective transform settings. */
export type StftResult = Float32StftResult | Float64StftResult;

/** PCM beginning at a global STFT frame, with any available right halo. */
export interface StftBlock {
  readonly startFrame: number;
  readonly frameCount: number;
  readonly pcm: PcmSignal;
}

/** A contiguous range of STFT frames and its result. */
export interface StftChunk<R = StftResult> {
  readonly startFrame: number;
  readonly result: R;
}
