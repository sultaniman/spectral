/** Verify bounded annotation playback and independent transport selection. */
import { createAnnotation } from '@spectrals/annotations';
import { createController } from '@spectrals/controller';
import type { PcmSignal } from '@spectrals/core';
import { connectPlayer, createPlayer, createAnnotationPlayback } from '../src/index.js';
import { describe, expect, it, vi } from 'vitest';
import { FakeAudio } from './fake-audio.js';

const sourceId = 'urn:test:annotation-playback';
const signal: PcmSignal = {
  channels: [new Float32Array(400)],
  frameCount: 400,
  sampleRate: 100,
  precision: 'float32',
  sampleUnit: null,
};
const interval = createAnnotation({
  id: 'urn:test:interval',
  source: sourceId,
  region: { kind: 'time-range', timeSeconds: { min: 1.125, max: 2.25 } },
});
const rectangle = createAnnotation({
  id: 'urn:test:rectangle',
  source: sourceId,
  region: {
    kind: 'time-frequency',
    timeSeconds: { min: 2, max: 3 },
    frequencyHz: { min: 5, max: 10 },
  },
});
const marker = createAnnotation({
  id: 'urn:test:marker',
  source: sourceId,
  region: { kind: 'time-point', timeSeconds: 3.125 },
});
const band = createAnnotation({
  id: 'urn:test:band',
  source: sourceId,
  region: { kind: 'frequency-range', frequencyHz: { min: 5, max: 10 } },
});

function setup() {
  const media = new FakeAudio();
  const player = createPlayer({
    createAudio: () => media as unknown as HTMLAudioElement,
  });
  const controller = createController();
  const annotationPlayback = createAnnotationPlayback(player, controller);
  const disconnect = connectPlayer(player, controller, {
    followSelection: annotationPlayback.followSelection,
  });
  expect(annotationPlayback.getSnapshot().disabled).toBe(true);
  controller.setSource(signal, sourceId);
  controller.setAnnotations([interval, rectangle, marker, band]);
  controller.setSelections([{ timeSeconds: { min: 0.1, max: 0.5 } }]);
  player.setSource('/audio.wav');
  media.metadata(4);
  expect(annotationPlayback.getSnapshot().disabled).toBe(false);
  const dispose = () => {
    annotationPlayback.dispose();
    disconnect();
    player.dispose();
    controller.dispose();
  };
  return { annotationPlayback, media, player, controller, dispose };
}

