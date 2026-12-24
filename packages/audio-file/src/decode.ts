/** @file Browser capability hints and Web Audio decoding. */

import type { PcmSignal } from '@spectrals/core';
import { AudioFileError } from './errors.js';

/** Browser availability and format support hints, not decoding guarantees. */
export interface BrowserAudioCapabilities {
  readonly webAudio: boolean;
  readonly wav: CanPlayTypeResult;
  readonly mp3: CanPlayTypeResult;
}

/** Advisory browser support; a particular file can still fail to decode. */
export function getBrowserAudioCapabilities(): BrowserAudioCapabilities {
  // Older WebKit exposes a prefixed AudioContext constructor.
  const webAudio =
    typeof globalThis.AudioContext === 'function' ||
    typeof (globalThis as typeof globalThis & { webkitAudioContext?: unknown })
      .webkitAudioContext === 'function';

  // MIME support comes from a media element and is unavailable in document-free contexts.
  const audio =
    typeof document === 'undefined' ? undefined : document.createElement('audio');

  return {
    webAudio,
    wav: audio?.canPlayType('audio/wav') ?? '',
    mp3: audio?.canPlayType('audio/mpeg') ?? '',
  };
}

/**
 * Decode using a caller-owned context. Encoded and returned PCM buffers remain caller-owned.
 * @see https://webaudio.github.io/web-audio-api/#dom-baseaudiocontext-decodeaudiodata
 */
export async function decodeAudio(
  bytes: ArrayBuffer,
  context: Pick<BaseAudioContext, 'decodeAudioData'>,
): Promise<Extract<PcmSignal, { precision: 'float32' }>> {
  if (typeof context?.decodeAudioData !== 'function') {
    throw new AudioFileError('decoder-unavailable', 'Web Audio decoding is unavailable');
  }

  try {
    // decodeAudioData may detach its input. Pass a copy to preserve the encoded bytes.
    const decoded = await context.decodeAudioData(bytes.slice(0));

    // Each AudioBuffer channel is browser-managed. Copy it into caller-owned planar PCM.
    const channels = Array.from(
      { length: decoded.numberOfChannels },
      (_, channelIndex) => {
        return new Float32Array(decoded.getChannelData(channelIndex));
      },
    );

    return {
      channels,
      frameCount: decoded.length,
      precision: 'float32',
      // Web Audio resamples to the context rate, which can differ from the encoded file rate.
      sampleRate: decoded.sampleRate,
      sampleUnit: null,
    };
  } catch (cause) {
    throw new AudioFileError('decode-failed', 'Web Audio could not decode the file', {
      cause,
    });
  }
}
