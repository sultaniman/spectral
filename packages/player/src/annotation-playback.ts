/** Coordinate playback of committed annotations with an independent selection. */

import type { ControllerSnapshot, SpectralController } from '@spectrals/controller';
import type { PlaybackRange, PlaybackSource, SpectralPlayer } from './types.js';
import { boundPlaybackRange, samePlaybackRange } from './playback-range.js';

/** State for presenting annotation-specific playback actions. */
export interface AnnotationPlaybackSnapshot {
  /** Annotation with a pending play request or active interval, if any. */
  readonly playingAnnotationId: string | undefined;
  /** Playback requires a media source, controller source ID, and positive known duration. */
  readonly disabled: boolean;
}

/** Host-controlled transport actions for the committed annotations of one recording. */
export interface AnnotationPlayback {
  /** Read the cached immutable snapshot. */
  getSnapshot(): AnnotationPlaybackSnapshot;
  /** Subscribe to snapshot changes. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /** Pass to `connectPlayer` as `followSelection` to suspend selection following while playing an annotation. */
  followSelection(): boolean;
  /** Start a committed time interval from its beginning. Invoke from a user gesture. */
  play(id: string): void;
  /** Pause the matching annotation and release its playback range at the current position. */
  stop(id: string): void;
  /** Pause and seek to the committed timestamp of a marker annotation. */
  jump(id: string): void;
  /** Release subscriptions and any active annotation playback, leaving both borrowed stores available. */
  dispose(): void;
}

interface ActiveAnnotationPlayback {
  readonly annotationId: string;
  readonly mediaSource: PlaybackSource;
  readonly analysisSource: ControllerSnapshot['source'];
  readonly sourceId: string;
  readonly kind: 'time-range' | 'time-frequency';
  readonly timeSeconds: PlaybackRange;
  readonly range: PlaybackRange;
  pending: boolean;
  installed: boolean;
  started: boolean;
}

/**
 * Borrow a player and controller representing the same recording to play committed annotations.
 * Create this helper before connecting the player with its `followSelection` callback.
 */
export function createAnnotationPlayback(
  player: SpectralPlayer,
  controller: SpectralController,
): AnnotationPlayback {
  const listeners = new Set<{ listener: () => void }>();
  let active: ActiveAnnotationPlayback | undefined;
  let disposed = false;
  let notifying = false;
  let changed = false;

  function readSnapshot(): AnnotationPlaybackSnapshot {
    const transport = player.getSnapshot();
    const current = controller.getSnapshot();

    return {
      playingAnnotationId: active?.annotationId,
      disabled:
        disposed ||
        transport.disposed ||
        current.disposed ||
        transport.source === undefined ||
        current.sourceId === undefined ||
        transport.durationSeconds === undefined ||
        transport.durationSeconds <= 0,
    };
  }

  let snapshot = Object.freeze(readSnapshot());

  function publish(): void {
    const next = readSnapshot();
    if (
      next.playingAnnotationId === snapshot.playingAnnotationId &&
      next.disabled === snapshot.disabled
    )
      return;

    snapshot = Object.freeze(next);
    changed = true;
    if (notifying) return;

    notifying = true;
    try {
      while (changed) {
        changed = false;
        // Keep this pass's membership stable when callbacks subscribe or unsubscribe.
        for (const entry of Array.from(listeners)) {
          if (!listeners.has(entry)) continue;

          try {
            entry.listener();
          } catch (error) {
            if (typeof globalThis.reportError === 'function')
              globalThis.reportError(error);
            else console.error(error);
          }
        }
      }
    } finally {
      notifying = false;
    }
  }

  /** Release the annotation's own range at the current playhead position. */
  function release(playback: ActiveAnnotationPlayback, pause: boolean): void {
    if (active !== playback) return;

    active = undefined;
    const transport = player.getSnapshot();
    if (!transport.disposed && transport.source === playback.mediaSource) {
      if (pause) player.pause();

      const current = player.getSnapshot();
      if (
        !active &&
        !current.disposed &&
        current.source === playback.mediaSource &&
        samePlaybackRange(current.playbackRange, playback.range)
      )
        player.clearPlaybackRange();
    }

    publish();
  }

  /** Release completed, superseded or invalidated playback without touching a newer source. */
  function reconcile(): void {
    const playback = active;
    if (playback) {
      const transport = player.getSnapshot();
      const current = controller.getSnapshot();
      const annotation = current.annotations.find(
        ({ id }) => id === playback.annotationId,
      );

      if (
        transport.disposed ||
        transport.source !== playback.mediaSource ||
        current.disposed ||
        current.source !== playback.analysisSource ||
        current.sourceId !== playback.sourceId ||
        annotation?.source !== playback.sourceId ||
        annotation.region.kind !== playback.kind ||
        !samePlaybackRange(annotation.region.timeSeconds, playback.timeSeconds)
      ) {
        release(playback, true);
      } else if (samePlaybackRange(transport.playbackRange, playback.range)) {
        playback.installed = true;
        if (transport.playing) playback.started = true;
        else if (playback.started || !playback.pending) release(playback, false);
      } else if (playback.installed || !playback.pending) {
        // A pause, natural end or external range change ends annotation playback. Pending
        // playRange publishes its seek before the native play request begins.
        release(playback, false);
      }
    }

    publish();
  }

  const unsubscribePlayer = player.subscribe(reconcile);
  const unsubscribeController = controller.subscribe(reconcile);

  function findAnnotation(id: string) {
    if (readSnapshot().disabled) return undefined;

    const current = controller.getSnapshot();
    return current.annotations.find(
      (annotation) => annotation.id === id && annotation.source === current.sourceId,
    );
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (disposed) return () => {};

      const entry = { listener };
      listeners.add(entry);
      return () => listeners.delete(entry);
    },
    followSelection: () => !active,
    play(id) {
      const annotation = findAnnotation(id);
      const region = annotation?.region;
      if (region?.kind !== 'time-range' && region?.kind !== 'time-frequency') return;

      const current = controller.getSnapshot();
      const transport = player.getSnapshot();
      if (current.sourceId === undefined || transport.source === undefined) return;

      const range = boundPlaybackRange(region.timeSeconds, transport.durationSeconds);
      if (!range) return;

      const playback: ActiveAnnotationPlayback = {
        annotationId: id,
        mediaSource: transport.source,
        analysisSource: current.source,
        sourceId: current.sourceId,
        kind: region.kind,
        timeSeconds: region.timeSeconds,
        range,
        pending: true,
        installed: false,
        started: false,
      };

      active = playback;
      publish();
      if (active !== playback) return;

      void player.playRange(range).then(
        () => {
          playback.pending = false;
          if (active === playback) reconcile();
        },
        () => release(playback, true),
      );
    },
    stop(id) {
      if (active?.annotationId === id) release(active, true);
    },
    jump(id) {
      const annotation = findAnnotation(id);
      if (annotation?.region.kind !== 'time-point') return;

      const source = player.getSnapshot().source;
      if (active) release(active, true);
      else player.pause();

      if (player.getSnapshot().source !== source || player.getSnapshot().disposed) return;

      player.clearPlaybackRange();
      player.seek(annotation.region.timeSeconds);
    },
    dispose() {
      if (disposed) return;

      disposed = true;
      unsubscribePlayer();
      unsubscribeController();
      listeners.clear();
      if (active) release(active, true);
      publish();
    },
  };
}
