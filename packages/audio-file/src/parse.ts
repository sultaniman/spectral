/** @file Byte-signature dispatch for supported audio containers. */

import { AudioFileError } from './errors.js';
import type { AudioFileMetadata } from './metadata.js';
import { hasMp3Signature, parseMp3Metadata } from './mp3.js';
import { hasWavSignature, parseWavMetadata } from './wav.js';

/** Inspect WAV or MP3 bytes without invoking a decoder. */
export function parseAudioMetadata(
  input: ArrayBuffer | ArrayBufferView,
): AudioFileMetadata {
  // Preserve a view's byte offset and length so parsing stays within the supplied slice.
  const bytes = ArrayBuffer.isView(input)
    ? new DataView(input.buffer, input.byteOffset, input.byteLength)
    : new DataView(input);
  if (hasWavSignature(bytes)) return parseWavMetadata(bytes);

  if (hasMp3Signature(bytes)) return parseMp3Metadata(bytes);

  throw new AudioFileError(
    'unsupported-format',
    'Unrecognized audio file format. Expected WAV or MP3.',
  );
}
