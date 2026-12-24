/** @file Allocation limits and typed result buffer helpers. */

import type { PcmSamples, Precision } from './pcm.js';
import type { RealChannelValues } from './results/types.js';
import type { StftExecutionOptions } from './stft/types.js';

/** Default limit for result value buffers, in bytes. */
export const DEFAULT_MAX_OUTPUT_BYTES = 128 * 1024 * 1024;

/** Check output buffer size before allocation. */
export function checkOutputSize(
  frameCount: number,
  binCount: number,
  channelCount: number,
  precision: Precision,
  execution: StftExecutionOptions | undefined,
  arraysPerChannel: number,
  outputName = 'STFT',
): void {
  const maxOutputBytes =
    execution?.maxOutputBytes === undefined
      ? DEFAULT_MAX_OUTPUT_BYTES
      : execution.maxOutputBytes;
  const bytesPerElement =
    precision === 'float32'
      ? Float32Array.BYTES_PER_ELEMENT
      : Float64Array.BYTES_PER_ELEMENT;
  if (!Number.isSafeInteger(maxOutputBytes) || maxOutputBytes < 0) {
    throw new RangeError('maxOutputBytes must be a nonnegative safe integer');
  }

  // Complex results use two value arrays per channel. Real-valued results use one.
  const requiredBytes =
    frameCount * binCount * channelCount * arraysPerChannel * bytesPerElement;
  if (!Number.isSafeInteger(requiredBytes)) {
    throw new RangeError(
      `${outputName} output size exceeds the safe integer range (budget: ${maxOutputBytes} bytes)`,
    );
  }

  if (requiredBytes > maxOutputBytes) {
    throw new RangeError(
      `${outputName} output requires ${requiredBytes} bytes (budget: ${maxOutputBytes} bytes)`,
    );
  }
}

/** Select the channel buffer type once, before calculating any values. */
export function createRealChannelValues(
  precision: Precision,
  createChannels: <T extends PcmSamples>(allocate: (length: number) => T) => T[],
): RealChannelValues {
  if (precision === 'float32') {
    return { precision, channels: createChannels((length) => new Float32Array(length)) };
  }

  return { precision, channels: createChannels((length) => new Float64Array(length)) };
}
