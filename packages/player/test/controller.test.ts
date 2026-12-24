/** Tests for player controller behavior. */

import { describe, expect, it } from 'vitest';
import { createController } from '@spectrals/controller';
import { powerSpectrogram, stft, type PcmSignal } from '@spectrals/core';
import { createPlayer, connectPlayer } from '../src/index.js';
import { FakeAudio } from './fake-audio.js';

function setup() {
  const media = new FakeAudio();
  const player = createPlayer({
    createAudio: () => media as unknown as HTMLAudioElement,
  });
  const controller = createController();
  const pcm: PcmSignal = {
    sampleRate: 16,
    frameCount: 160,
    sampleUnit: null,
    precision: 'float32',
    channels: [new Float32Array(160)],
  };
  controller.setSource(pcm);
  controller.setResult(
    powerSpectrogram(
      stft(pcm, {
        fftSize: 8,
        windowLength: 8,
        hopSize: 4,
        window: 'rectangular',
        precision: 'float32',
      }),
    ),
  );
  player.setSource('/audio.wav');
  media.metadata(10);
  return { controller, player, media };
}

describe('player controller connection', () => {
  it('synchronizes seeks, playback actions and clock updates in both directions', async () => {
    const { controller, player, media } = setup();
    const disconnect = connectPlayer(player, controller);
    controller.seek(2);
    expect(player.getSnapshot().timeSeconds).toBe(2);
    controller.setPlaying(true);
    await Promise.resolve();
    expect(player.getSnapshot().playing).toBe(true);
    media.currentTime = 3;
    media.dispatchEvent(new Event('timeupdate'));
    expect(controller.getSnapshot().playback).toEqual({ timeSeconds: 3, playing: true });
    player.seek(5);
    expect(controller.getSnapshot().playback.timeSeconds).toBe(5);
    controller.setPlaying(false);
    expect(player.getSnapshot().playing).toBe(false);
    disconnect();
    player.seek(6);
    expect(controller.getSnapshot().playback.timeSeconds).toBe(5);
    player.dispose();
    controller.dispose();
  });

  it('follows out-of-view seeks without changing frequency or time span', () => {
    const { controller, player } = setup();
    const viewport = controller.getSnapshot().viewport!;
    controller.setViewport({
      timeSeconds: { min: 0, max: 2 },
      frequencyHz: viewport.frequencyHz,
    });
    const disconnect = connectPlayer(player, controller, { followPlayback: true });
    player.seek(7);
    expect(controller.getSnapshot().viewport).toEqual({
      timeSeconds: { min: 6, max: 8 },
      frequencyHz: viewport.frequencyHz,
    });
    player.setMuted(true);
    expect(controller.getSnapshot().viewport).toEqual({
      timeSeconds: { min: 6, max: 8 },
      frequencyHz: viewport.frequencyHz,
    });
    disconnect();
    player.dispose();
    controller.dispose();
  });

  it('follows playback in a waveform-only timeline', () => {
    const { controller, player } = setup();
    controller.setSource({
      sampleRate: 16,
      frameCount: 160,
      sampleUnit: null,
      precision: 'float32',
      channels: [new Float32Array(160)],
    });
    controller.setTimeRange({ min: 0, max: 2 });
    const disconnect = connectPlayer(player, controller, { followPlayback: true });
    player.seek(7);
    expect(controller.getSnapshot().timeRange).toEqual({ min: 6, max: 8 });
    expect(controller.getSnapshot().viewport).toBeUndefined();
    player.seek(10);
    expect(controller.getSnapshot().timeRange).toEqual({ min: 8, max: 10 });
    disconnect();
    player.dispose();
    controller.dispose();
  });

  it('keeps a selection-fitted viewport in place when playback reaches its end', async () => {
    const { controller, player, media } = setup();
    const selection = {
      timeSeconds: { min: 2, max: 3 },
      frequencyHz: { min: 1, max: 4 },
    };
    controller.setSelections([selection]);
    controller.fitSelection();
    const disconnect = connectPlayer(player, controller, { followPlayback: true });
    await player.playRange(selection.timeSeconds);
    media.currentTime = 3.1;
    media.dispatchEvent(new Event('timeupdate'));
    expect(controller.getSnapshot().playback).toEqual({ timeSeconds: 3, playing: false });
    expect(controller.getSnapshot().viewport).toEqual({
      timeSeconds: selection.timeSeconds,
      frequencyHz: selection.frequencyHz,
    });
    disconnect();
    player.dispose();
    controller.dispose();
  });

  it('adopts committed selections and resized endpoints during active playback', async () => {
    const { controller, player, media } = setup();
    const disconnect = connectPlayer(player, controller, { followSelection: true });
    player.seek(2);
    await player.play();
    controller.updateSelection({
      type: 'preview',
      selection: { timeSeconds: { min: 1, max: 5 } },
    });
    expect(player.getSnapshot().playbackRange).toBeUndefined();
    controller.setSelections([{ timeSeconds: { min: 1, max: 5 } }]);
    expect(player.getSnapshot()).toMatchObject({
      timeSeconds: 2,
      playing: true,
      playbackRange: { min: 1, max: 5 },
    });

    controller.setSelections([{ timeSeconds: { min: 1, max: 3 } }]);
    expect(player.getSnapshot()).toMatchObject({
      timeSeconds: 2,
      playing: true,
      playbackRange: { min: 1, max: 3 },
    });
    media.currentTime = 3.1;
    media.dispatchEvent(new Event('timeupdate'));
    expect(player.getSnapshot()).toMatchObject({
      timeSeconds: 3,
      playing: false,
      playbackRange: undefined,
    });
    expect(controller.getSnapshot().playback).toEqual({ timeSeconds: 3, playing: false });
    expect(controller.getSnapshot().selections).toHaveLength(1);

    controller.setPlaying(true);
    expect(player.getSnapshot()).toMatchObject({
      timeSeconds: 1,
      playing: true,
      playbackRange: { min: 1, max: 3 },
    });
    controller.setSelections([]);
    expect(player.getSnapshot()).toMatchObject({
      playing: true,
      playbackRange: undefined,
    });
    media.currentTime = 4;
    media.dispatchEvent(new Event('timeupdate'));
    expect(player.getSnapshot()).toMatchObject({ timeSeconds: 4, playing: true });
    disconnect();
    player.dispose();
    controller.dispose();
  });

  it('enforces a selection when playback is outside its bounds or the playhead is scrubbed past it', async () => {
    const { controller, player, media } = setup();
    const disconnect = connectPlayer(player, controller, { followSelection: true });
    await player.play();
    controller.setSelections([{ timeSeconds: { min: 2, max: 6 } }]);
    expect(player.getSnapshot()).toMatchObject({ timeSeconds: 2, playing: true });

    player.seek(5);
    controller.setSelections([{ timeSeconds: { min: 2, max: 4 } }]);
    expect(player.getSnapshot()).toMatchObject({ timeSeconds: 4, playing: false });

    controller.setPlaying(true);
    player.seek(8);
    expect(player.getSnapshot()).toMatchObject({ timeSeconds: 4, playing: false });

    player.setLoop(true);
    controller.setPlaying(true);
    player.seek(8);
    expect(player.getSnapshot()).toMatchObject({
      timeSeconds: 2,
      playing: true,
      playbackRange: { min: 2, max: 4 },
    });
    media.currentTime = 4.1;
    media.dispatchEvent(new Event('timeupdate'));
    expect(player.getSnapshot()).toMatchObject({ timeSeconds: 2, playing: true });
    disconnect();
    player.dispose();
    controller.dispose();
  });

  it('stops old playback when the analysis source changes and remains independent on disposal', async () => {
    const { controller, player } = setup();
    connectPlayer(player, controller);
    await player.play();
    player.seek(3);
    controller.setSource(undefined);
    expect(player.getSnapshot()).toMatchObject({ playing: false, timeSeconds: 0 });
    expect(controller.getSnapshot().playback).toEqual({ playing: false, timeSeconds: 0 });
    controller.dispose();
    await player.play();
    expect(player.getSnapshot().disposed).toBe(false);
    player.dispose();
  });
});
