/** Tests for shared range-readable source validation. */

import { describe, expect, it } from 'vitest';
import {
  hasAudioChunkChannels,
  hasAudioChunkShape,
  snapshotAudioSource,
  validateAudioSource,
  type AudioSource,
} from '../src/index.js';

const source: AudioSource = {
  sampleRate: 8,
  sampleUnit: null,
  channelCount: 1,
  frameCount: 4,
  precision: 'float32',
  seekable: true,
  channelLabels: ['mono'],
  async read(startFrame, frameCount) {
    expect(this).toBe(source);
    return { startFrame, frameCount, channels: [new Float32Array(frameCount)] };
  },
};

describe('audio source validation', () => {
  it('snapshots labels and binds provider reads', async () => {
    const snapshot = snapshotAudioSource(source);
    expect(snapshot.channelLabels).toEqual(source.channelLabels);
    expect(snapshot.channelLabels).not.toBe(source.channelLabels);
    expect((await snapshot.read(0, 1)).frameCount).toBe(1);
  });

  it('rejects invalid dimensions, format, labels, and provider metadata', () => {
    for (const invalid of [
      { ...source, frameCount: undefined },
      { ...source, channelCount: 0 },
      { ...source, sampleRate: Infinity },
      { ...source, precision: 'invalid' },
      { ...source, sampleUnit: undefined },
      // oxlint-disable-next-line unicorn/no-new-array -- Test a sparse input.
      { ...source, channelLabels: new Array(1) },
      { ...source, seekable: undefined },
      { ...source, read: undefined },
    ]) {
      expect(() => validateAudioSource(invalid as AudioSource)).toThrow();
      expect(() => snapshotAudioSource(invalid as AudioSource)).toThrow();
    }
  });

  it('checks chunk ranges, precision, lengths, and sparse channel arrays', () => {
    const chunk = { startFrame: 3, frameCount: 2, channels: [new Float32Array(2)] };
    expect(hasAudioChunkShape(chunk, 3, 3, 1)).toBe(true);
    expect(hasAudioChunkShape(chunk, 2, 3, 1)).toBe(false);
    expect(hasAudioChunkShape(chunk, 3, 1, 1)).toBe(false);
    expect(hasAudioChunkChannels(chunk, 'float32')).toBe(true);
    expect(hasAudioChunkChannels(chunk, 'float64')).toBe(false);
    expect(
      hasAudioChunkChannels({ ...chunk, channels: [new Float32Array(1)] }, 'float32'),
    ).toBe(false);
    // oxlint-disable-next-line unicorn/no-new-array -- Test a sparse input.
    expect(hasAudioChunkChannels({ ...chunk, channels: new Array(1) }, 'float32')).toBe(
      false,
    );
  });
});
