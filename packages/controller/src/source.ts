/** Validates source metadata for controller state. */

import { validatePcm } from '@spectral/core';
import type { ControllerSource } from './types.js';

/** Read the channel count from either supported source form. */
export function sourceChannelCount(
  source: ControllerSource | undefined,
): number | undefined {
  return source === undefined
    ? undefined
    : 'channels' in source
      ? source.channels.length
      : source.channelCount;
}

/** Validate source metadata before placing it in controller state. */
export function validateControllerSource(source: ControllerSource): {
  readonly channelCount: number;
  readonly durationSeconds: number | undefined;
} {
  if (!source || typeof source !== 'object') {
    throw new TypeError('Invalid source');
  }

  if ('channels' in source) {
    validatePcm(source);
  } else {
    if (
      !Number.isFinite(source.sampleRate) ||
      source.sampleRate <= 0 ||
      !Number.isSafeInteger(source.channelCount) ||
      source.channelCount < 1 ||
      (source.frameCount !== null &&
        (!Number.isSafeInteger(source.frameCount) || source.frameCount < 0))
    ) {
      throw new RangeError('Invalid source dimensions');
    }

    if (
      (source.precision !== 'float32' && source.precision !== 'float64') ||
      (source.sampleUnit !== null && typeof source.sampleUnit !== 'string') ||
      typeof source.seekable !== 'boolean' ||
      typeof source.read !== 'function'
    ) {
      throw new TypeError('Invalid source metadata');
    }

    if (
      source.channelLabels !== undefined &&
      (!Array.isArray(source.channelLabels) ||
        source.channelLabels.length !== source.channelCount ||
        Array.from(source.channelLabels).some((label) => typeof label !== 'string'))
    ) {
      throw new TypeError('Invalid source channel labels');
    }
  }

  const durationSeconds =
    source.frameCount === null ? undefined : source.frameCount / source.sampleRate;
  if (durationSeconds !== undefined && !Number.isFinite(durationSeconds)) {
    throw new RangeError('Unrepresentable source duration');
  }

  return { channelCount: sourceChannelCount(source)!, durationSeconds };
}
