/** Load licensed audio fixtures and verify recorded file identity for validation. */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseAudioMetadata } from '../../packages/audio-file/src/parse.js';

/** Provenance and decoded format recorded for a licensed audio fixture. */
export interface AudioRecording {
  id: string;
  file: string;
  sampleRate: number;
  channelCount: number;
  frameCount: number;
  sha256: string;
  sourceUrl: string;
  sourceSha256: string;
  license: string;
  attribution: string;
}

/** Base URL for resolving audio files listed in the manifest. */
export const manifestUrl = new URL('../audio/manifest.json', import.meta.url);
/** Committed recording metadata and provenance used by validation. */
export const audioManifest = JSON.parse(readFileSync(manifestUrl, 'utf8')) as {
  version: number;
  recordings: AudioRecording[];
};

/** Return the hexadecimal SHA-256 digest of the supplied bytes. */
export function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

const riffHeaderBytes = 12;
const chunkHeaderBytes = 8;
const chunkIdentifierBytes = 4;
const pcm16Bytes = 2;
const pcm16Scale = 32768;

/** Read the fixture's lossless PCM16 samples independently of browser decoding. */
export function readValidationAudio(recording: AudioRecording): Float32Array[] {
  const bytes = readFileSync(new URL(recording.file, manifestUrl));
  if (sha256(bytes) !== recording.sha256) {
    throw new Error(`Invalid audio fixture hash: ${recording.file}`);
  }

  const metadata = parseAudioMetadata(bytes);
  if (
    metadata.format !== 'wav' ||
    metadata.codec !== 'pcm-integer' ||
    metadata.bitDepth !== 16 ||
    metadata.sampleRate !== recording.sampleRate ||
    metadata.channelCount !== recording.channelCount ||
    metadata.durationSeconds !== recording.frameCount / recording.sampleRate
  ) {
    throw new Error(`Invalid audio fixture metadata: ${recording.file}`);
  }

  // Metadata has already checked RIFF boundaries and chunk sizes. Locate the sample payload.
  const riffEnd = chunkHeaderBytes + bytes.readUInt32LE(chunkIdentifierBytes);
  let chunkOffset = riffHeaderBytes;

  while (chunkOffset < riffEnd) {
    const chunkSize = bytes.readUInt32LE(chunkOffset + chunkIdentifierBytes);
    const payload = chunkOffset + chunkHeaderBytes;
    if (
      bytes.toString('ascii', chunkOffset, chunkOffset + chunkIdentifierBytes) === 'data'
    ) {
      const channels = Array.from(
        { length: recording.channelCount },
        () => new Float32Array(recording.frameCount),
      );

      for (let frame = 0; frame < recording.frameCount; frame++) {
        for (let channel = 0; channel < recording.channelCount; channel++) {
          const sample = frame * recording.channelCount + channel;
          channels[channel][frame] =
            bytes.readInt16LE(payload + sample * pcm16Bytes) / pcm16Scale;
        }
      }

      return channels;
    }

    chunkOffset = payload + chunkSize + (chunkSize % 2);
  }

  throw new Error(`Missing sample data: ${recording.file}`);
}
