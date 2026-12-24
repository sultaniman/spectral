/** Projects waveform envelopes and locates source samples in time. */

import {
  matchesPrecision,
  type PcmSignal,
  type WaveformEnvelopeResult,
} from '@spectrals/core';
import type { NumericRange } from './ranges.js';
import { createLinearScale } from './scales.js';

/** Viewport, channel, and geometry settings for envelope bars. */
export interface WaveformBarOptions {
  readonly timeSeconds: NumericRange;
  readonly width: number;
  readonly height: number;
  readonly channelIndex: number;
  readonly amplitudeLimit: number;
  readonly mode?: 'peak' | 'signed';
  readonly gapRatio?: number;
  readonly minBarHeight?: number;
  readonly borderRadius?: number;
}

/** A projected envelope bucket in plot position units. */
export interface WaveformBar {
  readonly bucketIndex: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
}

/** A signed PCM sample and its source coordinates and unit. */
export interface WaveformSample {
  readonly channelIndex: number;
  readonly frameIndex: number;
  readonly timeSeconds: number;
  readonly value: number;
  readonly sampleUnit: string | null;
}

/** Require a finite, nonempty time interval with a representable span. */
function validateTime(range: NumericRange): void {
  if (
    !Number.isFinite(range.min) ||
    !Number.isFinite(range.max) ||
    range.min >= range.max ||
    !Number.isFinite(range.max - range.min)
  ) {
    throw new RangeError('Invalid time range');
  }
}

/** Binary-search sample boundaries using the same rounding as displayed times. */
function findFrameEdge(
  frameCount: number,
  sampleRate: number,
  time: number,
  strict: boolean,
): number {
  let low = 0;
  let high = frameCount + 1;

  // Compare in seconds so edges use the same rounding as the projected bucket boundaries.
  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);
    const seconds = middle / sampleRate;

    if (seconds < time || (strict && seconds === time)) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low;
}

/** Read the original signed sample at a time, borrowing the PCM for this call. */
export function readWaveformSample(
  pcm: PcmSignal,
  channelIndex: number,
  timeSeconds: number,
): WaveformSample | undefined {
  const { channels, frameCount, sampleRate, precision, sampleUnit } = pcm;

  if (
    !Array.isArray(channels) ||
    !Number.isSafeInteger(channelIndex) ||
    channelIndex < 0 ||
    channelIndex >= channels.length
  ) {
    throw new RangeError('Invalid channel index');
  }

  if (
    !Number.isSafeInteger(frameCount) ||
    frameCount < 0 ||
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0 ||
    (sampleUnit !== null && typeof sampleUnit !== 'string') ||
    !matchesPrecision(channels[channelIndex], precision) ||
    channels[channelIndex].length !== frameCount
  ) {
    throw new RangeError('Invalid waveform source');
  }

  if (
    !Number.isFinite(timeSeconds) ||
    timeSeconds < 0 ||
    timeSeconds >= frameCount / sampleRate
  )
    return undefined;

  const frameIndex = findFrameEdge(frameCount, sampleRate, timeSeconds, true) - 1;
  const value = channels[channelIndex][frameIndex];
  if (!Number.isFinite(value)) throw new RangeError('PCM sample must be finite');

  return {
    channelIndex,
    frameIndex,
    timeSeconds: frameIndex / sampleRate,
    value,
    sampleUnit,
  };
}

/** Intersect a time viewport with source sample cells, returning half-open frame bounds. */
export function waveformFrameRange(
  source: { readonly frameCount: number; readonly sampleRate: number },
  timeSeconds: NumericRange,
): { readonly startFrame: number; readonly endFrame: number } {
  validateTime(timeSeconds);

  const { frameCount, sampleRate } = source;

  if (
    !Number.isSafeInteger(frameCount) ||
    frameCount < 0 ||
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0
  ) {
    throw new RangeError('Invalid waveform source');
  }

  return {
    startFrame: Math.max(
      0,
      findFrameEdge(frameCount, sampleRate, timeSeconds.min, true) - 1,
    ),
    endFrame: Math.min(
      frameCount,
      findFrameEdge(frameCount, sampleRate, timeSeconds.max, false),
    ),
  };
}

