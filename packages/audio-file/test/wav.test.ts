/** @file Verifies wav behavior and contracts. */

import { describe, expect, it } from 'vitest';
import { parseWavMetadata } from '../src/wav.js';

const ascii = new TextEncoder();

function chunk(id: string, payload: number[]): number[] {
  const header = new Uint8Array(8);
  header.set(ascii.encode(id));
  new DataView(header.buffer).setUint32(4, payload.length, true);

  const padding = payload.length % 2 === 0 ? [] : [0];
  return [...header, ...payload, ...padding];
}

interface WavFixtureOptions {
  encoding?: number;
  bitDepth?: number;
  channelCount?: number;
  dataSize?: number;
  extraChunks?: number[];
}

function wav({
  encoding = 1,
  bitDepth = 16,
  channelCount = 2,
  dataSize = 16,
  extraChunks = [],
}: WavFixtureOptions = {}): DataView {
  const sampleRate = 48_000;
  const bytesPerFrame = (channelCount * bitDepth) / 8;
  const format = new DataView(new ArrayBuffer(16));
  format.setUint16(0, encoding, true);
  format.setUint16(2, channelCount, true);
  format.setUint32(4, sampleRate, true);
  format.setUint32(8, sampleRate * bytesPerFrame, true);
  format.setUint16(12, bytesPerFrame, true);
  format.setUint16(14, bitDepth, true);

  const wavePayload = [
    ...ascii.encode('WAVE'),
    ...chunk('fmt ', Array.from(new Uint8Array(format.buffer))),
    ...extraChunks,
    ...chunk(
      'data',
      Array.from({ length: dataSize }, () => 0),
    ),
  ];
  return new DataView(Uint8Array.from(chunk('RIFF', wavePayload)).buffer);
}

describe('WAV metadata', () => {
  it('reads PCM metadata and exact duration', () => {
    expect(parseWavMetadata(wav())).toEqual({
      format: 'wav',
      codec: 'pcm-integer',
      sampleRate: 48000,
      channelCount: 2,
      bitDepth: 16,
      durationSeconds: 4 / 48000,
      durationAccuracy: 'exact',
      tags: null,
    });
  });

  it('reads floating point data with padded unknown chunks', () => {
    const view = wav({ encoding: 3, bitDepth: 32, extraChunks: chunk('JUNK', [1]) });
    expect(parseWavMetadata(view)).toMatchObject({
      codec: 'pcm-float',
      bitDepth: 32,
      durationSeconds: 2 / 48000,
    });
  });

  it('accepts an unpadded final data chunk with complete 8-bit frames', () => {
    const original = wav({ channelCount: 1, bitDepth: 8, dataSize: 3 });
    original.setUint32(4, original.getUint32(4, true) - 1, true);

    const bytes = new DataView(original.buffer, 0, original.byteLength - 1);
    expect(parseWavMetadata(bytes)).toMatchObject({
      bitDepth: 8,
      channelCount: 1,
      durationSeconds: 3 / 48000,
    });
    expect(() => parseWavMetadata(original)).toThrow(
      expect.objectContaining({ code: 'malformed-file' }),
    );
  });

  it('rejects truncated containers and chunks', () => {
    const bytes = wav();
    for (const length of [0, 11, 20, bytes.byteLength - 1]) {
      expect(() => parseWavMetadata(new DataView(bytes.buffer, 0, length))).toThrow();
    }
  });

  it('rejects oversized chunks and missing odd-byte padding as malformed', () => {
    const oversized = wav();
    oversized.setUint32(16, 0xffffffff, true);
    expect(() => parseWavMetadata(oversized)).toThrow(
      expect.objectContaining({ code: 'malformed-file' }),
    );
    const unpadded = wav();
    unpadded.setUint32(40, 15, true);
    unpadded.setUint32(4, unpadded.byteLength - 9, true);
    expect(() => parseWavMetadata(unpadded)).toThrow(
      expect.objectContaining({ code: 'malformed-file' }),
    );
  });

  it('respects DataView offsets and the declared RIFF boundary', () => {
    const source = new Uint8Array(wav().buffer);
    const padded = new Uint8Array(source.length + 10);
    padded.set(source, 5);
    expect(parseWavMetadata(new DataView(padded.buffer, 5, source.length))).toMatchObject(
      {
        sampleRate: 48000,
        durationAccuracy: 'exact',
      },
    );
    const invalid = wav();
    invalid.setUint32(4, invalid.byteLength - 9, true);
    expect(() => parseWavMetadata(invalid)).toThrow(
      expect.objectContaining({ code: 'malformed-file' }),
    );
  });

  it('requires a format chunk and complete audio frames', () => {
    const missingFormat = wav();
    missingFormat.setUint8(12, 'X'.charCodeAt(0));
    expect(() => parseWavMetadata(missingFormat)).toThrow(
      expect.objectContaining({ code: 'malformed-file' }),
    );
    const partialFrame = wav();
    partialFrame.setUint32(40, 15, true);
    expect(() => parseWavMetadata(partialFrame)).toThrow(
      expect.objectContaining({ code: 'malformed-file' }),
    );
  });

  it('rejects unsupported encodings and inconsistent PCM headers', () => {
    expect(() => parseWavMetadata(wav({ encoding: 6 }))).toThrow(
      expect.objectContaining({ code: 'unsupported-encoding' }),
    );
    const invalid = wav();
    invalid.setUint16(32, 0, true);
    expect(() => parseWavMetadata(invalid)).toThrow(
      expect.objectContaining({ code: 'malformed-file' }),
    );
  });
});
