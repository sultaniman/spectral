/** @file RIFF/WAVE format and metadata parsing. */

import { readIdentifier } from './binary.js';
import { AudioFileError } from './errors.js';
import type { AudioFileMetadata } from './metadata.js';

// RIFF chunk layout: https://learn.microsoft.com/en-us/windows/win32/xaudio2/resource-interchange-file-format--riff-
// PCM format fields: https://learn.microsoft.com/en-us/windows/win32/api/mmreg/ns-mmreg-waveformatex
const CHUNK_HEADER_BYTES = 8;
const WAVE_HEADER_BYTES = 12;
const PCM_FORMAT_BYTES = 16;
const PCM_INTEGER = 1;
const IEEE_FLOAT = 3;
const CHUNK_ID_BYTES = 4;
const CHUNK_SIZE_OFFSET = 4;
const FORMAT_CHANNEL_COUNT_OFFSET = 2;
const FORMAT_SAMPLE_RATE_OFFSET = 4;
const FORMAT_BYTE_RATE_OFFSET = 8;
const FORMAT_BLOCK_ALIGN_OFFSET = 12;
const FORMAT_BIT_DEPTH_OFFSET = 14;
const BITS_PER_BYTE = 8;

interface WavFormat {
  codec: 'pcm-integer' | 'pcm-float';
  sampleRate: number;
  channelCount: number;
  bitDepth: number;
  blockAlign: number;
}

/** Report a malformed or truncated RIFF/WAV structure using the public error code. */
function invalidWav(): never {
  throw new AudioFileError('malformed-file', 'Invalid or truncated WAV file');
}

/** Route a truncated RIFF header to the WAV parser so it can report a malformed file. */
export function hasWavSignature(bytes: DataView): boolean {
  if (
    bytes.byteLength < CHUNK_ID_BYTES ||
    readIdentifier(bytes, 0, CHUNK_ID_BYTES) !== 'RIFF'
  )
    return false;

  return (
    bytes.byteLength < WAVE_HEADER_BYTES ||
    readIdentifier(bytes, CHUNK_HEADER_BYTES, CHUNK_ID_BYTES) === 'WAVE'
  );
}

/** Validate a supported WAVE format chunk. */
function readFormat(bytes: DataView, offset: number): WavFormat {
  // The base fmt chunk stores its numeric fields in little-endian order.
  const encoding = bytes.getUint16(offset, true);
  if (encoding !== PCM_INTEGER && encoding !== IEEE_FLOAT) {
    throw new AudioFileError(
      'unsupported-encoding',
      `Unsupported WAV encoding: ${encoding}`,
    );
  }

  const channelCount = bytes.getUint16(offset + FORMAT_CHANNEL_COUNT_OFFSET, true);
  const sampleRate = bytes.getUint32(offset + FORMAT_SAMPLE_RATE_OFFSET, true);
  const byteRate = bytes.getUint32(offset + FORMAT_BYTE_RATE_OFFSET, true);
  const blockAlign = bytes.getUint16(offset + FORMAT_BLOCK_ALIGN_OFFSET, true);
  const bitDepth = bytes.getUint16(offset + FORMAT_BIT_DEPTH_OFFSET, true);

  const supportedBitDepths = encoding === PCM_INTEGER ? [8, 16, 24, 32] : [32, 64];
  if (!supportedBitDepths.includes(bitDepth)) {
    throw new AudioFileError(
      'unsupported-encoding',
      `Unsupported WAV bit depth: ${bitDepth}`,
    );
  }

  // Block alignment is the byte width of one sample frame across all channels.
  // Byte rate is that frame width multiplied by frames per second.
  const bytesPerFrame = channelCount * (bitDepth / BITS_PER_BYTE);
  if (
    channelCount === 0 ||
    sampleRate === 0 ||
    blockAlign !== bytesPerFrame ||
    byteRate !== sampleRate * blockAlign
  ) {
    invalidWav();
  }

  const codec = encoding === PCM_INTEGER ? 'pcm-integer' : 'pcm-float';
  return { codec, sampleRate, channelCount, bitDepth, blockAlign };
}

/** Parse little-endian RIFF/WAVE PCM and IEEE float metadata without decoding audio. */
export function parseWavMetadata(bytes: DataView): AudioFileMetadata {
  if (bytes.byteLength < WAVE_HEADER_BYTES || !hasWavSignature(bytes)) {
    invalidWav();
  }

  // The RIFF size excludes the outer eight-byte chunk header.
  const riffEnd = CHUNK_HEADER_BYTES + bytes.getUint32(CHUNK_SIZE_OFFSET, true);
  if (riffEnd < WAVE_HEADER_BYTES || riffEnd > bytes.byteLength) {
    invalidWav();
  }

  let format: WavFormat | undefined;
  let dataSize: number | undefined;
  let chunkOffset = WAVE_HEADER_BYTES;

  // Walk the declared RIFF region so metadata and unknown chunks can precede audio data.
  while (chunkOffset < riffEnd) {
    const payloadStart = chunkOffset + CHUNK_HEADER_BYTES;
    if (payloadStart > riffEnd) {
      invalidWav();
    }

    const chunkId = readIdentifier(bytes, chunkOffset, CHUNK_ID_BYTES);
    const chunkSize = bytes.getUint32(chunkOffset + CHUNK_SIZE_OFFSET, true);
    const payloadEnd = payloadStart + chunkSize;

    // RIFF aligns each chunk to an even byte boundary. Padding is excluded from chunkSize.
    const paddedEnd = payloadEnd + (chunkSize % 2);

    // Some writers omit the padding byte after the final audio data chunk.
    const endsWithUnpaddedData =
      chunkId === 'data' && payloadEnd === riffEnd && payloadEnd === bytes.byteLength;
    if (paddedEnd > riffEnd && !endsWithUnpaddedData) invalidWav();

    if (chunkId === 'fmt ') {
      if (format !== undefined || chunkSize < PCM_FORMAT_BYTES) {
        invalidWav();
      }

      format = readFormat(bytes, payloadStart);
    } else if (chunkId === 'data') {
      if (dataSize !== undefined) {
        invalidWav();
      }

      dataSize = chunkSize;
    }

    chunkOffset = paddedEnd;
  }

  if (
    format === undefined ||
    dataSize === undefined ||
    dataSize % format.blockAlign !== 0
  ) {
    invalidWav();
  }

  // PCM has a fixed frame width, so the data size yields an exact sample-frame count.
  const frameCount = dataSize / format.blockAlign;
  return {
    format: 'wav',
    codec: format.codec,
    sampleRate: format.sampleRate,
    channelCount: format.channelCount,
    bitDepth: format.bitDepth,
    durationSeconds: frameCount / format.sampleRate,
    durationAccuracy: 'exact',
    tags: null,
  };
}
