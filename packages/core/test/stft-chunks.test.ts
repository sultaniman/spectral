/** @file Verifies stft chunks behavior and contracts. */

import { describe, expect, it } from 'vitest';
import { readStftBlocks, stftChunks } from '../src/stft/chunks.js';
import { stft } from '../src/stft/stft.js';
import type { AudioSource, PcmSignal } from '../src/pcm.js';

const options = {
  fftSize: 8,
  windowLength: 8,
  hopSize: 2,
  window: 'rectangular',
  precision: 'float32',
} as const;

function makeSource(samples: Float32Array, known = true) {
  const reads: number[][] = [];
  const source: AudioSource = {
    precision: 'float32',
    sampleRate: 16,
    sampleUnit: null,
    channelCount: 1,
    frameCount: known ? samples.length : null,
    seekable: true,
    async read(start, count) {
      reads.push([start, count]);
      const channel = samples.slice(start, start + count);
      return { startFrame: start, frameCount: channel.length, channels: [channel] };
    },
  };
  return { source, reads };
}

describe('chunked STFT', () => {
  it('matches batch output across short reads and EOF tails', async () => {
    const samples = Float32Array.from({ length: 19 }, (_, i) => i / 20);
    const { source, reads } = makeSource(samples, false);
    const chunks = [];
    for await (const chunk of stftChunks(source, options, {
      framesPerChunk: 2,
      maxReadFrames: 3,
    }))
      chunks.push(chunk);
    const batch = stft(
      {
        precision: 'float32',
        sampleRate: 16,
        sampleUnit: null,
        frameCount: samples.length,
        channels: [samples],
      },
      options,
    );
    expect(chunks.flatMap((c) => Array.from(c.result.channels[0].real))).toEqual(
      Array.from(batch.channels[0].real),
    );
    expect(chunks.flatMap((c) => Array.from(c.result.channels[0].imaginary))).toEqual(
      Array.from(batch.channels[0].imaginary),
    );
    expect(reads.every(([, count]) => count <= 3)).toBe(true);
    expect(
      reads.slice(1).every(([start], i) => start === reads[i][0] + reads[i][1]),
    ).toBe(true);
  });

  it('checks limits before reading and respects cancellation for empty ranges', async () => {
    const { source, reads } = makeSource(new Float32Array(20));
    await expect(
      readStftBlocks(source, options, { maxOutputBytes: 0 }).next(),
    ).rejects.toThrow();
    const controller = new AbortController();
    controller.abort();
    await expect(
      readStftBlocks(source, options, {
        startFrame: 0,
        endFrame: 0,
        signal: controller.signal,
      }).next(),
    ).rejects.toThrow();
    expect(reads).toEqual([]);
  });

  it('reads a seekable range with its right halo and stops on return', async () => {
    const { source, reads } = makeSource(new Float32Array(30));
    const iterator = readStftBlocks(source, options, {
      startFrame: 3,
      endFrame: 5,
      maxReadFrames: 4,
    });
    const block = await iterator.next();
    expect(block.value).toMatchObject({
      startFrame: 3,
      frameCount: 2,
      pcm: { frameCount: 10 },
    });
    expect(reads).toEqual([
      [6, 4],
      [10, 4],
      [14, 2],
    ]);
    await iterator.return(undefined);
    expect(reads).toHaveLength(3);
  });

  it.each([
    { length: 0, known: true, hopSize: 1, windowLength: 8, framesPerChunk: 2 },
    { length: 0, known: false, hopSize: 1, windowLength: 8, framesPerChunk: 2 },
    { length: 1, known: false, hopSize: 1, windowLength: 8, framesPerChunk: 1 },
    { length: 8, known: false, hopSize: 4, windowLength: 4, framesPerChunk: 2 },
    { length: 31, known: true, hopSize: 1, windowLength: 8, framesPerChunk: 2 },
    { length: 32, known: false, hopSize: 3, windowLength: 5, framesPerChunk: 3 },
    { length: 37, known: true, hopSize: 5, windowLength: 5, framesPerChunk: 3 },
  ])(
    'preserves Float64 stereo batch coefficients for $length samples, hop $hopSize, known $known',
    async (scenario) => {
      const channels = [0, 1].map((channel) =>
        Float64Array.from({ length: scenario.length }, (_, i) =>
          Math.cos(i * 0.3 + channel),
        ),
      );
      const pcm: PcmSignal = {
        precision: 'float64',
        sampleRate: 16,
        sampleUnit: 'V',
        channelLabels: ['left', 'right'],
        frameCount: scenario.length,
        channels,
      };
      let position = 0;
      const source: AudioSource = {
        precision: 'float64',
        sampleRate: 16,
        sampleUnit: 'V',
        channelLabels: pcm.channelLabels,
        channelCount: channels.length,
        frameCount: scenario.known ? pcm.frameCount : null,
        seekable: false,
        async read(start, count) {
          expect(start).toBe(position);
          expect(count).toBeGreaterThan(0);
          expect(count).toBeLessThanOrEqual(2);
          const values = channels.map((channel) => channel.slice(start, start + count));
          position += values[0].length;
          return { startFrame: start, frameCount: values[0].length, channels: values };
        },
      };
      const settings = {
        ...options,
        hopSize: scenario.hopSize,
        windowLength: scenario.windowLength,
        precision: 'float64',
        window: 'hann-periodic',
      } as const;
      const batch = stft(pcm, settings);
      const tiles = [];
      let globalFrame = 0;

      for await (const chunk of stftChunks(source, settings, {
        framesPerChunk: scenario.framesPerChunk,
        maxReadFrames: 2,
      })) {
        expect(chunk.startFrame).toBe(globalFrame);
        expect(chunk.result.axes.time.start).toBe(globalFrame * batch.axes.time.step);
        expect(chunk.result.shape.frameCount).toBeLessThanOrEqual(
          scenario.framesPerChunk,
        );
        expect(chunk.result.channelLabels).toEqual(pcm.channelLabels);
        globalFrame += chunk.result.shape.frameCount;
        tiles.push(chunk.result);
      }

      expect(globalFrame).toBe(batch.shape.frameCount);
      expect(position).toBe(scenario.length);
      for (let channel = 0; channel < channels.length; channel++) {
        expect(tiles.flatMap((tile) => Array.from(tile.channels[channel].real))).toEqual(
          Array.from(batch.channels[channel].real),
        );
        expect(
          tiles.flatMap((tile) => Array.from(tile.channels[channel].imaginary)),
        ).toEqual(Array.from(batch.channels[channel].imaginary));
      }
    },
  );

  it('snapshots source getters, options, and limits across iterator pulls', async () => {
    const samples = Float32Array.from({ length: 20 }, (_, i) => i);
    const provider = new (class {
      get precision() {
        return 'float32' as const;
      }
      get channelCount() {
        return 1;
      }
      get sampleRate() {
        return 16;
      }
      get sampleUnit() {
        return null;
      }
      get frameCount() {
        return samples.length;
      }
      get seekable() {
        return true;
      }
      async read(start: number, count: number) {
        expect(this).toBe(provider);
        const values = samples.slice(start, start + count);
        return { startFrame: start, frameCount: values.length, channels: [values] };
      }
    })();
    const settings = { ...options, hopSize: 2 };
    const limits = { framesPerChunk: 2 };
    const iterator = stftChunks(provider, settings, limits);
    await iterator.next();
    settings.hopSize = 1;
    limits.framesPerChunk = 1;
    const next = await iterator.next();
    expect(next.value).toMatchObject({
      startFrame: 2,
      result: { shape: { frameCount: 2 }, configuration: { hopSize: 2 } },
    });
    await iterator.return(undefined);
  });

  it('rejects premature short reads and malformed channel data', async () => {
    const { source } = makeSource(new Float32Array(20));
    const short = {
      ...source,
      read: async (start: number) => ({
        startFrame: start,
        frameCount: 0,
        channels: [new Float32Array(0)],
      }),
    };
    await expect(readStftBlocks(short, options).next()).rejects.toThrow(
      'before declared frameCount',
    );
    const malformed = {
      ...source,
      read: async (start: number, count: number) => ({
        startFrame: start,
        frameCount: count,
        channels: [new Float32Array(count).fill(NaN)],
      }),
    };
    await expect(readStftBlocks(malformed, options).next()).rejects.toThrow(
      'samples must be finite',
    );
    await expect(
      readStftBlocks({ ...source, seekable: false }, options, { startFrame: 1 }).next(),
    ).rejects.toThrow('seekable');
  });

  it('checks cancellation after a source read resolves and yields no partial tile', async () => {
    const { source } = makeSource(new Float32Array(20));
    const abort = new AbortController();
    const provider = {
      ...source,
      async read(start: number, count: number, signal?: AbortSignal) {
        expect(signal).toBe(abort.signal);
        const result = await source.read(start, count, signal);
        abort.abort();
        return result;
      },
    };
    await expect(
      readStftBlocks(provider, options, { signal: abort.signal }).next(),
    ).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('reads a bounded part of a virtual trillion-sample source', async () => {
    const reads: number[][] = [];
    const source: AudioSource = {
      precision: 'float32',
      sampleRate: 16,
      sampleUnit: null,
      channelCount: 1,
      frameCount: 1_000_000_000_000,
      seekable: true,
      async read(start, count) {
        reads.push([start, count]);
        return {
          startFrame: start,
          frameCount: count,
          channels: [new Float32Array(count).fill(1)],
        };
      },
    };
    const startFrame = 100_000_000_000;
    const iterator = stftChunks(source, options, {
      startFrame,
      framesPerChunk: 2,
      maxReadFrames: 5,
      maxInputBytes: 40,
      maxOutputBytes: 80,
    });
    const tile = await iterator.next();
    expect(tile.value).toMatchObject({
      startFrame,
      result: {
        shape: { frameCount: 2, binCount: 5 },
        axes: { time: { start: (startFrame * 2) / 16 } },
      },
    });
    expect(reads).toEqual([
      [startFrame * 2, 5],
      [startFrame * 2 + 5, 5],
    ]);
    await iterator.return(undefined);
    expect(reads).toHaveLength(2);
  });
});
