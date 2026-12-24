/** Copies input PCM and discovers result buffers for worker transfer. */

import { matchesPrecision, type PcmSignal } from '@spectrals/core';

/** Copy only each channel's visible samples before transferring ownership. @see https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects */
export function copyPcmForTransfer(pcm: PcmSignal): {
  readonly pcm: PcmSignal;
  readonly transfer: ArrayBuffer[];
} {
  if (
    !pcm ||
    !Number.isFinite(pcm.sampleRate) ||
    pcm.sampleRate <= 0 ||
    !Number.isSafeInteger(pcm.frameCount) ||
    pcm.frameCount < 0
  ) {
    throw new RangeError('Invalid PCM shape');
  }

  if (
    !Array.isArray(pcm.channels) ||
    pcm.channels.length === 0 ||
    (pcm.precision !== 'float32' && pcm.precision !== 'float64')
  ) {
    throw new TypeError('Invalid PCM channels or precision');
  }

  if (pcm.sampleUnit !== null && typeof pcm.sampleUnit !== 'string') {
    throw new TypeError('Invalid sample unit');
  }

  if (
    pcm.channelLabels !== undefined &&
    (!Array.isArray(pcm.channelLabels) ||
      pcm.channelLabels.length !== pcm.channels.length ||
      Array.from(pcm.channelLabels).some((label) => typeof label !== 'string'))
  ) {
    throw new TypeError('Invalid channel labels');
  }

  if (
    Array.from(pcm.channels).some(
      (channel) =>
        !matchesPrecision(channel, pcm.precision) || channel.length !== pcm.frameCount,
    )
  ) {
    throw new TypeError('Invalid PCM channel');
  }

  const metadata = {
    sampleRate: pcm.sampleRate,
    frameCount: pcm.frameCount,
    sampleUnit: pcm.sampleUnit,
    ...(pcm.channelLabels === undefined ? {} : { channelLabels: [...pcm.channelLabels] }),
  };
  const copy: PcmSignal =
    pcm.precision === 'float32'
      ? {
          ...metadata,
          precision: 'float32',
          channels: pcm.channels.map((channel) => new Float32Array(channel)),
        }
      : {
          ...metadata,
          precision: 'float64',
          channels: pcm.channels.map((channel) => new Float64Array(channel)),
        };
  return {
    pcm: copy,
    transfer: copy.channels.map((channel) => channel.buffer as ArrayBuffer),
  };
}

/** Collect distinct result buffers for transfer to the receiving thread. */
export function resultTransferables(result: unknown): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>();
  const visit = (value: unknown): void => {
    if (ArrayBuffer.isView(value)) {
      if (value.buffer instanceof ArrayBuffer) buffers.add(value.buffer);
      return;
    }

    if (value && typeof value === 'object')
      for (const child of Object.values(value)) visit(child);
  };
  visit(result);
  return [...buffers];
}