describe('annotation playback', () => {
  it('plays committed temporal bounds, follows loop, and restores normal selection playback afterward', () => {
    const { annotationPlayback, media, player, controller, dispose } = setup();
    const selection = controller.getSnapshot().selections;
    controller.setAnnotationPreview({
      ...interval,
      region: { kind: 'time-range', timeSeconds: { min: 0.75, max: 3.5 } },
    });
    annotationPlayback.play(interval.id);
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBe(interval.id);
    expect(player.getSnapshot()).toMatchObject({
      timeSeconds: 1.125,
      playing: true,
      playbackRange: { min: 1.125, max: 2.25 },
    });
    expect(controller.getSnapshot().selections).toBe(selection);

    player.setLoop(true);
    media.currentTime = 2.3;
    media.dispatchEvent(new Event('timeupdate'));
    expect(player.getSnapshot().timeSeconds).toBe(1.125);
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBe(interval.id);

    player.setLoop(false);
    media.currentTime = 2.3;
    media.dispatchEvent(new Event('timeupdate'));
    expect(player.getSnapshot()).toMatchObject({ timeSeconds: 2.25, playing: false });
    expect(player.getSnapshot().playbackRange).toBeUndefined();
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBeUndefined();
    expect(controller.getSnapshot().selections).toBe(selection);

    controller.setPlaying(true);
    expect(player.getSnapshot()).toMatchObject({
      timeSeconds: 0.1,
      playing: true,
      playbackRange: { min: 0.1, max: 0.5 },
    });
    dispose();
  });

  it('switches annotations, stops at the current position, and restarts the annotation on play', () => {
    const { annotationPlayback, media, player, controller, dispose } = setup();
    annotationPlayback.play(interval.id);
    annotationPlayback.play(rectangle.id);
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBe(rectangle.id);
    expect(player.getSnapshot()).toMatchObject({
      timeSeconds: 2,
      playing: true,
      playbackRange: { min: 2, max: 3 },
    });
    controller.setSelections([{ timeSeconds: { min: 0.2, max: 0.4 } }]);
    expect(player.getSnapshot().playbackRange).toEqual({ min: 2, max: 3 });

    media.currentTime = 2.5;
    media.dispatchEvent(new Event('timeupdate'));
    annotationPlayback.stop(rectangle.id);
    expect(player.getSnapshot()).toMatchObject({ timeSeconds: 2.5, playing: false });
    expect(player.getSnapshot().playbackRange).toBeUndefined();
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBeUndefined();
    expect(controller.getSnapshot().selections[0].timeSeconds).toEqual({
      min: 0.2,
      max: 0.4,
    });

    annotationPlayback.play(rectangle.id);
    expect(player.getSnapshot().timeSeconds).toBe(2);
    player.pause();
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBeUndefined();
    expect(player.getSnapshot().playbackRange).toBeUndefined();
    dispose();
  });

  it('jumps to markers and skips playback for regions without an interval', () => {
    const { annotationPlayback, player, controller, dispose } = setup();
    const selection = controller.getSnapshot().selections;
    annotationPlayback.play(band.id);
    annotationPlayback.play(marker.id);
    expect(player.getSnapshot().playing).toBe(false);

    annotationPlayback.play(interval.id);
    annotationPlayback.jump(marker.id);
    expect(player.getSnapshot()).toMatchObject({ timeSeconds: 3.125, playing: false });
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBeUndefined();
    expect(player.getSnapshot().playbackRange).toBeUndefined();
    expect(controller.getSnapshot().playback.timeSeconds).toBe(3.125);
    expect(controller.getSnapshot().selections).toBe(selection);
    dispose();
  });

  it('ends annotation playback when an ordinary seek exits its range or the recording changes', () => {
    const { annotationPlayback, player, controller, media, dispose } = setup();
    annotationPlayback.play(interval.id);
    player.seek(3.5);
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBeUndefined();
    expect(player.getSnapshot().playing).toBe(false);
    annotationPlayback.play(interval.id);
    player.setSource('/replacement.wav');
    expect(annotationPlayback.getSnapshot()).toEqual({
      disabled: true,
      playingAnnotationId: undefined,
    });
    controller.setSource(signal, 'urn:test:replacement');
    media.metadata(4);
    expect(annotationPlayback.getSnapshot().disabled).toBe(false);
    annotationPlayback.play(interval.id);
    expect(player.getSnapshot().playing).toBe(false);
    dispose();
  });

  it('clears failed annotation playback and stops if its committed annotation is removed', async () => {
    const { annotationPlayback, player, controller, media, dispose } = setup();
    media.play.mockRejectedValueOnce(new Error('Cannot play'));
    annotationPlayback.play(interval.id);
    await vi.waitFor(() =>
      expect(annotationPlayback.getSnapshot().playingAnnotationId).toBeUndefined(),
    );
    expect(player.getSnapshot().playbackRange).toBeUndefined();

    annotationPlayback.play(rectangle.id);
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBe(rectangle.id);
    controller.removeAnnotation(rectangle.id);
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBeUndefined();
    expect(player.getSnapshot().playing).toBe(false);
    dispose();
  });

  it('continues through metadata edits and stops when the committed temporal geometry changes', () => {
    const { annotationPlayback, player, controller, dispose } = setup();
    annotationPlayback.play(interval.id);
    controller.updateAnnotation({ ...interval, color: '#22D3EE' });
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBe(interval.id);

    controller.updateAnnotation({
      ...interval,
      region: { kind: 'time-range', timeSeconds: { min: 1.125, max: 2.5 } },
    });
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBeUndefined();
    expect(player.getSnapshot().playing).toBe(false);

    annotationPlayback.play(interval.id);
    controller.updateAnnotation({
      ...interval,
      region: { kind: 'time-point', timeSeconds: 1.125 },
    });
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBeUndefined();
    expect(player.getSnapshot().playbackRange).toBeUndefined();
    dispose();
  });

  it('releases pending playback after ordinary transport cancellation', async () => {
    const { annotationPlayback, player, media, dispose } = setup();
    let resolve!: () => void;
    media.play.mockImplementationOnce(
      () => new Promise<void>((done) => (resolve = done)),
    );
    annotationPlayback.play(interval.id);
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBe(interval.id);
    player.pause();
    resolve();
    await vi.waitFor(() =>
      expect(annotationPlayback.getSnapshot().playingAnnotationId).toBeUndefined(),
    );
    expect(player.getSnapshot().playbackRange).toBeUndefined();

    media.play.mockImplementationOnce(
      () => new Promise<void>((done) => (resolve = done)),
    );
    annotationPlayback.play(interval.id);
    player.stop();
    expect(annotationPlayback.getSnapshot().playingAnnotationId).toBeUndefined();
    resolve();
    dispose();
  });
});
