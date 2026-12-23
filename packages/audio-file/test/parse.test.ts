/** @file Verifies parse behavior and contracts. */

import { describe, expect, it } from 'vitest';
import { AudioFileError, parseAudioMetadata } from '../src/index.js';

describe('parseAudioMetadata', () => {
  it('recognizes a WAV inside an array view and reads only that view', () => {
    const bytes = new Uint8Array(60);
    const view = new DataView(bytes.buffer, 8, 44);
    view.setUint32(0, 0x52494646); // RIFF
    view.setUint32(4, 36, true);
    view.setUint32(8, 0x57415645); // WAVE
    view.setUint32(12, 0x666d7420); // fmt
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 8000, true);
    view.setUint32(28, 16000, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    view.setUint32(36, 0x64617461); // data

    expect(parseAudioMetadata(view)).toMatchObject({
      format: 'wav',
      sampleRate: 8000,
      durationSeconds: 0,
    });
    expect(() => parseAudioMetadata(bytes.subarray(8, 51))).toThrowError(
      expect.objectContaining({ code: 'malformed-file' }),
    );
  });

  it('distinguishes unrecognized containers from truncated recognized files', () => {
    for (const prefix of ['fLaC', 'RIFF1234AVI ']) {
      expect(() => parseAudioMetadata(new TextEncoder().encode(prefix))).toThrowError(
        expect.objectContaining({ code: 'unsupported-format' }),
      );
    }

    for (const prefix of ['RIFF', 'ID3']) {
      expect(() => parseAudioMetadata(new TextEncoder().encode(prefix))).toThrowError(
        expect.objectContaining({ name: 'AudioFileError', code: 'malformed-file' }),
      );
    }

    expect(() => parseAudioMetadata(new ArrayBuffer(0))).toThrowError(AudioFileError);
  });
});
