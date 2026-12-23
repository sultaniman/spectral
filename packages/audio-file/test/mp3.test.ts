/** @file Verifies mp3 behavior and contracts. */

import { describe, expect, it } from 'vitest';
import { parseMp3Metadata } from '../src/mp3.js';

function frame(header: number[], length: number): Uint8Array {
  const data = new Uint8Array(length);
  data.set(header);
  return data;
}

function view(data: Uint8Array): DataView {
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

describe('MP3 metadata', () => {
  it.each([
    {
      version: 'MPEG-1',
      header: [0xff, 0xfb, 0x90, 0x00],
      length: 417,
      sampleRate: 44_100,
      channelCount: 2,
    },
    {
      version: 'MPEG-2',
      header: [0xff, 0xf3, 0x80, 0xc0],
      length: 208,
      sampleRate: 22_050,
      channelCount: 1,
    },
    {
      version: 'MPEG-2.5',
      header: [0xff, 0xe3, 0x84, 0x00],
      length: 384,
      sampleRate: 12_000,
      channelCount: 2,
    },
  ])(
    'reads $version Layer III metadata',
    ({ header, length, sampleRate, channelCount }) => {
      expect(parseMp3Metadata(view(frame(header, length)))).toEqual({
        format: 'mp3',
        codec: 'mp3',
        sampleRate,
        channelCount,
        bitDepth: null,
        durationSeconds: null,
        durationAccuracy: null,
        tags: null,
      });
    },
  );

  it('skips an ID3v2 prefix using its synchsafe size', () => {
    const data = new Uint8Array(10 + 128 + 417);
    data.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 1, 0]);
    data.set([0xff, 0xfb, 0x90, 0], 138);
    expect(parseMp3Metadata(view(data)).sampleRate).toBe(44100);
  });

  it('reads non-empty ID3v1 title, artist and album fields', () => {
    const data = new Uint8Array(417 + 128);
    data.set([0xff, 0xfb, 0x90, 0]);
    data.set(new TextEncoder().encode('TAG'), 417);
    data.set(new TextEncoder().encode('Title'), 420);
    data.set(new TextEncoder().encode('Artist'), 450);
    data.set(new TextEncoder().encode('Album'), 480);
    expect(parseMp3Metadata(view(data)).tags).toEqual({
      title: 'Title',
      artist: 'Artist',
      album: 'Album',
    });
  });

  it('does not count a trailing tag as part of a truncated frame', () => {
    const data = new Uint8Array(416 + 128);
    data.set([0xff, 0xfb, 0x90, 0]);
    data.set(new TextEncoder().encode('TAG'), 416);
    expect(() => parseMp3Metadata(view(data))).toThrowError(
      expect.objectContaining({ code: 'malformed-file' }),
    );
  });

  it.each([
    new Uint8Array(),
    new Uint8Array([0xff, 0xfb, 0x90]),
    frame([0xff, 0xfb, 0x90, 0], 416),
    frame([0xff, 0xfb, 0xf0, 0], 417),
    frame([0xff, 0xfb, 0x9c, 0], 417),
    new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0x80, 0]),
    new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 1]),
  ])('rejects malformed or truncated input', (data) => {
    expect(() => parseMp3Metadata(view(data))).toThrowError(
      expect.objectContaining({ code: 'malformed-file' }),
    );
  });

  it('rejects a valid MPEG frame with an unsupported layer', () => {
    expect(() => parseMp3Metadata(view(frame([0xff, 0xfd, 0x90, 0], 417)))).toThrowError(
      expect.objectContaining({ code: 'unsupported-encoding' }),
    );
  });
});
