/** @file Verifies decode source behavior and contracts. */

import { validatePcm, type PcmSignal } from '@spectrals/core';
import { describe, expect, it, vi } from 'vitest';
import { decodeAudio, getBrowserAudioCapabilities } from '../src/decode.js';
import { createPcmSource } from '../src/pcm-source.js';

describe('decodeAudio', () => {
  it('copies input and decoded channels, preserving the decoded rate and channel order', async () => {
    const input = new Uint8Array([1, 2]).buffer;
    const channels = [new Float32Array([1, 2]), new Float32Array([3, 4])];
    const context = {
      decodeAudioData: vi.fn(async (bytes: ArrayBuffer) => {
        new Uint8Array(bytes)[0] = 9;
        return {
          numberOfChannels: 2,
          length: 2,
          sampleRate: 48000,
          getChannelData: (i: number) => channels[i],
        } as AudioBuffer;
      }),
    };
    const pcm = await decodeAudio(input, context);
    expect(new Uint8Array(input)[0]).toBe(1);
    expect(pcm).toMatchObject({
      frameCount: 2,
      precision: 'float32',
      sampleRate: 48000,
      sampleUnit: null,
    });
    expect(pcm.channels.map((channel) => Array.from(channel))).toEqual([
      [1, 2],
      [3, 4],
    ]);
    channels[0][0] = 8;
    expect(pcm.channels[0][0]).toBe(1);
  });

  it('maps unavailable and failed decoders to structured errors', async () => {
    await expect(
      // oxlint-disable-next-line unicorn/no-new-array -- Test a sparse input.
      decodeAudio(new ArrayBuffer(0), {} as BaseAudioContext),
    ).rejects.toMatchObject({
      code: 'decoder-unavailable',
    });
    const cause = new Error('bad data');
    await expect(
      // oxlint-disable-next-line unicorn/no-new-array -- Test a sparse input.
      decodeAudio(new ArrayBuffer(0), {
        decodeAudioData: async () => {
          throw cause;
        },
      }),
    ).rejects.toMatchObject({ code: 'decode-failed', cause });
  });
});

describe('capability detection', () => {
  it('is safe outside a browser', () => {
    expect(getBrowserAudioCapabilities()).toEqual({ webAudio: false, wav: '', mp3: '' });
  });
  it('reports browser codec hints independently of Web Audio availability', () => {
    vi.stubGlobal('AudioContext', class {});
    vi.stubGlobal('document', {
      createElement: () => ({
        canPlayType: (type: string) => (type === 'audio/wav' ? 'probably' : 'maybe'),
      }),
    });
    try {
      expect(getBrowserAudioCapabilities()).toEqual({
        webAudio: true,
        wav: 'probably',
        mp3: 'maybe',
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('createPcmSource', () => {
  const pcm = {
    channels: [new Float64Array([1, 2, 3]), new Float64Array([4, 5, 6])],
    precision: 'float64' as const,
    frameCount: 3,
    sampleRate: 8,
    sampleUnit: null,
  };
  it('returns independent channel copies for ranges and EOF', async () => {
    const source = createPcmSource(pcm);
    expect(source).toMatchObject({
      seekable: true,
      channelCount: 2,
      precision: 'float64',
    });
    const chunk = await source.read(1, 3);
    expect(chunk).toMatchObject({ startFrame: 1, frameCount: 2 });
    expect(chunk.channels.map((channel) => Array.from(channel))).toEqual([
      [2, 3],
      [5, 6],
    ]);
    chunk.channels[0][0] = 99;
    expect((await source.read(1, 1)).channels[0][0]).toBe(2);
    expect((await source.read(4, 1)).channels.map((c) => c.length)).toEqual([0, 0]);
  });
  it('rejects invalid ranges and pre-aborted reads without poisoning the source', async () => {
    const source = createPcmSource(pcm);
    for (const [start, count] of [
      [-1, 1],
      [0, 0],
      [Number.MAX_SAFE_INTEGER, 1],
      [0.5, 1],
    ]) {
      await expect(source.read(start, count)).rejects.toBeInstanceOf(RangeError);
    }

    const abort = new AbortController();
    abort.abort();
    await expect(source.read(0, 1, abort.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect((await source.read(0, 1)).frameCount).toBe(1);
  });
  it('rejects sparse channel labels', () => {
    expect(() =>
      // oxlint-disable-next-line unicorn/no-new-array -- Test a sparse input.
      createPcmSource({ ...pcm, channelLabels: new Array<string>(2) }),
    ).toThrow();
  });
  it('uses core PCM validation and diagnostics', () => {
    const invalid = [
      { ...pcm, sampleRate: 0 },
      { ...pcm, frameCount: 2 },
      { ...pcm, channels: [] },
      { ...pcm, precision: 'float32' },
      { ...pcm, channels: [new Float64Array([1, NaN, 3])] },
      { ...pcm, channelLabels: ['left'] },
    ] as PcmSignal[];
    for (const signal of invalid) {
      let error: unknown;
      try {
        validatePcm(signal);
      } catch (caught) {
        error = caught;
      }

      expect(error).toBeInstanceOf(Error);
      expect(() => createPcmSource(signal)).toThrow(error as Error);
    }
  });
});
