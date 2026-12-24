/** Tests for player player behavior. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPlayer } from '../src/player.js';

import { FakeAudio } from './fake-audio.js';

function setup() {
  const media = new FakeAudio();
  const player = createPlayer({
    createAudio: () => media as unknown as HTMLAudioElement,
  });
  return { player, media };
}

afterEach(() => vi.restoreAllMocks());

describe('browser player', () => {
  it('loads media, defers seeks until metadata, and publishes native playback progress', async () => {
    const { player, media } = setup();
    const initial = player.getSnapshot();
    expect(initial.status).toBe('idle');
    expect(player.getSnapshot()).toBe(initial);
    const subscriber = vi.fn();
    const unsubscribe = player.subscribe(subscriber);
    player.setSource('/audio.wav');
    player.seek(12);
    expect(player.getSnapshot()).toMatchObject({
      status: 'loading',
      seeking: true,
      timeSeconds: 12,
    });
    media.metadata(10);
    expect(player.getSnapshot()).toMatchObject({
      status: 'paused',
      timeSeconds: 10,
      durationSeconds: 10,
      seeking: false,
    });

    player.seek(2);
    await player.play();
    expect(player.getSnapshot()).toMatchObject({
      status: 'playing',
      playing: true,
      timeSeconds: 2,
    });
    media.currentTime = 3;
    media.dispatchEvent(new Event('timeupdate'));
    expect(player.getSnapshot().timeSeconds).toBe(3);
    player.pause();
    expect(player.getSnapshot()).toMatchObject({ playing: false, status: 'paused' });
    player.stop();
    expect(player.getSnapshot().timeSeconds).toBe(0);
    expect(subscriber).toHaveBeenCalled();
    unsubscribe();
    const calls = subscriber.mock.calls.length;
    player.setMuted(true);
    expect(subscriber).toHaveBeenCalledTimes(calls);
    player.dispose();
  });

  it('owns object URLs and releases them on replacement or disposal', () => {
    const { player, media } = setup();
    const createUrl = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValueOnce('blob:first')
      .mockReturnValueOnce('blob:second');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    player.setSource(new Blob(['first']));
    expect(media.src).toBe('blob:first');
    player.setSource(new Blob(['second']));
    expect(revokeUrl).toHaveBeenCalledWith('blob:first');
    expect(revokeUrl).not.toHaveBeenCalledWith('blob:second');
    expect(media.src).toBe('blob:second');
    player.dispose();
    player.dispose();
    expect(createUrl).toHaveBeenCalledTimes(2);
    expect(revokeUrl.mock.calls).toEqual([['blob:first'], ['blob:second']]);
    expect(media.src).toBe('');
    expect(player.getSnapshot()).toMatchObject({
      disposed: true,
      source: undefined,
      playing: false,
    });
  });

  it('ignores a stale play rejection after replacement and exposes a current failure', async () => {
    const { player, media } = setup();
    player.setSource('/first.wav');
    media.metadata(20);
    let reject!: (error: Error) => void;
    media.play.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, fail) => {
          reject = fail;
        }),
    );
    const pending = player.play();
    player.setSource('/second.wav');
    reject(new Error('interrupted'));
    await expect(pending).resolves.toBeUndefined();
    expect(player.getSnapshot().error).toBeUndefined();
    media.metadata(5);
    const denied = new Error('Playback denied');
    media.play.mockRejectedValueOnce(denied);
    await expect(player.play()).rejects.toBe(denied);
    expect(player.getSnapshot()).toMatchObject({
      status: 'error',
      error: denied,
      playing: false,
    });
    await player.play();
    expect(player.getSnapshot()).toMatchObject({ status: 'playing', error: undefined });
    player.dispose();
  });

  it('treats native media failures as terminal until the source is replaced', async () => {
    const { player, media } = setup();
    player.setSource('/invalid.wav');
    const sourceError = Object.assign(new Error('decode failed'), {
      code: 3,
    }) as MediaError;
    media.error = sourceError;
    media.dispatchEvent(new Event('error'));

    expect(player.getSnapshot()).toMatchObject({
      status: 'error',
      error: sourceError,
      sourceError,
    });
    await expect(player.play()).rejects.toBe(sourceError);
    expect(media.play).not.toHaveBeenCalled();

    player.setSource('/valid.wav');
    expect(player.getSnapshot()).toMatchObject({
      sourceError: undefined,
      status: 'loading',
    });
    media.metadata(4);
    await player.play();
    expect(player.getSnapshot()).toMatchObject({
      status: 'playing',
      sourceError: undefined,
    });
    player.dispose();
  });

  it('clamps a seek and handles natural completion and playback controls', async () => {
    const { player, media } = setup();
    player.setSource('/audio.wav');
    media.metadata(4);
    player.setVolume(0.25);
    player.setMuted(true);
    player.setPlaybackRate(1.5);
    player.setLoop(true);
    expect(player.getSnapshot()).toMatchObject({
      volume: 0.25,
      muted: true,
      playbackRate: 1.5,
      loop: true,
    });
    expect(() => player.setVolume(2)).toThrow(RangeError);
    expect(() => player.setPlaybackRate(0)).toThrow(RangeError);
    expect(() => player.seek(-1)).toThrow(RangeError);
    player.seek(100);
    expect(player.getSnapshot().timeSeconds).toBe(4);
    media.ended = true;
    media.paused = true;
    media.dispatchEvent(new Event('ended'));
    expect(player.getSnapshot()).toMatchObject({
      status: 'ended',
      playing: false,
      timeSeconds: 4,
    });
    media.ended = false;
    player.stop();
    await player.play();
    expect(player.getSnapshot()).toMatchObject({ status: 'playing', timeSeconds: 0 });
    player.dispose();
  });

  it('plays a bounded interval, resumes after pausing, and stops at its end', async () => {
    const { player, media } = setup();
    player.setSource('/audio.wav');
    media.metadata(10);
    await player.playRange({ min: 2, max: 4 });
    expect(player.getSnapshot()).toMatchObject({
      playing: true,
      timeSeconds: 2,
      playbackRange: { min: 2, max: 4 },
    });
    player.seek(3);
    player.pause();
    await player.play();
    expect(player.getSnapshot()).toMatchObject({ playing: true, timeSeconds: 3 });

    media.currentTime = 4.1;
    media.dispatchEvent(new Event('timeupdate'));
    expect(player.getSnapshot()).toMatchObject({
      playing: false,
      timeSeconds: 4,
      playbackRange: undefined,
    });
    await player.play();
    expect(player.getSnapshot()).toMatchObject({ playing: true, timeSeconds: 4 });
    player.dispose();
  });

  it('loops the selected interval and restores ordinary looping when the interval is cleared', async () => {
    const { player, media } = setup();
    player.setSource('/audio.wav');
    media.metadata(10);
    player.setLoop(true);
    await player.playRange({ min: 7, max: 12 });
    expect(media.loop).toBe(false);
    expect(player.getSnapshot()).toMatchObject({
      playbackRange: { min: 7, max: 10 },
      loop: true,
    });

    media.currentTime = 10;
    media.paused = true;
    media.ended = true;
    media.dispatchEvent(new Event('ended'));
    media.ended = false;
    media.dispatchEvent(new Event('playing'));
    expect(player.getSnapshot()).toMatchObject({ playing: true, timeSeconds: 7 });

    player.seek(3);
    expect(player.getSnapshot().playbackRange).toBeUndefined();
    expect(media.loop).toBe(true);
    await player.playRange({ min: 2, max: 4 });
    player.stop();
    expect(player.getSnapshot()).toMatchObject({
      timeSeconds: 0,
      playbackRange: undefined,
      playing: false,
    });
    expect(media.loop).toBe(true);
    player.dispose();
  });

  it('can install a paused range without playing and constrain its next playback', async () => {
    const { player, media } = setup();
    player.setSource('/audio.wav');
    media.metadata(10);
    player.setPlaybackRange({ min: 2, max: 4 });
    expect(player.getSnapshot()).toMatchObject({
      timeSeconds: 0,
      playing: false,
      playbackRange: { min: 2, max: 4 },
    });
    await player.play();
    expect(player.getSnapshot()).toMatchObject({ timeSeconds: 2, playing: true });
    player.dispose();
  });

  it('validates intervals and clears range playback on source replacement', async () => {
    const { player, media } = setup();
    player.setSource('/audio.wav');
    await expect(player.playRange({ min: 1, max: 2 })).rejects.toThrow('duration');
    media.metadata(10);
    await expect(player.playRange({ min: 3, max: 2 })).rejects.toThrow(RangeError);
    await expect(player.playRange({ min: 10, max: 11 })).rejects.toThrow(RangeError);
    await player.playRange({ min: 1, max: 2 });
    player.setSource('/replacement.wav');
    expect(player.getSnapshot()).toMatchObject({
      playing: false,
      playbackRange: undefined,
      timeSeconds: 0,
    });
    player.dispose();
  });

  it('releases the active range without moving or pausing playback', async () => {
    const { player, media } = setup();
    player.setSource('/audio.wav');
    media.metadata(10);
    player.setLoop(true);
    await player.playRange({ min: 2, max: 4 });
    player.seek(3);

    player.clearPlaybackRange();
    expect(player.getSnapshot()).toMatchObject({
      timeSeconds: 3,
      playing: true,
      playbackRange: undefined,
      loop: true,
    });
    expect(media.loop).toBe(true);

    media.currentTime = 5;
    media.dispatchEvent(new Event('timeupdate'));
    expect(player.getSnapshot()).toMatchObject({ timeSeconds: 5, playing: true });
    player.dispose();
  });

  it('does not publish identical snapshots and survives reentrant disposal', () => {
    const { player, media } = setup();
    player.setSource('/audio.wav');
    media.metadata(10);
    const initial = player.getSnapshot();
    const listener = vi.fn();
    player.subscribe(listener);
    media.dispatchEvent(new Event('timeupdate'));
    expect(player.getSnapshot()).toBe(initial);
    expect(listener).not.toHaveBeenCalled();
    player.subscribe(() => {
      if (!player.getSnapshot().disposed) player.dispose();
    });
    player.seek(2);
    expect(player.getSnapshot().disposed).toBe(true);
    expect(() => player.seek(1)).toThrow('disposed');
    expect(() => player.subscribe(() => {})).not.toThrow();
  });

  it('defers new subscribers and skips removed subscribers during notification', () => {
    const { player } = setup();
    const added = vi.fn();
    const removed = vi.fn();
    const unsubscribeFirst = player.subscribe(() => {
      player.subscribe(added);
      unsubscribeRemoved();
    });
    const unsubscribeRemoved = player.subscribe(removed);

    player.setMuted(true);
    expect(added).not.toHaveBeenCalled();
    expect(removed).not.toHaveBeenCalled();

    unsubscribeFirst();
    player.setMuted(false);
    expect(added).toHaveBeenCalledOnce();
    expect(removed).not.toHaveBeenCalled();
    player.dispose();
  });

  it('does not reset a replacement source installed by a pause subscriber', async () => {
    const { player, media } = setup();
    player.setSource('/first.wav');
    media.metadata(10);
    await player.play();
    let replaced = false;
    player.subscribe(() => {
      if (!replaced && player.getSnapshot().status === 'paused') {
        replaced = true;
        player.setSource('/second.wav');
        media.metadata(10);
        player.seek(3);
      }
    });
    player.stop();
    expect(player.getSnapshot()).toMatchObject({ source: '/second.wav', timeSeconds: 3 });
    player.dispose();
  });

  it('releases both media URLs if replacement fails during load', () => {
    const { player, media } = setup();
    vi.spyOn(URL, 'createObjectURL')
      .mockReturnValueOnce('blob:first')
      .mockReturnValueOnce('blob:second');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    player.setSource(new Blob(['first']));
    media.load.mockImplementationOnce(() => {
      throw new Error('load failed');
    });
    expect(() => player.setSource(new Blob(['second']))).toThrow('load failed');
    expect(revoke).toHaveBeenCalledWith('blob:first');
    expect(revoke).toHaveBeenCalledWith('blob:second');
    expect(player.getSnapshot()).toMatchObject({
      source: undefined,
      playing: false,
      status: 'idle',
    });
    player.dispose();
  });
});