/**
 * Project bucket intersections into bars. Peak bars are symmetric around zero;
 * signed bars retain the bucket extrema. Values clamp to ±amplitudeLimit.
 * Gaps apply after viewport clipping. Minimum height is centered and clamped
 * to the viewport; radius defaults to half the smaller bar dimension.
 */
export function createWaveformBars(
  envelope: WaveformEnvelopeResult,
  options: WaveformBarOptions,
): readonly WaveformBar[] {
  const {
    timeSeconds,
    width,
    height,
    channelIndex,
    amplitudeLimit,
    mode = 'peak',
    gapRatio = 0.4,
    minBarHeight = 1,
    borderRadius,
  } = options;

  validateTime(timeSeconds);

  if (
    ![width, height, amplitudeLimit, gapRatio, minBarHeight].every(Number.isFinite) ||
    width < 0 ||
    height < 0 ||
    amplitudeLimit <= 0 ||
    gapRatio < 0 ||
    gapRatio >= 1 ||
    minBarHeight < 0 ||
    (borderRadius !== undefined &&
      (!Number.isFinite(borderRadius) || borderRadius < 0)) ||
    (mode !== 'peak' && mode !== 'signed')
  ) {
    throw new RangeError('Invalid waveform bar options');
  }

  if (
    !Number.isSafeInteger(channelIndex) ||
    channelIndex < 0 ||
    channelIndex >= envelope.channels.length
  ) {
    throw new RangeError('Invalid channel index');
  }

  const { bucketCount, bucketEdges, sampleRate, sourceFrameCount, startFrame, endFrame } =
    envelope;

  if (
    !Number.isSafeInteger(bucketCount) ||
    bucketCount < 0 ||
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0 ||
    !Number.isSafeInteger(sourceFrameCount) ||
    sourceFrameCount < 0 ||
    !Number.isSafeInteger(startFrame) ||
    !Number.isSafeInteger(endFrame) ||
    startFrame < 0 ||
    startFrame > endFrame ||
    endFrame > sourceFrameCount ||
    bucketEdges.length !== bucketCount + 1 ||
    bucketEdges[0] !== startFrame ||
    bucketEdges[bucketCount] !== endFrame
  ) {
    throw new RangeError('Invalid waveform envelope');
  }

  const channel = envelope.channels[channelIndex];
  if (channel.min.length !== bucketCount || channel.max.length !== bucketCount) {
    throw new RangeError('Invalid waveform channel');
  }

  if (width === 0 || height === 0 || bucketCount === 0) return [];

  const scale = createLinearScale(timeSeconds, { start: 0, end: width });
  const amplitudeToY = (value: number): number => {
    const normalized = Math.max(-1, Math.min(1, value / amplitudeLimit));
    return (1 - normalized) * (height / 2);
  };
  const bars: WaveformBar[] = [];

  for (let i = 0; i < bucketCount; i++) {
    const left = bucketEdges[i];
    const right = bucketEdges[i + 1];
    const min = channel.min[i];
    const max = channel.max[i];
    if (
      !Number.isSafeInteger(left) ||
      !Number.isSafeInteger(right) ||
      left < startFrame ||
      right > endFrame ||
      left >= right ||
      !Number.isFinite(min) ||
      !Number.isFinite(max) ||
      min > max
    ) {
      throw new RangeError('Invalid waveform bucket');
    }

    const start = Math.max(timeSeconds.min, left / sampleRate);
    const end = Math.min(timeSeconds.max, right / sampleRate);
    if (start >= end) continue;

    const x0 = scale.toPosition(start);
    const x1 = scale.toPosition(end);
    const barWidth = (x1 - x0) * (1 - gapRatio);
    const x = x0 + (x1 - x0 - barWidth) / 2;

    const peak = Math.max(Math.abs(min), Math.abs(max));
    const top = amplitudeToY(mode === 'peak' ? peak : max);
    const bottom = amplitudeToY(mode === 'peak' ? -peak : min);
    const barHeight = Math.min(height, Math.max(bottom - top, minBarHeight));
    const y = Math.max(
      0,
      Math.min(height - barHeight, top + (bottom - top) / 2 - barHeight / 2),
    );
    const radius = Math.min(borderRadius ?? Infinity, barWidth / 2, barHeight / 2);

    bars.push({ bucketIndex: i, x, y, width: barWidth, height: barHeight, radius });
  }

  return bars;
}
