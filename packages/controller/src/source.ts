/** Validates source metadata for controller state. */

import { validateAudioSource, validatePcm } from '@spectrals/core';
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
    validateAudioSource(source);
  }

  const durationSeconds =
    source.frameCount === null ? undefined : source.frameCount / source.sampleRate;
  if (durationSeconds !== undefined && !Number.isFinite(durationSeconds)) {
    throw new RangeError('Unrepresentable source duration');
  }

  return { channelCount: sourceChannelCount(source)!, durationSeconds };
}
